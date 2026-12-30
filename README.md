# Composer Zoom

[Open VSX](https://open-vsx.org/extension/AbdelrahmanMSalim/composer-zoom) · [GitHub](https://github.com/AbdElrahmanMSalim/composer-zoom) · [Changelog](https://github.com/AbdElrahmanMSalim/composer-zoom/blob/main/CHANGELOG.md) · [Report a problem](https://github.com/AbdElrahmanMSalim/composer-zoom/issues)

Resize Cursor's chat with a keyboard shortcut. Replies, code blocks and the prompt input scale together, and the change is instant, with no reload. The IDE window and the Agents window each remember their own zoom level.

![Growing, shrinking and resetting the chat pane with the keyboard](https://raw.githubusercontent.com/AbdElrahmanMSalim/composer-zoom/main/media/demo.gif)

In Cursor 3's Agents window, the replies and the prompt input scale together. The plan tab, voice call transcript, pull requests and project pages (such as Tasks) follow the same zoom:

![The Agents window replies and prompt input at several zoom levels](https://raw.githubusercontent.com/AbdElrahmanMSalim/composer-zoom/main/media/demo-agents.gif)

## Shortcuts

| Shortcut (macOS) | Shortcut (Windows / Linux) | Action |
| --- | --- | --- |
| <kbd>⌘</kbd>+<kbd>⌥</kbd>+<kbd>=</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>=</kbd> | Grow the chat pane |
| <kbd>⌘</kbd>+<kbd>⌥</kbd>+<kbd>-</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>-</kbd> | Shrink the chat pane |
| <kbd>⌘</kbd>+<kbd>⌥</kbd>+<kbd>0</kbd> | <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>0</kbd> | Reset to the default zoom |

On macOS that's Command and Option. Shift is ignored, so reaching for <kbd>+</kbd> with Shift held works the same as the unshifted key.

## Install

1. In Cursor, open the Extensions pane (<kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>X</kbd> on macOS, <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>X</kbd> on Windows and Linux), search for **Composer Zoom** and click **Install**. Or run this in a terminal:

   ```bash
   cursor --install-extension AbdelrahmanMSalim.composer-zoom
   ```

2. Accept the prompt to reload.
3. For the Agents window, quit Cursor completely and open it again.

[Custom UI Style](https://open-vsx.org/extension/subframe7536/custom-ui-style), which Composer Zoom depends on, is installed with it.

### From a .vsix file

Download the file from [Open VSX](https://open-vsx.org/extension/AbdelrahmanMSalim/composer-zoom) and install Custom UI Style first. Then run **Extensions: Install from VSIX...** from the Command Palette and choose the file.

### After a Cursor update

An update replaces Cursor's files and removes the script. Open an editor window (not only the Agents window), accept the prompt to apply it again, then quit and reopen Cursor. If no prompt appears, run **Composer Zoom: Apply Settings and Reload**.

### Uninstall

Run **Composer Zoom: Remove Injected Script** from the Command Palette, accept the reload, then uninstall the extension and restart Cursor.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `composerZoom.defaultZoom` | `1.7` | Level used before anything is set, and the target of the reset shortcut |
| `composerZoom.step` | `0.1` | How much each keypress changes the zoom |
| `composerZoom.minZoom` | `1` | Lower bound, so the composer can't shrink out of sight |
| `composerZoom.maxZoom` | `3` | Upper bound, so the composer can't overflow the window |
| `composerZoom.separatePerWindow` | `true` | Keep separate levels for the IDE and Agents windows; turn off to share one |
| `composerZoom.selector` | `.composer-bar[data-composer-status], .composer-react-transcript-root, .agent-prompt-input-root, .mg-transcript-scroller, .ui-prompt-input, [data-component="plan-tab-body"], [data-component="voice-call-transcript-panel"], [data-component="pr-tab-content"], [data-component="project-page"]` | Elements to zoom; change only if a Cursor update renames one |
| `composerZoom.modifiers` | `[]` | Required modifiers. Empty means the platform default |
| `composerZoom.growKey` | `Equal` | [`KeyboardEvent.code`](https://developer.mozilla.org/docs/Web/API/UI_Events/Keyboard_event_code_values) that grows |
| `composerZoom.shrinkKey` | `Minus` | `KeyboardEvent.code` that shrinks |
| `composerZoom.resetKey` | `Digit0` | `KeyboardEvent.code` that resets |

Changing any setting regenerates the injected script, so you'll be prompted to reload once for it to take effect.

Keys are matched on `KeyboardEvent.code` rather than the character produced, because macOS turns <kbd>⌥</kbd>+<kbd>=</kbd> into `≠` and <kbd>⌥</kbd>+<kbd>-</kbd> into `–`.

The `modifiers` values are DOM names: `meta` is Command (⌘) on macOS, and `alt` is the Option (⌥) key.

## Commands

- **Composer Zoom: Apply Settings and Reload** — regenerate and re-register the script, then reload. Use this if the shortcuts stop responding, such as after a Cursor update.
- **Composer Zoom: Remove Injected Script** — deregister the script so Cursor is left untouched.

## How it gets into Cursor

Cursor has no API for styling its own interface, so the resizing is done by a small script loaded into Cursor's page:

- **IDE window**: [Custom UI Style](https://open-vsx.org/extension/subframe7536/custom-ui-style) patches Cursor's workbench files to load it. It also keeps the checksums in `product.json` consistent and backs up the originals.
- **Agents window** (Cursor 3.32 and later): this window loads a different page, which Custom UI Style doesn't touch. Composer Zoom copies its script next to `molten/dist/renderer/index.html` in Cursor's install folder and adds one marked `<script>` tag.

The IDE window is enlarged with CSS `zoom`. The Agents window is enlarged through Cursor's own text-size variables instead, because `zoom` throws off where that window opens its menus. Text and line spacing grow there, while most icons and padding keep their size.

An element nested inside another match of `composerZoom.selector` is left out, so nothing is zoomed twice. That holds for selectors you add yourself too.

### How the two windows are told apart

Before Cursor 3.32, the IDE window and the Agents window both loaded the same `workbench.html`, so the same script ran in both. There, they're distinguished by workbench structure: the IDE window renders an editor area, activity bar, sidebar and panel, while the Agents window renders none of them. Matching on any one of the four means hiding your panel or activity bar can't confuse it.

Because the workbench boots asynchronously, an IDE window has no parts yet at load and momentarily looks like the Agents window. The script re-resolves as the UI fills in and again on every keypress, by which point the answer is unambiguous.

## Troubleshooting

**The shortcuts do nothing after installing.** Accept the reload prompt, then quit Cursor completely and open it again. If that doesn't help, run **Composer Zoom: Apply Settings and Reload** in an IDE window and restart once more.

**The shortcuts do nothing while a browser preview is focused.** Keys pressed inside an embedded page never reach Cursor's window. Click back into the editor or chat first.

**Part of the chat stopped zooming after a Cursor update.** Cursor may have renamed that element. You can add its new name to `composerZoom.selector` without waiting for an extension update, and please [report it](https://github.com/AbdElrahmanMSalim/composer-zoom/issues).

**Code in a pull request's Changes tab doesn't zoom.** It keeps the size set by Cursor's own code font setting.

**Cursor says its installation "appears to be corrupt".** This can appear right after an update, because Custom UI Style changes Cursor's files after Cursor has read their checksums. Quit Cursor and open it again to clear it. Any extension that patches Cursor this way can cause it.

## Development

```bash
npm install
npm run build         # compile the extension host
npm run test:runtime  # exercise the injected script under a stubbed DOM
npm run package       # produce a .vsix
```

The code is in two halves that cannot see each other. `src/` is the extension host: it runs in Node, reads your settings, generates the script into global storage, and registers it with Custom UI Style. `runtime/composerZoom.js` is the injected half: it runs in Cursor's UI process with DOM access, and receives settings through a generated `window.__composerZoomConfig` prelude.

`test/runtime.test.js` exercises the runtime under a stubbed DOM, covering the window detection, the boot race, step math and clamping, modifier matching, and cross-window sync.

## See also

[Smart RTL Chat](https://github.com/AbdElrahmanMSalim/smart-rtl) ([Open VSX](https://open-vsx.org/extension/AbdelrahmanMSalim/smart-rtl)) lays out Arabic, Persian and Hebrew right-to-left in Cursor's chat and leaves English on the left. The two work together.

## License

[MIT](https://github.com/AbdElrahmanMSalim/composer-zoom/blob/main/LICENSE)
