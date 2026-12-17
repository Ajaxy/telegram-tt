import { relative } from 'node:path';
import ts from 'typescript';
import { normalizePath, type Plugin } from 'vite';

const COMPONENT_NAME = /^[A-Z]/;
const HOOK_NAME = /^use[A-Z]/;
const BUNDLE_FILE = /^src\/bundles\/(auth|main|extra|calls|stars|editor|wallet|stories)\.ts$/;
const REFRESH_EXPORT = '__teactRefreshComponents';
const SIGNATURE_EXPORT = '__teactRefreshDependencies';
const DEFAULT_COMPONENT = '__teactRefreshDefault';

type FunctionNode = ts.ArrowFunction | ts.FunctionDeclaration | ts.FunctionExpression;

interface ComponentSource {
  binding: string;
  signature: string;
}

export default function buildTeactRefreshPlugin(rootDir: string): Plugin {
  return {
    name: 'telegram:teact-refresh',
    apply: 'serve',
    enforce: 'pre',
    transform(code, id) {
      if (this.environment.name !== 'client') return undefined;

      const file = normalizePath(relative(rootDir, id));
      const bundleName = BUNDLE_FILE.exec(file)?.[1];
      if (bundleName) {
        const bundle = bundleName[0].toUpperCase() + bundleName.slice(1);
        return `${code}
import { Bundles as __teactBundles, updateHotBundle as __teactUpdateBundle } from '/src/util/moduleLoader';
if (import.meta.hot) {
  import.meta.hot.accept((updated) => {
    if (updated && !__teactUpdateBundle(__teactBundles.${bundle}, updated)) window.location.reload();
  });
}`;
      }

      if (file.startsWith('src/hooks/') && file.endsWith('.ts')) {
        return transformHookModule(code, file);
      }

      if (!file.startsWith('src/components/') || !file.endsWith('.tsx')) return undefined;
      return transformComponentModule(code, file);
    },
  };
}

function transformHookModule(code: string, file: string) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  const functions = new Map<string, FunctionNode>();
  const imports = new Map<string, string>();
  const exports: { name: string; binding: string; modifiers: readonly ts.Modifier[] }[] = [];

  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      const bindings = statement.importClause?.namedBindings;
      const from = statement.moduleSpecifier.getText(source);
      if (statement.importClause?.name) imports.set(statement.importClause.name.text, from);
      if (bindings && ts.isNamedImports(bindings)) {
        bindings.elements.forEach(({ name, propertyName }) => {
          imports.set(name.text, `${from}:${propertyName?.text || name.text}`);
        });
      } else if (bindings && ts.isNamespaceImport(bindings)) {
        imports.set(bindings.name.text, from);
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
      functions.set(statement.name.text, statement);
      if (hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
        if (!HOOK_NAME.test(statement.name.text)) return undefined;
        exports.push({
          name: hasModifier(statement, ts.SyntaxKind.DefaultKeyword) ? 'default' : statement.name.text,
          binding: statement.name.text,
          modifiers: (ts.getModifiers(statement) || []).filter((modifier) => (
            modifier.kind === ts.SyntaxKind.ExportKeyword || modifier.kind === ts.SyntaxKind.DefaultKeyword
          )),
        });
      }
    } else if (
      !ts.isTypeAliasDeclaration(statement) && !ts.isInterfaceDeclaration(statement) && !ts.isEmptyStatement(statement)
    ) {
      return undefined;
    }
  }

  if (!exports.length) return undefined;

  let transformed = code;
  const modifiers = exports.flatMap((entry) => entry.modifiers).sort((a, b) => b.pos - a.pos);
  for (const modifier of modifiers) {
    transformed = transformed.slice(0, modifier.getStart(source)) + transformed.slice(modifier.end);
  }
  const implementations = exports.map(({ name, binding }) => `${JSON.stringify(name)}: ${binding}`).join(', ');
  const signature = exports.map(({ name, binding }) => [
    name, getHookSignature(functions.get(binding)!, functions, imports),
  ]);
  const wrappers = exports.map(({ name }, index) => `
const __teactHook${index} = (...args) => {
  __teactTrackHook(${JSON.stringify(`${file}#${name}`)});
  return __teactCells[${JSON.stringify(name)}].current(...args);
};
export { __teactHook${index} as ${name} };`).join('\n');

  return `${transformed}
import { trackHotHook as __teactTrackHook, refreshHotHook as __teactRefreshHook } from '/src/lib/teact/teact';
export const __teactHookImplementations = { ${implementations} };
const __teactInitialCells = () => Object.fromEntries(
  Object.entries(__teactHookImplementations).map(([name, current]) => [name, { current }]),
);
const __teactCells = import.meta.hot
  ? (import.meta.hot.data.teactHookCells ||= __teactInitialCells()) : __teactInitialCells();
