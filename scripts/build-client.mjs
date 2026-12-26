import { readFile, writeFile } from 'node:fs/promises';
import { rollup } from 'rollup';

// DSH evaluates a single script. Keep module state inside its factory so each
// invocation owns its React bindings, panel store and polling lifecycle.
const file = 'src/dsh-client.js';
const bundle = await rollup({
  input: 'client/index.js',
  onwarn(warning) { throw new Error(warning.message); },
});
try {
  const { output } = await bundle.generate({
    format: 'iife',
    name: 'plugin',
    banner: `// Generated from client/index.js by npm run build:client. Do not edit.
window.__ModuleLoader__.load({
  id: 'dsh-calibre-web',
  factory(require) {`,
    footer: `    return plugin;
  },
});`,
  });
  if (output.length !== 1 || output[0].type !== 'chunk') throw new Error('Expected a single client script');
  const { code } = output[0];
  if (process.argv.includes('--check')) {
    if (await readFile(file, 'utf8') !== code) throw new Error('Client is out of date. Run npm run build:client');
  } else {
    await writeFile(file, code);
  }
} finally {
  await bundle.close();
}
