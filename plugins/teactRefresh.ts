import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import ts from 'typescript';
import { normalizePath, type Plugin } from 'vite';

const COMPONENT_NAME = /^[A-Z]/;
const HOOK_NAME = /^use[A-Z]/;
const BUNDLE_FILE = /^src\/bundles\/(auth|main|extra|calls|stars|editor|wallet|stories)\.ts$/;
const REFRESH_EXPORT = '__teactRefreshComponents';
const SIGNATURE_EXPORT = '__teactRefreshDependencies';
const DEFAULT_COMPONENT = '__teactRefreshDefault';
const REFRESH_RESET = '__teactRefreshReset';

function getShouldReset(code: string) {
  return /^\s*\/\/\s*@refresh reset\s*$/m.test(code) || /^\s*\/\*\s*@refresh reset\s*\*\//m.test(code);
}

type FunctionNode = ts.ArrowFunction | ts.FunctionDeclaration | ts.FunctionExpression;

interface ComponentSource {
  binding: string;
  signature: string;
}

export default function buildTeactRefreshPlugin(rootDir: string): Plugin {
  const actionModules = new Set<string>();
  const componentSources = new Map<string, { code: string; signature: string }>();
  const invalidFiles = new Set<string>();
  const typeModuleShapes = new Map<string, string>();
  return {
    name: 'telegram:teact-refresh',
    apply: 'serve',
    enforce: 'pre',
    async transform(code, id) {
      if (this.environment.name !== 'client') return undefined;

      const file = normalizePath(relative(rootDir, id));
      if (file.startsWith('src/') && file.endsWith('.ts')) {
        const shape = getTypeModuleShape(code, file, true);
        if (shape?.hasTypes) typeModuleShapes.set(normalizePath(id), shape.runtime);
        else typeModuleShapes.delete(normalizePath(id));
      }
      const bundleName = BUNDLE_FILE.exec(file)?.[1];
      if (bundleName) {
        const bundle = bundleName[0].toUpperCase() + bundleName.slice(1);
        return `${code}
import { Bundles as __teactBundles, updateHotBundle as __teactUpdateBundle } from '/src/util/moduleLoader';
if (import.meta.hot) {
  import.meta.hot.accept((updated) => {
    if (updated && !__teactUpdateBundle(__teactBundles.${bundle}, updated)) {
      import.meta.hot.invalidate('Bundle exports changed: ${file}');
    }
  });
}`;
      }

      if (file.startsWith('src/') && /\.tsx?$/.test(file)) {
        const actions = transformActionRegistrations(code, file, actionModules.has(file));
        if (actions) {
          actionModules.add(file);
          return actions;
        }
      }

      if (file.startsWith('src/') && /\/use[A-Z][^/]*\.tsx?$/.test(file)) {
        return transformHookModule(code, file);
      }

      if (file.startsWith('src/') && file.endsWith('.ts')) {
        return transformFunctionModule(code, file);
      }

      if (!file.startsWith('src/components/') || !file.endsWith('.tsx')) return undefined;
      const reexports = await transformComponentReexports(code, file, async (specifier) => {
        const resolved = await this.resolve(specifier, id, { skipSelf: true });
        if (!resolved || !resolved.id.endsWith('.tsx')) return undefined;
        try {
          return await readFile(resolved.id, 'utf8');
        } catch {
          return undefined;
        }
      });
      if (reexports) return reexports;
      const component = transformComponentModule(code, file);
      if (component) componentSources.set(normalizePath(id), { code, signature: getRefreshSignature(component) });
      else if (componentSources.delete(normalizePath(id))) {
        // Vite only propagates invalidation while the updated module is self-accepting
        return `${code}
if (import.meta.hot) {
  import.meta.hot.accept(() => import.meta.hot.invalidate(${JSON.stringify(`Unsupported component: ${file}`)}));
}`;
      }
      return component;
    },
    async hotUpdate({ type, file, timestamp, modules, read }) {
      if (this.environment.name !== 'client' || type !== 'update') return;
      const relativeFile = normalizePath(relative(rootDir, file));
      const key = normalizePath(file);
      const previousTypeShape = typeModuleShapes.get(normalizePath(file));
      const isComponent = relativeFile.startsWith('src/components/') && file.endsWith('.tsx') && modules.length;
      if (previousTypeShape !== undefined || isComponent) {
        const next = await read();
        const error = getComponentSyntaxError(next, relativeFile);
        if (error) {
          invalidFiles.add(key);
          this.environment.hot.send({ type: 'custom', event: 'teact:syntax-error', data: { file: key, error } });
          return [];
        }
        if (invalidFiles.delete(key)) {
          this.environment.hot.send({ type: 'custom', event: 'teact:syntax-clear', data: { file: key } });
          if (isComponent && componentSources.get(key)?.code === next) return [];
        }
      }
      if (previousTypeShape !== undefined) {
        const next = await read();
        const shape = getTypeModuleShape(next, relativeFile);
        if (shape?.runtime === previousTypeShape) {
          return [];
        }
      }
      if (modules.length !== 1) return;
      const module = modules[0];
      const previous = componentSources.get(normalizePath(file));
      if (!previous || !module.isSelfAccepting || module.id !== normalizePath(file)) return;

      const next = await read();
      if (previous.code === next || getComponentSourceShape(previous.code) !== getComponentSourceShape(next)) return;
      const updated = transformComponentModule(next, normalizePath(relative(rootDir, file)));
      if (!updated || getRefreshSignature(updated) !== previous.signature) return;

      this.environment.moduleGraph.invalidateModule(module, new Set(), timestamp, true);
      this.environment.hot.send({
        type: 'update',
        updates: [{
          type: 'js-update',
          path: module.url,
          acceptedPath: module.url,
          timestamp,
          explicitImportRequired: false,
          isWithinCircularImport: false,
        }],
      });
      return [];
    },
  };
}

function getTypeModuleShape(code: string, file: string, onlyWithTypes = false) {
  if (onlyWithTypes && !/\b(?:type|interface)\b/.test(code)) return undefined;
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  if ((source as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics.length) {
    return undefined;
  }

  const runtimeStatements = source.statements.filter((statement) => !(
    ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)
    || (ts.isImportDeclaration(statement) && statement.importClause?.isTypeOnly)
    || (ts.isExportDeclaration(statement) && statement.isTypeOnly)
  ));
  if (onlyWithTypes && runtimeStatements.length === source.statements.length) return undefined;
  return {
    hasTypes: runtimeStatements.length !== source.statements.length,
    runtime: ts.createPrinter().printFile(ts.factory.updateSourceFile(source, runtimeStatements)),
  };
}

function getComponentSyntaxError(code: string, file: string) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const [error] = (source as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics;
  if (!error) return undefined;

  const { line, character } = source.getLineAndCharacterOfPosition(error.start || 0);
  const lines = code.split(/\r?\n/);
  const width = String(Math.min(lines.length, line + 3)).length;
  const frame: string[] = [];
  for (let index = Math.max(0, line - 2); index < Math.min(lines.length, line + 3); index++) {
    frame.push(`${index === line ? '>' : ' '} ${String(index + 1).padStart(width)} | ${lines[index]}`);
    if (index === line) frame.push(`  ${' '.repeat(width)} | ${' '.repeat(character)}^`);
  }
  return {
    message: ts.flattenDiagnosticMessageText(error.messageText, '\n'),
    plugin: 'teact-refresh',
    loc: { file, line: line + 1, column: character + 1 },
    frame: frame.join('\n') + '\n',
    stack: '',
  };
}

function getRefreshSignature(component: string) {
  const prefixes = [`export const ${SIGNATURE_EXPORT} =`, `export const ${REFRESH_RESET} =`];
  return component.split('\n').filter((line) => prefixes.some((prefix) => line.startsWith(prefix))).join('\n');
}

