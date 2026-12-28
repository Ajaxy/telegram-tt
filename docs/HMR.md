# Hot Module Replacement

## Teact refresh

`npm run dev` enables `plugins/teactRefresh.ts` by default. Set `APP_HMR=0` to
disable it. `npm run dev:hmr` explicitly enables it with `APP_HMR=1`.
It updates supported modules in development. Compatible
hook signatures preserve state. Changed signatures or `// @refresh reset`
remount affected components. Unaccepted updates may reload the page.

Supported cases include

- Components in `src/components/*.tsx` and subdirectories, including `memo`,
  `withGlobal` and component re-exports.
- Custom hooks in `use*.ts` and `use*.tsx` modules.
- Named hook functions exported alongside components.
- Supported function-only TypeScript modules and their module state.
- Action registrations and lazy bundle exports.
- Function-only TypeScript modules that the plugin can transform.

Changes to hooks declared inside a component also affect its hook signature.
Other exports in a component module must retain their values for the module
to accept an update. Vite propagates updates when these values change.

On a compatible refresh, `useState` values and `useRef` objects survive.
`useMemo` and `useCallback` are recomputed, and effects rerun with cleanup.
Hook modules reset `prevDepsRef` on refresh, so effects that expose previous
dependencies receive an empty previous list. The reset is injected by the plugin.
Supported function modules also retain module-level state and caches.
Remounting resets component-local state.

Changes inside component bodies update the accepting component directly when
module-level dependencies are unchanged. This avoids refreshing timestamps across
cyclic imports. Hook signature changes still remount the affected components.
Other edits use Vite's normal HMR propagation.

Use `[Teact HMR]` console diagnostics to inspect updates and remounts.

## Web workers

The Teact refresh plugin runs in Vite's client environment. It does not refresh
components or hooks inside a Vite Module Runner or a web worker.
