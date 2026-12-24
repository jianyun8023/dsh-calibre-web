// Check that the package DSH installs contains everything the plugin loads.
// Git installs, release archives and local tarballs are all packed by the
// `files` list, so a file missing there breaks installs while tests pass.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const [report] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8' }));
const packed = new Set(report.files.map(file => file.path));
const problems = [];
const need = (path, why) => {
  const file = posix.normalize(path.replace(/^\.\//, ''));
  if (!packed.has(file)) problems.push(`${file} (${why}) is not in the package`);
};

need('package.json', 'manifest');
need(pkg.main, 'main');
for (const [key, target] of Object.entries(pkg.exports ?? {})) {
  if (typeof target === 'string') need(target, `exports["${key}"]`);
}
if (pkg.dsh?.bundle?.patch) need(pkg.dsh.bundle.patch, 'dsh.bundle.patch');

// Every relative import of a packed module must be packed too.
const IMPORTS = [
  /\b(?:import|export)\s[^'"]*?\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]/g,
  /\bimport\s*['"](\.{1,2}\/[^'"]+)['"]/g,
  /\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g,
];
for (const file of packed) {
  if (!/\.(?:mjs|js)$/.test(file)) continue;
  const source = readFileSync(file, 'utf8');
  for (const pattern of IMPORTS) {
    for (const match of source.matchAll(pattern)) need(posix.join(posix.dirname(file), match[1]), `imported by ${file}`);
  }
}

// DSH updates a plugin from npm only when its manifest is a published,
// versioned bundle that names its source repository.
if (pkg.private === true) problems.push('package.json has "private": true, so npm will not publish it');
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(pkg.version ?? '')) problems.push(`version ${pkg.version} is not semver`);
if (typeof pkg.engines?.dsh !== 'string') problems.push('engines.dsh is missing; DSH checks it before installing or updating');
else if (/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(pkg.engines.dsh.trim())) problems.push(`engines.dsh ${pkg.engines.dsh} accepts only that DSH release; use a range such as >=${pkg.engines.dsh}`);
// DSH packages come from the running DSH. A copy in dependencies pins the
// plugin to one release, so declare them as peers (and devDependencies for tests).
for (const name of Object.keys(pkg.dependencies ?? {})) {
  if (name === '@deepseek-ai/dsh' || name.startsWith('@deepseek-ai/dsh-')) problems.push(`${name} must be a peerDependency, not a dependency`);
}
if (!/^git\+https:\/\/github\.com\/[^/]+\/[^/]+\.git$/.test(pkg.repository?.url ?? '')) problems.push('repository.url must name the GitHub repository (npm provenance checks it)');

// A Git or archive install cannot reach dependencies on local paths.
for (const [name, spec] of Object.entries(pkg.dependencies ?? {})) {
  if (/^(?:file:|link:|\.|\/)/.test(spec)) problems.push(`dependency ${name} uses a local path (${spec})`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${report.name}@${report.version}: ${packed.size} files; entry points, bundle patch and relative imports are all packed.`);