function getComponentSourceShape(code: string) {
  const source = ts.createSourceFile('component.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const edits: { start: number; end: number; replacement: string }[] = [];
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && statement.importClause) {
      const { name, namedBindings } = statement.importClause;
      const bindings = namedBindings && ts.isNamedImports(namedBindings) ? namedBindings.elements : [];
      if (name?.text !== 'memo' && name?.text !== 'withGlobal'
        && !bindings.some((item) => ['memo', 'withGlobal'].includes(item.name.text))) {
        edits.push({ start: statement.getStart(source), end: statement.end, replacement: '' });
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.body) {
      const isComponent = statement.name
        ? COMPONENT_NAME.test(statement.name.text) : hasModifier(statement, ts.SyntaxKind.DefaultKeyword);
      if (isComponent) {
        edits.push({ start: statement.body.getStart(source), end: statement.body.end, replacement: '{}' });
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (ts.isIdentifier(name) && COMPONENT_NAME.test(name.text) && initializer
          && (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))) {
          edits.push({
            start: initializer.body.getStart(source),
            end: initializer.body.end,
            replacement: ts.isBlock(initializer.body) ? '{}' : 'undefined',
          });
        }
      }
    }
  }
  let shape = code;
  for (const { start, end, replacement } of edits.sort((a, b) => b.start - a.start)) {
    shape = `${shape.slice(0, start)}${replacement}${shape.slice(end)}`;
  }
  const directives = code.match(/@(?:jsx\w*|refresh)\b[^\n*]*/g) || [];
  const parsed = ts.createSourceFile('component.tsx', shape, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  return JSON.stringify([ts.createPrinter({ removeComments: true }).printFile(parsed), directives]);
}

function transformActionRegistrations(code: string, file: string, wasActionModule: boolean) {
  if (!wasActionModule && !code.includes('addActionHandler') && !code.includes('addTabStateResetterAction')) {
    return undefined;
  }
  if (code.includes('__teactHotActions')) return undefined;

  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const names = new Set<string>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const { name, propertyName } of bindings.elements) {
      const imported = (propertyName || name).text;
      if (imported === 'addActionHandler' || imported === 'addTabStateResetterAction') names.add(name.text);
    }
  }
  if (!names.size && !wasActionModule) return undefined;

  const sites: string[] = [];
  const counts = new Map<string, number>();
  const edits: { position: number; end?: number; text: string }[] = [];
  const deferredActions: string[] = [];
  const topLevelFunctions = new Set(source.statements.flatMap((statement) => (
    ts.isFunctionDeclaration(statement) && statement.name ? [statement.name.text] : []
  )));
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && names.has(node.expression.text)
      && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
      const name = node.arguments[0].text;
      const count = counts.get(name) || 0;
      counts.set(name, count + 1);
      const site = `${name}:${count}`;
      sites.push(site);
      if (ts.isExpressionStatement(node.parent) && node.parent.parent === source
        && node.expression.text === 'addActionHandler' && node.arguments.length === 2) {
        edits.push({
          position: node.expression.getStart(source), end: node.expression.end, text: '__teactHotActions.set',
        });
        edits.push({ position: node.arguments[0].getStart(source), text: `${JSON.stringify(site)}, ` });
        ts.forEachChild(node, visit);
        return;
      }
      let parent = node.parent;
      while (parent && !ts.isSourceFile(parent) && !ts.isFunctionLike(parent)) parent = parent.parent;
      const handler = node.arguments[1];
      if (parent && ts.isFunctionLike(parent) && handler && ts.isIdentifier(handler)
        && topLevelFunctions.has(handler.text) && node.expression.text === 'addActionHandler') {
        deferredActions.push(
          `__teactHotActions.refresh(${JSON.stringify(site)}, ${JSON.stringify(node.getText(source))}, `
          + `${JSON.stringify(name)}, ${handler.text});`,
        );
      }
      edits.push({
        position: node.getStart(source),
        text: `__teactHotActions.run(${JSON.stringify(site)}, ${JSON.stringify(node.getText(source))}, () => `,
      });
      edits.push({ position: node.end, text: ')' });
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  if (!sites.length && !wasActionModule) return undefined;

  const sharedSource = source.statements.filter((statement) => !(
    ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression)
    && ts.isIdentifier(statement.expression.expression) && names.has(statement.expression.expression.text)
  )).map((statement) => statement.getText(source)).join('\n');
  const sharedHash = createHash('sha256').update(sharedSource).digest('hex');
  const sourceHash = createHash('sha256').update(code).digest('hex');
  const exportsHash = createHash('sha256').update(source.statements.filter((statement) => (
    hasModifier(statement, ts.SyntaxKind.ExportKeyword)
    && !ts.isTypeAliasDeclaration(statement) && !ts.isInterfaceDeclaration(statement)
  )).map((statement) => statement.getText(source)).join('\n')).digest('hex');

  let transformed = code;
  for (const { position, end, text } of edits.sort((a, b) => b.position - a.position)) {
    transformed = transformed.slice(0, position) + text + transformed.slice(end ?? position);
  }
  return `import { createHotActions as __teactCreateHotActions } from '/src/lib/teact/teactn';
const __teactActionData = import.meta.hot?.data || {};
const __teactRefreshAll = __teactActionData.teactActionSource === ${JSON.stringify(sourceHash)};
__teactActionData.teactActionSource = ${JSON.stringify(sourceHash)};
const __teactHotActions = __teactCreateHotActions(
  (__teactActionData.teactActionSlots ||= new Map()), __teactRefreshAll, ${JSON.stringify(sharedHash)});
${transformed}
${deferredActions.join('\n')}
__teactHotActions.finish(${JSON.stringify(sites)});
export const __teactActionExports = ${JSON.stringify(exportsHash)};
if (import.meta.hot) import.meta.hot.accept((updated) => {
  if (updated && updated.__teactActionExports !== __teactActionExports) {
    import.meta.hot.invalidate('Action module exports changed');
  }
});`;
}

