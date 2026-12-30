import * as es from 'esbuild';
console.log('esbuild version:', es.version);
const r = es.buildSync({ stdin: { contents: 'export const x = 1', loader: 'js' }, bundle: false, write: false, format: 'esm' });
console.log('build OK, output:', r.outputFiles[0].text.trim());
