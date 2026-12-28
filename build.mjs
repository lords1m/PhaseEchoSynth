// npm run build → dist/index.html (one file). npm run dev → http://localhost:5173 with a new build after each change.
import {build,context} from 'esbuild';import fs from 'node:fs';import http from 'node:http';
// the fonts are in the page: no request to other servers
const fonts=()=>[['archivo','Archivo'],['barlow-semi-condensed','Barlow Semi Condensed'],['jost','Jost'],['outfit','Outfit']].flatMap(([id,n])=>[400,600,700].map(w=>`@font-face{font-family:"${n}";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(`node_modules/@fontsource/${id}/files/${id}-latin-${w}-normal.woff2`,'base64')}) format("woff2")}`)).join('\n');
const page=js=>fs.readFileSync('src/index.html','utf8').replace('/*CSS*/',()=>fonts()+fs.readFileSync('src/style.css','utf8')).replace('/*JS*/',()=>js.replace(/<\/script/g,'<\\/script'));
const out={name:'page',setup(b){b.onEnd(r=>{if(r.errors.length)return;fs.mkdirSync('dist',{recursive:true});fs.writeFileSync('dist/index.html',page(r.outputFiles[0].text));console.log('dist/index.html',(fs.statSync('dist/index.html').size/1024|0)+' KB')})}};
const o={entryPoints:['src/main.js'],bundle:true,format:'esm',write:false,target:'es2022',minifyWhitespace:true,legalComments:'inline',plugins:[out],loader:{'.hdr':'binary','.mid':'binary','.webp':'dataurl'}};
if(process.argv.includes('--dev')){const c=await context(o);await c.watch();http.createServer((q,s)=>{s.setHeader('content-type','text/html; charset=utf-8');s.end(fs.readFileSync('dist/index.html'))}).listen(5173,()=>console.log('http://localhost:5173'))}else await build(o);
