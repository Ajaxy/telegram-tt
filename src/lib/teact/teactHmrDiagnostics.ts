export function logHotUpdate(message: string, details?: unknown) {
  if (!import.meta.hot) return;

  // eslint-disable-next-line no-console
  console.info(`[Teact HMR] ${message}`, details ?? '');
}

if (import.meta.hot) {
  import.meta.hot.on('teact:syntax-error', ({ message }: { message: string }) => {
    // eslint-disable-next-line no-console
    console.error(`[Teact HMR] ${message}`);
  });
  import.meta.hot.on('vite:beforeUpdate', ({ updates }) => {
    logHotUpdate('Update', updates.map(({ path, acceptedPath }) => ({ path, acceptedPath })));
  });
  import.meta.hot.on('vite:afterUpdate', () => logHotUpdate('Update applied'));
  import.meta.hot.on('vite:beforeFullReload', (payload) => logHotUpdate('Full reload', payload));
  import.meta.hot.on('vite:invalidate', (payload) => logHotUpdate('Invalidate', payload));
  import.meta.hot.on('vite:error', ({ err }) => logHotUpdate('Vite error', {
    message: err.message, file: err.id, plugin: err.plugin,
  }));
}