function transformFunctionModule(code: string, file: string) {
  if (code.includes('import.meta') || code.includes('__teactFunction')) return undefined;
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  const exports: { name: string; implementation: string; source: string }[] = [];
  const edits: { start: number; end: number; replacement: string }[] = [];
  const stateNames = new Set<string>();
  const stateDeclarations = new Map<ts.VariableDeclaration, string>();
  const stateBindings = new Set<string>();
  const stableExports = new Map<string, string>();
  const effects: ts.ExpressionStatement[] = [];
  const memoizedImports = new Set<string>();

  function getBindingNames(name: ts.BindingName): string[] {
    if (ts.isIdentifier(name)) return [name.text];
    return name.elements.flatMap((element) => ts.isBindingElement(element) ? getBindingNames(element.name) : []);
  }

  function isStateReference(expression: ts.Expression): boolean {
    if (ts.isIdentifier(expression)) return stateBindings.has(expression.text);
    return ts.isPropertyAccessExpression(expression) && !expression.questionDotToken
      && isStateReference(expression.expression);
  }

  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)
      && /(?:^|\/)memoized(?:\.ts)?$/.test(statement.moduleSpecifier.text) && statement.importClause?.name) {
      memoizedImports.add(statement.importClause.name.text);
    }
    if (!ts.isVariableStatement(statement)) continue;
    const isExported = hasModifier(statement, ts.SyntaxKind.ExportKeyword);
    const declarations = statement.declarationList.declarations;
    if (declarations.length !== 1) continue;
    const declaration = declarations[0];
    if (!(statement.declarationList.flags & ts.NodeFlags.Const)) {
      if (!isExported && ts.isIdentifier(declaration.name)) stateNames.add(declaration.name.text);
      continue;
    }
    if (isExported && !(declaration.initializer && ts.isCallExpression(declaration.initializer)
      && ts.isIdentifier(declaration.initializer.expression)
      && ['createSignal', 'createCallbackManager'].includes(declaration.initializer.expression.text))) continue;
    if (declaration.initializer && (ts.isNewExpression(declaration.initializer)
      || ts.isCallExpression(declaration.initializer)
      || ts.isObjectLiteralExpression(declaration.initializer)
      || ts.isArrayLiteralExpression(declaration.initializer))) {
      stateDeclarations.set(declaration, declaration.name.getText(source).replace(/\s+/g, ''));
      getBindingNames(declaration.name).forEach((name) => stateBindings.add(name));
    }
  }
  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement) && !statement.isTypeOnly && !statement.moduleSpecifier
      && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const { name, propertyName, isTypeOnly } of statement.exportClause.elements) {
        const binding = (propertyName || name).text;
        if (!isTypeOnly && stateBindings.has(binding)) stableExports.set(name.text, binding);
      }
    } else if (ts.isVariableStatement(statement) && hasModifier(statement, ts.SyntaxKind.ExportKeyword)
      && statement.declarationList.declarations.length === 1) {
      for (const declaration of statement.declarationList.declarations) {
        if (stateDeclarations.has(declaration)) {
          getBindingNames(declaration.name).forEach((name) => stableExports.set(name, name));
        } else if (ts.isIdentifier(declaration.name) && declaration.initializer
          && isStateReference(declaration.initializer)) {
          stableExports.set(declaration.name.text, declaration.name.text);
        }
      }
    }
  }
  const hasState = Boolean(stateNames.size || stateDeclarations.size);

  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) continue;
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)
      || ts.isEmptyStatement(statement)) continue;
    if (ts.isExportDeclaration(statement) && statement.isTypeOnly) continue;
    if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && statement.exportClause
      && ts.isNamedExports(statement.exportClause) && statement.exportClause.elements.every(({ name, isTypeOnly }) => (
      isTypeOnly || stableExports.has(name.text)
    ))) continue;

    const isExported = hasModifier(statement, ts.SyntaxKind.ExportKeyword);
    if (hasModifier(statement, ts.SyntaxKind.DefaultKeyword)) return undefined;
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
      if (!isExported) continue;
      const { name } = statement;
      if (COMPONENT_NAME.test(name.text) || HOOK_NAME.test(name.text)) return undefined;
      const implementation = `__teactFunctionImpl${exports.length}`;
      exports.push({ name: name.text, implementation, source: statement.getText(source) });
      edits.push({ start: name.getStart(source), end: name.end, replacement: implementation });
    } else if (ts.isVariableStatement(statement) && hasState && !isExported
      && statement.declarationList.declarations.length === 1
      && ts.isIdentifier(statement.declarationList.declarations[0].name)
      && stateNames.has(statement.declarationList.declarations[0].name.text)) {
      const declaration = statement.declarationList.declarations[0];
      const name = declaration.name.getText(source);
      const target = `__teactModuleState[${JSON.stringify(name)}]`;
      edits.push({
        start: statement.getStart(source),
        end: declaration.initializer?.getStart(source) || statement.end,
        replacement: `if (!Object.hasOwn(__teactModuleState, ${JSON.stringify(name)})) ${target} = `,
      });
      if (!declaration.initializer) edits[edits.length - 1].replacement += 'undefined;';
    } else if (ts.isVariableStatement(statement) && (statement.declarationList.flags & ts.NodeFlags.Const)) {
      for (const declaration of statement.declarationList.declarations) {
        const { name, initializer } = declaration;
        const stateKey = stateDeclarations.get(declaration);
        if (hasState && stateKey && initializer) {
          const target = `__teactModuleState[${JSON.stringify(stateKey)}]`;
          edits.push({
            start: initializer.getStart(source), end: initializer.getStart(source),
            replacement: `(Object.hasOwn(__teactModuleState, ${JSON.stringify(stateKey)}) ? ${target} : (${target} = `,
          });
          edits.push({ start: initializer.end, end: initializer.end, replacement: '))' });
          continue;
        }
        if (isExported && ts.isIdentifier(name) && stableExports.has(name.text)) continue;
        if (hasState && !isExported && ts.isIdentifier(name) && initializer) continue;
        const isMemoizedFunction = initializer && ts.isCallExpression(initializer)
          && ts.isIdentifier(initializer.expression) && memoizedImports.has(initializer.expression.text);
        if (!ts.isIdentifier(name) || !initializer
          || (!ts.isArrowFunction(initializer) && !ts.isFunctionExpression(initializer) && !isMemoizedFunction)) {
          return undefined;
        }
        if (!isExported) continue;
        if (COMPONENT_NAME.test(name.text) || HOOK_NAME.test(name.text)) return undefined;
        const implementation = `__teactFunctionImpl${exports.length}`;
        exports.push({ name: name.text, implementation, source: initializer.getText(source) });
        edits.push({ start: name.getStart(source), end: name.end, replacement: implementation });
      }
    } else if (hasState && ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression)) {
      effects.push(statement);
      continue;
    } else return undefined;

    const isStableExport = ts.isVariableStatement(statement) && statement.declarationList.declarations.length === 1
      && (stateDeclarations.has(statement.declarationList.declarations[0])
        || (ts.isIdentifier(statement.declarationList.declarations[0].name)
          && stableExports.has(statement.declarationList.declarations[0].name.getText(source))));
    if (isExported && !isStableExport) {
      const modifier = ts.getModifiers(statement)!.find((item) => item.kind === ts.SyntaxKind.ExportKeyword)!;
      edits.push({ start: modifier.getStart(source), end: modifier.end, replacement: '' });
    }
  }

  if (!exports.length && !stableExports.size) return undefined;
  if (stateNames.size) {
    const host = ts.createCompilerHost({ noLib: true, noResolve: true });
    host.getSourceFile = (name) => (name === file ? source : undefined);
    const checker = ts.createProgram([file], { noLib: true, noResolve: true }, host).getTypeChecker();
    const symbols = new Map<ts.Symbol, string>();
    for (const statement of source.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !stateNames.has(declaration.name.text)) continue;
        const symbol = checker.getSymbolAtLocation(declaration.name);
        if (symbol) symbols.set(symbol, declaration.name.text);
      }
    }
    function visit(node: ts.Node) {
      if (ts.isIdentifier(node) && !(ts.isVariableDeclaration(node.parent) && node.parent.name === node)) {
        const shorthand = ts.isShorthandPropertyAssignment(node.parent);
        const symbol = shorthand
          ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node);
        const name = symbol && symbols.get(symbol);
        if (name) {
          const target = `__teactModuleState[${JSON.stringify(name)}]`;
          edits.push({
            start: node.getStart(source), end: node.end,
            replacement: shorthand ? `${name}: ${target}` : target,
          });
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  effects.forEach((effect, index) => {
    const call = effect.expression as ts.CallExpression;
    const callee = call.expression;
    if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)
      && callee.expression.text === 'window' && ['setInterval', 'setTimeout'].includes(callee.name.text)) {
      const clear = callee.name.text === 'setInterval' ? 'clearInterval' : 'clearTimeout';
      edits.push({
        start: callee.getStart(source), end: callee.end,
        replacement: `((...args) => { const timer = window.${callee.name.text}(...args);`
          + ` return () => window.${clear}(timer); })`,
      });
    }
    if (ts.isPropertyAccessExpression(callee) && !callee.questionDotToken && callee.name.text === 'addEventListener'
      && ts.isIdentifier(callee.expression)
      && (stateBindings.has(callee.expression.text) || ['window', 'document'].includes(callee.expression.text))) {
      edits.push({
        start: callee.getStart(source), end: callee.end,
        replacement: `__teactAddEventListener.bind(undefined, ${callee.expression.text})`,
      });
    }
    edits.push({
      start: effect.getStart(source), end: effect.getStart(source), replacement: `const __teactEffect${index} = `,
    });
    edits.push({
      start: effect.end, end: effect.end,
      replacement: `\nif (typeof __teactEffect${index} === 'function') __teactCleanups.push(__teactEffect${index});`,
    });
  });
  let transformed = code;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    transformed = transformed.slice(0, edit.start) + edit.replacement + transformed.slice(edit.end);
  }
  const implementations = exports.map(({ name, implementation }) => (
    `${JSON.stringify(name)}: ${implementation}`
  )).join(', ');
  const wrappers = exports.map(({ name, implementation }) => `
export function ${name}(...args) {
  globalThis.__teactTrackDependency?.(${JSON.stringify(`${file}#${name}`)}, true);
  return (__teactFunctionCells?.[${JSON.stringify(name)}] || ${implementation}).apply(this, args);
}`).join('\n');
  const sharedSource = source.statements.filter((statement) => !(
    hasModifier(statement, ts.SyntaxKind.ExportKeyword)
    && (ts.isFunctionDeclaration(statement) || ts.isVariableStatement(statement))
  )).map((statement) => statement.getText(source)).join('\n');
  const signatures = Object.fromEntries(exports.map(({ name, source: functionSource }) => [
    name, createHash('sha256').update(sharedSource).update(functionSource).digest('hex'),
  ]));
  const names = JSON.stringify(exports.map(({ name }) => name).sort());
  const stableValues = Array.from(stableExports, ([name, binding]) => `${JSON.stringify(name)}: ${binding}`).join(', ');
  const asyncAccepts = file.endsWith('.async.ts') ? getAsyncModuleAccepts(source, stateNames) : '';

  const statePrelude = hasState ? `const __teactModuleState = import.meta.hot
  ? (import.meta.hot.data.teactModuleState ||= {}) : {};
