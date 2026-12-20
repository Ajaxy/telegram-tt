# React Refresh scenario coverage

The [upstream React Refresh tests](https://github.com/react/react/tree/main/packages/react-refresh/src/__tests__) contain 137 distinct test declarations across four files. The tables track each declaration against `src/lib/teact/teactRefresh.test.ts`. Parameterized React syntax variants are grouped by behavior. Run `npm run test:refresh` to execute the Teact tests, including the Vite integration suite in `src/lib/teact/teactRefreshVite.test.ts`. The browser test requires Chrome or Chromium and can use `CHROME_BIN` to locate the executable. It is skipped when no executable is found.

Equivalent means the corresponding behavior is exercised on Teact. Partial covers a related behavior with an important semantic difference. Fallback verifies that the plugin declines unsupported syntax so Vite can propagate the edit. Unavailable denotes a React-specific runtime API with no corresponding Teact API.

| Status | Upstream declarations |
| --- | ---: |
| Equivalent | 97 |
| Partial | 8 |
| Fallback | 14 |
| Unavailable | 18 |

## ReactFresh-test.js

| Upstream scenario | Status | Teact verification |
| --- | --- | --- |
| can preserve state for compatible types | Equivalent | preserves state and DOM for compatible types (plain); stale JSX |
| can preserve state for forwardRef | Equivalent | preserves state and ref through direct forwarding components |
| should not consider two forwardRefs around the same type to be equivalent | Equivalent | keeps distinct forwarding wrappers around the same component independent |
| can update forwardRef render function with its wrapper | Equivalent | preserves state and ref through direct forwarding components |
| can update forwardRef render function in isolation | Equivalent | updates a registered child without rendering its ancestor |
| can preserve state for simple memo | Equivalent | preserves state and DOM for compatible types (memo) |
| can preserve state for memo with custom comparison | Fallback | falls back for custom memo comparator; Teact memo uses shallow props |
| can remount when change function to memo | Equivalent | remounts between wrapper types, starting with plain |
| can remount when change memo to forwardRef | Equivalent | remounts between wrapper types, starting with memo |
| can remount when change function to forwardRef | Equivalent | remounts between wrapper types, starting with plain |
| can remount when change memo inner type from function to forwardRef | Equivalent | remounts when the inner memo type changes to a forwarding component |
| can mount an element created before its type changed kinds | Equivalent | mounts a pre-edit component using the newest implementation; stale JSX |
| can remount when adding or removing a memo comparison function | Fallback | falls back for custom memo comparator |
| can update a memo comparison function in place | Fallback | falls back for custom memo comparator |
| mounts a pre-edit memo element with the latest comparison function | Fallback | falls back for custom memo comparator |
| can remount lazy(memo()) when adding a comparison function | Fallback | falls back for custom memo comparator; lazy bundle refresh separately tested |
| can remount lazy(memo()) when adding a comparison function without re-creating the lazy | Fallback | falls back for custom memo comparator; lazy bundle refresh separately tested |
| can remount an unregistered memo wrapper without losing the wrapper | Equivalent | can update a memo component behind an unregistered wrapper without losing memoization |
| resets state when switching between different component types | Equivalent | remounts between wrapper types |
| can update simple memo function in isolation | Equivalent | updates an independently registered memo inner component (remount=false) |
| can preserve state for memo(forwardRef) | Equivalent | preserves state and ref through memo forwarding components |
| can preserve state for lazy after resolution | Equivalent | updates a lazy bundle before and after it resolves |
| can patch lazy before resolution | Equivalent | updates a lazy bundle before and after it resolves |
| can patch lazy(forwardRef) before resolution | Equivalent | updates a lazy bundle before and after it resolves (forward) |
| can patch lazy(memo) before resolution | Equivalent | updates a lazy bundle before and after it resolves (memo) |
| can patch lazy(memo(forwardRef)) before resolution | Equivalent | updates a lazy bundle before and after it resolves (memo forward) |
| only patches the fallback tree while suspended | Equivalent | updates a lazy bundle before and after it resolves (loading component) |
| does not re-render ancestor components unnecessarily during a hot update | Equivalent | updates a registered child without rendering its ancestor |
| batches re-renders during a hot update | Equivalent | batches nested instances of the same family |
| does not leak state between components | Equivalent | keeps sibling state when only one child changes signature; distinct memo wrappers |
| can force remount by changing signature | Equivalent | remounts after added hook/state initializer changes |
| keeps a valid tree when forcing remount | Equivalent | keeps sibling state when only one child changes signature; fragment sibling |
| can remount on signature change within a <root> wrapper | Equivalent | remounts after state initializer changes |
| can remount on signature change within a simple memo wrapper | Equivalent | updates an independently registered memo inner component (remount=true) |
| can remount on signature change within a lazy simple memo wrapper | Equivalent | updates a lazy bundle before and after it resolves (remount) |
| can remount on signature change within forwardRef | Equivalent | remounts between wrapper types; ref forwarding through direct functions |
| can remount on signature change within forwardRef render function | Equivalent | updates a registered child without rendering its ancestor; forwarding wrapper |
| can remount on signature change within nested memo | Equivalent | updates an independently registered memo inner component (nested memo, remount=true) |
| can remount on signature change within a memo wrapper and custom comparison | Fallback | falls back for custom memo comparator |
| can remount on signature change within a class | Fallback | falls back for class component |
| can remount on signature change within a context provider | Equivalent | remounts a child under a context provider with the context intact |
| can remount on signature change within a context consumer | Equivalent | remounts the registered component on signature change inside a context consumer |
| can remount on signature change within a suspense node | Equivalent | updates a lazy bundle before and after it resolves (Teact loading component instead of Suspense) |
| can remount on signature change within a mode node | Unavailable | StrictMode node does not exist in Teact |
| can remount on signature change within a fragment node | Equivalent | preserves a fragment sibling and its DOM when remounting a child |
| can remount on signature change within multiple siblings | Equivalent | preserves a fragment sibling and its DOM; keeps sibling state |
| can remount on signature change within a profiler node | Unavailable | React Profiler node does not exist in Teact |
| double invokes effects after a forced remount in StrictMode | Unavailable | Teact has no StrictMode double-effect lifecycle |
| double invokes an effect added during Fast Refresh remount in StrictMode | Unavailable | Teact has no StrictMode double-effect lifecycle |
| resets hooks with dependencies on hot reload | Equivalent | resets effects and memo values while preserving state and refs; refreshes callbacks |
| does not get into infinite loops during render phase updates | Equivalent | settles render-phase state updates after invalidating memo values |
| can hot reload offscreen components | Equivalent | can hot reload mounted components hidden from view |
| remounts failed error boundaries (componentDidCatch) | Unavailable | class componentDidCatch error boundary does not exist in Teact |
| remounts failed error boundaries (getDerivedStateFromError) | Unavailable | class getDerivedStateFromError boundary does not exist in Teact |
| remounts error boundaries that failed asynchronously after hot update | Partial | does not retry or hang a failed root when another root is updated; Teact uses safeExec, not class boundaries |
| remounts a failed root on mount | Equivalent | recovers from render errors (initial=true) |
| does not retry an intentionally unmounted failed root | Equivalent | does not remount an intentionally unmounted failed root |
| remounts a failed root on update | Equivalent | recovers from render errors (initial=false) |
| regression test: does not get into an infinite loop | Equivalent | does not retry or hang a failed root when another root is updated |
| remounts classes on every edit | Fallback | falls back for class component |
| updates refs when remounting | Equivalent | updates refs when a component remounts |
| remounts on conversion from class to function and back | Fallback | falls back for class component; wrapper type changes tested separately |
| can update multiple roots independently | Equivalent | updates both roots independently without leaking state; failed root isolation |
| can detect likely component types | Equivalent | detects registered component types without mistaking utility functions for them; compiler classification |
| reports updated and remounted families to the caller | Equivalent | reports updated and remounted families through HMR diagnostics |
| can inject the runtime after the renderer executes | Unavailable | Teact refresh is initialized with its renderer and has no React renderer injection interface |
| does not block DevTools when an unsupported legacy renderer is injected | Unavailable | React DevTools renderer registration and legacy React renderer are not Teact APIs |

## ReactFreshBabelPlugin-test.js

| Upstream scenario | Status | Teact verification |
| --- | --- | --- |
| registers top-level function declarations | Equivalent | registers function declaration and local components within a component module |
| registers top-level exported function declarations | Equivalent | registers function declaration, local components, mixed exports |
| registers top-level exported named arrow functions | Partial | registers arrow function; falls back for mutable binding |
| uses original function declaration if it get reassigned | Fallback | falls back for component reassignment |
| only registers pascal case functions | Equivalent | falls back for lowercase utility |
| registers top-level variable declarations with function expressions | Equivalent | registers named function expression |
| registers top-level variable declarations with arrow functions | Partial | registers arrow function; falls back for mutable binding |
| ignores HOC definitions | Equivalent | falls back for HOC definition |
| ignores complex definitions | Equivalent | falls back for conditional export and IIFE |
| ignores unnamed function declarations | Equivalent | registers anonymous default function (Teact intentionally supports this case) |
| registers likely HOCs with inline functions | Equivalent | registers nested memo and withGlobal |
| ignores higher-order functions that are not HOCs | Equivalent | falls back for unknown HOC and IIFE |
| registers identifiers used in JSX at definition site | Partial | registers local components; opaque HOC and require factories fall back |
| registers identifiers used in React.createElement at definition site | Partial | registers local components; explicit createElement used by runtime fixtures |
| registers capitalized identifiers in HOC calls | Equivalent | registers withGlobal; nested memo and named bindings |
| generates signatures for function declarations calling hooks | Equivalent | remounts when a state initializer changes (function declaration) |
| generates signatures for function expressions calling hooks | Equivalent | remounts between wrapper types; registers named function expression and nested memo |
| includes custom hooks into the signatures | Equivalent | remounts when a custom hook changes its internal hook order |
| includes custom hooks into the signatures when commonjs target is used | Equivalent | updates custom hooks from a separate module across consecutive edits (fixtures compile to CommonJS) |
| generates valid signature for exotic ways to call Hooks | Equivalent | does not get confused by hooks defined inline; namespace hook calls |
| does not consider require-like methods to be HOCs | Equivalent | falls back for require-like factory and dynamic import |
| can handle implicit arrow returns | Equivalent | registers anonymous default arrow |
| uses custom identifiers for $RefreshReg$ and $RefreshSig$ | Unavailable | Babel custom registration/signature identifiers are not Vite plugin options |
| respects Babel's envName option | Equivalent | only transforms the client environment (Vite apply=serve) |
| does not get tripped by IIFEs | Equivalent | falls back for IIFE |
| supports typescript namespace syntax | Partial | reloads a component exported in a TypeScript namespace; exported namespace objects and side effects fall back |

## ReactFreshIntegration-test.js

| Upstream scenario | Status | Teact verification |
| --- | --- | --- |
| reloads function declarations | Equivalent | updates nested components in one batch (function) |
| reloads arrow functions | Equivalent | updates nested components in one batch (arrow) |
| reloads a combination of memo and forwardRef | Equivalent | preserves state and ref through memo forwarding components |
| reloads default export with named memo | Equivalent | preserves state and DOM for compatible types (memo); imported memo alias |
| ignores ref for class component in hidden subtree | Unavailable | class components and deferred hidden-ref semantics are React-specific |
| ignores ref for hoistable resource in hidden subtree | Unavailable | React hoistable resources and deferred hidden-ref semantics do not exist in Teact |
| ignores ref for host component in hidden subtree | Unavailable | Teact hidden DOM remains mounted; React deferred hidden-ref semantics are unavailable |
| ignores ref for Activity in hidden subtree | Unavailable | React Activity does not exist in Teact |
| ignores ref for Scope in hidden subtree | Unavailable | React Scope does not exist in Teact |
| ignores ref for functional component in hidden subtree | Unavailable | Teact hidden DOM remains mounted; React deferred hidden-ref semantics are unavailable |
| ignores ref for ref forwarding component in hidden subtree | Unavailable | Teact hidden DOM remains mounted; React deferred hidden-ref semantics are unavailable |
| ignores ref for simple memo component in hidden subtree | Unavailable | Teact hidden DOM remains mounted; React deferred hidden-ref semantics are unavailable |
| ignores ref for memo component in hidden subtree | Unavailable | Teact hidden DOM remains mounted; React deferred hidden-ref semantics are unavailable |
| reloads HOCs if they return functions | Equivalent | reloads a local HOC returning a function; updates withGlobal |
| resets state when renaming a state variable | Equivalent | remounts after state variable rename changes |
| resets state when renaming a state variable in a HOC | Equivalent | resets state after a HOC variable rename (inline) |
| resets state when renaming a state variable in a HOC with indirection | Equivalent | resets state after a HOC variable rename (indirect) |
| resets state when renaming a state variable inside a HOC with direct call | Equivalent | resets state after a HOC variable rename (direct call) |
| does not crash when changing Hook order inside a HOC with direct call | Equivalent | refreshes hooks in a local HOC (direct call) |
| does not crash when changing Hook order inside a memo-ed HOC with direct call | Equivalent | refreshes hooks in a local HOC (memo direct call) |
| does not crash when changing Hook order inside a memo+forwardRef-ed HOC with direct call | Equivalent | refreshes hooks in a local HOC (memo direct call); memo forwarding uses normal ref props |
| does not crash when changing Hook order inside a HOC returning an object | Equivalent | remounts a component returned as a property of a local HOC result |
| resets effects while preserving state | Equivalent | resets effects and memo values while preserving state and refs |
| does not get confused when custom hooks are reordered | Equivalent | remounts a component when custom hook calls are reordered |
| does not get confused when component is called early | Fallback | falls back for early component call |
| does not get confused by Hooks defined inline | Equivalent | does not get confused by hooks defined inline |
| remounts component if custom hook it uses changes order | Equivalent | remounts when a custom hook changes its internal hook order |
| does not lose the inferred arrow names | Equivalent | does not lose inferred arrow names |
| does not lose the inferred function names | Equivalent | does not lose inferred function names (const binding; var falls back) |
| resets state on every edit with @refresh reset annotation | Equivalent | remounts every edit with @refresh reset (line and block) |
| resets state when useState initial state is edited | Equivalent | remounts when a state initializer changes |
| resets state when useReducer initial state is edited | Equivalent | resets state when useReducer initial state is edited |
| remounts when switching export from function to class | Fallback | falls back for class component |
| remounts when switching export from class to function | Fallback | falls back for class component; function declarations registered |
| remounts when wrapping export in a HOC | Equivalent | updates withGlobal and hook signatures; wrapper type changes |
| remounts when wrapping export in memo() | Equivalent | remounts between wrapper types, starting with plain |
| remounts when wrapping export in forwardRef() | Equivalent | remounts between wrapper types (direct forwarding) |
| resets useMemoCache cache slots | Equivalent | invalidates each memo slot during refresh while preserving state (useMemo) |
| remounts component if custom hook it uses changes order on first edit | Equivalent | updates custom hooks from a separate module across consecutive edits |
| remounts component if custom hook it uses changes order on second edit | Equivalent | updates custom hooks from a separate module across consecutive edits |
| recovers if evaluating Hook list throws | Partial | recovers from render errors; Teact static signature evaluation never executes hooks |
| remounts component if custom hook it uses changes order behind an indirection | Equivalent | remounts a child when its hook signature changes behind multiple custom hook calls |
| reloads component exported in typescript namespace | Equivalent | reloads a component exported in a TypeScript namespace |

## ReactFreshMultipleRenderer-test.internal.js

| Upstream scenario | Status | Teact verification |
| --- | --- | --- |
| can update components managed by different renderers independently | Partial | patches an SVG subtree independently of the outer HTML component; Teact uses a single renderer |
