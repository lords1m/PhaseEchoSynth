// node build.mjs --native FOLDER → the two pages for the plugin and the program in native/: without Clair de lune, because its licence does not permit commercial use.
// npm run build → dist/index.html (one file) and dist/info.html. npm run dev → http://localhost:5173 with a new build after each change.
import {build,context} from 'esbuild';import fs from 'node:fs';import http from 'node:http';
// the fonts are in the page: no request to other servers
const FONTS=[['archivo','Archivo'],['barlow-semi-condensed','Barlow Semi Condensed'],['jost','Jost'],['outfit','Outfit']];
const fonts=(list=FONTS)=>list.flatMap(([id,n])=>[400,600,700].map(w=>`@font-face{font-family:"${n}";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(`node_modules/@fontsource/${id}/files/${id}-latin-${w}-normal.woff2`,'base64')}) format("woff2")}`)).join('\n');
const NI=process.argv.indexOf('--native'),NATIVE=NI>0,DIR=NATIVE?process.argv[NI+1]:'dist';if(!DIR)throw Error('--native needs a folder');
const page=js=>fs.readFileSync('src/index.html','utf8').replace(/<!--clair-->([\s\S]*?)<!--end-->/,(_,t)=>NATIVE?'':t).replace('/*CSS*/',()=>fonts()+fs.readFileSync('src/style.css','utf8')+(NATIVE?fs.readFileSync('src/native.css','utf8'):'')).replace('/*JS*/',()=>js.replace(/<\/script/g,'<\\/script'));
// info page: a block <!--if NAME-->…<!--end--> stays only when the files in src/ contain NAME (<!--if no NAME-->: only when they do not)
const info=()=>{const src=fs.readdirSync('src').filter(f=>f.endsWith('.js')).map(f=>fs.readFileSync('src/'+f,'utf8')).join('\n');fs.mkdirSync(DIR,{recursive:true});
  fs.writeFileSync(DIR+'/info.html',fs.readFileSync('src/info.html','utf8').replace(/<!--if (no )?(.+?)-->([\s\S]*?)<!--end-->/g,(_,no,name,t)=>src.includes(name)!==!!no?t:'').replace('/*FONTS*/',()=>fonts(FONTS.filter(f=>/Archivo|Jost/.test(f[1])))))};
const out={name:'page',setup(b){b.onEnd(r=>{if(r.errors.length)return;fs.mkdirSync(DIR,{recursive:true});fs.writeFileSync(DIR+'/index.html',page(r.outputFiles[0].text));info();console.log(DIR+'/index.html',(fs.statSync(DIR+'/index.html').size/1024|0)+' KB')})}};
const noClair={name:'clair',setup(b){b.onLoad({filter:/debussy-clair-de-lune\.mid$/},()=>({contents:'export default null'}))}};
const o={entryPoints:['src/main.js'],bundle:true,format:'esm',write:false,target:'es2022',minifyWhitespace:true,legalComments:'inline',plugins:NATIVE?[noClair,out]:[out],loader:{'.hdr':'binary','.mid':'binary','.webp':'dataurl'}};
if(process.argv.includes('--dev')){const c=await context(o);await c.watch();http.createServer((q,s)=>{const i=/^\/info\.html(\?|$)/.test(q.url);if(i)info();s.setHeader('content-type','text/html; charset=utf-8');s.end(fs.readFileSync(i?'dist/info.html':'dist/index.html'))}).listen(5173,()=>console.log('http://localhost:5173'))}else await build(o);