const __teactCleanups = [];
function __teactAddEventListener(target, ...args) {
  target.addEventListener(...args);
  return () => target.removeEventListener(...args);
}
if (import.meta.hot) import.meta.hot.dispose(() => __teactCleanups.forEach((cleanup) => cleanup()));
` : '';
  return `${statePrelude}${transformed}
export const __teactFunctionImplementations = { ${implementations} };
export const __teactStableExports = { ${stableValues} };
export const __teactFunctionSignatures = ${JSON.stringify(signatures)};
var __teactFunctionCells = import.meta.hot
  ? (import.meta.hot.data.teactFunctionCells ||= { ...__teactFunctionImplementations })
  : __teactFunctionImplementations;
${wrappers}
if (import.meta.hot) import.meta.hot.accept((updated) => {
  if (!updated) return;
  const next = updated.__teactFunctionImplementations;
  const stable = updated.__teactStableExports;
  if (!next || !stable || JSON.stringify(Object.keys(next).sort()) !== ${JSON.stringify(names)}
    || Object.keys(__teactStableExports).sort().join() !== Object.keys(stable).sort().join()
    || Object.keys(stable).some((name) => !Object.is(__teactStableExports[name], stable[name]))) {
    import.meta.hot.invalidate(${JSON.stringify(`Function exports changed: ${file}`)});
    return;
  }
  Object.assign(__teactFunctionCells, next);
  for (const name of Object.keys(next)) {
    if (updated.__teactFunctionSignatures[name] !== __teactFunctionSignatures[name]) {
      globalThis.__teactRefreshDependency?.(${JSON.stringify(file)} + '#' + name, false);
    }
  }
});
${asyncAccepts}`;
}

function getAsyncModuleAccepts(source: ts.SourceFile, stateNames: Set<string>) {
  const accepts: string[] = [];
  function visit(node: ts.Node) {
    if (ts.isFunctionLike(node) && 'body' in node && node.body && ts.isBlock(node.body)) {
      const assignments: ts.BinaryExpression[] = [];
      function collect(current: ts.Node) {
        if (ts.isFunctionLike(current)) return;
        if (ts.isExpressionStatement(current) && ts.isBinaryExpression(current.expression)
          && current.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken
          && ts.isIdentifier(current.expression.left)) assignments.push(current.expression);
        ts.forEachChild(current, collect);
      }
      collect(node.body);
      for (const assignment of assignments) {
        const { left, right } = assignment;
        if (!ts.isIdentifier(left) || !stateNames.has(left.text) || !ts.isCallExpression(right)
          || !ts.isPropertyAccessExpression(right.expression) || right.expression.name.text !== 'then'
          || !ts.isCallExpression(right.expression.expression)) continue;
        const dynamicImport = right.expression.expression;
        const [select] = right.arguments;
        if (dynamicImport.expression.kind !== ts.SyntaxKind.ImportKeyword || dynamicImport.arguments.length !== 1
          || !ts.isStringLiteral(dynamicImport.arguments[0]) || !select || !ts.isArrowFunction(select)
          || !ts.isPropertyAccessExpression(select.body) || select.body.name.text !== 'default'
          || !ts.isIdentifier(select.body.expression) || select.parameters.length !== 1
          || !ts.isIdentifier(select.parameters[0].name)
          || select.body.expression.text !== select.parameters[0].name.text) continue;
        const value = assignments.find(({ right: valueRight }) => ts.isAwaitExpression(valueRight)
          && ts.isIdentifier(valueRight.expression) && valueRight.expression.text === left.text);
        if (!value || !ts.isIdentifier(value.left) || !stateNames.has(value.left.text)) continue;
        const promiseKey = JSON.stringify(left.text);
        const valueKey = JSON.stringify(value.left.text);
        const specifier = dynamicImport.arguments[0].getText(source);
        accepts.push(`if (import.meta.hot) import.meta.hot.accept(${specifier}, (updated) => {
  if (!updated || !__teactModuleState[${promiseKey}]) return;
  __teactModuleState[${valueKey}] = updated.default;
  __teactModuleState[${promiseKey}] = Promise.resolve(updated.default);
});`);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return accepts.join('\n');
}

async function transformComponentReexports(
  code: string, file: string, resolveSource: (specifier: string) => Promise<string | undefined>,
) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const exports: { name: string; imported: string; path: string; specifier: string }[] = [];

  for (const statement of source.statements) {
    if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)
      || ts.isEmptyStatement(statement)) continue;
    if (!ts.isExportDeclaration(statement)) return undefined;
    if (statement.isTypeOnly) continue;
    if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) return undefined;
    const specifier = statement.moduleSpecifier.text;
    const path = statement.moduleSpecifier.getText(source);
    if (!statement.exportClause) {
      const target = await resolveSource(specifier);
      const names = target ? getComponentStarExports(target) : undefined;
      if (!names?.length) return undefined;
      names.forEach((name) => exports.push({ name, imported: name, path, specifier }));
      continue;
    }
    if (!ts.isNamedExports(statement.exportClause)) return undefined;

    for (const { name, propertyName, isTypeOnly } of statement.exportClause.elements) {
      if (isTypeOnly) continue;
      if (!COMPONENT_NAME.test(name.text)) return undefined;
      const imported = (propertyName || name).text;
      exports.push({
        name: name.text,
        imported,
        path,
        specifier,
      });
    }
  }

  if (!exports.length) return undefined;
  if (new Set(exports.map(({ name }) => name)).size !== exports.length) return undefined;

  for (const { imported, specifier } of exports) {
    const target = await resolveSource(specifier);
    if (!target || !isComponentExport(target, imported)) return undefined;
  }

  const imports = exports.map(({ imported, path }, index) => (
    `import { ${imported} as __teactSource${index} } from ${path};`
  )).join('\n');
  const targets = exports.map(({ name }, index) => `${JSON.stringify(name)}: __teactSource${index}`).join(', ');
  const wrappers = exports.map(({ name }, index) => `
