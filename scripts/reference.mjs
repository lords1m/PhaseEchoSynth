// Fixed sequences of kicks for the test "without connections the sound is the same to the bit".
// node scripts/reference.mjs writes test/reference.json. The file in the repository comes from the engine before the modulation system: write it again only when the sound is meant to change.
import fs from 'node:fs';import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
import {KICKS,MASKS,ratios} from '../src/shapes.js';
// a player with a kernel that answers at once. fx: effects, or nothing
export function rig(E,sr=48000,fx){const q=[],ev=[],jobs=[];let pl;const k=E.makeKernel((z,m)=>z==='player'&&q.push(m));pl=E.makePlayer(sr,m=>{if(m.A)jobs.push(m);k.msg(m);while(q.length)pl.msg(q.shift())},e=>ev.push(e),fx);
  const out=[];const run=(s,n=128)=>{for(let i=0,c=Math.round(s*sr/n);i<c;i++){const L=new Float32Array(n),R=new Float32Array(n);pl.render(L,R);out.push(L,R)}};return{pl,ev,jobs,out,run,msg:m=>pl.msg(m)}}
const set=o=>({set:{temp:.55,lor:0,forget:0,flow:1,halt:.9,pick:.0192,vol:.8,width:.15,breath:.4,lift:.5,rep:1,keep:1,form:null,mask:null,num:1,gap:0,part:null,...o}}),steps=o=>Array.from({length:16},(_,i)=>o[i]||null);
export const SCENES={
  live(r){r.msg(set());r.msg({hit:{ring:0,f:130.8,k:1,a:3,fresh:1,hold:1}});r.run(.4);r.msg({hit:{ring:0,f:130.8,k:2,a:1.3}});r.run(.3);r.msg({off:0});r.run(.4);r.msg(set({flow:-.5,pick:.05}));r.msg({hit:{ring:0,f:98,k:3,a:4,fresh:1}});r.run(.5);r.msg({tune:{ring:0,f:110}});r.run(.2)},
  steps(r){r.msg(set({temp:.35,num:3,gap:9.7,form:{id:KICKS.saw.id,t:KICKS.saw.t,hold:KICKS.saw.hold}}));r.msg({seq:{ring:0,f:65.4,len:15/125,steps:steps({0:{k:1,a:4},2:{k:3,a:1.2},3:{k:2,a:2.5},6:{k:1,a:1.5}})}});r.run(1.1);r.msg({hit:{ring:0,k:4,a:.9,f:65.4}});r.run(1.2);r.msg({seq:null});r.run(.3)},
  song(r){r.msg(set({temp:.12,forget:.04,mask:{id:MASKS.va.id,g:MASKS.va.g},part:{id:1,r:ratios('bell',.6)}}));const ev=[];for(let i=0;i<14;i++)ev.push({t:i*.25,d:.4,ring:i%5,f:130.8*2**((i*5%12)/12),a:1.6+i%3,x:i%2?[0,0,.4,.5,.1,.5,.7,.9]:undefined});r.msg({song:{id:1,sp:2,len:4,ev}});r.run(1.4);r.msg({set:{forget:.2,vol:.5}});r.run(1)}};
export const digest=E=>Object.fromEntries(Object.entries(SCENES).map(([n,f])=>{const r=rig(E,n==='steps'?44100:48000);f(r);const h=createHash('sha256');let p=0;for(const b of r.out){h.update(new Uint8Array(b.buffer));for(const v of b)p=Math.max(p,Math.abs(v))}return[n,{blocks:r.out.length/2,peak:+p.toFixed(4),sha256:h.digest('hex')}]}));
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const d=digest(await import('../src/engine.js'));fs.writeFileSync(new URL('../test/reference.json',import.meta.url),JSON.stringify(d,null,1)+'\n');console.log(d)}
