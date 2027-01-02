// Bridge to the engine in C++ (folder native/). In the browser there is no such engine: NATIVE is null and nothing of this file is in use.
// All messages are JSON text. To C++: ready, par (values of parameters), preset (all other data of the sound), hit, off, touch, ui, lib, export.
// From C++: load (the whole sound: at the start, and when the host opens a project), par (automation), live (events and levels for the picture), lib, say.
// The large tables do not go over the bridge. The page calculates them for the picture with its own kernel, from the data of the kicks.
import {P} from './params.js';import {DST} from './mod.js';
const B=globalThis.window?.__JUCE__?.backend;
// only ASCII: not every WebView of JUCE keeps other characters
const ascii=t=>t.replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')),emit=(m,d)=>B.emitEvent('page',ascii(JSON.stringify({m,...d})));
// the values that are parameters of the host: [id, get, set]
export const FXPAR=DST.filter(d=>d.fx).map(d=>d.id); // effect values that are targets of the modulation. The others are data
const ids=S=>[...P.map(p=>[p[0],()=>S[p[0]],v=>S[p[0]]=v]),...FXPAR.map(i=>[i,()=>S.fx[i],v=>S.fx[i]=v]),
  ...[0,1,2].map(i=>[`lfo${i+1}.rate`,()=>S.mod.lfo[i].rate,v=>S.mod.lfo[i].rate=v]),...[0,1,2,3].map(i=>[`mac${i+1}`,()=>S.mod.mac[i].v,v=>S.mod.mac[i].v=v]),['width',()=>S.width,v=>S.width=v]];
function bridge(){
  const on={},sent=new Map();let list,rest='',song=null,ready=0;
  B.addEventListener('engine',t=>{const d=JSON.parse(t);on[d.m]?.(d)});
  const N={plugin:true,bpm:60,runs:0,lib:'[]',on,emit,
    // sends only what is different from the last time. data: all of the sound that is not a parameter
    sync(S,data){if(!ready)return;list||=ids(S);const par={};let n=0;for(const[id,get]of list){const v=get();if(sent.get(id)!==v){sent.set(id,v);par[id]=v;n++}}
      const j=JSON.stringify(data),s=S.song||null;if(j!==rest||s!==song){const d={preset:data};if(s!==song)d.song=s&&{name:s.name,bpm:s.bpm,len:s.len,bar:s.bar,ev:s.ev};rest=j;song=s;emit('preset',d)}
      if(n)emit('par',{par})},
    // values from the host: into S, without an answer
    take(S,par){list||=ids(S);const a=[];for(const[id,,set]of list)if(id in par){set(par[id]);a.push(id)}N.known(S);return a},
    known(S){list||=ids(S);for(const[id,get]of list)sent.set(id,get())},
    // C++ gives a new sound: until open(), the page has parts of the old one and sends nothing
    wait(){ready=0},
    // the page shows the sound of C++ now: from here on, changes go to C++
    open(S,data){ready=1;N.known(S);rest=JSON.stringify(data);song=S.song||null}};
  // the host records automation as long as you hold a control
  addEventListener('pointerdown',()=>emit('touch',{on:1}),true);const up=()=>emit('touch',{on:0});for(const e of['pointerup','pointercancel'])addEventListener(e,up,true);
  addEventListener('blur',e=>{if(e.target===window)up()}); // only the window: a control that loses the focus to the next one is not the end of the touch
  // handle for the size of the window: not every host has one, and the page is above the handle of JUCE
  N.handle=()=>{if(!N.plugin||document.getElementById('grip'))return;const g=document.createElement('div');g.id='grip';g.title='Size of the window';g.style.cssText='position:fixed;right:0;bottom:0;width:18px;height:18px;z-index:99;cursor:nwse-resize;touch-action:none;opacity:.55;background:repeating-linear-gradient(135deg,transparent 0 4px,currentColor 4px 5px);clip-path:polygon(100% 0,100% 100%,0 100%)';
    let d=null;g.onpointerdown=e=>{e.stopPropagation();g.setPointerCapture(e.pointerId);d=[innerWidth-e.screenX,innerHeight-e.screenY]};g.onpointermove=e=>{if(d)emit('size',{w:d[0]+e.screenX,h:d[1]+e.screenY})};g.onpointerup=g.onpointercancel=()=>d=null;document.body.append(g)};
  // design and name of the sound, which the project of the host keeps
  N.keep=ui=>{if(ready)emit('ui',{ui})};
  return N}
export const NATIVE=B?bridge():null;
// tempo that you hear: in a plugin, that of the host
export const tempo=S=>NATIVE?.plugin?NATIVE.bpm:S.bpm;
// Time of the 3D pictures on a computer without a graphics card: after several slow pictures, the scene waits between two of them, so that the controls answer.
// One slow picture says nothing: the window was minimised, the host stood still, or the first picture of a design loads its parts.
// view: design and number of the size. A new size makes the canvas empty, so the next picture comes at once. All times in ms
export function pacer(){let began=0,rest=0,heavy=0,view,odd=true;return{
  due(t,v){if(began){const ms=t-began;began=0;if(!odd)heavy=ms>150?Math.min(3,heavy+1):0;rest=heavy>2?t+Math.min(4e3,ms*3):0}
    odd=v!==view;if(!odd&&t<rest)return false;view=v;return true},
  drawn(t){began=t},pause(){began=rest=0}}}