function __teactForward${index}(props) {
  return __teactCreateElement(__teactTargets[${JSON.stringify(name)}], props);
}
export { __teactForward${index} as ${name} };`).join('\n');
  const entries = exports.map(({ name }, index) => (
    `[${JSON.stringify(name)}, __teactForward${index}, '']`
  )).join(', ');

  return `${imports}
import { createElement as __teactCreateElement, registerHotComponents as __teactRegister } from '/src/lib/teact/teact';
const __teactInitialTargets = { ${targets} };
const __teactTargets = import.meta.hot
  ? (import.meta.hot.data.teactReexportTargets ||= __teactInitialTargets) : __teactInitialTargets;
${wrappers}
export const __teactReexportTargets = __teactInitialTargets;
export const ${REFRESH_EXPORT} = [${entries}];
export const ${SIGNATURE_EXPORT} = '';
if (import.meta.hot) {
  if (!import.meta.hot.data.teactRefresh) {
    import.meta.hot.data.teactRefresh = true;
    __teactRegister(${JSON.stringify(file)}, ${REFRESH_EXPORT});
  }
  import.meta.hot.accept((updated) => {
    if (!updated) return;
    const next = updated.${REFRESH_EXPORT};
    const targets = updated.__teactReexportTargets;
    if (!next || !targets || JSON.stringify(Object.keys(targets).sort()) !== ${JSON.stringify(
      JSON.stringify(exports.map(({ name }) => name).sort()),
    )}) {
      import.meta.hot.invalidate(${JSON.stringify(`Re-export names changed: ${file}`)});
      return;
    }
    Object.assign(__teactTargets, targets);
    __teactRegister(${JSON.stringify(file)}, next);
  });
}`;
}

function getComponentStarExports(code: string) {
  const source = ts.createSourceFile('component.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names: string[] = [];
  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement)) {
      if (statement.isTypeOnly) continue;
      if (statement.moduleSpecifier || !statement.exportClause || !ts.isNamedExports(statement.exportClause)) {
        return undefined;
      }
      for (const { name, isTypeOnly } of statement.exportClause.elements) {
        if (!isTypeOnly && name.text !== 'default') names.push(name.text);
      }
    } else if (hasModifier(statement, ts.SyntaxKind.ExportKeyword)
      && !hasModifier(statement, ts.SyntaxKind.DefaultKeyword)
      && !ts.isInterfaceDeclaration(statement) && !ts.isTypeAliasDeclaration(statement)) {
      if (ts.isFunctionDeclaration(statement) && statement.name) names.push(statement.name.text);
      else if (ts.isVariableStatement(statement)) {
        for (const { name } of statement.declarationList.declarations) {
          if (!ts.isIdentifier(name)) return undefined;
          names.push(name.text);
        }
      } else return undefined;
    }
  }
  return names.every((name) => COMPONENT_NAME.test(name) && isComponentExport(code, name)) ? names : undefined;
}

function isComponentExport(code: string, name: string) {
  const source = ts.createSourceFile('component.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const functions = new Set<string>();
  const exports = new Set<string>();
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.body) {
      if (statement.name) functions.add(statement.name.text);
      if (hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
        exports.add(hasModifier(statement, ts.SyntaxKind.DefaultKeyword) ? 'default' : statement.name?.text || '');
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const { name: binding, initializer } of statement.declarationList.declarations) {
        if (!ts.isIdentifier(binding) || !initializer) continue;
        if (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer)
          || (ts.isCallExpression(initializer) && ts.isIdentifier(initializer.expression)
            && initializer.expression.text === 'memo')) {
          functions.add(binding.text);
          if (hasModifier(statement, ts.SyntaxKind.ExportKeyword)) exports.add(binding.text);
        }
      }
    } else if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      if ((ts.isIdentifier(statement.expression) && functions.has(statement.expression.text))
        || ts.isArrowFunction(statement.expression) || ts.isFunctionExpression(statement.expression)) {
        exports.add('default');
      }
    } else if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && !statement.isTypeOnly
      && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const { name: exported, propertyName, isTypeOnly } of statement.exportClause.elements) {
        if (!isTypeOnly && functions.has((propertyName || exported).text)) exports.add(exported.text);
      }
    }
  }
  return exports.has(name);
}

function transformHookModule(code: string, file: string) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const functions = new Map<string, FunctionNode>();
  const imports = new Map<string, string>();
  const exports: { name: string; binding: string; modifiers: readonly ts.Modifier[] }[] = [];
  const edits: { start: number; end: number; replacement: string }[] = [];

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
    } else if (ts.isVariableStatement(statement) && (statement.declarationList.flags & ts.NodeFlags.Const)) {
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (!hasModifier(statement, ts.SyntaxKind.ExportKeyword) && initializer
          && (!ts.isIdentifier(name)
            || (!ts.isArrowFunction(initializer) && !ts.isFunctionExpression(initializer)))) {
          continue;
        }
        if (!ts.isIdentifier(name) || !initializer
          || (!ts.isArrowFunction(initializer) && !ts.isFunctionExpression(initializer))) return undefined;
        functions.set(name.text, initializer);
        if (hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
          if (!HOOK_NAME.test(name.text)) return undefined;
          exports.push({ name: name.text, binding: name.text, modifiers: [] });
        }
      }
      if (hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
        const modifier = ts.getModifiers(statement)!.find((item) => item.kind === ts.SyntaxKind.ExportKeyword)!;
        edits.push({ start: modifier.getStart(source), end: modifier.end, replacement: '' });
      }
    } else if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && statement.exportClause
      && ts.isNamedExports(statement.exportClause)) {
      if (statement.isTypeOnly) continue;
      for (const { name, propertyName, isTypeOnly } of statement.exportClause.elements) {
        if (isTypeOnly) continue;
        const binding = (propertyName || name).text;
        if (!HOOK_NAME.test(binding) || !functions.has(binding)) return undefined;
        exports.push({ name: name.text, binding, modifiers: [] });
      }
      edits.push({ start: statement.getStart(source), end: statement.end, replacement: '' });
    } else if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      const { expression } = statement;
      let binding: string;
      if (ts.isIdentifier(expression) && functions.has(expression.text)) {
        binding = expression.text;
        edits.push({ start: statement.getStart(source), end: statement.end, replacement: '' });
      } else if (ts.isArrowFunction(expression) || ts.isFunctionExpression(expression)) {
        binding = '__teactHookImplementation';
        functions.set(binding, expression);
        edits.push({
          start: statement.getStart(source), end: expression.getStart(source), replacement: `const ${binding} = `,
        });
      } else return undefined;
      exports.push({ name: 'default', binding, modifiers: [] });
    } else if (
      !ts.isTypeAliasDeclaration(statement) && !ts.isInterfaceDeclaration(statement) && !ts.isEmptyStatement(statement)
    ) {
      return undefined;
    }
  }

  if (!exports.length) return undefined;

  let resetsPrevDeps = false;
  function instrumentPreviousDependencies(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'prevDepsRef'
      && node.initializer && ts.isCallExpression(node.initializer) && ts.isIdentifier(node.initializer.expression)
      && imports.get(node.initializer.expression.text)?.endsWith(':useRef')
      && ts.isVariableDeclarationList(node.parent) && ts.isVariableStatement(node.parent.parent)) {
      const statement = node.parent.parent;
      edits.push({
        start: statement.end,
        end: statement.end,
        replacement: '\n  if (__teactIsRefreshing()) prevDepsRef.current = undefined;',
      });
      resetsPrevDeps = true;
    }
    ts.forEachChild(node, instrumentPreviousDependencies);
  }
  instrumentPreviousDependencies(source);

  const modifiers = exports.flatMap((entry) => entry.modifiers).sort((a, b) => b.pos - a.pos);
  for (const modifier of modifiers) {
    edits.push({ start: modifier.getStart(source), end: modifier.end, replacement: '' });
  }
  let transformed = code;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    transformed = transformed.slice(0, edit.start) + edit.replacement + transformed.slice(edit.end);
  }
  const implementations = exports.map(({ name, binding }) => `${JSON.stringify(name)}: ${binding}`).join(', ');
  const signatures = Object.fromEntries(exports.map(({ name, binding }) => [
    name, getHookSignature(functions.get(binding)!, functions, imports),
  ]));
  const wrappers = exports.map(({ name }, index) => `
