// Exercises runtime/composerZoom.js under a stubbed DOM.
//
// The runtime cannot be loaded in a normal test runner because it expects
// Cursor's workbench, so the environment it needs -- window, document,
// localStorage, timers -- is faked here and keystrokes are dispatched directly
// at the listener it registers.
//
// Run with: npm run test:runtime

const fs = require('node:fs')
const path = require('node:path')

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'runtime', 'composerZoom.js'), 'utf-8')

const IDE_PARTS = '.part.editor, .part.activitybar, .part.sidebar, .part.panel'
const DEFAULT_COMPOSER =
  '.composer-bar[data-composer-status], .composer-react-transcript-root, .agent-prompt-input-root, .mg-transcript-scroller, .ui-prompt-input, [data-component="plan-tab-body"], [data-component="voice-call-transcript-panel"], [data-component="pr-tab-content"], [data-component="project-page"]'

// The generated file is the prelude and the runtime concatenated, so the seam
// between them needs covering too: settings assigned straight onto the stub
// window would not notice the prelude failing to terminate its statement.
const { buildConfigPrelude } = require('../out/runtime')

const createEnv = ({
  hasParts = true,
  hasComposer = true,
  store = {},
  config = null,
  viaPrelude = false,
  prefix = '',
  molten = false,
  extra = [],
  styleSheets = [],
} = {}) => {
  const elements = {}
  const listeners = {}
  const present = new Set()
  let intervalFn = null

  if (hasParts) present.add(IDE_PARTS)
  if (hasComposer) present.add(config?.selector ?? DEFAULT_COMPOSER)
  for (const selector of extra) present.add(selector)

  // Listeners are collected rather than replaced so a second injection would be
  // visible as a doubled effect instead of silently overwriting the first.
  const addListener = (type, fn) => {
    listeners[type] = listeners[type] ?? []
    listeners[type].push(fn)
  }

  const emit = (type, event) => {
    for (const fn of listeners[type] ?? []) fn(event)
  }

  const document = {
    head: { appendChild: (element) => { elements[element.id] = element } },
    createElement: () => ({ id: '', textContent: '' }),
    getElementById: (id) => elements[id] || null,
    querySelector: (selector) => (present.has(selector) ? { selector, parentElement: {} } : null),
    addEventListener: addListener,
    documentElement: {},
    styleSheets,
  }

  // Cursor's own text sizes, as the Agents window defines them.
  const TYPE_SCALE = {
    '--cursor-font-size-sm': '12px',
    '--cursor-line-height-sm': '16px',
    '--cursor-font-size-base': '13px',
    '--cursor-line-height-base': '18px',
    '--cursor-font-size-transcript': '15px',
    '--cursor-line-height-transcript': '24px',
    '--cursor-height-md': '24px',
    '--origin-review-code-line-height': '20px',
    '--rte-font-size-base': '14px',
    '--rte-line-height-base': '20px',
    '--rte-font-size-code': '.9em',
  }

  const window = {
    document,
    localStorage: {
      getItem: (key) => (key in store ? store[key] : null),
      setItem: (key, value) => { store[key] = value },
    },
    addEventListener: addListener,
    setInterval: (fn) => { intervalFn = fn; return 1 },
    clearInterval: () => { intervalFn = null },
    getComputedStyle: () => ({ getPropertyValue: (name) => TYPE_SCALE[name] ?? '' }),
    ...(molten ? { location: { protocol: 'cursor-file:' } } : {}),
  }

  if (config && !viaPrelude) window.__composerZoomConfig = config

  const source = `${prefix}${viaPrelude ? buildConfigPrelude(config) : ''}${SOURCE}`
  const runSource = () => new Function('window', 'document', source)(window, document)
  runSource()

  const style = () => elements['composer-zoom-style'].textContent

  return {
    store,
    css: style,
    selector: () => style().split(' {')[0],
    zoom: () => {
      const match = /zoom: ([0-9.]+)/.exec(style())
      return match ? match[1] : null
    },
    showParts: () => present.add(IDE_PARTS),
    showComposer: () => present.add(config?.selector ?? DEFAULT_COMPOSER),
    tick: () => { if (intervalFn) intervalFn() },
    isPolling: () => intervalFn !== null,
    injectAgain: runSource,
    keydownListenerCount: () => (listeners.keydown ?? []).length,
    fireStorage: (key) => emit('storage', { key }),
    press: (code, overrides = {}) => {
      let prevented = false
      emit('keydown', {
        code,
        metaKey: true,
        altKey: true,
        ctrlKey: false,
        shiftKey: false,
        preventDefault: () => { prevented = true },
        stopPropagation: () => {},
        ...overrides,
      })
      return prevented
    },
  }
}

