// @vitest-environment node
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import buildTeactRefreshPlugin from '../../../plugins/teactRefresh';

const ROOT = process.cwd();
const TRANSFORM_CASES = [
  ['declaration', 'export function App() { return <p />; }', true],
  ['arrow', 'export const App = () => <p />;', true],
  ['named expression', 'export const App = function Child() { return <p />; };', true],
  ['anonymous default', 'export default () => <p />;', true],
  ['renamed export', 'function Child() { return <p />; } export { Child as App };', true],
  ['memo', 'import { memo } from \'/src/lib/teact/teact\'; export default memo(() => <p />);', true],
  ['hook signature', 'import { useState } from \'/src/lib/teact/teact\'; '
  + 'export function App() { const [n] = useState(0); return <p>{n}</p>; }', true],
  ['local factory', 'function hoc() { return () => <p />; } export const App = hoc();', true],
  ['namespace', 'namespace UI { export const Child = () => <p />; } '
  + 'export default () => <UI.Child />;', true],
  ['lowercase utility', 'export function sum() { return 1; }', false],
  ['factory definition', 'export function withRouter() { return () => <p />; }', false],
  ['unknown HOC', 'export default hoc(() => <p />);', false],
  ['conditional', 'const App = condition ? () => <p /> : undefined; export default App;', false],
  ['class', 'export default class App { render() { return <p />; } }', false],
  ['mutable', 'export let App = () => <p />;', false],
  ['IIFE', 'const App = (() => () => <p />)(); export default App;', false],
] as const;
const TIMEOUT = 15_000;
const CHROME = [
  process.env.CHROME_BIN,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].find((path) => path && existsSync(path));

function component(label: string, initial = 0) {
  return `import { useState } from '/src/lib/teact/teact';
export default function Counter() {
  const [count, setCount] = useState(${initial});
  return <button onClick={() => setCount(count + 1)}>${label}:{count}</button>;
}`;
}

interface BrowserPage {
  evaluate: (expression: string) => Promise<unknown>;
  close: () => Promise<void>;
  errors: string[];
}