const __teactHook${index} = (...args) => {
  __teactTrackHook(${JSON.stringify(`${file}#${name}`)});
  return __teactCells[${JSON.stringify(name)}].current(...args);
};
export { __teactHook${index} as ${name} };`).join('\n');
  const refreshImport = resetsPrevDeps ? ', getIsRefreshing as __teactIsRefreshing' : '';

  return `${transformed}
import {
  trackHotDependency as __teactTrackHook, refreshHotDependency as __teactRefreshHook${refreshImport},
} from '/src/lib/teact/teact';
export const __teactHookImplementations = { ${implementations} };
const __teactInitialCells = () => Object.fromEntries(
  Object.entries(__teactHookImplementations).map(([name, current]) => [name, { current }]),
);
const __teactCells = import.meta.hot
  ? (import.meta.hot.data.teactHookCells ||= __teactInitialCells()) : __teactInitialCells();
${wrappers}
if (import.meta.hot) import.meta.hot.accept((updated) => {
  if (!updated) return;
  if (Object.keys(updated.__teactHookImplementations || {}).sort().join()
    !== Object.keys(__teactCells).sort().join()) {
    import.meta.hot.invalidate(${JSON.stringify(`Hook exports changed: ${file}`)});
    return;
  }
  for (const [name, current] of Object.entries(updated.__teactHookImplementations)) {
    const reset = updated.${REFRESH_RESET} || updated.__teactHookSignatures[name] !== __teactHookSignatures[name];
    __teactCells[name].current = current;
    __teactRefreshHook(${JSON.stringify(file)} + '#' + name, reset,
      updated.${REFRESH_RESET} ? '@refresh reset' : reset ? 'Hook signature changed' : undefined);
  }
});
export const __teactHookSignatures = ${JSON.stringify(signatures)};
export const ${REFRESH_RESET} = ${getShouldReset(code)};`;
}

function transformComponentModule(code: string, file: string) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const functions = new Map<string, FunctionNode>();
  const bindings = new Map<string, ts.Expression>();
  const imports = new Map<string, string>();
  const namespaces: ts.ModuleDeclaration[] = [];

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
    } else if (ts.isFunctionDeclaration(statement) && statement.body) {
      if (statement.name) functions.set(statement.name.text, statement);
      else if (!hasModifier(statement, ts.SyntaxKind.DefaultKeyword)) return undefined;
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
    } else if (ts.isModuleDeclaration(statement) && !hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
      namespaces.push(statement);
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
  const mixedHooks: { name: string; implementation: string; signature: string }[] = [];
  const otherExports = new Map<string, string>();
  const edits: { start: number; end: number; replacement: string }[] = [];
  const nested = new Map<string, ComponentSource>();
  let hasOtherExports = false;

  function captureNestedComponents(expression: ts.Expression, owner: string, depth = 0) {
    if (!ts.isCallExpression(expression) || !expression.arguments.length) return;
    const { expression: callee, arguments: [component] } = expression;
    const isWithGlobal = ts.isCallExpression(callee)
      && getImportedFunctionName(callee.expression, imports) === 'withGlobal';
    const factoryComponent = getLocalFactoryComponent(callee, functions, imports);
    if (!isWithGlobal && !factoryComponent && getImportedFunctionName(callee, imports) !== 'memo') return;
    if (isWithGlobal || factoryComponent) {
      // Unlike `memo`, these wrappers can render their arguments as separate Teact elements
      const args = isWithGlobal ? [component] : expression.arguments;
      args.forEach((argument, index) => {
        if (ts.isIdentifier(argument)) return;
        const signature = getExpressionSignature(argument, functions, bindings, imports);
        if (signature === undefined) return;
        const binding = `__teactNestedComponent${nested.size}`;
        const key = isWithGlobal ? `${owner}:${depth}` : `${owner}:${depth}:${index}`;
        nested.set(`local:nested:${key}`, { binding, signature });
        edits.push({ start: argument.getStart(source), end: argument.getStart(source), replacement: `(${binding} = ` });
        edits.push({ start: argument.end, end: argument.end, replacement: ')' });
        captureNestedComponents(argument, key, depth + 1);
      });
      return;
    }
    if (!ts.isIdentifier(component)) captureNestedComponents(component, owner, depth + 1);
  }

  for (const name of new Set([...functions.keys(), ...bindings.keys()])) {
    if (!COMPONENT_NAME.test(name)) continue;
    const signature = getComponentSignature(name, functions, bindings, imports);
    if (signature !== undefined) {
      locals.set(name, { binding: name, signature });
      const expression = bindings.get(name);
      if (expression) captureNestedComponents(expression, name);
    }
  }

  for (const namespace of namespaces) {
    if (!collectNamespaceComponents(namespace, '', locals, functions, imports)) return undefined;
  }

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
        captureNestedComponents(expression, DEFAULT_COMPONENT);
        const start = statement.getStart(source);
        const expressionStart = expression.getStart(source);
        edits.push({ start, end: expressionStart, replacement: `const ${DEFAULT_COMPONENT} = ` });
        edits.push({ start: statement.end, end: statement.end, replacement: `\nexport default ${DEFAULT_COMPONENT};` });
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
          otherExports.set(name.text, (propertyName || name).text);
          dependencies.push(`export:${(propertyName || name).text}:${name.text}`);
        }
      }
    } else if (hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
      if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) continue;
      if (ts.isFunctionDeclaration(statement) && !statement.name && statement.body
        && hasModifier(statement, ts.SyntaxKind.DefaultKeyword)) {
        const keyword = statement.getChildren(source).find((child) => child.kind === ts.SyntaxKind.FunctionKeyword)!;
        edits.push({ start: keyword.end, end: keyword.end, replacement: ` ${DEFAULT_COMPONENT}` });
        exported.set('default', {
          binding: DEFAULT_COMPONENT, signature: getHookSignature(statement, functions, imports),
        });
        continue;
      }
      if (ts.isFunctionDeclaration(statement) && statement.name && statement.body
        && HOOK_NAME.test(statement.name.text) && !hasModifier(statement, ts.SyntaxKind.DefaultKeyword)) {
        const { name } = statement;
        const implementation = `__teactMixedHookImpl${mixedHooks.length}`;
        mixedHooks.push({
          name: name.text, implementation, signature: getHookSignature(statement, functions, imports),
        });
        const modifier = ts.getModifiers(statement)!.find((item) => item.kind === ts.SyntaxKind.ExportKeyword)!;
        edits.push({ start: modifier.getStart(source), end: modifier.end, replacement: '' });
        edits.push({ start: name.getStart(source), end: name.end, replacement: implementation });
        continue;
      }
      const names = ts.isVariableStatement(statement)
        ? statement.declarationList.declarations.map(({ name }) => (ts.isIdentifier(name) ? name.text : ''))
        : (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement))
          ? [statement.name?.text || ''] : [''];
      for (const name of names) {
        const component = locals.get(name);
        if (!component) {
          if (!name || hasModifier(statement, ts.SyntaxKind.DefaultKeyword)) return undefined;
          hasOtherExports = true;
          otherExports.set(name, name);
          continue;
        }
        exported.set(hasModifier(statement, ts.SyntaxKind.DefaultKeyword) ? 'default' : name, component);
      }
    }

    if (ts.isImportDeclaration(statement)) {
      dependencies.push(statement.getText(source));
    } else if (ts.isFunctionDeclaration(statement) && statement.name && !locals.has(statement.name.text)
      && !mixedHooks.some(({ name }) => name === statement.name!.text)) {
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
  const staticExports = new Set(otherExports.values());
  let hasStaticExports = false;
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement) || !(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
    for (const { name, initializer } of statement.declarationList.declarations) {
      if (!ts.isIdentifier(name) || !staticExports.has(name.text) || !initializer
        || !isStaticContainer(initializer)
        || !isStaticLiteral(initializer)) continue;
      hasStaticExports = true;
      const key = JSON.stringify(name.text);
      const hash = JSON.stringify(createHash('sha256').update(initializer.getText(source)).digest('hex'));
      edits.push({
        start: initializer.getStart(source), end: initializer.getStart(source),
        replacement: `(__teactStaticExports[${key}]?.hash === ${hash} ? __teactStaticExports[${key}].value`
          + ` : (__teactStaticExports[${key}] = { hash: ${hash}, value: `,
      });
      edits.push({ start: initializer.end, end: initializer.end, replacement: ' }).value)' });
    }
  }
  let transformed = code;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    transformed = transformed.slice(0, edit.start) + edit.replacement + transformed.slice(edit.end);
  }
  const exportedBindings = new Set(Array.from(exported.values(), ({ binding }) => binding));
  if (exportedBindings.size !== exported.size) return undefined;

  const entries = [
    ...exported,
    ...nested,
    ...Array.from(locals).filter(([, { binding }]) => !exportedBindings.has(binding))
      .map(([name, component]) => [`local:${name}`, component] as const),
  ].map(([name, { binding, signature }]) => `[${JSON.stringify(name)}, ${binding}, ${JSON.stringify(signature)}]`);

  const hookRuntime = mixedHooks.length ? `
import {
  trackHotDependency as __teactTrackHook, refreshHotDependency as __teactRefreshHook,
} from '/src/lib/teact/teact';
export const __teactMixedHooks = {
  ${mixedHooks.map(({ name, implementation, signature }) => (
    `${JSON.stringify(name)}: [${implementation}, ${JSON.stringify(signature)}]`
  )).join(',\n  ')}
};
const __teactMixedHookCells = import.meta.hot
  ? (import.meta.hot.data.teactMixedHookCells ||= { ...__teactMixedHooks }) : __teactMixedHooks;
${mixedHooks.map(({ name }) => `
export function ${name}(...args) {
  __teactTrackHook(${JSON.stringify(`${file}#${name}`)});
  return __teactMixedHookCells[${JSON.stringify(name)}][0](...args);
}`).join('\n')}` : '';
  const hookUpdate = mixedHooks.length ? `
    const hooks = updated.__teactMixedHooks;
    if (!hooks || Object.keys(hooks).sort().join() !== Object.keys(__teactMixedHookCells).sort().join()) {
      import.meta.hot.invalidate(${JSON.stringify(`Hook exports changed: ${file}`)});
      return;
    }
    for (const [name, [implementation, signature]] of Object.entries(hooks)) {
      const reset = updated.${REFRESH_RESET} || signature !== __teactMixedHookCells[name][1];
      __teactMixedHookCells[name] = [implementation, signature];
      __teactRefreshHook(${JSON.stringify(file)} + '#' + name, reset, reset ? 'Hook signature changed' : undefined);
    }` : '';

  const dependencySignature = JSON.stringify([
    hasOtherExports ? dependencies : [], mixedHooks.map(({ name }) => name).sort(),
  ]);
  const otherValues = Array.from(otherExports, ([name, binding]) => `${JSON.stringify(name)}: ${binding}`).join(', ');
  const staticPrelude = hasStaticExports ? `const __teactStaticExports = import.meta.hot
  ? (import.meta.hot.data.teactStaticExports ||= {}) : {};\n` : '';
  const nestedPrelude = Array.from(nested.values(), ({ binding }) => `let ${binding};`).join('\n');
  return `${staticPrelude}${nestedPrelude ? `${nestedPrelude}\n` : ''}${transformed}
import { registerHotComponents as __teactRegister } from '/src/lib/teact/teact';
${hookRuntime}
export const __teactOtherExports = { ${otherValues} };
export const ${REFRESH_EXPORT} = [${entries.join(', ')}];
export const ${SIGNATURE_EXPORT} = ${JSON.stringify(dependencySignature)};
export const ${REFRESH_RESET} = ${getShouldReset(code)};
if (import.meta.hot) {
  if (!import.meta.hot.data.teactRefresh) {
    import.meta.hot.data.teactRefresh = true;
    __teactRegister(${JSON.stringify(file)}, ${REFRESH_EXPORT});
  }
  import.meta.hot.accept((updated) => {
    if (!updated) return;
    const next = updated.${REFRESH_EXPORT};
    if (updated.${SIGNATURE_EXPORT} !== ${SIGNATURE_EXPORT}
      || !updated.__teactOtherExports
      || Object.keys(__teactOtherExports).some((name) => (
        !Object.is(__teactOtherExports[name], updated.__teactOtherExports[name])
      ))
      || !next || JSON.stringify(next.filter(([name]) => !name.startsWith('local:')).map(([name]) => name).sort())
      !== ${JSON.stringify(JSON.stringify([...exported.keys()].sort()))}) {
      import.meta.hot.invalidate(${JSON.stringify(`Component exports or dependencies changed: ${file}`)});
      return;
    }
    ${hookUpdate}
    __teactRegister(${JSON.stringify(file)}, next, updated.${REFRESH_RESET});
  });
}`;
}

function isStaticContainer(node: ts.Expression): boolean {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) {
    return isStaticContainer(node.expression);
  }
  return ts.isObjectLiteralExpression(node) || ts.isArrayLiteralExpression(node);
}

function isStaticLiteral(node: ts.Expression): boolean {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) {
    return isStaticLiteral(node.expression);
  }
  if (ts.isStringLiteral(node) || ts.isNumericLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return true;
  if ([ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword].includes(node.kind)) {
    return true;
  }
  if (ts.isArrayLiteralExpression(node)) return node.elements.every(isStaticLiteral);
  if (ts.isObjectLiteralExpression(node)) {
    return node.properties.every((property) => ts.isPropertyAssignment(property)
      && !ts.isComputedPropertyName(property.name) && isStaticLiteral(property.initializer));
  }
  return false;
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind) {
  return ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((modifier) => modifier.kind === kind);
}

function collectNamespaceComponents(
  namespace: ts.ModuleDeclaration, prefix: string, components: Map<string, ComponentSource>,
  parentFunctions: Map<string, FunctionNode>, imports: Map<string, string>,
): boolean {
  if (!ts.isIdentifier(namespace.name) || !namespace.body || !ts.isModuleBlock(namespace.body)) return false;
  const path = `${prefix}${namespace.name.text}.`;
  const functions = new Map(parentFunctions);
  const localFunctions = new Map<string, FunctionNode>();
  for (const statement of namespace.body.statements) {
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) continue;
    if (!hasModifier(statement, ts.SyntaxKind.ExportKeyword)) return false;
    if (ts.isModuleDeclaration(statement)) {
      if (!collectNamespaceComponents(statement, path, components, functions, imports)) return false;
    } else if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
      localFunctions.set(statement.name.text, statement);
    } else if (ts.isVariableStatement(statement) && statement.declarationList.flags & ts.NodeFlags.Const) {
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (!ts.isIdentifier(name) || !initializer
          || (!ts.isArrowFunction(initializer) && !ts.isFunctionExpression(initializer))) return false;
        localFunctions.set(name.text, initializer);
      }
    } else {
      return false;
    }
  }
  localFunctions.forEach((fn, name) => functions.set(name, fn));
  for (const [name, fn] of localFunctions) {
    if (!COMPONENT_NAME.test(name)) return false;
    const binding = `${path}${name}`;
    if (components.has(binding)) return false;
    components.set(binding, { binding, signature: getHookSignature(fn, functions, imports) });
  }
  return true;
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
  if (ts.isPropertyAccessExpression(expression) && ts.isCallExpression(expression.expression)) {
    const { expression: callee, arguments: args } = expression.expression;
    if (!ts.isIdentifier(callee)) return undefined;
    const factory = functions.get(callee.text);
    const result = factory && getFactoryReturnExpression(factory);
    if (!result || !ts.isObjectLiteralExpression(result) || result.properties.length !== 1) return undefined;
    const [property] = result.properties;
    if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) return undefined;
    if (!ts.isIdentifier(property.name) || property.name.text !== expression.name.text) return undefined;
    const value = ts.isShorthandPropertyAssignment(property) ? property.name : property.initializer;
    if (!ts.isIdentifier(value)) return undefined;
    const index = factory.parameters.findIndex(({ name }) => ts.isIdentifier(name) && name.text === value.text);
    const argument = args[index];
    if (!argument) return undefined;
    const signature = ts.isIdentifier(argument)
      ? getComponentSignature(argument.text, functions, bindings, imports)
      : getExpressionSignature(argument, functions, bindings, imports);
    return signature === undefined ? undefined : JSON.stringify([callee.text, property.name.text, signature]);
  }
  if (!ts.isCallExpression(expression)) return undefined;

  const { expression: callee, arguments: [component, debugKey] } = expression;
  if (getImportedFunctionName(callee, imports) === 'memo') {
    if (!component || expression.arguments.length > 2 || (debugKey && !ts.isStringLiteral(debugKey))) return undefined;
    const signature = ts.isIdentifier(component)
      ? getComponentSignature(component.text, functions, bindings, imports)
      : getExpressionSignature(component, functions, bindings, imports);
    return signature === undefined ? undefined : `memo:${signature}`;
  }
  if (
    expression.arguments.length === 1
    && ts.isCallExpression(callee) && getImportedFunctionName(callee.expression, imports) === 'withGlobal'
  ) {
    const signature = ts.isIdentifier(component)
      ? getComponentSignature(component.text, functions, bindings, imports)
      : getExpressionSignature(component, functions, bindings, imports);
    return signature === undefined ? undefined : `withGlobal:${signature}`;
  }
  const factoryComponent = getLocalFactoryComponent(callee, functions, imports);
  if (factoryComponent) {
    const signature = getExpressionSignature(factoryComponent, functions, bindings, imports);
    if (signature === undefined) return undefined;
    const argumentSignatures = expression.arguments.map((argument) => {
      if (ts.isIdentifier(argument)) {
        return getComponentSignature(argument.text, functions, bindings, imports);
      }
      return getExpressionSignature(argument, functions, bindings, imports);
    });
    return JSON.stringify([callee.getText(), signature, argumentSignatures]);
  }
  return undefined;
}

