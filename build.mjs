import {build,transform} from 'esbuild'
import {readFile,writeFile} from 'node:fs/promises'
const read=name=>readFile(name,'utf8')
const [template,css,output,license]=await Promise.all([
  read('src/shell.html'),read('src/game.css'),
  build({entryPoints:['src/game.js'],bundle:true,minify:true,write:false,loader:{'.webp':'dataurl'},target:'es2020'}),
  read('node_modules/three/LICENSE')
])
const style=(await transform(css,{loader:'css',minify:true})).code
const html=template.replace('/*STYLE*/',()=>style)
 .replace('/*GAME*/',()=>output.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'))
 .replace('</html>',()=>'<!--\nThree.js\n'+license+'\n-->\n</html>')
await writeFile('index.html',html)
console.log('index.html   '+(Buffer.byteLength(html)/1048576).toFixed(2)+' MiB')