let failures = 0

const group = (name) => {
  console.log(`\n${name}`)
}

const check = (label, actual, expected) => {
  const isOk = JSON.stringify(actual) === JSON.stringify(expected)
  if (!isOk) failures++
  const detail = isOk ? '' : ` (expected ${JSON.stringify(expected)})`
  console.log(`  ${isOk ? 'PASS' : 'FAIL'}  ${label}: ${JSON.stringify(actual)}${detail}`)
}

// The runtime rewrites the configured list so no selector can match inside
// another, which is what the generated rule is compared against.
const deNested = (selector) => {
  const parts = selector.split(',').map((part) => part.trim())
  const exclusions = parts.map((part) => `:not(${part} *)`).join('')
  return parts.map((part) => part + exclusions).join(', ')
}

group('defaults')
const defaults = createEnv()
check('rule needs no .monaco-workbench ancestor', defaults.selector(), deNested(DEFAULT_COMPOSER))
check('starts at the default zoom', defaults.zoom(), '1.7')
defaults.press('Equal')
check('grows by one step', defaults.zoom(), '1.8')
defaults.press('Minus')
defaults.press('Minus')
check('shrinks by one step each', defaults.zoom(), '1.6')
defaults.press('Digit0')
check('resets', defaults.zoom(), '1.7')

group('window kinds are independent')
const shared = { 'composerZoom:ide': '2.5', 'composerZoom:agents': '1.2' }
const ide = createEnv({ hasParts: true, store: shared })
const agents = createEnv({ hasParts: false, store: shared })
check('ide reads its own key', ide.zoom(), '2.5')
check('agents reads its own key', agents.zoom(), '1.2')
agents.press('Minus')
check('agents value moved', shared['composerZoom:agents'], '1.1')
check('ide value untouched', shared['composerZoom:ide'], '2.5')

group('legacy value carries over to the ide only')
const legacyIde = createEnv({ hasParts: true, store: { composerZoom: '2.1' } })
check('ide inherits it', legacyIde.zoom(), '2.1')
legacyIde.press('Equal')
check('writes the namespaced key', legacyIde.store['composerZoom:ide'], '2.2')
check('leaves the legacy key alone', legacyIde.store.composerZoom, '2.1')
const legacyAgents = createEnv({ hasParts: false, store: { composerZoom: '2.1' } })
check('agents ignores it', legacyAgents.zoom(), '1.7')

group('separatePerWindow disabled shares one value')
const sharedStore = { 'composerZoom:all': '2.2' }
const sharedIde = createEnv({ hasParts: true, store: sharedStore, config: { separatePerWindow: false } })
const sharedAgents = createEnv({ hasParts: false, store: sharedStore, config: { separatePerWindow: false } })
check('ide reads the shared key', sharedIde.zoom(), '2.2')
check('agents reads the shared key', sharedAgents.zoom(), '2.2')
sharedAgents.press('Equal')
check('both now see the same value', sharedStore['composerZoom:all'], '2.3')

group('boot race: an ide window has no parts yet at load')
const booting = createEnv({
  hasParts: false,
  hasComposer: false,
  store: { 'composerZoom:ide': '2.5', 'composerZoom:agents': '1.2' },
})
check('provisionally treated as agents', booting.zoom(), '1.2')
booting.showParts()
booting.tick()
check('corrected once parts appear', booting.zoom(), '2.5')
check('still polling until the composer exists', booting.isPolling(), true)
booting.showComposer()
booting.tick()
check('polling stops', booting.isPolling(), false)

group('a keypress resolves the window afresh')
const midBoot = createEnv({
  hasParts: false,
  hasComposer: false,
  store: { 'composerZoom:ide': '2.5', 'composerZoom:agents': '1.2' },
})
midBoot.showParts()
midBoot.showComposer()
midBoot.press('Equal')
check('used the ide value', midBoot.store['composerZoom:ide'], '2.6')
check('left agents alone', midBoot.store['composerZoom:agents'], '1.2')

