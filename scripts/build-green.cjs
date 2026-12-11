const path = require('node:path');
const root = path.resolve(process.argv[2] || '../net-graph');
const webpack = require(path.join(root, 'node_modules/webpack'));
webpack({
  mode: 'production',
  entry: path.resolve(__dirname, '../demo/nev/green-entry.mjs'),
  resolve: {
    alias: { 'green-controller': path.join(root, 'src/controller/canvascontroller.js') },
    modules: [path.join(root, 'node_modules'), 'node_modules']
  },
  output: {
    path: path.resolve(__dirname, '../demo/nev'),
    filename: 'green.bundle.js',
    library: 'GreenTimeline'
  },
  performance: false
}, (error, stats) => {
  if (error || stats.hasErrors()) {
    console.error(error || stats.toString({all:false, errors:true}));
    process.exitCode = 1;
  }
});
