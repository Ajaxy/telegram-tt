// Adapted from https://github.com/marcofugaro/browserslist-to-esbuild
// MIT License, Copyright (c) Marco Fugaro <marco.fugaro@gmail.com> (https://marcofuga.ro)
import browserslist from 'browserslist';

const ESBUILD_ENGINES: Record<string, string> = {
  chrome: 'chrome',
  edge: 'edge',
  firefox: 'firefox',
  safari: 'safari',
  ios_saf: 'ios',
  opera: 'opera',
};

// Turns the project's browserslist config (or a given query) into Vite's `build.target` format
export default function browserslistToEsbuild(query?: string | readonly string[]) {
  const oldestVersions = new Map<string, string>();

  browserslist(query).forEach((entry) => {
    const [name, range] = entry.split(' ');
    const engine = ESBUILD_ENGINES[name];
    // `18.5-18.7` -> `18.5`, `26.0` -> `26`
    const version = range.split('-')[0].replace(/\.0$/, '');
    if (!engine || !/^\d+(\.\d+)*$/.test(version)) return;

    // Browserslist lists each browser newest first, so the last entry is the oldest
    oldestVersions.set(engine, version);
  });

  return Array.from(oldestVersions, ([engine, version]) => `${engine}${version}`);
}
