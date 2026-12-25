# Project instructions

Telegram web app using TypeScript and Teact, a custom React-like UI library. Code, comments, docs, commit messages, and PR titles follow @CODESTYLE.md. The rules below cover the workflow and project-specific subsystems.

## Scope and workflow

- Keep changes directly related to the request. Search for existing types, functions, components, and hooks before adding them.
- Use existing dependencies only. If the task requires a new library, stop and explain why.
- Make routine implementation decisions from the code and task context. Ask when ambiguity materially changes the work; continue independent, authorized work meanwhile.
- Only write tests when directly prompted to do so.
- Review the change for the smallest coherent design that satisfies the requirements. Fix substantive findings and repeat until none remain; avoid speculative abstractions, unused exports, and unrelated cleanup.
- Before finishing a change, reread every comment you added and delete each one that fails the comment rules in @CODESTYLE.md.
- Keep responses concise: summarize the result, verification, and any unresolved issue. If deeper debugging needs user involvement, provide concrete steps. Remove temporary debug code when resolved.
- Before adding complexity for a speculative or vanishingly unlikely race or security edge case, explain the concrete failure mode, likelihood, and complexity cost to the user and get their buy-in. Do not silently expand scope for theoretical robustness.

## Friction log

- Record concrete inefficiencies in code patterns, contributor practices, or tooling in [FRICTION_LOG.md](FRICTION_LOG.md) when resolving them exceeds the current task's scope. Keep the current task focused. Do not report issues with agent-specific setup like sandbox or skills.
- Read existing entries first and extend a matching entry instead of adding a duplicate.
- Use a descriptive heading and one or two paragraphs explaining the current behavior, its impact, and representative code paths or reproduction details. Distinguish verified observations from reported symptoms and suspected causes. Resolution preferences or suggestions are optional; estimates and proposed fixes are not required.
- Keep a flat list of open problems. Contributors with available time can pick an entry, recheck the relevant code, and work on it. Remove resolved entries in the same change, or update an entry to describe what remains.

## Verification

- After TypeScript changes, run `npm run check:ts`; after SCSS changes, run `npm run check:css`. After changing tests (`tests/`, `*.test.ts(x)`) or scripts listed in `tsconfig.test.json`, also run `npm run check:tests`.
- For import-order errors, try `npx eslint --fix <filename>`. If it fails, make one manual attempt, then report the remaining error. Suggest that command for unresolved auto-fixable ESLint errors.
- Keep additional verification proportional to the change. Once relevant checks pass, repeat or broaden them only for new changes, failures, or unresolved concerns.
- For browser verification, reuse `localhost:1234` if running; otherwise run `npm run dev`. If a sandboxed check fails, confirm through the browser or an approved check outside the sandbox before starting another server.
- Do not modify account state (send messages, change settings, etc.) unless directly prompted.

## Rendering and animation

Teact and Fasterdom separate DOM measurement from mutation. The frame order is effects, requested measures, JSX rendering, layout effects, requested mutations, then forced reflow measures/mutations.

| Context | Measure DOM | Mutate DOM |
| --- | --- | --- |
| `useLayoutEffect` | No | Yes |
| `useLayout` (deprecated) | Yes | No |
| Event handlers | Yes | Schedule with `requestMutation` |
| `requestMeasure` | Yes | No |
| `requestMutation` | No | Yes |

- For a measurement-dependent write, read inside `requestMeasure` and schedule the write with `requestMutation`. Use `requestForcedReflow` only as a last resort for synchronous measure/mutate work. See `src/lib/fasterdom/fasterdom.ts`.
- Prefer signals for frequent updates that do not need component renders, such as typing, caret position, and animation state. Signal setters notify subscribers without rendering; `useDerivedState` turns signal values into render state. Use `useStateRef` to read current state without adding dependencies.
- Reuse existing signal and scheduling hooks. `useSyncEffect` runs during render; `useLayoutEffectWithPrevDeps` runs in the layout-effect phase. Respect the corresponding DOM phase rules.
- Components rendered through `Portal` can move into Document Picture-in-Picture. Use `useWindow()` in portable components for the current rendering window and its `document`, and rebind window and document listeners when it changes. In plain DOM utilities, derive `ownerDocument` and `ownerDocument.defaultView` from the element for queries, focus/`activeElement`, viewport measurements, and drag/menu listeners, or accept an explicit document. Prefer the element's owner when adoption timing matters. Global `document`/`window` remain appropriate for code intentionally managing the main app, its history, or shared playback.
- Protect animation performance, especially in `Message`, `Chat`, and `Sticker`. Use `beginHeavyAnimation` to pause non-critical updates during heavy animations and `onFullyIdle` for work that can wait until animations and browser activity are idle.

## Nested controls

- A nested control is an element inside a clickable host (a row, list item, pane, card, or embed) that has its own action instead of the host's. Mark it with `data-nested-control`, or with `isNestedControl` on `Button`, `BadgeButton`, `Icon`, and `SafeLink`. When its action is conditional, set the attribute under the same condition, such as `onClick ? true : undefined`. Do not mark an element whose press runs the host's action, and do not detect controls by `role="button"`: `FullNameTitle` renders every chat name with it.
- `RippleEffect` skips presses on nested controls and on any nested `<button>`. Its native `mousedown` listener runs before delegated Teact handlers, so `stopPropagation` in the control cannot stop the host ripple.
- Host hover and pressed fills skip the host while the pointer is over a nested control: `&:hover:where(:not(:has([data-nested-control]:hover)))`, and the same with `:active`. Keep `:has()` inside `:where()` so the selector keeps its specificity. Apply the same condition to styles that follow the host state, such as chips or cut-out outlines colored for a hovered row.
- A `<label>` without `for` passes `:hover` to the first labelable element inside it, so keep the input before nested buttons in a label host.

