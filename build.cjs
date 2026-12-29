const fs = require('fs')
const code = require('esbuild').buildSync({
  entryPoints: ['app.js'],
  bundle: true,
  write: false,
  minify: true,
  target: 'es2022',
  legalComments: 'inline',
}).outputFiles[0].text
const template = fs.readFileSync('template.html', 'utf8')
const licenses = ['three', 'cannon-es']
  .map((k) => fs.readFileSync('node_modules/' + k + '/LICENSE', 'utf8'))
  .join('\n')
fs.writeFileSync(
  'index.html',
  template
    .replace('/*LAB*/', () => code.replace(/<\/script/gi, '<\\/script'))
    .replace('/*LICENSE*/', () => licenses)
)