${wrappers}
if (import.meta.hot) import.meta.hot.accept((updated) => {
  if (!updated) return;
  const reset = updated.__teactHookSignature !== __teactHookSignature;
  for (const [name, current] of Object.entries(updated.__teactHookImplementations)) {
    __teactCells[name].current = current;
    __teactRefreshHook(${JSON.stringify(file)} + '#' + name, reset);
  }
});
export const __teactHookSignature = ${JSON.stringify(JSON.stringify(signature))};`;
}

function transformComponentModule(code: string, file: string) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const functions = new Map<string, FunctionNode>();
  const bindings = new Map<string, ts.Expression>();
  const imports = new Map<string, string>();

  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      const namedBindings = statement.importClause?.namedBindings;
      const from = statement.moduleSpecifier.getText(source);
      if (statement.importClause?.name) imports.set(statement.importClause.name.text, from);
      if (namedBindings && ts.isNamespaceImport(namedBindings)) {
        imports.set(namedBindings.name.text, from);
      } else if (namedBindings) {
        namedBindings.elements.forEach(({ name, propertyName }) => {
          imports.set(name.text, `${from}:${propertyName?.text || name.text}`);
        });
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
      functions.set(statement.name.text, statement);
    } else if (ts.isVariableStatement(statement)) {
      if (
        !(statement.declarationList.flags & ts.NodeFlags.Const)
        && !statement.declarationList.declarations.every(({ name }) => (
          ts.isIdentifier(name) && name.text.startsWith('DEBUG_')
        ))
      ) return undefined;
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (!ts.isIdentifier(name) || !initializer) continue;
        bindings.set(name.text, initializer);
        if (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer)) {
          functions.set(name.text, initializer);
        }
      }
    } else if (
      !ts.isExportAssignment(statement) && !ts.isExportDeclaration(statement) && !ts.isTypeAliasDeclaration(statement)
      && !ts.isInterfaceDeclaration(statement) && !ts.isEnumDeclaration(statement) && !ts.isEmptyStatement(statement)
    ) {
      return undefined;
    }
  }

  const exported = new Map<string, ComponentSource>();
  const locals = new Map<string, ComponentSource>();
  const dependencies: string[] = [];
  let hasOtherExports = false;
  for (const name of new Set([...functions.keys(), ...bindings.keys()])) {
    if (!COMPONENT_NAME.test(name)) continue;
    const signature = getComponentSignature(name, functions, bindings, imports);
    if (signature !== undefined) locals.set(name, { binding: name, signature });
  }

  let transformed = code;
  for (const statement of source.statements) {
    if (ts.isExportAssignment(statement)) {
      if (statement.isExportEquals) return undefined;
      const { expression } = statement;
      const component = ts.isIdentifier(expression) ? locals.get(expression.text) : undefined;
      if (component) {
        exported.set('default', component);
      } else {
        const signature = getExpressionSignature(expression, functions, bindings, imports);
        if (signature === undefined) return undefined;
        const start = statement.getStart(source);
        const expressionStart = expression.getStart(source);
        transformed = `${code.slice(0, start)}const ${DEFAULT_COMPONENT} = ${code.slice(expressionStart)}
export default ${DEFAULT_COMPONENT};`;
        exported.set('default', { binding: DEFAULT_COMPONENT, signature });
      }
    } else if (ts.isExportDeclaration(statement) && !statement.isTypeOnly) {
      if (statement.moduleSpecifier || !statement.exportClause || !ts.isNamedExports(statement.exportClause)) {
        return undefined;
      }
      for (const { isTypeOnly, name, propertyName } of statement.exportClause.elements) {
        if (isTypeOnly) continue;
        const component = locals.get((propertyName || name).text);
        if (component) exported.set(name.text, component);
        else {
          hasOtherExports = true;
          dependencies.push(`export:${(propertyName || name).text}:${name.text}`);
        }
      }
    } else if (hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
      if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) continue;
      const names = ts.isVariableStatement(statement)
        ? statement.declarationList.declarations.map(({ name }) => (ts.isIdentifier(name) ? name.text : ''))
        : ts.isFunctionDeclaration(statement) ? [statement.name?.text || ''] : [''];
      for (const name of names) {
        const component = locals.get(name);
        if (!component) {
          hasOtherExports = true;
          continue;
        }
        exported.set(hasModifier(statement, ts.SyntaxKind.DefaultKeyword) ? 'default' : name, component);
      }
    }

    if (ts.isImportDeclaration(statement)) {
      dependencies.push(statement.getText(source));
    } else if (ts.isFunctionDeclaration(statement) && statement.name && !locals.has(statement.name.text)) {
      dependencies.push(statement.getText(source));
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !locals.has(declaration.name.text)) {
          dependencies.push(declaration.getText(source));
        }
      }
    } else if (ts.isEnumDeclaration(statement) || ts.isClassDeclaration(statement)) {
      dependencies.push(statement.getText(source));
    } else if (ts.isExportAssignment(statement) && ts.isIdentifier(statement.expression)
      && !locals.has(statement.expression.text)) {
      dependencies.push(statement.getText(source));
    }
  }

  if (!exported.size) return undefined;
  const exportedBindings = new Set(Array.from(exported.values(), ({ binding }) => binding));
  if (exportedBindings.size !== exported.size) return undefined;

  const entries = [
    ...exported,
    ...Array.from(locals).filter(([, { binding }]) => !exportedBindings.has(binding))
      .map(([name, component]) => [`local:${name}`, component] as const),
  ].map(([name, { binding, signature }]) => `[${JSON.stringify(name)}, ${binding}, ${JSON.stringify(signature)}]`);

  return `${transformed}
