# Widget sandbox provenance and notices

This directory vendors the web runtime from `telegram-air/widget-sandbox`,
branch `bot-profile` on version `0.6.5`, commit `733594cd2fd9ada33ae04ae1867f76f2298e2264`. Its
`shared/reference.ts` (the reference pictures' numbers) is not vendored. The original third-party
inventory is retained in `UPSTREAM_THIRD_PARTY_NOTICES.md`; its native packages,
demo libraries and alternative renderers are not part of this integration.

The engine is Nova, the one the native clients run: `nova_embed` and
`nova_meter` of TelegramMessenger/nova-safe, branch `js-sandbox-rust` with
TelegramMessenger/nova-safe#1 (the host gives Date's current time and
Math.random's seed, which `wasm32-unknown-unknown` has no source of), revision
`2dbb1b67e9bec89ef9e8ee0bef0370562352747b` from the zubiden/nova-safe fork until
that is merged. `nova/` is our binding crate (`nova/src/lib.rs`), built for
`wasm32-unknown-unknown` into `nova/prebuilt/nova.wasm`, whose SHA-256 is in
`nova/prebuilt.sha256`. `nova/build.sh` rebuilds it with the Rust toolchain that
`nova/rust-toolchain.toml` pins (`--check` compares with the committed one) and
writes `nova/LICENSES.txt`, the license texts of every crate compiled in (Nova
is MPL-2.0). The web build needs no Rust.

## Local changes

Paths are relative to this directory; `host/`, `renderer/`, `sandbox/` and `shared/` are under `src/`.

### Build and packaging

- The worker and engine import paths are the client's, and the app's service worker gives the worker its CSP
  (`DEPLOYMENT.md`).
- The Shadow DOM renderer is the only one: the iframe renderer, its srcdoc and its bundle entry are removed. The
  native validator bundle is left out.
- The worker imports the sandbox bundle itself (`virtual:sandbox-bundle`, through `workerPlugin` in `vite.ts`), so
  `init` and `warm` do not carry it and the ~600 KB string stays out of the main thread's code.
- The CSS sanitizer takes css-tree's parser, walker, generator, tokenizer and `List` from their entry points
  (`host/css-tree.ts`), which leaves out the lexer and its syntax data.
- linkedom's node fields under Symbol keys (`this[NEXT]`, `this[VALUE]`, …) are plain properties named after the
  symbol (`__ld_NEXT`; `staticNodeKeys` in `scripts/sandbox-build.ts`). Nova caches a lookup of `o.name` at its site
  but not of a computed `o[key]`: a click of a DOM-heavy widget takes ~10% less. A widget sees them in
  `Object.keys(node)` and `for…in`, next to linkedom's own string-keyed fields (`ownerDocument`, `parentNode`).

### Nova in the worker (`nova/`, `host/nova.ts`, `host/widgetSandbox.worker.ts`)

- Upstream's web worker runs QuickJS; this one runs Nova, as the native clients do. One wasm instance holds one
  engine; `__host` and `__hostBinary` are its host functions, and the worker gives it the clock, Math.random's seed
  and the time zone. The binary channels (`__hostCanvas`, `__hostOps`) are not installed, as upstream's web glue.
- The engine counts its own allocations (`nova_meter`) and ends a script past `memoryLimitBytes`, as on the native
  clients; the sandbox bundle is compiled off that count, as they compile it once per process. The wasm Memory's
  maximum (`WASM_*` in `shared/protocol.ts`) only bounds what compiling the bundle and the allocator's slack add.
- The engine's stack limit is 192 KB of the wasm shadow stack, against the native clients' 4.5 MB: V8's own stack
  holds the wasm frames and fills first, so deep recursion through builtins (`[].map` about 130 deep) is a RangeError
  sooner than there. A trap (V8's stack, a panic, the Memory's maximum) kills the widget.
- Error text has no stack: Nova's thrown errors are `name: message`.
- `nova/build.sh` runs binaryen's `wasm-opt -O3` (pinned) over the opt-level "s" module: scripts ~5% faster, the
  module 11% smaller (6.3 MB), the same bytes on every run, and V8 frames no larger (the same recursion depths at the
  stack limit, and a RangeError rather than a dead engine at twice it).

### No cross-origin isolation (`host/nova.ts`, `host/widgetSandbox.worker.ts`)

- A widget's layout query is a message to the host and its answer a message back (`answer`, numbered by `seq`),
  where upstream blocks the worker on a SharedArrayBuffer.
- The widget's code waits for the answer without knowing, through JavaScript Promise Integration (Baseline 2026:
  Chrome and Edge 137, Firefox 153, Safari 27), which the client requires: the engine's host call import is
  `WebAssembly.Suspending` and the exports that run code are `WebAssembly.promising`.
