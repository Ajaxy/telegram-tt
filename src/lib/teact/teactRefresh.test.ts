import { compileFunction } from 'node:vm';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { type BundleModules, Bundles, loadBundle, updateHotBundle } from '../../util/moduleLoader';
import buildTeactRefreshPlugin from '../../../plugins/teactRefresh';
import * as Teact from './teact';
import TeactDOM from './teact-dom';
import { withUntypedGlobal } from './teactn';

import useModuleLoader from '../../hooks/useModuleLoader';
import useReducer from '../../hooks/useReducer';

const plugin = buildTeactRefreshPlugin(process.cwd());
const MODULE_PREFIX = 'src/components/RefreshTest';
let moduleNumber = 0;
let container: HTMLDivElement;

async function flush() {
  await new Promise<void>((resolve) => Teact.requestAfterRender(resolve));
  await new Promise<void>((resolve) => Teact.requestAfterRender(resolve));
}

async function transformSource(source: string, file: string, environment = 'client') {
  const transform = plugin.transform;
  if (typeof transform !== 'function') throw new Error('Missing transform hook');
  const context = { environment: { name: environment } } as ThisParameterType<typeof transform>;
  return transform.call(context, source, `${process.cwd()}/${file}`);
}

function createModule(
  file = `${MODULE_PREFIX}${++moduleNumber}.tsx`,
  resolveImport: (specifier: string) => unknown = () => Teact,
) {
  const data = {};
  let accept: ((updated: Record<string, unknown>) => void) | undefined;
  const invalidate = vi.fn();
  return async (source: string, shouldInvalidate = false) => {
    invalidate.mockClear();
    const previousAccept = accept;
    const transformed = await transformSource(source, file);
    if (typeof transformed !== 'string') throw new Error('Module was not transformed');
    const compiled = ts.transpileModule(transformed.replaceAll('import.meta.hot', '__hot'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.React,
        jsxFactory: 'Teact.createElement',
        jsxFragmentFactory: 'Teact.Fragment',
      },
    }).outputText;
    const exports: Record<string, unknown> = {};
    const hot = {
      data,
      accept(callback: typeof accept) {
        accept = callback;
      },
      invalidate,
    };
    const execute = compileFunction(compiled, ['require', 'exports', '__hot', 'Teact']);
    execute(resolveImport, exports, hot, Teact);
    previousAccept?.(exports);
    expect(invalidate).toHaveBeenCalledTimes(shouldInvalidate ? 1 : 0);
    await flush();
    return exports.default as Teact.FC;
  };
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(() => {
  TeactDOM.render(undefined, container);
  container.remove();
});

const IMPORTS = `import { useState, useEffect, useMemo, useRef, memo } from '/src/lib/teact/teact';`;

function counter(label: string, initial = 0, name = 'count', wrapper = '') {
  return `${IMPORTS}
    function Counter() {
      const [${name}, setCount] = useState(${initial});
      return <button onClick={() => setCount(${name} + 1)}>${label}:{${name}}</button>;
    }
    export default ${wrapper ? `${wrapper}(Counter)` : 'Counter'};`;
}

