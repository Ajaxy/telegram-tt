import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [{
    name: 'enable-teact-refresh-in-tests',
    enforce: 'pre',
    transform(code, id) {
      if (/\/src\/lib\/teact\/teact(?:-dom|n)?\.tsx?$/.test(id)
        || /\/src\/(?:util\/moduleLoader|hooks\/useModuleLoader)\.ts$/.test(id)) {
        return code.replaceAll('import.meta.hot', 'true');
      }
      if (id.endsWith('/src/lib/teact/teactScan.ts')) {
        return code.replaceAll('import.meta.env.DEV', 'false');
      }
      return undefined;
    },
  }],
  resolve: { tsconfigPaths: true },
  define: {
    'import.meta.env.TG_APP_ENV': JSON.stringify('test'),
    APP_VERSION: JSON.stringify('test'),
  },
  test: {
    environment: 'jsdom',
    include: ['src/lib/teact/teactRefresh.test.ts', 'src/lib/teact/teactRefreshVite.test.ts'],
  },
});