- The worker's tasks are generators that yield only where a query waits; inputs, timers and wake-ups that arrive
  meanwhile run after the task, in order. The technique follows tweb's `worker` transport, applied to upstream's one
  worker per widget.

### Host (`host/widget-host.ts`)

- The client's gesture, focus and protected-copy bridge. `shouldKeepFocus` keeps the composer focused on a finger's
  tap only: a mouse press on selectable text needs its default to select.
- `WidgetHostOptions.reducedMotion` answers `prefers-reduced-motion`.
- `WidgetHost.suspend()` ends the runtime (the worker is freed and `onDead` is not called) and keeps its last render
  as a still picture, `frozen` with no reason and so no badge: widgets that leave the viewport keep their picture
  without a worker until a new run has loaded.
- `WidgetHost` measures its own time on the worker's `ops`, `anim`, `listen` and `pd` and sends it back (`hostCost`),
  which the worker charges to the main-thread window; upstream's web glue only models the cost of ops.
- `setViewportHeight` applies the profile page's least height to the last reported document height at once; upstream
  waits for the renderer's next size report, which a document that does not follow the viewport never sends.

### Worker and CPU quota (`host/widgetSandbox.worker.ts`, `host/cpu-budget.ts`)

- A task's slice (`cpuLimitMs`) is a wall-clock backstop of 10× the slice (5 s for the default 500 ms), as on
  desktop, whose slice is the JS thread's CPU time; a worker has no CPU clock, and 500 ms of wall clock killed widgets
  on a busy machine. Our own bundle's boot gets `cpuLimitMs`, at least 5 s, apart. The CPU quota counts all of a
  task's wall-clock time: all that passes the quota is a debt, not one quota at most as on desktop. A widget
  whose timer ran 4 s each time kept a core 65% busy against the 30% quota; it now waits ~17 s after each (26%).
- A task runs all its promise jobs and end-of-task ticks, however many, within its slice; upstream stops after 2000
  and leaves the rest until the next task comes.
- The memory limit counts on top of the engine heap the sandbox bundle holds once it is in (~5.4 MB on Nova; 1.9 MB
  on QuickJS, which the 8 MB limit was set for), not from an empty engine, and `stats.memoryBytes` leaves it out.
- A deferred task that is still over the quota is requeued once, not twice.
- Inline scripts each keep their own slice, stop for the task once the quota is spent and continue in a deferred
  `scripts` task. `loaded` (`DOMContentLoaded`, `load`) fires once they have all run, after one deferred `scripts`
  task at the latest, and at once when the quota runs out with the last one; a run that reaches 1000 scripts in a
  task goes on in the next.
