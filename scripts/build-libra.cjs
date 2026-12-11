// node scripts/build-libra.cjs [directory containing CompilerDemo and Libra]
const path = require('node:path');
const fs = require('node:fs');
const root = path.resolve(process.argv[2] || '../libra-实验室版');
const compiler = path.join(root, 'CompilerDemo');
const libra = path.join(root, 'Libra');
const esbuild = require(path.join(libra, 'node_modules/esbuild'));
const linked = fs.realpathSync(path.join(compiler,'node_modules/libra-vis'));
if (linked !== fs.realpathSync(libra)) throw Error('CompilerDemo must link to the same Libra checkout');
esbuild.buildSync({
  stdin: {
    contents: 'export {default as Libra} from "libra-vis"; export {compileDSL} from "./src/scripts/dsl-compiler/index.js";',
    resolveDir: compiler,
  },
  bundle: true, minify: true, format: 'esm', platform: 'browser',
  banner: {js:'/*! CompilerDemo and Libra\n'+fs.readFileSync(path.join(libra,'LICENSE'),'utf8').trim()+'\n*/'},
  pure: ['console.log', 'console.debug'],
  outfile: path.resolve(__dirname, '../demo/nev/libra.bundle.js')
});
