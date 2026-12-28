export function logHotUpdate(message: string, details?: unknown) {
  if (!import.meta.hot) return;

  // eslint-disable-next-line no-console
  console.info(`[Teact HMR] ${message}`, details ?? '');
}

interface SyntaxErrorInfo {
  message: string;
  plugin: string;
  loc: { file: string; line: number; column: number };
  frame: string;
  stack: string;
}

if (import.meta.hot) {
  const errors = new Map<string, SyntaxErrorInfo>();
  let overlayHost: HTMLDivElement | undefined;
  let overlay: (HTMLElement & { close: () => void }) | undefined;
  let displayedFile: string | undefined;

  function showSyntaxError(file?: string) {
    overlay?.close();
    overlay = undefined;
    overlayHost?.remove();
    overlayHost = undefined;
    displayedFile = file;
    const error = file ? errors.get(file) : undefined;
    const Overlay = customElements.get('vite-error-overlay') as
      (new (info: SyntaxErrorInfo) => HTMLElement & { close: () => void }) | undefined;
    if (!error || !Overlay) return;

    overlayHost = document.createElement('div');
    overlay = new Overlay(error);
    overlayHost.attachShadow({ mode: 'open' }).append(overlay);
    document.body.append(overlayHost);
  }

  import.meta.hot.on('teact:syntax-error', ({ file, error }: { file: string; error: SyntaxErrorInfo }) => {
    errors.set(file, error);
    showSyntaxError(file);
  });
  import.meta.hot.on('teact:syntax-clear', ({ file }: { file: string }) => {
    errors.delete(file);
    if (displayedFile === file) showSyntaxError([...errors.keys()].at(-1));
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