function getLocalFactoryComponent(
  callee: ts.Expression, functions: Map<string, FunctionNode>, imports: Map<string, string>,
): ts.Expression | undefined {
  if (!ts.isIdentifier(callee)) return undefined;
  const factory = functions.get(callee.text);
  const result = factory && getFactoryReturnExpression(factory);
  if (!result) return undefined;
  if (ts.isArrowFunction(result) || ts.isFunctionExpression(result)) return result;
  if (ts.isCallExpression(result) && getImportedFunctionName(result.expression, imports) === 'memo'
    && result.arguments[0]
    && (ts.isArrowFunction(result.arguments[0]) || ts.isFunctionExpression(result.arguments[0]))) {
    return result;
  }
  return undefined;
}

function getFactoryReturnExpression(factory: FunctionNode) {
  const { body } = factory;
  if (!body) return undefined;
  if (!ts.isBlock(body)) return body;
  const [statement] = body.statements;
  return body.statements.length === 1 && ts.isReturnStatement(statement) ? statement.expression : undefined;
}

function getImportedFunctionName(expression: ts.Expression, imports: Map<string, string>) {
  if (ts.isIdentifier(expression)) {
    const imported = imports.get(expression.text);
    return imported && (imported.includes(':') ? imported.split(':').at(-1) : expression.text);
  }
  if (ts.isPropertyAccessExpression(expression) && imports.has(expression.expression.getText())) {
    return expression.name.text;
  }
  return undefined;
}