## Design variable documentation

- Update [DESIGN.md](DESIGN.md) in the same change whenever CSS custom properties are added, removed, renamed, or changed, including runtime assignments and component overrides. Only document global and message list specific theming properties.
- Keep each variable's purpose, light/dark defaults, aliases, derived relationships, inheritance, and scope/overrides accurate. Distinguish live `var(...)` references from copied or computed values.
- Remove obsolete entries and update affected links and related descriptions when variables are removed or renamed.

## Settings search

- Settings are searchable only through `src/components/left/settings/search/registry.ts`. When adding, removing, renaming, or moving a settings screen or row, update the registry in the same change.
- A registry entry is located on its screen by the visible text of its `titleKey`, so use the lang key the screen renders. For a row whose text depends on state, add `data-settings-anchor="<titleKey>"` to its element.
- `tg://settings/<path>` links are mapped in `src/util/settingsLinks.ts`. Add a path only when native clients support it and it targets an existing screen or registry entry.

## Keyboard shortcuts

- Declare every shortcut once in `KEYBOARD_SHORTCUTS` (`src/util/keyboardShortcuts/registry.ts`) and add its id to `KeyboardShortcutId`. The settings screen, conflict checks, button hints, settings search, and handlers read it; entry order is the row order within its `section`.
- Set `scope` to where the shortcut works, since conflicts are checked only between overlapping scopes, and `titleKey` to the action name. Add `isEditable: true` only when users may rebind the shortcut.
- Write defaults as modifiers and a key joined with `+` (`Mod+Shift+F`): `Mod` is ⌘ on macOS and Ctrl elsewhere, named keys follow `KeyboardEvent.key` plus `Space`, and digits and punctuation use the unshifted key. Narrow a default with `platform`, `environment`, `condition`, or `sendKeyCombo`, and keep literal `Meta` behind `platform: 'mac'`. Use `displayKeys` to show a key range as one row.
- Defaults must not conflict in any environment: with no custom shortcuts, the screen shows no "Also used by" warnings.
- Handle app shortcuts with `useKeyboardShortcuts` and a memoized `{ [id]: handler }` map. The hook calls `preventDefault` unless the handler returns `false`, so a handler that decides not to act returns `false` and the browser keeps its default. In `input`, `textarea`, and `select` the hook runs only Ctrl/⌘ combos other than text editing and caret movement ones; the contenteditable composer is not filtered. Handle composer formatting through `EDITOR_COMMANDS` in `richEditorKeyboardShortcuts.ts`; it also consumes the registry defaults, so make a Tiptap extension's `addKeyboardShortcuts` return `{}` only when its built-in combos differ from them. Headings, undo, and redo stay on Tiptap keymaps. Other listeners match with `getIsKeyboardShortcut(e, id)` so that combos with extra modifiers reach their own handlers; only keys that users cannot rebind (Enter, Tab, Escape, Backspace, Delete) may be matched by `e.key`. A composer handler that consumes a shortcut calls `markKeyboardShortcutHandled(e)`.
- Add current combos to button hints with `useKeyboardShortcutHint(label, id)`.
- `SharedSettings.keyboardShortcuts` stores only overrides, so changed defaults need no migration; renaming or removing an id needs a `migrateCache` step.

## Telegram API

- GramJS runs in a web worker; UI and global state use plain `Api*` objects from `src/api/types`.
- Read the TL schema in `src/lib/gramjs/tl/static/api.tl`; do not edit it without receiving updated schema beforehand. Add needed method names to `src/lib/gramjs/tl/static/api.json` and run `npm run gramjs:tl` to regenerate `src/lib/gramjs/tl/api.d.ts` and schema modules.
- Implement methods under `src/api/gramjs/methods/` using destructured parameter objects and `invokeRequest(new GramJs.namespace.MethodName(...))`. Name TL `get*` fetchers `fetch*`.
- Convert results using `apiBuilders` (`buildApi*`) and inputs using `gramjsBuilders` (`buildInput*`). Return `undefined` when `invokeRequest` returns `undefined`.
- Global actions call methods through `callApi` and check for `undefined` before updating state. Pass full `ApiPeer`, `ApiChat`, or `ApiUser` objects across this boundary; do not add separate `id`/`accessHash` method parameters. Extract fields for `buildInput*` inside the GramJS method.
- Server updates enter through `src/api/gramjs/updates/mtpUpdateHandler.ts` and merge through `src/global/actions/apiUpdaters/`; update types live in `src/api/types/updates.ts`.

## Widget sandbox

- `src/lib/widget-sandbox/` vendors upstream `widget-sandbox` with local changes. Record each local change in its `NOTICE.md`, and keep its third-party license table in sync with what the bundles ship.
- Its source follows upstream conventions and has its own TypeScript project: regenerate `types/` with `node node_modules/typescript/bin/tsc -p src/lib/widget-sandbox/tsconfig.json`; never edit `types/` by hand.
- To update, follow the steps under "Updating" in its `NOTICE.md`. The widget worker's CSP is set by the service worker (`src/serviceWorker/service.worker.ts`, see its `DEPLOYMENT.md`); keep it in line with what the worker loads.