async function openBrowser(url: string): Promise<BrowserPage> {
  const profile = await mkdtemp(join(tmpdir(), 'teact-chrome-'));
  const browser = spawn(CHROME!, [
    '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ]);
  let socket: WebSocket | undefined;
  async function close() {
    socket?.close();
    await stopBrowser(browser);
    await rm(profile, { recursive: true, force: true });
  }
  try {
    const endpoint = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Chrome startup timed out')), TIMEOUT);
      browser.on('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      browser.on('exit', () => {
        clearTimeout(timeout);
        reject(new Error('Chrome exited during startup'));
      });
      browser.stderr.on('data', (data: Buffer) => {
        const match = data.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) {
          clearTimeout(timeout);
          resolve(match[1]);
        }
      });
    });
    const address = new URL(endpoint);
    const pages = await (await fetch(`http://${address.host}/json/list`)).json() as {
      type: string; webSocketDebuggerUrl: string;
    }[];
    socket = new WebSocket(pages.find((page) => page.type === 'page')!.webSocketDebuggerUrl);
    const connection = socket;
    await new Promise<void>((resolve, reject) => {
      connection.addEventListener('open', () => resolve(), { once: true });
      connection.addEventListener('error', () => reject(new Error('Chrome connection failed')), { once: true });
    });
    const errors: string[] = [];
    let sequence = 0;
    const pending = new Map<number, (value: any) => void>();
    connection.addEventListener('message', ({ data }) => {
      const message = JSON.parse(String(data));
      if (['Runtime.exceptionThrown', 'Log.entryAdded', 'Network.loadingFailed'].includes(message.method)
        || (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error')) {
        errors.push(JSON.stringify(message.params));
      }
      if (message.id) {
        pending.get(message.id)?.(message);
        pending.delete(message.id);
      }
    });
    function send(method: string, params = {}) {
      return new Promise<any>((resolve) => {
        const id = ++sequence;
        pending.set(id, resolve);
        connection.send(JSON.stringify({ id, method, params }));
      });
    }
    await send('Log.enable');
    await send('Network.enable');
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url });
    return {
      async evaluate(expression) {
        const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (result.error) throw new Error(result.error.message);
        if (result.result.exceptionDetails) throw new Error(result.result.exceptionDetails.text);
        return result.result.result.value;
      },
      close,
      errors,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

async function stopBrowser(browser: ChildProcess) {
  if (typeof browser.exitCode === 'number' || browser.signalCode) return;
  await new Promise<void>((resolve) => {
    browser.once('exit', () => resolve());
    browser.kill();
  });
}

describe('Teact Refresh with Vite', () => {
  let fixture: string;
  let server: ViteDevServer;
  let baseUrl: string;
  let componentFile: string;
  let componentUrl: string;

  beforeAll(async () => {
    fixture = await mkdtemp(join(ROOT, 'src/components/TeactRefreshFixture'));
    componentFile = join(fixture, 'Counter.tsx');
    componentUrl = `/src/components/${basename(fixture)}/Counter.tsx`;
    await writeFile(componentFile, component('before'));
    for (const [name, source] of TRANSFORM_CASES) {
      await writeFile(join(fixture, `Transform${name.replaceAll(' ', '')}.tsx`), source);
    }
    await writeFile(join(fixture, 'index.html'),
      '<div id="root"></div><script type="module" src="./boot.ts"></script>');
    await writeFile(join(fixture, 'boot.ts'), `import { createElement } from '/src/lib/teact/teact';
import TeactDOM from '/src/lib/teact/teact-dom';
import Counter from './Counter';
if (import.meta.hot) {
  import.meta.hot.on('teact:syntax-error', () => { document.body.dataset.syntax = 'error'; });
  import.meta.hot.on('teact:syntax-clear', () => { document.body.dataset.syntax = 'clear'; });
}
TeactDOM.render(createElement(Counter, {}), document.getElementById('root')!);
`);
    server = await createServer({
      configFile: false,
      logLevel: 'silent',
      root: ROOT,
      plugins: [buildTeactRefreshPlugin(ROOT)],
      resolve: { tsconfigPaths: true },
      define: { 'import.meta.env.TG_APP_ENV': JSON.stringify('test'), APP_VERSION: JSON.stringify('test') },
      server: { host: '127.0.0.1', port: 0 },
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    await server.listen();
    const address = server.httpServer!.address();
    if (!address || typeof address === 'string') throw new Error('Missing Vite address');
    baseUrl = `http://127.0.0.1:${address.port}`;
  }, TIMEOUT);

  afterAll(async () => {
    await server?.close();
    if (fixture) await rm(fixture, { recursive: true, force: true });
  });

  it('serves transformed TSX with Vite hot context and registration', async () => {
    const response = await fetch(`${baseUrl}${componentUrl}`);
    const code = await response.text();
    expect(response.status).toBe(200);
    expect(code).toContain('createHotContext');
    expect(code).toContain('__teactRefreshComponents');
    expect(code).toContain('import.meta.hot.accept');
    expect(code).toContain('/src/lib/teact/jsx');
  });

  it.each(TRANSFORM_CASES)('serves %s through Vite', async (name, _source, isRegistered) => {
    const file = `Transform${name.replaceAll(' ', '')}.tsx`;
    const response = await fetch(`${baseUrl}/src/components/${basename(fixture)}/${file}`);
    const code = await response.text();
    expect(response.status).toBe(200);
    expect(code.includes('__teactRefreshComponents')).toBe(isRegistered);
    expect(code.includes('createHotContext')).toBe(isRegistered);
  });

  it.skipIf(!CHROME)('preserves state, recovers from syntax errors and reloads on unsupported changes', async () => {
    const page = await openBrowser(`${baseUrl}/src/components/${basename(fixture)}/index.html`);
    try {
      const readText = () => page.evaluate(`document.querySelector('button')?.textContent`);
      await vi.waitFor(async () => expect(await readText()).toBe('before:0'), { timeout: TIMEOUT });
      await page.evaluate(`document.querySelector('button').click()`);
      await vi.waitFor(async () => expect(await readText()).toBe('before:1'), { timeout: TIMEOUT });
      await page.evaluate(`window.originalButton = document.querySelector('button')`);
      await writeFile(componentFile, component('after'));
      await vi.waitFor(async () => expect(await readText()).toBe('after:1'), { timeout: TIMEOUT });
      expect(await page.evaluate(`window.originalButton === document.querySelector('button')`)).toBe(true);
      await writeFile(componentFile, 'export default function Counter( {');
      await vi.waitFor(async () => expect(await page.evaluate('document.body.dataset.syntax')).toBe('error'),
        { timeout: TIMEOUT });
      expect(await readText()).toBe('after:1');
      await writeFile(componentFile, component('recovered'));
      await vi.waitFor(async () => expect(await readText()).toBe('recovered:1'), { timeout: TIMEOUT });
      expect(await page.evaluate('document.body.dataset.syntax')).toBe('clear');
      await writeFile(componentFile, component('reset', 5));
      await vi.waitFor(async () => expect(await readText()).toBe('reset:5'), { timeout: TIMEOUT });
      expect(await page.evaluate(`window.originalButton === document.querySelector('button')`)).toBe(false);
      await writeFile(componentFile, `const Counter = true ? () => <p>fallback</p> : () => <p>other</p>;
export default Counter;`);
      await vi.waitFor(async () => expect(await page.evaluate(`document.querySelector('p')?.textContent`))
        .toBe('fallback'), { timeout: TIMEOUT });
      expect(await page.evaluate('typeof window.originalButton')).toBe('undefined');
    } catch (error) {
      throw new Error(`Browser errors: ${page.errors.join('\n')}`, { cause: error });
    } finally {
      await page.close();
    }
  }, TIMEOUT * 4);
});
