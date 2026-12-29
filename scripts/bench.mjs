// node scripts/bench.mjs [old engine.js]: time of render for 12 notes that sound, blocks of 128 samples at 48 kHz (2.667 ms)
import {pathToFileURL} from 'node:url';import {rig} from './reference.mjs';import {ratios,body} from '../src/shapes.js';import {emptyMod,DST,SRC} from '../src/mod.js';import {P} from '../src/params.js';
const now=await import('../src/engine.js'),old=process.argv[2]&&await import(pathToFileURL(process.argv[2]).href),ui=Object.fromEntries(P.map(p=>[p[0],p[7]]));
function run(E,con,o={}){const r=rig(E),m=emptyMod(),s={...ui,temp:.12,pick:.6,...o};m.con=con;m.lfo.forEach((l,i)=>{l.rate=2+i;l.mode=['free','retrig','free'][i];l.shape=['sine','smooth','tri'][i]});m.mac.forEach(x=>x.v=.5);
  r.msg({set:{...Object.fromEntries(P.filter(p=>p[0]!=='str').map(p=>[p[0],p[8](s[p[0]])])),lor:0,width:.15,breath:.4,lift:.5,rep:1,keep:1,form:null,mask:null,part:s.str?{id:1,r:ratios('bell',s.str)}:null,body:body('bell'),mod:m,ui:s,bpm:90}});
  for(let i=0;i<12;i++)r.msg({hit:{ring:i,f:55*2**(i/4),k:1,a:3,fresh:1,hold:1}});r.run(.2);const L=new Float32Array(128),R=new Float32Array(128),t=[];for(let i=0;i<2500;i++){const a=performance.now();r.pl.render(L,R);t.push(performance.now()-a)}
  // the call in which 12 kicks are ordered at the same time (kernel not included)
  const T=[];for(let k=0;k<5;k++){const job=r.pl;for(let i=0;i<12;i++)job.msg({hit:{ring:i,f:55*2**(i/4),k:1,a:3,fresh:1,hold:1,skip:1}});let mx=0;for(let i=0;i<30;i++){const a=performance.now();r.pl.render(L,R);mx=Math.max(mx,performance.now()-a)}T.push(mx)}
  t.sort((a,b)=>a-b);T.sort((a,b)=>a-b);return`mean ${(t.reduce((a,b)=>a+b)/t.length).toFixed(3)}  median ${t[1250].toFixed(3)}  p99 ${t[2475].toFixed(3)} ms`+`   12 kicks at the same time ${T[0].toFixed(2)}–${T[4].toFixed(2)} ms`}
const S=SRC.map(s=>s.id),all=Array.from({length:32},(_,i)=>({id:i+1,src:S[i%S.length],dst:i<DST.length?DST[i].id:i<26?'c'+(i-17):DST[(i*5)%13].id,amt:(i%2?-1:1)*.15,curve:i%3?0:.3,via:i%4?'':S[(i+3)%9],on:1})).map(c=>c.dst==='level'?{...c,amt:.05}:c);
const cases=[...(old?[['before, 0 connections',old,[]],['before, bell partials',old,[],{str:1}]]:[]),['now, 0 connections',now,[]],['now, bell partials',now,[],{str:1}],['now, 1 connection',now,[all[7]]],['now, 32 connections, all targets',now,all]];
for(let k=0;k<2;k++)for(const[n,E,c,o]of cases)console.log(n.padEnd(34),run(E,c,o));
