// Your presets: checked data in the storage of the browser. No user interface here.
import {KICKS,MASKS,BNAME} from './shapes.js';import {cleanMod} from './mod.js';import {cleanFx} from './fx.js';
const KEY='phase-echo-presets',N=512,isN=v=>typeof v==='number'&&Number.isFinite(v),num=(v,a,b,d)=>isN(v)?Math.max(a,Math.min(b,v)):d,has=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k);
const text=(v,n)=>typeof v==='string'?v.replace(/\s+/g,' ').trim().slice(0,n):'';
// a curve that you made: 512 values, largest value 1
export const pack=t=>{let m=0;for(const v of t)m=Math.max(m,Math.abs(v));return Array.from(t,v=>+(v/(m||1)).toFixed(4))};
// a shape is the name of a list entry, or {name, t} for your own curve
const curve=(v,list,d)=>has(list,v)?v:v&&Array.isArray(v.t)&&v.t.length===N&&v.t.every(isN)&&v.t.some(x=>x!==v.t[0])?{name:text(v.name,40)||'Drawn',t:pack(v.t)}:d;
// data from a file can be wrong: keep only known fields with permitted values. ranges = [[id, min, max, default]]
export function clean(o,ranges){if(!o||typeof o!=='object'||!o.set||typeof o.set!=='object')return null;const s=Array.isArray(o.steps)?o.steps:[];
  return{name:text(o.name,40)||'Preset',set:Object.fromEntries(ranges.map(([i,a,b,d])=>[i,num(o.set[i],a,b,d)])),kind:has(BNAME,o.kind)?o.kind:'bell',form:curve(o.form,KICKS,'sine'),mask:curve(o.mask,MASKS,'point'),
    root:Math.round(num(o.root,24,72,48)),bpm:Math.round(num(o.bpm,40,180,60)),steps:Array.from({length:16},(_,i)=>{const x=s[i];return x&&isN(x.k)&&isN(x.a)?{k:Math.round(num(x.k,1,8)),a:num(x.a,.1,10)}:null}),mel:text(o.mel,200),mod:cleanMod(o.mod),fx:cleanFx(o.fx)}}
// store: the place of the list. In the browser: its storage. The plugin and the program have a file
const browser={get:()=>localStorage.getItem(KEY),set:t=>localStorage.setItem(KEY,t),watch:f=>addEventListener('storage',e=>{if(e.key===KEY||e.key===null)f()})};
export function library(ranges,store=browser){
  let list=[],c=0;const id=()=>Date.now().toString(36)+(c++).toString(36)+Math.random().toString(36).slice(2,6);
  const read=t=>{const d=JSON.parse(t),a=Array.isArray(d)?d:d?.presets;if(!Array.isArray(a))throw Error('no list');return a.map(o=>{const p=clean(o,ranges);return p&&{id:typeof o.id==='string'&&/^\w{1,40}$/.test(o.id)?o.id:id(),...p}}).filter(Boolean)};
  const load=()=>{try{list=read(store.get()||'[]')}catch{list=[]}};
  const file=()=>JSON.stringify({app:'PhaseEchoSynth',version:1,presets:list});
  // false: the browser did not keep the list (storage is full or not permitted)
  const save=()=>{try{store.set(file());return true}catch{return false}};
  const free=(n,skip)=>{const u=new Set(list.filter(p=>p.id!==skip).map(p=>p.name));if(!u.has(n))return n;const b=n.replace(/ \d+$/,'').slice(0,35);let i=2;while(u.has(b+' '+i))i++;return b+' '+i};
  const same=p=>JSON.stringify({...p,id:0,name:0});
  load();
  return{load,file,free,get all(){return list},get:i=>list.find(p=>p.id===i),
    add(o){const p={id:id(),...clean(o,ranges)};p.name=free(p.name);list=[...list,p];return[p,save()]},
    change(i,o){list=list.map(p=>{if(p.id!==i)return p;const q={id:i,...clean({...p,...o},ranges)};q.name=free(q.name,i);return q});return save()},
    remove(i){list=list.filter(p=>p.id!==i);return save()},
    restore(l){list=l;return save()},
    // adds the presets of a file; a preset that is in the list already (same name and values) stays as it is
    merge(t){let n=0,k=0;for(const p of read(t)){if(list.some(q=>q.name===p.name&&same(q)===same(p))){k++;continue}list=[...list,{...p,id:id(),name:free(p.name)}];n++}return{added:n,known:k,kept:save()}},
    onChange(f){store.watch(()=>{load();f()})}}}