describe('Teact Fast Refresh', () => {
  it.each(['', 'memo'])('preserves state and DOM for compatible types (%s)', async (wrapper) => {
    const update = createModule();
    const Component = await update(counter('before', 0, 'count', wrapper));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    expect(button.textContent).toBe('before:1');
    await update(counter('after', 0, 'count', wrapper));
    expect(container.firstChild).toBe(button);
    expect(button.textContent).toBe('after:1');
    button.click();
    await flush();
    expect(button.textContent).toBe('after:2');
  });

  it.each([
    ['state initializer', counter('after', 5), 'after:5'],
    ['state variable rename', counter('after', 0, 'value'), 'after:0'],
    ['memo wrapper', counter('after', 0, 'count', 'memo'), 'after:0'],
    ['reset annotation', `// @refresh reset\n${counter('after')}`, 'after:0'],
    ['added hook', counter('after').replace('return <button', 'useRef(0); return <button'), 'after:0'],
  ])('remounts after %s changes', async (_, next, expected) => {
    const update = createModule();
    const Component = await update(counter('before'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(next);
    expect(container.firstChild).not.toBe(button);
    expect(container.textContent).toBe(expected);
  });

  it('mounts a pre-edit component using the newest implementation', async () => {
    const update = createModule();
    const Component = await update(counter('old'));
    const element = Teact.createElement(Component, {}) as Teact.VirtualElementComponent;
    await update(counter('new', 3));
    TeactDOM.render(element, container);
    expect(container.textContent).toBe('new:3');
  });

  it('resets effects and memo values while preserving state and refs', async () => {
    const update = createModule();
    const source = (label: string) => `${IMPORTS}
      export default function Counter() {
        const [count, setCount] = useState(0);
        const ref = useRef('${label}');
        const value = useMemo(() => '${label}', []);
        useEffect(() => {
          document.body.dataset.effect = '${label}';
          return () => { delete document.body.dataset.effect; };
        }, []);
        return <button onClick={() => setCount(count+1)}>{count}:{ref.current}:{value}</button>;
      }`;
    const Component = await update(source('old'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(source('new'));
    expect(container.firstChild).toBe(button);
    expect(button.textContent).toBe('1:old:new');
    expect(document.body.dataset.effect).toBe('new');
  });

  it('updates both roots independently without leaking state', async () => {
    const update = createModule();
    const Component = await update(counter('old'));
    const second = document.createElement('div');
    document.body.append(second);
    try {
      TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
      TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, second);
      container.querySelector('button')!.click();
      await flush();
      await update(counter('new'));
      expect(container.textContent).toBe('new:1');
      expect(second.textContent).toBe('new:0');
    } finally {
      TeactDOM.render(undefined, second);
      second.remove();
    }
  });

  it('preserves state for an imported memo alias', async () => {
    const update = createModule();
    const source = (label: string) => counter(label, 0, 'count', 'wrap').replace('memo }', 'memo as wrap }');
    const Component = await update(source('old'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    container.querySelector('button')!.click();
    await flush();
    await update(source('new'));
    expect(container.textContent).toBe('new:1');
  });

  it('remounts a stale child reference during a simultaneous parent update', async () => {
    function Child() {
      const [count, setCount] = Teact.useState(0);
      return Teact.createElement('button', { onClick: () => setCount(count + 1) }, count);
    }
    function UpdatedChild() {
      const [count] = Teact.useState(5);
      return Teact.createElement('button', {}, count);
    }
    let updateParent: () => void;
    function Parent() {
      const [count, setCount] = Teact.useState(0);
      updateParent = () => setCount(count + 1);
      return Teact.createElement('div', {}, Teact.createElement(Child, { count }));
    }
    Teact.registerHotComponents('stale-child', [['Child', Child, 'old']]);
    TeactDOM.render(Teact.createElement(Parent, {}) as Teact.VirtualElementComponent, container);
    container.querySelector('button')!.click();
    await flush();
    updateParent!();
    Teact.registerHotComponents('stale-child', [['Child', UpdatedChild, 'new']]);
    await flush();
    expect(container.textContent).toBe('5');
  });

  it.each(['function', 'arrow'])('updates nested components in one batch (%s)', async (kind) => {
    const update = createModule();
    const source = (parent: string, child: string) => kind === 'function'
      ? `function Parent() { return <Child label="${parent}" />; }
         function Child({ label }) { return <h1>{label}${child}</h1>; }
         export default Parent;`
      : `const Parent = () => <Child label="${parent}" />;
         const Child = ({ label }) => <h1>{label}${child}</h1>;
         export default Parent;`;
    const Component = await update(source('A', '1'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const element = container.firstChild;
    await update(source('B', '2'));
    expect(container.firstChild).toBe(element);
    expect(container.textContent).toBe('B2');
  });

  it('remounts a component when custom hook calls are reordered', async () => {
    const update = createModule();
    const source = (reverse: boolean) => `${IMPORTS}
      function useFancyState(initial) { return useState(initial); }
      export default function App() {
        ${reverse ? 'const [y] = useFancyState(\'Y\'); const [x] = useFancyState(\'X\');'
          : 'const [x] = useFancyState(\'X\'); const [y] = useFancyState(\'Y\');'}
        return <h1>{x}{y}</h1>;
      }`;
    const Component = await update(source(false));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const element = container.firstChild;
    await update(source(true));
    expect(container.firstChild).not.toBe(element);
    expect(container.textContent).toBe('XY');
  });

  it('remounts when a custom hook changes its internal hook order', async () => {
    const update = createModule();
    const source = (reverse: boolean) => `${IMPORTS}
      function useFancyState() {
        ${reverse ? 'const [y] = useState(2); const [x] = useState(1);'
          : 'const [x] = useState(1); const [y] = useState(2);'}
        return x + ':' + y;
      }
      export default function App() { return <h1>{useFancyState()}</h1>; }
    `;
    const Component = await update(source(false));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const element = container.firstChild;
    await update(source(true));
    expect(container.firstChild).not.toBe(element);
    expect(container.textContent).toBe('1:2');
  });

  it('keeps sibling state when only one child changes signature', async () => {
    const update = createModule();
    const source = (initial: number) => `${IMPORTS}
      function Left() {
        const [count, setCount] = useState(${initial});
        return <button onClick={() => setCount(count + 1)}>{count}</button>;
      }
      function Right() {
        const [count, setCount] = useState(0);
        return <button onClick={() => setCount(count + 1)}>{count}</button>;
      }
      export default function App() { return <div><Left /><Right /></div>; }
    `;
    const Component = await update(source(0));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const [left, right] = container.querySelectorAll('button');
    left.click();
    right.click();
    await flush();
    await update(source(5));
    const [newLeft, newRight] = container.querySelectorAll('button');
    expect(newLeft).not.toBe(left);
    expect(newRight).toBe(right);
    expect(container.textContent).toBe('51');
  });

  it('does not remount stale JSX after a completed compatible update', async () => {
    const update = createModule();
    const Component = await update(counter('old'));
    const stale = Teact.createElement(Component, {}) as Teact.VirtualElementComponent;
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(counter('new'));
    TeactDOM.render(stale, container);
    expect(container.firstChild).toBe(button);
    expect(container.textContent).toBe('new:1');
  });

  it('does not remount stale JSX after a completed incompatible update', async () => {
    const update = createModule();
    const Component = await update(counter('old'));
    const stale = Teact.createElement(Component, {}) as Teact.VirtualElementComponent;
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    await update(counter('new', 5));
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    TeactDOM.render(stale, container);
    expect(container.firstChild).toBe(button);
    expect(container.textContent).toBe('new:6');
  });

  it.each([false, true])('updates an independently registered memo inner component (remount=%s)', async (reset) => {
    const update = createModule();
    const Component = await update(counter('old'));
    const Wrapper = Teact.memo(Teact.memo(Component));
    TeactDOM.render(Teact.createElement(Wrapper, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(counter('new', reset ? 5 : 0));
    const newButton = container.querySelector('button')!;
    expect(newButton.textContent).toBe(reset ? 'new:5' : 'new:1');
    expect(newButton === button).toBe(!reset);
  });

  it('updates custom hooks from a separate module across consecutive edits', async () => {
    const hook = createModule(`src/hooks/useRefreshTest${++moduleNumber}.ts`);
    const hookSource = (label: string, initial = 0) => `${IMPORTS}
      export default function useCounter() {
        const [count, setCount] = useState(${initial});
        return ['${label}', count, setCount];
      }`;
    const useCounter = await hook(hookSource('old'));
    const update = createModule(undefined, (specifier) => specifier === './useCounter'
      ? { default: useCounter, __esModule: true } : Teact);
    const Component = await update(`import useCounter from './useCounter';
      export default function Counter() {
        const [label, count, setCount] = useCounter();
        return <button onClick={() => setCount(count + 1)}>{label}:{count}</button>;
      }`);
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await hook(hookSource('new'));
    expect(container.firstChild).toBe(button);
    expect(container.textContent).toBe('new:1');
    await hook(hookSource('reset', 5));
    expect(container.firstChild).not.toBe(button);
    expect(container.textContent).toBe('reset:5');
    await hook(hookSource('latest', 5));
    expect(container.textContent).toBe('latest:5');
  });

  it('mounts a wrapper around a previous version of its own family without recursion', async () => {
    function Child() {
      return Teact.createElement('span', {}, 'child');
    }
    Teact.registerHotComponents('self-wrapper', [['Child', Child, 'function']]);
    TeactDOM.render(Teact.createElement(Child, {}) as Teact.VirtualElementComponent, container);
    const Wrapper = Teact.memo(Teact.memo(Child));
    Teact.registerHotComponents('self-wrapper', [['Child', Wrapper, 'memo']]);
    await flush();
    expect(container.textContent).toBe('child');
  });

  it('updates a registered child without rendering its ancestor', async () => {
    const update = createModule();
    const Child = await update(counter('old'));
    const renderParent = vi.fn(() => Teact.createElement(Child, {}));
    TeactDOM.render(Teact.createElement(renderParent, {}) as Teact.VirtualElementComponent, container);
    await update(counter('new'));
    expect(container.textContent).toBe('new:0');
    expect(renderParent).toHaveBeenCalledTimes(1);
  });

  it('batches nested instances of the same family', async () => {
    const old = vi.fn(({ children }) => Teact.createElement('div', {}, 'A', children, 'A'));
    const next = vi.fn(({ children }) => Teact.createElement('div', {}, 'B', children, 'B'));
    Teact.registerHotComponents('nested-family', [['Item', old, '']]);
    function App() {
      return Teact.createElement(old, {}, Teact.createElement(old, {}, Teact.createElement(old, {})));
    }
    TeactDOM.render(Teact.createElement(App, {}) as Teact.VirtualElementComponent, container);
    expect(old).toHaveBeenCalledTimes(3);
    Teact.registerHotComponents('nested-family', [['Item', next, '']]);
    await flush();
    expect(next).toHaveBeenCalledTimes(3);
    expect(container.textContent).toBe('BBBBBB');
  });

  it('refreshes callbacks even when their dependencies are empty', async () => {
    const update = createModule();
    const source = (operator: string) => `${IMPORTS}
      import { useCallback } from '/src/lib/teact/teact';
      export default function Counter() {
        const [count, setCount] = useState(0);
        const handleClick = useCallback(() => setCount((value) => value ${operator} 1), []);
        return <button onClick={handleClick}>{count}</button>;
      }`;
    const Component = await update(source('+'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(source('-'));
    button.click();
    await flush();
    expect(container.textContent).toBe('0');
  });

  it('settles render-phase state updates after invalidating memo values', async () => {
    const update = createModule();
    const source = (value: number) => `${IMPORTS}
      export default function Component() {
        const next = useMemo(() => ({ value: ${value} }), []);
        const [state, setState] = useState({ value: 0 });
        if (state !== next) setState(next);
        return <p>{state.value}</p>;
      }`;
    const Component = await update(source(10));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    await flush();
    const element = container.firstChild;
    expect(container.textContent).toBe('10');
    await update(source(20));
    expect(container.firstChild).toBe(element);
    expect(container.textContent).toBe('20');
  });

  it('resets state when useReducer initial state is edited', async () => {
    const update = createModule(undefined, (specifier) => specifier === './useReducer'
      ? { default: useReducer, __esModule: true } : Teact);
    const source = (label: string, initial: number) => `import useReducer from './useReducer';
      export default function App() {
        const [count, dispatch] = useReducer((value) => value + 1, ${initial});
        return <button onClick={() => dispatch({ type: 'increment' })}>${label}:{count}</button>;
      }`;
    const Component = await update(source('A', 1));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(source('B', 1));
    expect(container.firstChild).toBe(button);
    expect(container.textContent).toBe('B:2');
    await update(source('C', 5));
    expect(container.firstChild).not.toBe(button);
    expect(container.textContent).toBe('C:5');
  });

  it('does not get confused by hooks defined inline', async () => {
    const update = createModule();
    const source = (label: string, value: string) => `${IMPORTS}
      export default function App() {
        const useFancyState = (initial) => useState(initial);
        const [x] = useFancyState('${value}');
        return <span>${label}{x}</span>;
      }`;
    const Component = await update(source('A', 'X1'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const element = container.firstChild;
    await update(source('B', 'X2'));
    expect(container.firstChild).not.toBe(element);
    expect(container.textContent).toBe('BX2');
  });

  it.each(['arrow', 'function'])('does not lose inferred %s names', async (kind) => {
    const update = createModule();
    const factory = kind === 'arrow' ? '() => {' : 'function() {';
    const source = `${IMPORTS}
      const Parent = ${factory} return <Child />; };
      const Child = ${factory} useMyThing(); return <h1>{Parent.name} {Child.name} {useMyThing.name}</h1>; };
      const useMyThing = ${factory} useState(); };
      export default Parent;`;
    const Component = await update(source);
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    expect(container.textContent).toBe('Parent Child useMyThing');
  });

  it('can update a memo component behind an unregistered wrapper without losing memoization', async () => {
    const original = vi.fn(({ label }) => Teact.createElement('span', {}, label));
    const next = vi.fn(({ label }) => Teact.createElement('span', {}, label));
    Teact.registerHotComponents('unregistered-memo', [['Inner', original, 'old']]);
    const Wrapper = Teact.memo(original);
    function App() {
      const [count, setCount] = Teact.useState(0);
      return Teact.createElement('div', { onClick: () => setCount(count + 1) },
        Teact.createElement(Wrapper, { label: 'hi' }));
    }
    TeactDOM.render(Teact.createElement(App, {}) as Teact.VirtualElementComponent, container);
    const parent = container.querySelector('div')!;
    parent.click();
    await flush();
    expect(original).toHaveBeenCalledTimes(1);
    Teact.registerHotComponents('unregistered-memo', [['Inner', next, 'new']]);
    await flush();
    expect(next).toHaveBeenCalledTimes(1);
    const child = parent.firstChild;
    parent.click();
    await flush();
    expect(next).toHaveBeenCalledTimes(1);
    expect(parent.firstChild).toBe(child);
  });

  it.each(['direct', 'memo'])('preserves state and ref through %s forwarding components', async (kind) => {
    const update = createModule();
    const source = (label: string) => `${IMPORTS}
      function Inner({ ref }) {
        const [count, setCount] = useState(0);
        return <button ref={ref} onClick={() => setCount(count + 1)}>${label}:{count}</button>;
      }
      function Outer({ ref }) { return <Inner ref={ref} />; }
      export default ${kind === 'memo' ? 'memo(Outer)' : 'Outer'};`;
    const Component = await update(source('old'));
    const ref = { current: undefined as HTMLElement | undefined };
    TeactDOM.render(Teact.createElement(Component, { ref }) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    expect(ref.current).toBe(button);
    button.click();
    await flush();
    const Next = await update(source('new'));
    expect(ref.current).toBe(button);
    expect(button.textContent).toBe('new:1');
    TeactDOM.render(Teact.createElement(Next, { ref }) as Teact.VirtualElementComponent, container);
    TeactDOM.render(Teact.createElement(Component, { ref }) as Teact.VirtualElementComponent, container);
    expect(ref.current).toBe(button);
    expect(button.textContent).toBe('new:1');
  });

  it('keeps distinct forwarding wrappers around the same component independent', async () => {
    const update = createModule();
    const Inner = await update(counter('old'));
    function First(props: Teact.Props) {
      return Teact.createElement(Inner, props);
    }
    function Second(props: Teact.Props) {
      return Teact.createElement(Inner, props);
    }
    TeactDOM.render(Teact.createElement(First, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(counter('new'));
    expect(container.textContent).toBe('new:1');
    TeactDOM.render(Teact.createElement(Second, {}) as Teact.VirtualElementComponent, container);
    expect(container.firstChild).not.toBe(button);
    expect(container.textContent).toBe('new:0');
  });

  it.each(['plain', 'memo', 'forward'])('remounts between wrapper types, starting with %s', async (kind) => {
    const update = createModule();
    const source = (wrapper: string, label: string) => `${IMPORTS}
      function Counter({ ref }) {
        const [count, setCount] = useState(0);
        return <button ref={ref} onClick={() => setCount(count + 1)}>${label}:{count}</button>;
      }
      function Forward({ ref }) { return <Counter ref={ref} />; }
      export default ${wrapper === 'memo' ? 'memo(Counter)' : wrapper === 'forward' ? 'Forward' : 'Counter'};`;
    const Component = await update(source(kind, 'old'));
    const ref = { current: undefined as HTMLElement | undefined };
    TeactDOM.render(Teact.createElement(Component, { ref }) as Teact.VirtualElementComponent, container);
    for (const wrapper of ['plain', 'memo', 'forward'].filter((item) => item !== kind)) {
      const button = container.querySelector('button')!;
      button.click();
      await flush();
      await update(source(wrapper, wrapper));
      expect(container.firstChild).not.toBe(button);
      expect(container.textContent).toBe(`${wrapper}:0`);
      expect(ref.current).toBe(container.firstChild);
    }
  });

  it('remounts when the inner memo type changes to a forwarding component', async () => {
    const update = createModule();
    const source = (forward: boolean) => `${IMPORTS}
      function Child({ ref }) {
        const [count, setCount] = useState(0);
        return <button ref={ref} onClick={() => setCount(count + 1)}>{count}</button>;
      }
      function Forward({ ref }) { return <Child ref={ref} />; }
      export default memo(${forward ? 'Forward' : 'Child'});`;
    const Component = await update(source(false));
    const ref = { current: undefined as HTMLElement | undefined };
    TeactDOM.render(Teact.createElement(Component, { ref }) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(source(true));
    expect(container.firstChild).not.toBe(button);
    expect(container.textContent).toBe('0');
    expect(ref.current).toBe(container.firstChild);
  });

  it('patches an SVG subtree independently of the outer HTML component', async () => {
    const Inner = () => Teact.createElement('path', { fill: 'blue' });
    const Outer = () => Teact.createElement('div', { style: 'color: blue' },
      Teact.createElement('svg', {}, Teact.createElement(Inner, {})));
    Teact.registerHotComponents('multiple-renderer', [['Inner', Inner, ''], ['Outer', Outer, '']]);
    TeactDOM.render(Teact.createElement(Outer, {}) as Teact.VirtualElementComponent, container);
    const outer = container.firstElementChild as HTMLElement;
    const path = outer.querySelector('path')!;
    const NewInner = () => Teact.createElement('path', { fill: 'red' });
    Teact.registerHotComponents('multiple-renderer', [['Inner', NewInner, '']]);
    await flush();
    expect(outer.querySelector('path')).toBe(path);
    expect(path.getAttribute('fill')).toBe('red');
    expect(outer.style.color).toBe('blue');
    const NewOuter = () => Teact.createElement('div', { style: 'color: red' },
      Teact.createElement('svg', {}, Teact.createElement(Inner, {})));
    Teact.registerHotComponents('multiple-renderer', [['Outer', NewOuter, '']]);
    await flush();
    expect(container.firstElementChild).toBe(outer);
    expect(outer.querySelector('path')).toBe(path);
    expect(outer.style.color).toBe('red');
    expect(path.getAttribute('fill')).toBe('red');
  });

  it('can hot reload mounted components hidden from view', async () => {
    const update = createModule();
    const Child = await update(counter('old'));
    function Hidden({ hidden }: Teact.Props) {
      return Teact.createElement('div', { hidden }, Teact.createElement(Child, {}));
    }
    TeactDOM.render(Teact.createElement(Hidden, { hidden: false }) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    TeactDOM.render(Teact.createElement(Hidden, { hidden: true }) as Teact.VirtualElementComponent, container);
    await update(counter('new'));
    expect(container.querySelector('button')).toBe(button);
    expect(button.textContent).toBe('new:1');
    TeactDOM.render(Teact.createElement(Hidden, { hidden: false }) as Teact.VirtualElementComponent, container);
    expect(container.querySelector('button')).toBe(button);
    expect(button.textContent).toBe('new:1');
  });

  it('does not retry or hang a failed root when another root is updated', async () => {
    const other = document.createElement('div');
    document.body.append(other);
    onTestFinished(() => {
      TeactDOM.render(undefined, other);
      other.remove();
    });
    const update = createModule();
    const secondUpdate = createModule();
    const First = await update(counter('A1'));
    const Second = await secondUpdate(counter('B1'));
    TeactDOM.render(Teact.createElement(First, {}) as Teact.VirtualElementComponent, container);
    TeactDOM.render(Teact.createElement(Second, {}) as Teact.VirtualElementComponent, other);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    onTestFinished(() => {
      error.mockRestore();
    });
    await update(counter('A2').replace('return <button', 'throw new Error(\'render failure\'); return <button'));
    expect(error).toHaveBeenCalled();
    await secondUpdate(counter('B2'));
    expect(other.textContent).toBe('B2:0');
    await update(counter('A3').replace(
      'return <button', 'useEffect(() => { throw new Error(\'effect failure\'); }, []); return <button',
    ));
    expect(other.textContent).toBe('B2:0');
    await update(counter('A4'));
    expect(container.textContent).toBe('A4:0');
    expect(other.textContent).toBe('B2:0');
  });

  it('detects registered component types without mistaking utility functions for them', async () => {
    const update = createModule();
    const Component = await update(counter('old'));
    const utility = () => undefined;
    const hostile = new Proxy({}, {
      get() {
        throw new Error('unexpected property lookup');
      },
    });
    expect(Teact.getIsHotComponent(Component)).toBe(true);
    expect(Teact.getIsHotComponent(utility)).toBe(false);
    expect(Teact.getIsHotComponent(hostile)).toBe(false);
    expect(Teact.getIsHotComponent(undefined)).toBe(false);
    expect(Teact.getIsHotComponent('button')).toBe(false);
  });

  it('remounts the registered component on signature change inside a context consumer', async () => {
    const update = createModule();
    const Child = await update(counter('old'));
    const TestContext = Teact.createContext('context');
    function Consumer() {
      return Teact.createElement('div', {}, Teact.useContextSignal(TestContext)(), Teact.createElement(Child, {}));
    }
    TeactDOM.render(Teact.createElement(Consumer, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(counter('new', 3));
    expect(container.querySelector('button')).not.toBe(button);
    expect(container.textContent).toBe('contextnew:3');
  });

  it.each(['direct', 'memo', 'inline', 'nested'])('updates withGlobal and hook signatures (%s)', async (kind) => {
    const update = createModule(undefined, (specifier) => specifier === './global'
      ? { withGlobal: withUntypedGlobal } : Teact);
    const source = (label: string, initial: number) => `${IMPORTS}
      import { withGlobal } from './global';
      function Child({ label }) {
        const [count, setCount] = useState(${initial});
        return <button onClick={() => setCount(count + 1)}>{label}:{count}</button>;
      }
      export default withGlobal(() => ({ label: '${label}' }))(${kind === 'memo' ? 'memo(Child)'
        : kind === 'inline' ? '({ label }) => <Child label={label} />'
          : kind === 'nested' ? 'memo(withGlobal(() => ({}))(memo(Child)))' : 'Child'});`;
    const Component = await update(source('old', 0));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(source('new', 0));
    expect(container.firstChild).toBe(button);
    expect(container.textContent).toBe('new:1');
    await update(source('reset', 4));
    expect(container.firstChild).not.toBe(button);
    expect(container.textContent).toBe('reset:4');
  });

  it('reports updated and remounted families through HMR diagnostics', async () => {
    const update = createModule();
    const Component = await update(counter('old'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    onTestFinished(() => {
      info.mockRestore();
    });
    await update(counter('new'));
    expect(info).toHaveBeenCalledWith(expect.stringContaining('preserve state'),
      expect.objectContaining({ instances: 1, generation: 0 }));
    await update(counter('reset', 5));
    expect(info).toHaveBeenCalledWith(expect.stringContaining('remount'),
      expect.objectContaining({ instances: 1, generation: 1 }));
  });

  it('remounts a child when its hook signature changes behind multiple custom hook calls', async () => {
    const update = createModule();
    const source = (extra: boolean, label: string) => `${IMPORTS}
      function useInner() { ${extra ? 'useEffect(() => {}, []);' : ''} return useState(0); }
      function useMiddle() { return useInner(); }
      function useOuter() { return useMiddle(); }
      export default function App() {
        const [count, setCount] = useOuter();
        return <button onClick={() => setCount(count + 1)}>${label}:{count}</button>;
      }`;
    const Component = await update(source(false, 'old'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(source(true, 'reset'));
    const resetButton = container.querySelector('button')!;
    expect(resetButton).not.toBe(button);
    expect(resetButton.textContent).toBe('reset:0');
    resetButton.click();
    await flush();
    await update(source(true, 'latest'));
    expect(container.firstChild).toBe(resetButton);
    expect(container.textContent).toBe('latest:1');
  });

  it('invalidates each memo slot during refresh while preserving state', async () => {
    const update = createModule();
    const source = (label: string) => `${IMPORTS}
      export default function App() {
        const [count, setCount] = useState(0);
        const first = useMemo(() => '${label}1', []);
        const second = useMemo(() => '${label}2', []);
        return <button onClick={() => setCount(count + 1)}>{first}:{second}:{count}</button>;
      }`;
    const Component = await update(source('old'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(source('new'));
    expect(container.firstChild).toBe(button);
    expect(container.textContent).toBe('new1:new2:1');
  });

  it('reloads a local HOC returning a function', async () => {
    const update = createModule();
    const source = (letter: string, suffix: number) => `function hoc(letter) {
      return function Generated() { return <h1>{letter}${suffix}</h1>; };
    }
    export default function Parent() { return <Child />; }
    const Child = hoc('${letter}');`;
    const Component = await update(source('A', 1));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const element = container.firstChild;
    expect(container.textContent).toBe('A1');
    await update(source('B', 2));
    expect(container.firstChild).toBe(element);
    expect(container.textContent).toBe('B2');
  });

  it.each(['direct call', 'memo direct call', 'element'])('refreshes hooks in a local HOC (%s)', async (kind) => {
    const update = createModule();
    const source = (label: string, extra: boolean) => `${IMPORTS}
      function hoc(Wrapped) {
        return ${kind === 'memo direct call' ? 'memo(function Generated() { return Wrapped(); })'
          : kind === 'element' ? 'function Generated() { return <Wrapped />; }'
            : 'function Generated() { return Wrapped(); }'};
      }
      export default hoc(() => {
        const [count, setCount] = useState(0);
        ${extra ? 'useEffect(() => {}, []);' : ''}
        return <button onClick={() => setCount(count + 1)}>${label}:{count}</button>;
      });`;
    const Component = await update(source('old', false));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(source('new', false));
    expect(container.firstChild).toBe(button);
    expect(container.textContent).toBe('new:1');
    await update(source('reset', true));
    expect(container.firstChild).not.toBe(button);
    expect(container.textContent).toBe('reset:0');
  });

  it('reloads a component exported in a TypeScript namespace', async () => {
    const update = createModule();
    const source = (letter: string, suffix: number) => `namespace Foo {
      export namespace Bar {
        export const Child = ({ prop }: { prop: string }) => <h1>{prop}${suffix}</h1>;
      }
    }
    export default function Parent() { return <Foo.Bar.Child prop="${letter}" />; }`;
    const Component = await update(source('A', 1));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const element = container.firstChild;
    expect(container.textContent).toBe('A1');
    await update(source('B', 2));
    expect(container.firstChild).toBe(element);
    expect(container.textContent).toBe('B2');
  });

  it.each(['inline', 'indirect', 'direct call'])('resets state after a HOC variable rename (%s)', async (kind) => {
    const update = createModule();
    const source = (label: string, initial: number, name: string) => {
      if (kind === 'direct call') {
        return `${IMPORTS} const initial = ${initial};
          function hoc(Wrapped) { return () => Wrapped(); }
          export default hoc(() => { const [${name}] = useState(initial); return <h1>${label}{${name}}</h1>; });`;
      }
      return `${IMPORTS} const initial = ${initial};
        function hoc(Wrapped) {
          return () => { const [${name}] = useState(initial); return <Wrapped value={${name}} />; };
        }
        ${kind === 'indirect' ? `function Child({ value }) { return <h1>${label}{value}</h1>; }` : ''}
        export default hoc(${kind === 'indirect' ? 'Child' : `({ value }) => <h1>${label}{value}</h1>`});`;
    };
    const Component = await update(source('A', 1, 'foo'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const element = container.firstChild;
    expect(container.textContent).toBe('A1');
    await update(source('B', 2, 'foo'));
    expect(container.firstChild).toBe(element);
    expect(container.textContent).toBe('B1');
    await update(source('C', 3, 'bar'));
    expect(container.firstChild).not.toBe(element);
    expect(container.textContent).toBe('C3');
  });

  it('remounts a component returned as a property of a local HOC result', async () => {
    const update = createModule();
    const source = (label: string, extra: boolean) => `${IMPORTS}
      function hoc(Wrapped) { return { Wrapped: Wrapped }; }
      export default hoc(() => {
        useEffect(() => {}, []);
        ${extra ? 'useEffect(() => {}, []);' : ''}
        return <h1>${label}</h1>;
      }).Wrapped;`;
    const Component = await update(source('A', false));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const element = container.firstChild;
    await update(source('B', true));
    expect(container.firstChild).not.toBe(element);
    expect(container.textContent).toBe('B');
  });

  it('updates refs when a component remounts', async () => {
    const ref = { current: undefined as HTMLElement | undefined };
    function Child() {
      return Teact.createElement('span', { ref }, 'old');
    }
    function Next() {
      return Teact.createElement('span', { ref }, 'new');
    }
    Teact.registerHotComponents('ref-family', [['Child', Child, 'old']]);
    TeactDOM.render(Teact.createElement(Child, {}) as Teact.VirtualElementComponent, container);
    const oldRef = ref.current;
    Teact.registerHotComponents('ref-family', [['Child', Next, 'new']]);
    await flush();
    expect(ref.current).toBe(container.firstChild);
    expect(ref.current).not.toBe(oldRef);
    expect(ref.current?.textContent).toBe('new');
  });

  it.each([false, true])('recovers from render errors (initial=%s)', async (initial) => {
    const update = createModule();
    const invalid = counter('broken').replace('return <button', 'throw new Error(\'test error\'); return <button');
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const Component = await update(initial ? invalid : counter('old'));
      TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
      if (!initial) await update(invalid);
      expect(logError).toHaveBeenCalled();
      await update(counter('recovered'));
      expect(container.textContent).toBe('recovered:0');
    } finally {
      logError.mockRestore();
    }
  });

  it('does not remount an intentionally unmounted failed root', async () => {
    const update = createModule();
    const invalid = counter('broken').replace('return <button', 'throw new Error(\'test error\'); return <button');
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const Component = await update(invalid);
      TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
      TeactDOM.render(undefined, container);
      await update(counter('recovered'));
      expect(container.textContent).toBe('');
    } finally {
      logError.mockRestore();
    }
  });

  it.each(['named', 'alias', 'namespace'])('remounts when a state initializer changes (%s import)', async (kind) => {
    const update = createModule();
    const source = (initial: number) => {
      if (kind === 'named') return counter('state', initial);
      if (kind === 'alias') {
        return counter('state', initial).replace('useState,', 'useState as useValue,')
          .replace('= useState(', '= useValue(');
      }
      return counter('state', initial).replace(IMPORTS, 'import * as Hooks from \'/src/lib/teact/teact\';')
        .replace('= useState(', '= Hooks.useState(');
    };
    const Component = await update(source(0));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(source(4));
    expect(container.firstChild).not.toBe(button);
    expect(container.textContent).toBe('state:4');
  });

  it('refreshes nested namespace memo wrappers', async () => {
    const update = createModule();
    const source = (label: string) => `import * as Hooks from '/src/lib/teact/teact';
      export default Hooks.memo(Hooks.memo(function Counter() {
        const [count, setCount] = Hooks.useState(0);
        return <button onClick={() => setCount(count + 1)}>${label}:{count}</button>;
      }));`;
    const Component = await update(source('old'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(source('new'));
    expect(container.firstChild).toBe(button);
    expect(container.textContent).toBe('new:1');
  });

  function testLazyBundle<B extends Bundles>(
    kind: string, bundleName: B, moduleName: BundleModules<B>, modulePath: string,
  ) {
    it(`updates a lazy bundle before and after it resolves (${kind})`, async () => {
      const update = createModule();
      const source = (label: string, initial = 0) => {
        const wrapper = kind === 'memo' ? 'memo(Counter)' : kind === 'plain' ? 'Counter'
          : kind === 'forward' ? 'Forward' : 'memo(Forward)';
        const code = counter(label, initial).replace('function Counter()', 'function Counter({ ref })')
          .replace('return <button', 'return <button ref={ref}');
        return code.replace('export default Counter;',
          `function Forward({ ref }) { return <Counter ref={ref} />; } export default ${wrapper};`);
      };
      const Initial = await update(source('old'));
      const updateFallback = createModule();
      const Fallback = await updateFallback('export default () => <span>loading</span>;');
      type TestBundle = Awaited<ReturnType<typeof loadBundle<B>>>;
      const bundle = (Component: Teact.FC) => ({ [moduleName]: Component } as unknown as TestBundle);
      let resolveBundle: (value: TestBundle) => void;
      const loading = new Promise<TestBundle>((resolve) => {
        resolveBundle = resolve;
      });
      vi.doMock(modulePath, () => loading);
      onTestFinished(() => {
        vi.doUnmock(modulePath);
      });
      const ref = { current: undefined as HTMLElement | undefined };
      function Lazy() {
        const Component = useModuleLoader(bundleName, moduleName) as Teact.FC | undefined;
        return Component ? Teact.createElement(Component, { ref }) : Teact.createElement(Fallback, {});
      }
      TeactDOM.render(Teact.createElement(Lazy, {}) as Teact.VirtualElementComponent, container);
      await flush();
      expect(container.textContent).toBe('loading');
      const Latest = await update(source('before resolution'));
      expect(updateHotBundle(bundleName, bundle(Latest))).toBe(true);
      expect(container.textContent).toBe('loading');
      await updateFallback('export default () => <span>updated fallback</span>;');
      expect(container.textContent).toBe('updated fallback');
      resolveBundle!(bundle(Initial));
      await loadBundle(bundleName);
      await flush();
      expect(container.textContent).toBe('before resolution:0');
      const button = container.querySelector('button')!;
      expect(ref.current).toBe(button);
      button.click();
      await flush();
      const Updated = await update(source('after resolution'));
      expect(updateHotBundle(bundleName, bundle(Updated))).toBe(true);
      await flush();
      expect(container.firstChild).toBe(button);
      expect(container.textContent).toBe('after resolution:1');
      const Remounted = await update(source('reset', 5));
      expect(updateHotBundle(bundleName, bundle(Remounted))).toBe(true);
      await flush();
      expect(container.firstChild).not.toBe(button);
      expect(container.textContent).toBe('reset:5');
      expect(ref.current).toBe(container.firstChild);
    });
  }

  testLazyBundle('plain', Bundles.Auth, 'AuthCode', '../../bundles/auth');
  testLazyBundle('memo', Bundles.Extra, 'MediaViewer', '../../bundles/extra');
  testLazyBundle('forward', Bundles.Calls, 'GroupCall', '../../bundles/calls');
  testLazyBundle('memo forward', Bundles.Stories, 'StoryViewer', '../../bundles/stories');

  it('remounts a child under a context provider with the context intact', async () => {
    const TestContext = Teact.createContext('default');
    function Child() {
      const [count] = Teact.useState(0);
      return Teact.createElement('span', {}, Teact.useContextSignal(TestContext)(), ':', count);
    }
    function Updated() {
      const [count] = Teact.useState(5);
      return Teact.createElement('span', {}, Teact.useContextSignal(TestContext)(), ':', count);
    }
    Teact.registerHotComponents('context-child', [['Child', Child, 'old']]);
    const element = Teact.createElement(
      TestContext.Provider, { value: 'context' }, Teact.createElement(Child, {}),
    ) as Teact.VirtualElementComponent;
    TeactDOM.render(element, container);
    expect(container.textContent).toBe('context:0');
    Teact.registerHotComponents('context-child', [['Child', Updated, 'new']]);
    await flush();
    expect(container.textContent).toBe('context:5');
  });

  it('keeps state of distinct memo wrappers independent', async () => {
    const update = createModule();
    const Child = await update(counter('old'));
    const First = Teact.memo(Child);
    const Second = Teact.memo(Child);
    function Parent() {
      return Teact.createElement('div', {}, Teact.createElement(First, {}), Teact.createElement(Second, {}));
    }
    TeactDOM.render(Teact.createElement(Parent, {}) as Teact.VirtualElementComponent, container);
    const [first, second] = container.querySelectorAll('button');
    first.click();
    await flush();
    await update(counter('new'));
    expect(first.textContent).toBe('new:1');
    expect(second.textContent).toBe('new:0');
  });

  it('preserves a fragment sibling and its DOM when remounting a child', async () => {
    const update = createModule();
    const source = (initial: number) => `${IMPORTS}
      function Child() { const [count] = useState(${initial}); return <span>{count}</span>; }
      export default function App() { return <><Child /><span>stable</span></>; }`;
    const Component = await update(source(0));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const [child, sibling] = container.querySelectorAll('span');
    await update(source(5));
    const [newChild, newSibling] = container.querySelectorAll('span');
    expect(newChild).not.toBe(child);
    expect(newChild.textContent).toBe('5');
    expect(newSibling).toBe(sibling);
  });

  it.each(['// @refresh reset', '/* @refresh reset */'])('remounts every edit with %s', async (annotation) => {
    const update = createModule();
    const source = (label: string) => `${annotation}\n${counter(label)}`;
    const Component = await update(source('one'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    for (const label of ['two', 'three']) {
      const button = container.querySelector('button')!;
      button.click();
      await flush();
      await update(source(label));
      expect(container.firstChild).not.toBe(button);
      expect(container.textContent).toBe(`${label}:0`);
    }
  });

  it('invalidates when a component module changes its public exports', async () => {
    const update = createModule();
    const Component = await update(counter('old'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    await update(`${counter('changed')} export function Other() { return <p />; }`, true);
    expect(container.textContent).toBe('old:0');
  });

  it('preserves state with stable static exports and invalidates when they change', async () => {
    const update = createModule();
    const source = (label: string, limit = 1) => `${counter(label)} export const config = { limit: ${limit} };`;
    const Component = await update(source('old'));
    TeactDOM.render(Teact.createElement(Component, {}) as Teact.VirtualElementComponent, container);
    const button = container.querySelector('button')!;
    button.click();
    await flush();
    await update(source('new'));
    expect(container.textContent).toBe('new:1');
    await update(source('changed', 2), true);
    expect(container.textContent).toBe('new:1');
  });
});

describe('Teact refresh transform', () => {
  const file = 'src/components/RefreshTransform.tsx';

  it.each([
    ['function declaration', 'export function App() { return <p />; }', ['App']],
    ['named function expression', 'export const App = function Child() { return <p />; };', ['App']],
    ['arrow function', 'export const App = () => <p />;', ['App']],
    ['anonymous default function', 'export default function() { return <p />; }', ['default']],
    ['anonymous default arrow', 'export default () => <p />;', ['default']],
    ['renamed export', 'function Child() { return <p />; } export { Child as App };', ['App']],
    ['local components', 'const Child = () => <p />; export default function App() { return <Child />; }',
      ['default', 'local:Child']],
    ['nested memo', `${IMPORTS} export default memo(memo(() => <p />));`, ['default']],
    ['local factory', 'function hoc() { return () => <p />; } export const App = hoc();', ['App']],
    ['withGlobal', `import { withGlobal } from '/src/lib/teact/teactn';
      export default withGlobal(() => ({}))(() => <p />);`, ['default', 'local:nested:__teactRefreshDefault:0']],
    ['TypeScript', 'interface Props { label: string } export const App = ({label}: Props) => <p>{label}</p>;', ['App']],
    ['mixed exports', 'export const constant = 1; export function App() { return <p />; }', ['App']],
  ])('registers %s', async (_, source, families) => {
    const transformed = await transformSource(source, file);
    expect(transformed).toBeTypeOf('string');
    const registration = (transformed as string).split('export const __teactRefreshComponents = ')[1].split('];')[0];
    for (const family of families) expect(registration).toContain(`["${family}",`);
    expect(registration.match(/\["(?:[^"\\]|\\.)*",/g)).toHaveLength(families.length);
  });

  it.each([
    ['lowercase utility', 'export function sum() { return 1; }'],
    ['HOC definition', 'export function withRouter() { return () => <p />; }'],
    ['conditional export', 'const App = condition ? () => <p /> : undefined; export default App;'],
    ['require-like factory', 'const App = require("./App"); export default App;'],
    ['dynamic import', 'const App = import("./App"); export default App;'],
    ['unknown HOC', 'export default hoc(() => <p />);'],
    ['class component', 'export default class App { render() { return <p />; } }'],
    ['custom memo comparator', `${IMPORTS} export default memo(() => <p />, () => true);`],
    ['early component call', 'App(); export default function App() { return <p />; }'],
    ['namespace side effect', `namespace Foo { subscribe(); export const Child = () => <p />; }
      export default () => <Foo.Child />;`],
    ['object HOC', 'export default hoc(() => <p />).Component;'],
    ['mutable binding', 'export let App = () => <p />;'],
    ['component reassignment', 'function App() { return <p />; } App = hoc(App); export default App;'],
    ['IIFE', 'const App = (() => () => <p />)(); export default App;'],
    ['top-level effects', 'subscribe(); export function App() { return <p />; }'],
    ['CommonJS', 'module.exports = () => <p />;'],
    ['TypeScript namespace', 'export namespace UI { export const App = () => <p />; }'],
  ])('falls back for %s', async (_, source) => {
    expect(await transformSource(source, `src/components/RefreshFallback${++moduleNumber}.tsx`)).toBeUndefined();
  });

  it('only transforms the client environment', async () => {
    expect(await transformSource('export default () => <p />;', file, 'worker')).toBeUndefined();
    expect(plugin.apply).toBe('serve');
  });

  it('blocks syntax errors and resumes updates after a syntax fix', async () => {
    const source = 'export default function App() { return <p>old</p>; }';
    await transformSource(source, file);
    const hotUpdate = plugin.hotUpdate;
    if (typeof hotUpdate !== 'function') throw new Error('Missing hot update hook');
    const send = vi.fn();
    const invalidateModule = vi.fn();
    const context = {
      environment: { name: 'client', hot: { send }, moduleGraph: { invalidateModule } },
    } as unknown as ThisParameterType<typeof hotUpdate>;
    const id = `${process.cwd()}/${file}`;
    const options = (code: string) => ({
      type: 'update',
      file: id,
      timestamp: Date.now(),
      modules: [{ id, url: `/${file}`, isSelfAccepting: true }],
      read() { return Promise.resolve(code); },
    } as unknown as Parameters<typeof hotUpdate>[0]);
    expect(await hotUpdate.call(context, options('export default function App( {'))).toEqual([]);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ event: 'teact:syntax-error' }));
    expect(invalidateModule).not.toHaveBeenCalled();
    expect(await hotUpdate.call(context, options(source))).toEqual([]);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ event: 'teact:syntax-clear' }));
    expect(await hotUpdate.call(context, options(source.replace('old', 'new')))).toEqual([]);
    expect(invalidateModule).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'update' }));
  });
});