function getHookSignature(
  fn: FunctionNode, functions: Map<string, FunctionNode>, imports: Map<string, string>,
) {
  const calls: string[] = [];
  const visited = new Set<FunctionNode>();

  function visitFunction(current: FunctionNode, parentFunctions: Map<string, FunctionNode>) {
    if (!current.body || visited.has(current)) return;
    visited.add(current);
    const localFunctions = new Map(parentFunctions);
    if (ts.isBlock(current.body)) {
      for (const statement of current.body.statements) {
        if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
          localFunctions.set(statement.name.text, statement);
        } else if (ts.isVariableStatement(statement)) {
          for (const { name, initializer } of statement.declarationList.declarations) {
            if (ts.isIdentifier(name) && initializer
              && (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))) {
              localFunctions.set(name.text, initializer);
            }
          }
        }
      }
    }
    visit(current.body, localFunctions);
    visited.delete(current);
  }

  function visit(node: ts.Node, localFunctions: Map<string, FunctionNode>) {
    if (ts.isFunctionLike(node)) return;

    ts.forEachChild(node, (child) => visit(child, localFunctions));

    if (ts.isCallExpression(node)) {
      const { expression } = node;
      const name = ts.isIdentifier(expression) ? expression.text
        : ts.isPropertyAccessExpression(expression) ? expression.name.text : '';
      const imported = ts.isPropertyAccessExpression(expression)
        ? imports.get(expression.expression.getText()) : imports.get(name);
      if (HOOK_NAME.test(name) || (imported && HOOK_NAME.test(imported.split(':').at(-1)!))) {
        const binding = ts.isVariableDeclaration(node.parent) ? node.parent.name.getText().replace(/\s+/g, '') : '';
        const hookName = getImportedFunctionName(expression, imports) || name;
        const local = ts.isIdentifier(expression) ? localFunctions.get(name) : undefined;
        const initial = hookName === 'useState' ? node.arguments[0]?.getText()
          : hookName === 'useReducer' ? node.arguments[1]?.getText() : undefined;
        const inlineArguments = local && local !== functions.get(name)
          ? node.arguments.map((argument) => argument.getText()) : undefined;
        calls.push(JSON.stringify([expression.getText(), imported, binding, initial, inlineArguments]));
        if (local) visitFunction(local, localFunctions);
      }
    }
  }

  visitFunction(fn, functions);
  return calls.join('\n');
}
