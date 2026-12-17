# Hot Module Replacement

## Teact refresh

`npm run dev:hmr` enables `plugins/teactRefresh.ts` with `APP_HMR=1`.
It updates supported modules in development. Compatible
hook signatures preserve state. Changed signatures or `// @refresh reset`
remount affected components. Unaccepted updates may reload the page.

Supported cases include

- Components in `src/components/*.tsx` and subdirectories, including `memo`,
  `withGlobal` and component re-exports.
- Custom hooks in `use*.ts` and `use*.tsx` modules.
- Supported function-only TypeScript modules and their module state.
- Action registrations and lazy bundle exports.
- Other TypeScript files

On a compatible refresh, `useState` values and `useRef` objects survive.
`useMemo` and `useCallback` are recomputed, and effects rerun with cleanup.
Supported function modules also retain module-level state and caches.
Remounting resets component-local state.

Use `[Teact HMR]` console diagnostics to inspect updates and remounts.

## Web workers

HMR inside workers is not supported yet. A `workerHmr` workaround can recreate
workers when their code changes. Each replacement starts with fresh state.
Pending requests and transferred resources require recovery after a restart.
