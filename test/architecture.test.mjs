import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { posix, sep } from 'node:path';
import { test } from 'node:test';
import { parseAst } from 'rollup/parseAst';

// Same-layer imports are allowed. Only the composition root wires concrete I/O
// into use cases. The browser shares data definitions, never Node modules.
const allowed = {
  'src/dsh-plugin.mjs': ['src/host', 'src/infrastructure', 'src/application'],
  'src/host': ['src/application', 'src/domain', 'src/shared', '@deepseek-ai/dsh-tools', '@deepseek-ai/schemastery'],
  'src/infrastructure': ['src/domain', 'src/shared', 'node:crypto', 'node:fs/promises', 'node:os', 'node:path', 'node:zlib'],
  'src/application': ['src/domain', 'src/shared'],
  'src/domain': ['src/shared', 'node:crypto'],
  'src/shared': [],
  'client': ['client/core', 'client/library', 'client/cards', 'src/shared'],
  'client/library': ['client/core', 'src/shared'],
  'client/cards': ['client/core', 'src/shared'],
  'client/core': ['src/shared'],
};

function dependencies(node, imports) {
  if (!node || typeof node !== 'object') return;
  if (['ImportDeclaration', 'ExportAllDeclaration', 'ExportNamedDeclaration', 'ImportExpression'].includes(node.type) && node.source) {
    assert.equal(node.source.type, 'Literal', 'Use a literal module path for dependency checks');
    imports.push(node.source.value);
  }
  if (node.type === 'CallExpression' && node.callee.name === 'require') imports.push(node.arguments[0]?.value);
  for (const value of Object.values(node)) dependencies(value, imports);
}

test('module imports respect the server and browser layers and form no cycles', () => {
  const graph = new Map();
  for (const root of ['src', 'client']) {
    for (const name of readdirSync(root, { recursive: true })) {
      const file = root + '/' + name.split(sep).join('/');
      if (!/\.m?js$/.test(file) || file === 'src/dsh-client.js') continue;
      const layer = allowed[file] ? file : posix.dirname(file);
      assert.ok(allowed[layer], 'Unclassified module ' + file);
      const imports = [];
      dependencies(parseAst(readFileSync(file, 'utf8')), imports);
      const local = [];
      for (const id of imports) {
        assert.equal(typeof id, 'string', 'Nonliteral require in ' + file);
        if (file === 'client/core/react.js' && ['react', '@deepseek-ai/dsh-client-ui-primitives/client'].includes(id)) continue;
        const target = id.startsWith('.') ? posix.join(posix.dirname(file), id) : null;
        const next = target ? posix.dirname(target) : id;
        if (['src/domain', 'src/application'].includes(layer)) assert.notEqual(target, 'src/shared/protocol.mjs', file);
        if (layer === 'src/host' && target && next === layer) {
          assert.equal(target, 'src/host/proposals.mjs', file + ' cannot depend on another Host adapter');
        }
        assert.ok((target && next === layer) || allowed[layer].includes(next), file + ' cannot import ' + id);
        if (target) local.push(target);
      }
      graph.set(file, local);
    }
  }

  const visited = new Set();
  function visit(file, stack) {
    if (visited.has(file)) return;
    assert.ok(graph.has(file), 'Missing module ' + file);
    assert.ok(!stack.includes(file), 'Dependency cycle: ' + [...stack, file].join(' -> '));
    for (const id of graph.get(file)) visit(id, [...stack, file]);
    visited.add(file);
  }
  visit('src/dsh-plugin.mjs', []);
  visit('client/index.js', []);
  assert.deepEqual([...graph.keys()].filter(file => !visited.has(file)), [], 'Unused modules');
});

test('the committed DSH script matches the client sources', () => {
  execFileSync(process.execPath, ['scripts/build-client.mjs', '--check'], { stdio: 'inherit' });
});
