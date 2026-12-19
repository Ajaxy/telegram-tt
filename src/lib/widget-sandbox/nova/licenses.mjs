// Writes LICENSES.txt: the license texts of every crate compiled into prebuilt/nova.wasm (build.sh runs it).
// Proc-macro crates run only in the compiler and are left out.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const metadata = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', 'wasm32-unknown-unknown'], { cwd: HERE, maxBuffer: 1 << 28 }).toString());

const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
const packages = new Map(metadata.packages.map((pkg) => [pkg.id, pkg]));
const isProcMacro = (pkg) => pkg.targets.some((target) => target.kind.includes('proc-macro'));
const linked = new Set();
const stack = [metadata.resolve.root];
while (stack.length) {
  const id = stack.pop();
  if (linked.has(id)) continue;
  linked.add(id);
  for (const dep of nodes.get(id).deps) {
    if (dep.dep_kinds.some((kind) => kind.kind === null) && !isProcMacro(packages.get(dep.pkg))) stack.push(dep.pkg);
  }
}

/** The license files of a crate: in its directory, or else in the nearest one above it that has some (a workspace's). */
function licenseFiles(manifestPath) {
  for (let dir = path.dirname(manifestPath); dir !== path.dirname(dir); dir = path.dirname(dir)) {
    const files = readdirSync(dir).filter((name) => /^(LICEN[CS]E|COPYING|NOTICE)/i.test(name)).sort();
    if (files.length) return files.map((name) => path.join(dir, name));
  }
  return [];
}

const sections = [];
const seen = new Map();
const crates = [...linked].map((id) => packages.get(id)).filter((pkg) => pkg.id !== metadata.resolve.root)
  .sort((a, b) => a.name.localeCompare(b.name));
for (const pkg of crates) {
  const files = licenseFiles(pkg.manifest_path);
  if (!files.length) throw new Error(`no license file for ${pkg.name} ${pkg.version}`);
  const text = files.map((file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim()).join('\n\n');
  const heading = `${pkg.name} ${pkg.version} (${pkg.license})`;
  const same = seen.get(text);
  if (same) {
    sections.push(`--- ${heading} ---\n\nThe same text as ${same}.`);
  } else {
    seen.set(text, pkg.name);
    sections.push(`--- ${heading} ---\n\n${text}`);
  }
}

const sysroot = execFileSync('rustc', ['--print', 'sysroot'], { cwd: HERE }).toString().trim();
const rustLicenses = path.join(sysroot, 'share/doc/rust/licenses');
if (!existsSync(rustLicenses)) throw new Error(`no ${rustLicenses}`);
sections.push(`--- Rust standard library (MIT OR Apache-2.0) ---\n\n${readFileSync(path.join(rustLicenses, 'MIT.txt'), 'utf8').replace(/\r\n/g, '\n').trim()}`);

writeFileSync(path.join(HERE, 'LICENSES.txt'), `Crates compiled into prebuilt/nova.wasm\n\n${sections.join('\n\n')}\n`);
