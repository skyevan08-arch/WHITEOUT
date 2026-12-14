import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
const read = (file) => readFileSync(file, 'utf-8')
const { outputFiles } = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  write: false,
  legalComments: 'inline',
})
const css = read('style.css').replace(
  /assets\/[a-z]+\.woff2/g,
  (s) => 'data:font/woff2;base64,' + readFileSync(s).toString('base64'),
)
const html = read('shell.html')
  .replace('<!--styles-->', () => '<style>' + css + '</style>')
  .replace(
    '<!--game-->',
    () => '<script>' + outputFiles[0].text.replaceAll('</script', '<\\/script') + '</script>',
  )
// Preserve dependency notices when the HTML is distributed by itself.
const notices = ['three', 'barlow', 'barlow-condensed']
  .map((name) => read('licenses/' + name + '.txt'))
  .join('\n')
writeFileSync(
  'index.html',
  html.replace(
    '</head>',
    () => '<script type="text/plain" id="licenses">' + notices + '</script>\n</head>',
  ),
)
