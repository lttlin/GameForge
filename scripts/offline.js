import { readFile, writeFile } from 'node:fs/promises'

// Keep the server build intact. A second entry bundles its JS, CSS and licenses
// into a file that opens from disk without a server or cross-origin requests.
const html = await readFile('dist/index.html', 'utf8')
const script = html.match(/<script [^>]*src="(\.\/assets\/[^"]+\.js)"[^>]*><\/script>/)
const style = html.match(/<link [^>]*href="(\.\/assets\/[^"]+\.css)"[^>]*>/)
if (!script || !style) throw Error('Unexpected Vite entry format')
const js = await readFile('dist/' + script[1], 'utf8')
const css = await readFile('dist/' + style[1], 'utf8')
const licenses = await Promise.all(['LICENSE', 'node_modules/three/LICENSE', 'node_modules/lucide/LICENSE'].map(file => readFile(file, 'utf8')))
const offline = html
  .replace(style[0], () => '<style>' + css + '</style>')
  .replace(script[0], () => '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>')
  .replace('</body>', () => '<!--\n' + licenses.join('\n') + '\n-->\n</body>')
await writeFile('dist/NOTICES.txt', licenses.join('\n'))
await writeFile('dist/GameForge.html', offline)
console.log('Offline edition: dist/GameForge.html')