group('a keypress with nothing to zoom is ignored')
const nothingToZoom = createEnv({ hasComposer: false, store: { 'composerZoom:ide': '2' } })
check('the chord is not claimed', nothingToZoom.press('Equal'), false)
check('the stored level stays put', nothingToZoom.store['composerZoom:ide'], '2')
nothingToZoom.showComposer()
check('claimed once the composer exists', nothingToZoom.press('Equal'), true)
check('and the level moves', nothingToZoom.store['composerZoom:ide'], '2.1')

group('cross-window sync is scoped to the matching key')
const syncing = createEnv({ hasParts: true, store: { 'composerZoom:ide': '2.5' } })
syncing.store['composerZoom:agents'] = '1.1'
syncing.fireStorage('composerZoom:agents')
check('ignores the other window', syncing.zoom(), '2.5')
syncing.store['composerZoom:ide'] = '2.8'
syncing.fireStorage('composerZoom:ide')
check('follows its own key', syncing.zoom(), '2.8')
syncing.fireStorage('composerZoom')
check('ignores the legacy key', syncing.zoom(), '2.8')

group('modifiers')
const ctrlAlt = createEnv({ config: { modifiers: ['ctrl', 'alt'] } })
check('configured chord fires', ctrlAlt.press('Equal', { metaKey: false, ctrlKey: true }), true)
check('mac chord no longer fires', ctrlAlt.press('Equal', { metaKey: true, ctrlKey: false }), false)
const macDefault = createEnv()
check('shift is ignored when not required', macDefault.press('Equal', { shiftKey: true }), true)
check('a missing modifier is rejected', macDefault.press('Equal', { altKey: false }), false)
check('an extra modifier is rejected', macDefault.press('Equal', { ctrlKey: true }), false)
check('an unrelated key is ignored', macDefault.press('KeyA'), false)
const shiftRequired = createEnv({ config: { modifiers: ['meta', 'alt', 'shift'] } })
check('required shift is enforced', shiftRequired.press('Equal'), false)
check('required shift accepted', shiftRequired.press('Equal', { shiftKey: true }), true)

group('custom keys and selector')
const custom = createEnv({
  config: { growKey: 'BracketRight', shrinkKey: 'BracketLeft', resetKey: 'Backslash', selector: '.my-composer' },
})
check('selector is honoured', custom.selector(), '.my-composer:not(.my-composer *)')
custom.press('BracketRight')
check('custom grow key works', custom.zoom(), '1.8')
custom.press('BracketLeft')
custom.press('BracketLeft')
check('custom shrink key works', custom.zoom(), '1.6')
custom.press('Backslash')
check('custom reset key works', custom.zoom(), '1.7')
check('the replaced default key is inert', custom.press('Equal'), false)

group('one surface is never zoomed twice')
// Regression: the Agents window conversation needs naming separately from its
// prompt input, but the same transcript root sits inside the IDE chat pane. A
// plain selector list would stack the two zoom factors there.
const nested = createEnv({ config: { selector: '.pane, .transcript' } })
check(
  'each selector skips what the others contain',
  nested.selector(),
  '.pane:not(.pane *):not(.transcript *), .transcript:not(.pane *):not(.transcript *)',
)
const grouped = createEnv({ config: { selector: ':is(.a, .b), [data-x="y,z"]' } })
check(
  'commas inside brackets stay put',
  grouped.selector(),
  ':is(.a, .b):not(:is(.a, .b) *):not([data-x="y,z"] *), [data-x="y,z"]:not(:is(.a, .b) *):not([data-x="y,z"] *)',
)

group('custom step, range and default')
const tuned = createEnv({ config: { step: 0.05, minZoom: 0.5, maxZoom: 1.2, defaultZoom: 1 } })
check('starts at the configured default', tuned.zoom(), '1')
tuned.press('Equal')
check('fractional step does not drift', tuned.zoom(), '1.05')
for (let index = 0; index < 20; index++) tuned.press('Equal')
check('clamped at the configured max', tuned.zoom(), '1.2')
for (let index = 0; index < 40; index++) tuned.press('Minus')
check('clamped at the configured min', tuned.zoom(), '0.5')

