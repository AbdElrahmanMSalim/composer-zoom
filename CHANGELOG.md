# Changelog

## 0.2.3

- Pull requests and project pages (Tasks and the rest) in the Agents window now follow the chat's zoom. The default `composerZoom.selector` adds `[data-component="pr-tab-content"]` and `[data-component="project-page"]`; if you changed the setting yourself, add those two to it. Their rows and buttons grow with the text, since Cursor gives them fixed heights. Code in a pull request's Changes tab keeps the size set by Cursor's own code font setting
- Large headings now zoom along with the rest of the text
- A plan opened while the prompt input was already on screen could keep its fixed-pixel text sizes. Each surface is now watched separately

## 0.2.2

- The Agents window's plan tab and voice call transcript now follow the chat's zoom. The default `composerZoom.selector` adds `[data-component="plan-tab-body"]` and `[data-component="voice-call-transcript-panel"]`; if you changed the setting yourself, add those two to it
- The plan is drawn by Cursor's rich-text editor, which sets some of its text sizes in fixed pixels rather than through the shared text-size variables. Those sizes are now scaled too, read from each zoomed surface's own editor, and applied again when a plan tab opens after the window has loaded

## 0.2.1

- Fixed menus in Cursor's Agents window, such as the model picker, opening far from their button and closing as soon as the mouse was released. That window positions menus by comparing an element's on-screen size with its CSS size, which CSS `zoom` throws off. The Agents window is now enlarged through Cursor's own text-size variables instead: text and line spacing grow, icons and padding keep their size, and menus stay where they belong. The IDE window still uses `zoom`

## 0.2.0

- Works in Cursor 3.32's Agents window. That window is drawn by a separate renderer, "molten", whose page Custom UI Style does not patch, so the shortcut did nothing there. Composer Zoom now copies its script next to molten's `index.html` and adds one marked `<script>` tag to it. A Cursor update replaces the page; Composer Zoom puts the tag back the next time it starts and asks for a restart
- The default `composerZoom.selector` adds the Agents window's replies (`.mg-transcript-scroller`) and prompt input (`.ui-prompt-input`). If you changed the setting yourself, add those two names to it
- **Composer Zoom: Remove Injected Script** and uninstalling both take the tag and the script back out of the Agents window

## 0.1.4

- Composer Zoom now keeps its entry in Custom UI Style's `custom-ui-style.external.imports` wherever it already is, instead of moving it to the end on every start. Another extension that registers the same way would move its own entry back, so the two rewrote the setting on each launch and Custom UI Style kept asking to apply the change. The setting is now written only when our entry is missing or points at an old location, and a stale path is replaced in place

## 0.1.3

- The Agents window now zooms the replies as well as the prompt input. That window is rendered from Cursor's `workbench.glass.main.js` bundle, which mounts the conversation and the input as siblings, so naming the input alone left every reply at its original size. The default selector now also names `.composer-react-transcript-root`, the conversation root
- An element that sits inside another match is now left out of the generated rule instead of being scaled by both. The conversation root the Agents window needs named also exists inside the IDE chat pane, where the two zoom levels would otherwise multiply

## 0.1.2

- The Agents window prompt input now zooms along with the replies. Cursor 3 renders that window from a separate bundle that mounts the input outside the conversation body, so the previous single-element selector reached the replies only. The default now also names `.agent-prompt-input-root`, which exists in that layout alone, so nothing is zoomed twice
- A shortcut pressed where the selector matches nothing is now ignored instead of moving the stored zoom level. Cursor's Agents window renders a composer the default selector cannot reach on its new-chat screen, so presses there looked like no-ops and then landed all at once on the next conversation opened

## 0.1.1

- Fixed the generated script never running. Its settings block was not terminated with a semicolon, so the runtime's leading `(` continued the statement and called the settings object, throwing before any shortcut was registered
- The runtime now opens and closes with a semicolon, so a neighbouring Custom UI Style import cannot break it the same way

## 0.1.0

Initial release.

- Grow, shrink and reset the Cursor composer with a keyboard shortcut, applied instantly with no reload
- Independent zoom levels for the IDE window and the Agents window, with an option to share one level
- Configurable step, bounds, default level, modifiers, key codes and target selector
- Platform-aware default modifiers: Cmd+Alt on macOS, Ctrl+Alt elsewhere
- Delegates workbench injection to Custom UI Style rather than patching Cursor directly
