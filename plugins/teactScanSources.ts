import { relative } from 'node:path';
import ts from 'typescript';
import { normalizePath, type Plugin } from 'vite';

interface SourceLocation {
  file: string;
  line: number;
}

export default function buildTeactScanSourcesPlugin(root: string): Plugin {
  const sources = new Map<string, Map<string, SourceLocation[]>>();
  return {
    name: 'telegram:teact-scan-sources',
    apply: 'serve',
    enforce: 'pre',
    transform(code, id) {
      const file = normalizePath(relative(root, id));
      if (
        this.environment.name !== 'client'
        || !(/^src\/components\/.*\.tsx$/.test(file)
          || /^src\/global\/actions\/.*\.ts$/.test(file)
          || /^src\/lib\/teact\/teact(?:n|-dom)?\.tsx?$/.test(file))
      ) return;

      const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
      const entries = new Map<string, SourceLocation[]>();
      function add(name: string, node: ts.Node) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        const locations = entries.get(name) || [];
        locations.push({ file, line });
        entries.set(name, locations);
      }
      for (const statement of source.statements) {
        if (ts.isFunctionDeclaration(statement) && statement.name) add(statement.name.text, statement);
        if (ts.isVariableStatement(statement)) {
          for (const declaration of statement.declarationList.declarations) {
            if (ts.isIdentifier(declaration.name)) add(declaration.name.text, declaration);
          }
        }
      }
      if (file.startsWith('src/components/')) {
        function visitSelector(node: ts.Node) {
          if (
            ts.isCallExpression(node) && ts.isCallExpression(node.expression)
            && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'withGlobal'
            && node.arguments[0] && ts.isIdentifier(node.arguments[0]) && node.expression.arguments[0]
          ) {
            add(`selector:${node.arguments[0].text}`, node.expression.arguments[0]);
          }
          ts.forEachChild(node, visitSelector);
        }
        visitSelector(source);
      }
      if (file.startsWith('src/global/actions/')) {
        function visit(node: ts.Node) {
          if (
            ts.isCallExpression(node) && ts.isIdentifier(node.expression)
            && node.expression.text === 'addActionHandler' && node.arguments[0]
            && ts.isStringLiteral(node.arguments[0])
          ) {
            add(`action:${node.arguments[0].text}`, node);
          }
          ts.forEachChild(node, visit);
        }
        visit(source);
      }
      sources.set(file, entries);
      return undefined;
    },
    configureServer(server) {
      server.middlewares.use('/__teact-scan/sources', (req, res) => {
        const url = new URL(req.url || '/', 'http://localhost');
        const category = url.searchParams.get('category');
        const name = url.searchParams.get('name') || '';
        const core: Record<string, [string, string]> = {
          'Scheduler:Update pass': ['src/lib/teact/teact.ts', 'runUpdatePassOnRaf'],
          'DOM:Reconcile component': ['src/lib/teact/teact-dom.ts', 'setupComponentUpdateListener'],
          'Containers:updateContainers': ['src/lib/teact/teactn.tsx', 'updateContainers'],
        };
        const target = core[`${category}:${name}`];
        const component = name.split('>').pop()!.split(' · ')[0];
        const key = category === 'Action' ? `action:${name}`
          : category === 'Selector' ? `selector:${component}` : component;
        const locations = Array.from(sources.entries()).flatMap(([file, entries]) => {
          if (target && file !== target[0]) return [];
          if (!target && ['Scheduler', 'DOM', 'Containers'].includes(category || '')) return [];
          if (category === 'Action' && !file.startsWith('src/global/actions/')) return [];
          if (['Render', 'Selector', 'Memo'].includes(category || '') && !file.startsWith('src/components/')) return [];
          return entries.get(target?.[1] || key) || [];
        });
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(locations));
      });
    },
  };
}