- Only the user's input (a press, its release, a click, a double click, a context menu, a move with a button down;
  protocol.ts `isInput`) runs whatever the CPU quota says. Every other event waits for it like a timer, as tweb:
  `load`, `error`, `toggle`, animation and transition events, and a pointer's hover and moves, which the page fires
  for a resting pointer as the widget's content slides under it. What waits keeps its order; a move takes the place
  of the waiting one of its pointer before it, and a press drops them and runs its waiting hovers before itself, so
  its handler sees the hover state they set. At most 256 wait; past that a move or an iteration goes first, then a
  hover, then a start or end. `load`, `error` and `toggle` are not counted: an element's newest takes the place of
  the one that waits, behind what came before it (as HTML queues a coalesced `toggle` anew), and past 4096 elements
  the oldest is dropped (most likely a removed element's). A click takes the mouse events' waiting hovers and moves
  too, which a touch's compatibility mouse events are.

### Validator and CSS (`host/validator.ts`, `host/css-sanitizer.ts`, `host/allowlist.ts`)

- In the shadow scope `matchMedia` answers from the widget's box (`containerMatches`), never the page's viewport,
  and a stylesheet `@media` that cannot become a `@container tw` query is dropped.
- An SVG `<style>` goes to the renderer as an HTML `<style>`, whose sheet the paint limits and the touch-action
  widening watch.
- `cursor` takes keywords only; `aria-live` and the live-region roles are dropped.
- Sanitized CSS cannot merge tokens through an escape. css-tree writes escapes back raw, and a hex escape swallows the
  white space after it, so `ur\6c/**/(…)` came out as `ur\6c (…)`, which a browser reads as `url(…)`. The generator
  terminates a token that ends in an open hex escape, and output that does not tokenize back into the tokens written
  is dropped. A value with an escaped identifier or hash, or an identifier right before a parenthesised block, is
  dropped too; escapes in selectors stay.
- The nesting-depth cap is 128, not 1024. Chrome runs out of stack laying out ~250 nested `inline-table`s or ~290
  `inline-block`s, and a widget lives in the chat page, so the crash takes the page down.
- The nodes the browser clones for SVG `<use>` elements, nested uses included, are capped at 2000 (strict), and a
  reference cycle stops the widget. 69 elements in six levels of ten uses, or a chain of 900 groups each using the
  previous one, hung Chrome past 60 s under the node and depth caps. This count and the depth cap read an adopted
  `<html>`, `<head>` or `<body>` from its creation, as the renderer draws it before `<html>` is placed, and a node
  inserted before an adopted `<head>` or `<body>` goes before it in the renderer too. An `id` that several SVG
  elements hold counts the largest of them: the browser clones the first in its order, which the model's can miss
  (the renderer never moves an adopted `<head>` or `<body>`).
- The data: images a widget shows over its life are counted, each distinct URL once, as tdesktop's renderer counts
  them: past 8 M pixels (32 MB as RGBA) or 4096 images the widget stops (strict). Each image was capped at 1024², but
  1800 distinct ones of ~0.9 KB, drawn a pixel each, made the browser hold ~7 GB of bitmaps. `checkUrl` reports what
  it lets through (`collectImages`), and the stylesheet cache keeps a sheet's images with it. Only what is shown
  counts: a dropped declaration, attribute, style value or animation record charges none, nor a URL a rewrite takes
  out (`font-family: url(…)`).
- The paint count finds a starting CSS animation's keyframes, in Chromium, by asking its element's `getAnimations()`
  for the first two starts of a frame and reading the widget's all at once for the rest (`animationLookup`, as tweb).
  Chromium's element call walks every animation of the document: a thousand starting together held the page 7.6 s,
  two thousand 33 s.
- CSS nested deeper than 32 (`(`, `[`, `{` as css-tree's tokenizer reads them: outside strings, comments, escapes and
  unquoted `url()`, each closed by its own closer; `CSS_MAX_NESTING` in `shared/css-supports.ts`, as tweb) is dropped as out of the profile at every sanitizer entry point, the fast path,
  `@supports` and `CSS.supports`. A 32 KB sheet of nested `@supports` or `@media` parentheses took css-tree ~220 ms
  on the main thread before it overflowed the stack; the scan rejects it in under a millisecond.
- The protocol does not take a native `addPath`, which the shim never sends and which can copy a path into itself.
- `Path2D.addPath` of a path made from SVG data sends that data as `['pc', pid, 'addSvgPath', d]`, at most as long as
  a `pn`'s SVG data, and the renderer adds it before the path's own commands (with `sandbox/canvas.ts` and
  `renderer/core.ts`).

### Renderer (`renderer/core.ts`, `host/shadow-renderer.ts`)

- The browser's animations pause when a stopped widget freezes, and script-made animations are cancelled on
  destroy.
- A canvas keeps at most 4096 `Path2D` objects and 4096 gradients, and a gradient 256 color stops. A widget gets at
  most 60 frames a second whatever the display's refresh rate.
- With `ShadowDomRenderer.emoji` set (the client's emoji images, exported from `index.js`), a text node with emoji
  outside SVG is drawn as a `display: contents` wrapper of its text runs and a `tw-emoji` box per emoji
  (`RendererEnv.emoji`); the widget still sees one text node. Their styles are an important `all: unset` in a layer
  of the renderer's sheet, which beats every widget rule, so no widget rule gives them a box the paint count misses.
  A widget makes at most 2048 emoji parts a second, 1024 at once.
- The page's custom properties, which a shadow root inherits, are unset on the shadow host, which no widget selector
  reaches, so they neither style the widget, nor answer its `getComputedStyle`, nor come back with `inherit`.
- A tap draws no highlight, as on the native clients; a widget may set its own.

### Shim (`sandbox/canvas.ts`, `sandbox/globals.ts`, `sandbox/dom.ts`)

- The `className` fast paths compare the class with linkedom's `classList` cache, not with the attribute alone: after
  a script set the class `Attr`'s `value`, assigning the same class left `classList` on the old one.
- Pending canvas commands are flushed before a `drawImage` whose source canvas was drawn on in the same task, so the
  renderer paints the source first; upstream sends each canvas's commands together.
- `matchMedia(…).matches` only reads, and setting `onchange` watches the list.
- A gradient or pattern drawn with on another canvas than the one that made it is made there too, with its color
  stops so far and every later one; the renderer keeps them per canvas, and the style was ignored there.

## Updating

Normal builds use the root lockfile and `createWidgetSandbox` in `vite.ts`.
The original esbuild sandbox options, generated profile tables and `profile.json`
are retained. To update, compare the upstream revision and these local changes,
copy the web sources/profile from one upstream revision, pin the nova-safe
revision the native clients use in `nova/Cargo.toml` and run `nova/build.sh`,
retain the license notices, and regenerate declarations with
`node node_modules/typescript/bin/tsc -p src/lib/widget-sandbox/tsconfig.json`.
The root lint/TypeScript project excludes upstream source conventions; this
dedicated compiler project checks the vendored source and emits `types/` for
the typed client facades. Do not hand-edit those declarations.

## Third-party licenses

Runtime dependencies are pinned in the root lockfile. Their license texts are
retained under `licenses/`; the Vite build emits these, this notice and
`nova/LICENSES.txt` (the engine's crates) together as `widget-sandbox-notices.txt`.

| Component | Version(s) | License |
| --- | --- | --- |
| css-tree | 3.2.1 | MIT |
| linkedom | 0.18.13 | ISC |
| parse5 | 8.0.0 | MIT |
| boolbase | 2.0.0 | ISC |
| css-select / css-what | 7.0.0 / 8.0.0 | BSD-2-Clause |
| cssom / htmlparser2 | 0.5.0 / 10.1.0 | MIT |
| dom-serializer | 2.0.0, 3.1.1 | MIT |
| domelementtype | 2.3.0, 3.0.0 | BSD-2-Clause |
| domhandler | 5.0.3, 6.0.1 | BSD-2-Clause |
| domutils | 3.2.2, 4.0.2 | BSD-2-Clause |
| entities | 4.5.0, 6.0.1, 7.0.1, 8.1.0 | BSD-2-Clause |
| nth-check | 3.0.1 | BSD-2-Clause |
| source-map-js | 1.2.4 | BSD-3-Clause |
| uhyphen | 0.2.0 | ISC |

Build-only esbuild and CSS type declarations are covered by their installed
package licenses and are not shipped in the browser runtime.