import { registerHotComponents as __teactRegister } from '/src/lib/teact/teact';
export const ${REFRESH_EXPORT} = [${entries.join(', ')}];
export const ${SIGNATURE_EXPORT} = ${JSON.stringify(hasOtherExports ? dependencies.join('\n') : '')};
if (import.meta.hot) {
  if (!import.meta.hot.data.teactRefresh) {
    import.meta.hot.data.teactRefresh = true;
    __teactRegister(${JSON.stringify(file)}, ${REFRESH_EXPORT});
  }
  import.meta.hot.accept((updated) => {
    if (!updated) return;
    const next = updated.${REFRESH_EXPORT};
    if (updated.${SIGNATURE_EXPORT} !== ${SIGNATURE_EXPORT}
      || !next || JSON.stringify(next.filter(([name]) => !name.startsWith('local:')).map(([name]) => name).sort())
      !== ${JSON.stringify(JSON.stringify([...exported.keys()].sort()))}) {
      window.location.reload();
      return;
    }
    __teactRegister(${JSON.stringify(file)}, next);
  });
}`;
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind) {
  return ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((modifier) => modifier.kind === kind);
}

function getComponentSignature(
  name: string, functions: Map<string, FunctionNode>, bindings: Map<string, ts.Expression>,
  imports: Map<string, string>,
): string | undefined {
  const fn = functions.get(name);
  if (fn) return getHookSignature(fn, functions, imports);
  const initializer = bindings.get(name);
  return initializer && getExpressionSignature(initializer, functions, bindings, imports);
}

function getExpressionSignature(
  expression: ts.Expression, functions: Map<string, FunctionNode>, bindings: Map<string, ts.Expression>,
  imports: Map<string, string>,
): string | undefined {
  if (ts.isArrowFunction(expression) || ts.isFunctionExpression(expression)) {
    return getHookSignature(expression, functions, imports);
  }
  if (!ts.isCallExpression(expression) || !expression.arguments.length) return undefined;

  const { expression: callee, arguments: [component, debugKey] } = expression;
  if (ts.isIdentifier(callee) && callee.text === 'memo' && imports.has('memo')) {
    if (expression.arguments.length > 2 || (debugKey && !ts.isStringLiteral(debugKey))) return undefined;
    const signature = ts.isIdentifier(component)
      ? getComponentSignature(component.text, functions, bindings, imports)
      : getExpressionSignature(component, functions, bindings, imports);
    return signature === undefined ? undefined : `memo:${signature}`;
  }
  if (
    expression.arguments.length === 1
    && ts.isCallExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === 'withGlobal'
    && imports.has('withGlobal') && ts.isIdentifier(component) && functions.has(component.text)
  ) {
    const signature = getComponentSignature(component.text, functions, bindings, imports);
    return signature === undefined ? undefined : `withGlobal:${signature}`;
  }
  return undefined;
}

function getHookSignature(
  fn: FunctionNode, functions: Map<string, FunctionNode>, imports: Map<string, string>,
) {
  const calls: string[] = [];
  const visited = new Set<FunctionNode>();

  function visitFunction(current: FunctionNode) {
    if (!current.body || visited.has(current)) return;
    visited.add(current);
    visit(current.body);
    visited.delete(current);
  }

  function visit(node: ts.Node) {
    if (ts.isFunctionLike(node)) return;

    ts.forEachChild(node, visit);

    if (ts.isCallExpression(node)) {
      const { expression } = node;
      const name = ts.isIdentifier(expression) ? expression.text
        : ts.isPropertyAccessExpression(expression) ? expression.name.text : '';
      const imported = ts.isPropertyAccessExpression(expression)
        ? imports.get(expression.expression.getText()) : imports.get(name);
      if (HOOK_NAME.test(name) || (imported && HOOK_NAME.test(imported.split(':').at(-1)!))) {
        const binding = ts.isVariableDeclaration(node.parent) ? node.parent.name.getText().replace(/\s+/g, '') : '';
        const hookName = imported?.split(':').at(-1) || name;
        const initial = hookName === 'useState' || hookName === 'useRef' ? node.arguments[0]?.getText() : undefined;
        calls.push(JSON.stringify([expression.getText(), imported, binding, initial]));
        const local = functions.get(name);
        if (local) visitFunction(local);
      }
    }
  }

  visitFunction(fn);
  return calls.join('\n');
}