group('stored values that cannot be trusted')
check('corrupt falls back to the default', createEnv({ store: { 'composerZoom:ide': 'nonsense' } }).zoom(), '1.7')
check('above range is clamped', createEnv({ store: { 'composerZoom:ide': '99' } }).zoom(), '3')
check('below range is clamped', createEnv({ store: { 'composerZoom:ide': '0.1' } }).zoom(), '1')
check(
  'a default outside the range is clamped too',
  createEnv({ config: { defaultZoom: 9, minZoom: 1, maxZoom: 2 } }).zoom(),
  '2',
)

group('double injection is ignored')
const guarded = createEnv()
check('one keydown listener after the first inject', guarded.keydownListenerCount(), 1)
guarded.injectAgain()
check('still one after a second inject', guarded.keydownListenerCount(), 1)
guarded.press('Equal')
check('a keypress still moves exactly one step', guarded.zoom(), '1.8')

group('the generated file runs as one script')
// Regression: the prelude once ended without a semicolon, so the runtime's
// leading `(` turned the whole thing into a call of the config object and threw
// before installing anything.
const generated = createEnv({
  viaPrelude: true,
  config: { selector: '.generated-composer', defaultZoom: 1.3, step: 0.2, minZoom: 1, maxZoom: 3 },
})
check(
  'config from the prelude is applied',
  generated.selector(),
  '.generated-composer:not(.generated-composer *)',
)
check('starts at the prelude default', generated.zoom(), '1.3')
generated.press('Equal')
check('the prelude step is used', generated.zoom(), '1.5')

// Custom UI Style concatenates every injected import, so a neighbouring script
// that forgets its own semicolon must not be able to swallow the runtime.
const afterNeighbour = createEnv({ prefix: 'window.__neighbour = { unterminated: true }\n' })
check('installs after an unterminated neighbour', afterNeighbour.zoom(), '1.7')

// Custom UI Style raises its re-apply prompt on every write to
// `external.imports`, so registering must leave the list alone once our entry
// is there, wherever it sits, even when another extension registers too.
const { withOwnImport } = require('../out/imports')

group('external.imports registration')

const OWN = 'file:///Users/me/storage/composer-zoom.js'
const OTHER = 'file:///Users/me/other/smart-rtl.js'

check('appends when absent', withOwnImport([OTHER], OWN), [OTHER, OWN])
check('appends to an empty list', withOwnImport([], OWN), [OWN])
check('keeps its position when present', withOwnImport([OWN, OTHER], OWN), [OWN, OTHER])
check(
  'replaces a stale path in place',
  withOwnImport([OTHER, 'file:///old/place/composer-zoom.js', { url: 'https://x/y.css' }], OWN),
  [OTHER, OWN, { url: 'https://x/y.css' }],
)
check(
  'drops extra stale copies of its own entry',
  withOwnImport(['file:///a/composer-zoom.js', OTHER, 'file:///b/composer-zoom.js'], OWN),
  [OWN, OTHER],
)
check('leaves a look-alike name alone', withOwnImport(['file:///a/not-composer-zoom.js'], OWN), [
  'file:///a/not-composer-zoom.js',
  OWN,
])

// Simulate several Cursor starts with another extension that registers the
// same way. Each activation only writes when its result differs from what it
// read, which is what registerImport does.
const otherIsOwn = (entry) => typeof entry === 'string' && entry.endsWith('/smart-rtl.js')
const otherWithOwn = (current, own) => {
  const index = current.findIndex(otherIsOwn)
  if (index === -1) return [...current, own]
  return current.flatMap((entry, i) => (i === index ? [own] : otherIsOwn(entry) ? [] : [entry]))
}
const simulateStarts = (starts, initial) => {
  let setting = initial
  let writes = 0
  for (let start = 0; start < starts; start++) {
    for (const register of [(list) => withOwnImport(list, OWN), (list) => otherWithOwn(list, OTHER)]) {
      const next = register(setting)
      if (JSON.stringify(next) !== JSON.stringify(setting)) {
        setting = next
        writes++
      }
    }
  }
  return { setting, writes }
}
check('settles from empty after one write each', simulateStarts(5, []).writes, 2)
check('no writes once both are registered', simulateStarts(5, [OTHER, OWN]).writes, 0)
check('no writes in the reverse order either', simulateStarts(5, [OWN, OTHER]).writes, 0)
check('a stale path costs at most one write', simulateStarts(5, ['file:///old/composer-zoom.js', OTHER]).writes, 1)

