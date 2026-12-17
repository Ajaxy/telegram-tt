let host: HTMLDivElement | undefined;
let root: ShadowRoot | undefined;
let lastSignature: string | undefined;
let dismissedSignature: string | undefined;
let count = 0;
let revision = 0;
let revisionBeforeUpdate = 0;
let pendingError: unknown;
let isScheduled = false;

export function showDevErrorOverlay(error: unknown) {
  pendingError = error;
  if (isScheduled) return;

  isScheduled = true;
  queueMicrotask(() => {
    isScheduled = false;
    renderError(pendingError);
    pendingError = undefined;
  });
}

function renderError(error: unknown) {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const stack = error instanceof Error ? error.stack || message : message;
  const signature = message;
  revision++;
  if (signature === dismissedSignature) return;

  count = signature === lastSignature ? count + 1 : 1;
  lastSignature = signature;
  dismissedSignature = undefined;
  if (!root) createOverlay();
  if (!root) return;

  root.querySelector('.message')!.textContent = message;
  root.querySelector('.count')!.textContent = count > 1 ? `Repeated ${count} times` : '';
  const trace = root.querySelector('.trace')!;
  trace.replaceChildren();
  stack.split('\n').forEach((line) => {
    const frame = line.match(/https?:\/\/[^\s)]+\/((?:src|plugins)\/[^\s)]+?)(?:\?[^\s):]*)?:(\d+):(\d+)/);
    const row = document.createElement('div');
    if (frame) {
      const link = document.createElement('button');
      const file = `${frame[1]}:${frame[2]}:${frame[3]}`;
      link.textContent = line;
      link.className = 'frame';
      link.onclick = () => {
        void fetch(`/__open-in-editor?file=${encodeURIComponent(file)}`);
      };
      row.append(link);
    } else {
      row.textContent = line;
    }
    trace.append(row);
  });
}

function createOverlay() {
  host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;z-index:var(--z-modal-low-priority);pointer-events:none;';
  root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      :host { color-scheme: dark; }
      * { box-sizing: border-box; }
      .backdrop { position: absolute; inset: 0; padding: 16px;
        font: 14px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace; color: #eee; }
      .panel { pointer-events: auto; max-width: 900px; max-height: 100%; overflow: auto; margin: 0 auto;
        padding: 24px; background: #222; border-top: 4px solid #f45454;
        border-radius: 8px; box-shadow: 0 12px 40px #0006; }
      .header { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
      .title { color: #ff7777; font-weight: 700; }
      .message { margin: 16px 0; color: #ff9999; white-space: pre-wrap; overflow-wrap: anywhere; }
      .trace { white-space: pre-wrap; overflow-wrap: anywhere; color: #ccc; }
      button { font: inherit; color: inherit; cursor: pointer; }
      .close { border: 1px solid #777; border-radius: 4px; background: #333; padding: 4px 10px; }
      .frame { border: 0; padding: 0; background: none; text-align: left; white-space: inherit; }
      .frame:hover { color: #fff; text-decoration: underline; }
      .count { color: #aaa; }
    </style>
    <div class="backdrop">
      <section class="panel" role="alertdialog" aria-label="Development error">
        <div class="header"><span class="title">Runtime error</span><button class="close">Close · Esc</button></div>
        <div class="message"></div><div class="count"></div><div class="trace"></div>
      </section>
    </div>`;
  root.querySelector<HTMLButtonElement>('.close')!.onclick = dismissOverlay;
  document.documentElement.append(host);
  document.addEventListener('keydown', onKeyDown, true);
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    dismissOverlay();
  }
}

function dismissOverlay() {
  dismissedSignature = lastSignature;
  removeOverlay();
}

function removeOverlay() {
  host?.remove();
  host = undefined;
  root = undefined;
  document.removeEventListener('keydown', onKeyDown, true);
}

function resetOverlay() {
  removeOverlay();
  lastSignature = undefined;
  dismissedSignature = undefined;
  count = 0;
}

if (import.meta.hot) {
  const beforeUpdate = () => {
    revisionBeforeUpdate = revision;
    dismissedSignature = undefined;
  };
  const afterUpdate = () => {
    if (revision === revisionBeforeUpdate) resetOverlay();
  };
  import.meta.hot.on('vite:beforeUpdate', beforeUpdate);
  import.meta.hot.on('vite:afterUpdate', afterUpdate);
  import.meta.hot.dispose(() => {
    import.meta.hot?.off('vite:beforeUpdate', beforeUpdate);
    import.meta.hot?.off('vite:afterUpdate', afterUpdate);
    resetOverlay();
  });
}
