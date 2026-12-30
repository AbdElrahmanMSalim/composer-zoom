// Runtime half of the Composer Zoom extension.
//
// Custom UI Style injects this file into Cursor's workbench, so unlike the
// extension host it runs inside the UI process and can restyle the composer the
// moment a key is pressed: no settings write, no re-patch, no restart.
//
// The extension writes a `window.__composerZoomConfig` assignment above this
// code, carrying the user's settings. Everything here lives inside an IIFE
// because Custom UI Style concatenates every injected `.js` import into one
// shared module scope, where top-level names would collide.
//
// That concatenation is also why this file opens and closes with a semicolon:
// an unterminated statement in a neighbouring import would otherwise swallow
// the IIFE below as a function call, and ours would do the same to the script
// that follows it.

;(function () {
  'use strict'

  // Three elements because Cursor's two layouts disagree about how the chat is
  // assembled. The classic workbench wraps replies and input together in the
  // composer bar, so one name covers both. Cursor 3's Agents window is built
  // from a separate bundle that mounts the conversation and the prompt input as
  // siblings, so each has to be named: the transcript root carries the replies,
  // `.agent-prompt-input-root` the input.
  //
  // The classic layout contains a transcript root too, nested inside the
  // composer bar, which is why `renderZoom` keeps nested matches out of the
  // rule rather than letting the two zoom factors multiply.
  const DEFAULTS = {
    selector:
      '.composer-bar[data-composer-status], .composer-react-transcript-root, .agent-prompt-input-root, .mg-transcript-scroller, .ui-prompt-input, [data-component="plan-tab-body"], [data-component="voice-call-transcript-panel"], [data-component="pr-tab-content"], [data-component="project-page"]',
    defaultZoom: 1.7,
    step: 0.1,
    minZoom: 1,
    maxZoom: 3,
    separatePerWindow: true,
    modifiers: ['meta', 'alt'],
    growKey: 'Equal',
    shrinkKey: 'Minus',
    resetKey: 'Digit0',
  }

  const STYLE_ELEMENT_ID = 'composer-zoom-style'
  const IDE_STORAGE_KEY = 'composerZoom:ide'
  const AGENTS_STORAGE_KEY = 'composerZoom:agents'
  const SHARED_STORAGE_KEY = 'composerZoom:all'

  // Written by the standalone script this extension grew out of.
  const LEGACY_STORAGE_KEY = 'composerZoom'

  const MODIFIER_FLAGS = {
    meta: 'metaKey',
    ctrl: 'ctrlKey',
    alt: 'altKey',
    shift: 'shiftKey',
  }

  // Only the real IDE workbench builds these parts; the Agents window renders
  // none of them. Matching any one of the four means hiding the panel or the
  // activity bar cannot flip the answer.
  const IDE_PART_SELECTOR = '.part.editor, .part.activitybar, .part.sidebar, .part.panel'

  // The workbench boots asynchronously, so an IDE window has no parts yet at
  // load time and briefly looks like the Agents window. Keep re-resolving while
  // the UI fills in, then stop once the composer exists and the answer settles.
  const RESOLVE_POLL_MS = 250
  const RESOLVE_TIMEOUT_MS = 20000

  if (window.__composerZoomInstalled) return
  window.__composerZoomInstalled = true

  const config = { ...DEFAULTS, ...(window.__composerZoomConfig || {}) }
  const requiredModifiers = new Set(config.modifiers)

  let appliedStorageKey = null

  const clampZoom = (zoom) => Math.min(config.maxZoom, Math.max(config.minZoom, zoom))

  // Float addition drifts, so 1.7 + 0.1 would otherwise reach CSS as
  // 1.7999999999999998. Fixed precision keeps any step size on a clean grid.
  const snapZoom = (zoom) => Number.parseFloat(zoom.toFixed(3))

  const isIdeWindow = () => Boolean(document.querySelector(IDE_PART_SELECTOR))

  const getStorageKey = () => {
    if (!config.separatePerWindow) return SHARED_STORAGE_KEY
    return isIdeWindow() ? IDE_STORAGE_KEY : AGENTS_STORAGE_KEY
  }

  // The IDE and shared keys fall back to the legacy one so a zoom chosen before
  // the windows were told apart still carries over. The Agents window has no
  // such history and starts from the configured default.
  const readRawZoom = (key) => {
    const stored = window.localStorage.getItem(key)
    if (stored !== null) return stored
    if (key === AGENTS_STORAGE_KEY) return null
    return window.localStorage.getItem(LEGACY_STORAGE_KEY)
  }

  const readZoom = (key) => {
    const parsed = Number.parseFloat(readRawZoom(key))
    return Number.isFinite(parsed) ? clampZoom(parsed) : clampZoom(config.defaultZoom)
  }

  const getStyleElement = () => {
    const existing = document.getElementById(STYLE_ELEMENT_ID)
    if (existing) return existing

    const style = document.createElement('style')
    style.id = STYLE_ELEMENT_ID
    document.head.appendChild(style)
    return style
  }

  // Splits a selector list on its top-level commas only, so a comma inside
  // `:is(...)` or an attribute value stays with the selector it belongs to.
  const listSelectors = (selector) => {
    const parts = []
    let depth = 0
    let current = ''

    for (const character of selector) {
      if (character === '(' || character === '[') depth += 1
      else if (character === ')' || character === ']') depth -= 1
      else if (character === ',' && depth === 0) {
        parts.push(current)
        current = ''
        continue
      }
      current += character
    }

    parts.push(current)
    return parts.map((part) => part.trim()).filter(Boolean)
  }

  // `zoom` compounds down the tree, so an element matched inside another match
  // would be scaled twice: in the classic layout the transcript root sits
  // inside the composer bar. Each selector therefore claims only the elements
  // no selector in the list already covers, which keeps the list a flat set of
  // names a user can extend without having to know what nests in what.
  const buildRule = (zoom) => {
    const selectors = listSelectors(config.selector)
    const exclusions = selectors.map((part) => `:not(${part} *)`).join('')
    const outermost = selectors.map((part) => part + exclusions).join(', ')
    return `${outermost} { zoom: ${zoom}; }`
  }

  // Cursor 3.32's Agents window ("molten") anchors its menus with Floating UI,
  // which compares an element's on-screen size with its CSS size to undo
  // transforms. CSS `zoom` makes the two differ, so a menu opened from a
  // zoomed button lands at its position divided by the zoom, far from the
  // button. That window sizes all of its text through these variables, so it
  // is scaled through them instead: text grows, geometry stays honest.
  const isMoltenWindow = Boolean(window.location && window.location.protocol === 'cursor-file:')
  const TYPE_SCALE = ['2xs', 'xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', 'transcript']
  const TYPE_VARIABLES = TYPE_SCALE.flatMap((size) => [
    `--cursor-font-size-${size}`,
    `--cursor-line-height-${size}`,
  ])

  // Read from just outside the first zoomed element, which inherits Cursor's
  // own values (the user's chat text size included) without our override.
  const readVariables = (names) => {
    const match = document.querySelector(config.selector)
    const source = (match && match.parentElement) || document.documentElement
    const style = window.getComputedStyle(source)
    return names.map((name) => [name, Number.parseFloat(style.getPropertyValue(name))]).filter(
      ([, value]) => Number.isFinite(value),
    )
  }

  // Pull requests and project pages lay text out in rows and lines of fixed
  // height, so there the heights have to grow with the text or lines overlap.
  // Only those pages: the chat reads fine with its controls at their own size.
  const PAGE_SELECTORS = ['[data-component="pr-tab-content"]', '[data-component="project-page"]']
  const PAGE_VARIABLES = [
    ...['sm', 'md', 'lg', 'xl', '2xl'].map((size) => `--cursor-height-${size}`),
    '--origin-review-code-line-height',
  ]
  // Cursor sets this one on an element inside the page, out of reach of a value
  // inherited from the page itself, so it is overridden on every descendant.
  const PAGE_CODE_LINE_HEIGHT = ['--user-code-line-height', 20]

  // The plan tab renders through Cursor's rich-text editor, which sizes its
  // text with its own variables, some of them fixed pixel values rather than
  // the shared scale above. Those are read from the editor itself, so our own
  // rule is switched off while reading or each render would compound the last.
  const EDITOR_SELECTOR = '.ProseMirror'
  const EDITOR_VARIABLE = /^--rte-[a-z0-9-]*(font-size|line-height)[a-z-]*$/
  let editorVariableNames = null

  const listEditorVariables = () => {
    if (editorVariableNames) return editorVariableNames
    const names = new Set()
    for (const sheet of Array.from(document.styleSheets || [])) {
      let rules
      try {
        rules = sheet.cssRules
      } catch {
        continue
      }
      for (const rule of Array.from(rules || [])) {
        const style = rule.style
        if (!style) continue
        for (let index = 0; index < style.length; index += 1) {
          if (EDITOR_VARIABLE.test(style[index])) names.add(style[index])
        }
      }
    }
    editorVariableNames = [...names]
    return editorVariableNames
  }

  // Names the surfaces holding an editor right now. The prompt input nearly
  // always holds one, so "is there any editor" would miss a plan or a pull
  // request opening beside it.
  const listEditorSurfaces = () =>
    listSelectors(config.selector)
      .filter((part) => document.querySelector(`${part} ${EDITOR_SELECTOR}`))
      .join(', ')

  // Read per surface: the prompt input and the plan each configure their own
  // editor, and one surface's sizes must not be copied onto the other.
  const readEditorScales = () =>
    listSelectors(config.selector)
      .map((part) => {
        const editor = document.querySelector(`${part} ${EDITOR_SELECTOR}`)
        if (!editor) return null
        const style = window.getComputedStyle(editor)
        const entries = listEditorVariables()
          .map((name) => [name, style.getPropertyValue(name).trim()])
          .filter(([, value]) => /^[0-9.]+px$/.test(value))
          .map(([name, value]) => [name, Number.parseFloat(value)])
        return entries.length ? [part, entries] : null
      })
      .filter(Boolean)

  const withoutOwnRule = (read) => {
    const sheet = getStyleElement().sheet
    if (sheet) sheet.disabled = true
    try {
      return read()
    } finally {
      if (sheet) sheet.disabled = false
    }
  }

  let renderedEditorSurfaces = ''

  const buildTypeRule = (zoom) => {
    const selectors = listSelectors(config.selector)
    const exclusions = selectors.map((part) => `:not(${part} *)`).join('')
    const outermost = selectors.map((part) => part + exclusions).join(', ')
    const scale = (entries) =>
      entries.map(([name, value]) => `${name}: ${snapZoom(value * zoom)}px !important;`).join(' ')
    const rules = [`${outermost} { ${scale(readVariables(TYPE_VARIABLES))} }`]
    const pages = PAGE_SELECTORS.filter((page) => selectors.includes(page))
    if (pages.length) {
      rules.push(`${pages.map((page) => page + exclusions).join(', ')} { ${scale(readVariables(PAGE_VARIABLES))} }`)
      rules.push(`${pages.map((page) => `${page} *`).join(', ')} { ${scale([PAGE_CODE_LINE_HEIGHT])} }`)
    }
    const editorScales = withoutOwnRule(readEditorScales)
    renderedEditorSurfaces = listEditorSurfaces()
    for (const [part, entries] of editorScales) rules.push(`${part} ${EDITOR_SELECTOR} { ${scale(entries)} }`)
    return rules.join('\n')
  }

  // The plan tab opens long after the window settles, so watch for an editor
  // appearing inside a zoomed surface and render once more when it does.
  const watchForEditors = () => {
    if (!isMoltenWindow || typeof MutationObserver === 'undefined' || !document.body) return
    let pending = false
    const observer = new MutationObserver(() => {
      if (pending) return
      pending = true
      window.requestAnimationFrame(() => {
        pending = false
        if (listEditorSurfaces() !== renderedEditorSurfaces) applyStoredZoom()
      })
    })
    observer.observe(document.body, { childList: true, subtree: true })
  }

  const renderZoom = (zoom) => {
    getStyleElement().textContent = isMoltenWindow ? buildTypeRule(zoom) : buildRule(zoom)
  }

  const applyStoredZoom = () => {
    appliedStorageKey = getStorageKey()
    renderZoom(readZoom(appliedStorageKey))
  }

  const storeZoom = (key, zoom) => {
    appliedStorageKey = key
    renderZoom(zoom)
    window.localStorage.setItem(key, String(zoom))
  }

  // Shift is ignored unless explicitly required, so reaching for "+" with Shift
  // held behaves the same as pressing the unshifted key.
  const matchesModifiers = (event) =>
    Object.entries(MODIFIER_FLAGS).every(([name, flag]) => {
      if (requiredModifiers.has(name)) return event[flag] === true
      if (name === 'shift') return true
      return event[flag] === false
    })

  // Returns the change a keystroke asks for, or null when it is not ours.
  // Compared against `event.code` rather than `event.key` because macOS turns
  // Option+= into '≠' and Option+- into '–'.
  const resolveZoomAction = (event) => {
    if (!matchesModifiers(event)) return null
    if (event.code === config.growKey) return (current) => current + config.step
    if (event.code === config.shrinkKey) return (current) => current - config.step
    if (event.code === config.resetKey) return () => config.defaultZoom
    return null
  }

  const handleKeyDown = (event) => {
    const action = resolveZoomAction(event)
    if (!action) return

    // A rule aimed at nothing still writes to storage, so presses on a surface
    // the selector cannot reach would accumulate invisibly and then land all at
    // once when a matching one appears. Cursor's Agents window does exactly
    // that on its new-chat screen.
    if (!document.querySelector(config.selector)) return

    // Claim the chord before the workbench's own keybinding service sees it.
    event.preventDefault()
    event.stopPropagation()

    // Resolved fresh: by the time a key is pressed the UI has finished booting,
    // making this the authoritative answer for which window we are in.
    const key = getStorageKey()
    storeZoom(key, clampZoom(snapZoom(action(readZoom(key)))))
  }

  // Fires in Cursor's *other* windows when one of them writes a value, keeping
  // two IDE windows in step while leaving the Agents window alone.
  const handleStorageChange = (event) => {
    if (event.key === getStorageKey()) applyStoredZoom()
  }

  const watchUntilResolved = () => {
    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      if (getStorageKey() !== appliedStorageKey) applyStoredZoom()

      const hasComposer = Boolean(document.querySelector(config.selector))
      // The type scale is read from around the composer, so render again once
      // it exists rather than keep values read from the empty page.
      if (hasComposer && isMoltenWindow) applyStoredZoom()
      if (hasComposer || Date.now() - startedAt > RESOLVE_TIMEOUT_MS) {
        window.clearInterval(timer)
      }
    }, RESOLVE_POLL_MS)
  }

  const install = () => {
    applyStoredZoom()
    watchUntilResolved()
    watchForEditors()
    window.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('storage', handleStorageChange)
  }

  if (document.head) install()
  else document.addEventListener('DOMContentLoaded', install, { once: true })
})();