group('Agents window (molten)')
{
  const env = createEnv({ hasParts: false, molten: true })
  check('scales text variables instead of zooming', env.css().includes('zoom:'), false)
  check('scales the transcript size', env.css().includes('--cursor-font-size-transcript: 25.5px !important;'), true)
  check('scales line heights with it', env.css().includes('--cursor-line-height-transcript: 40.8px !important;'), true)
  check('skips variables Cursor does not define', env.css().includes('--cursor-font-size-xl'), false)
  env.press('Equal')
  check('a keypress rescales them', env.css().includes('--cursor-font-size-transcript: 27px !important;'), true)
}
{
  const env = createEnv({ hasParts: false, molten: true })
  check('zooms the plan tab', env.css().includes('[data-component="plan-tab-body"]'), true)
  check('zooms the voice transcript', env.css().includes('[data-component="voice-call-transcript-panel"]'), true)
  check('no editor rule without an editor', env.css().includes('.ProseMirror'), false)
}
{
  const sheet = { cssRules: [{ style: Object.assign(['--rte-font-size-base', '--rte-line-height-base', '--rte-font-size-code', '--rte-page-fill'], {}) }] }
  const env = createEnv({
    hasParts: false,
    molten: true,
    extra: ['[data-component="plan-tab-body"] .ProseMirror'],
    styleSheets: [sheet],
  })
  const css = env.css()
  check('scales the plan editor text', css.includes('[data-component="plan-tab-body"] .ProseMirror { --rte-font-size-base: 23.8px !important; --rte-line-height-base: 34px !important; }'), true)
  check('leaves relative editor sizes alone', css.includes('--rte-font-size-code'), false)
  check('only the surface holding the editor', css.includes('.ui-prompt-input .ProseMirror'), false)
}
{
  const env = createEnv({ hasParts: false })
  check('the classic workbench still uses zoom', env.zoom(), '1.7')
}

{
  const css = createEnv({ hasParts: false, molten: true }).css()
  const pageRule = css.split('\n').find((rule) => rule.includes('--cursor-height-md')) ?? ''
  check('task rows grow with their text', pageRule.includes('--cursor-height-md: 40.8px !important;'), true)
  check('pull request log lines too', pageRule.includes('--origin-review-code-line-height: 34px !important;'), true)
  check('covers both pages', ['[data-component="pr-tab-content"]:not', '[data-component="project-page"]:not'].every((page) => pageRule.includes(page)), true)
  check('leaves the chat controls alone', pageRule.startsWith('[data-component="pr-tab-content"]'), true)
  check('reaches code line heights set inside', css.includes('[data-component="project-page"] * { --user-code-line-height: 34px !important; }'), true)
}
{
  const css = createEnv({ hasParts: false, molten: true, config: { selector: '.mine' } }).css()
  check('a custom selector adds no pages', css.includes('--cursor-height-md'), false)
}

group('Agents window page patch')
const { withPatch, withoutPatch, isPatched } = require('../out/moltenHtml')
const MOLTEN_PAGE = '<!doctype html>\n<html>\n  <head>\n    <title>Cursor</title>\n  </head>\n  <body></body>\n</html>\n'
const PATCHED = withPatch(MOLTEN_PAGE)
check('marks the page as patched', isPatched(PATCHED), true)
check('loads the script before </head>', /<script type="module" src="\.\/composer-zoom\.js"><\/script>[\s\S]*<\/head>/.test(PATCHED), true)
check('patching twice changes nothing', withPatch(PATCHED), PATCHED)
check('unpatching restores the page exactly', withoutPatch(PATCHED), MOLTEN_PAGE)
const WITH_SMART_RTL = MOLTEN_PAGE.replace('</head>', '<!-- Smart RTL Start --><script type="module" src="./smart-rtl.js"></script><!-- Smart RTL End -->\n  </head>')
check("leaves Smart RTL's patch alone", withoutPatch(withPatch(WITH_SMART_RTL)), WITH_SMART_RTL)
check('a page with no </head> is left alone', withPatch('<div></div>'), '<div></div>')

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
