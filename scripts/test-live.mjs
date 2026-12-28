// npm test: compares the live engine with the theory. Fixed random numbers: each run gives the same values.
import assert from 'node:assert/strict';import {test} from 'node:test';import fs from 'node:fs';import {levels} from './test-swarm.mjs';import {PRE} from '../src/swarm-presets.js';import {readMidi} from '../src/midi.js';import {makeLive} from '../src/live.js';
const run=(set,{T=6,hit,tune=[131]}={})=>{const e=makeLive(48000,tune.length,2048);e.msg({tune});e.msg({set});if(hit)e.msg({hit:{ring:0,k:1,a:hit}});const z=[];for(let i=0;i<T*750;i++){e.step();const r=e.rings[0];z.push(Math.hypot(r.zr[1],r.zi[1]))}return{e,z,end:z.slice(-750).reduce((a,b)=>a+b)/750}};
test('without forces the kick gives the exact Bessel function',()=>{ // |Z1(s)| = J1(A·s)·exp(−(σs)²/2)
  const{z}=run({bath:0},{T:.3,hit:1.5}),s=150*64/48000,A=1.5*2*Math.PI*s;let J=0;for(let i=0;i<1000;i++){const a=(i+.5)*Math.PI/1000;J+=Math.cos(a-A*Math.sin(a))/1000}
  const x=Math.abs(J)*Math.exp(-.5*(.35*2*Math.PI*s)**2);assert.ok(Math.abs(z[150]-x)<.03,`${z[150]} / ${x}`)});
test('attraction: noise below the threshold, a clump above it',()=>{assert.ok(run({inter:.5},{T:8}).end<.1);assert.ok(run({inter:2.5},{T:8}).end>.6)});
test('feedback: the kicker position decides between growth and damping',()=>{assert.ok(run({fb:3,pos:0},{T:8}).end>.6);assert.ok(run({fb:3,pos:180},{T:8}).end<.05)});
test('the motor holds the pitch and all values stay finite',()=>{const{e}=run({fb:4,pos:60,delay:.3,inter:1},{hit:3});let m=0;for(const p of e.rings[0].p)m+=p/2048;assert.ok(Number.isFinite(m)&&Math.abs(m)/2/Math.PI<.1,m+' Hz')});
test('a sleeping ring stays silent until a kick',()=>{const w={wake:0,fb:4,pos:0,inter:2};assert.ok(run(w,{T:8}).end<.1);assert.ok(run(w,{T:8,hit:1}).end>.6)});
test('sequencer and release: the ring stops after the note length, and the next step starts it again',()=>{
  const e=makeLive(48000,1,2048),L=new Float32Array(128),R=new Float32Array(128),lv=[];e.msg({set:{wake:0,fb:4,pos:0,sigma:1,bath:1}});e.msg({seq:{len:.25,gate:4,steps:[[{ring:0,f:131,a:2}],...Array(15).fill([])]}});
  for(let i=0;i<375*8;i++){e.render(L,R);let m=0;for(const v of L)m=Math.max(m,Math.abs(v));lv.push(m)}const s=(a,b)=>Math.max(...lv.slice(a*375|0,b*375|0));assert.ok(s(.1,1)>.05,s(.1,1)+'');assert.ok(s(2.2,4)<1e-3,s(2.2,4)+'');assert.ok(s(4.05,5)>.05)});
test('melody: all notes of a MIDI file start, and the output stays finite and below 1',()=>{
  const g=readMidi(new Uint8Array(fs.readFileSync(new URL('../midi/bach-prelude-c.mid',import.meta.url))),'',8),e=makeLive(48000,8,512),L=new Float32Array(128),R=new Float32Array(128);assert.ok(g.ev.every(n=>n.ring<8));
  e.msg({set:{wake:0,inter:1.5,couple:.5,sigma:.8,part:null}});e.msg({song:{id:1,sp:2,len:g.len,ev:g.ev.map(n=>({...n,f:440*2**((n.n-69)/12)}))}});let m=0;for(let i=0;i<375*6;i++){e.render(L,R);for(const v of L)m=Math.max(m,Math.abs(v))}assert.ok(m>.05&&m<=.901,m+'');assert.ok(e.state().note>=g.ev.filter(n=>n.t<11).length-2)});
test('Swarm: each pattern sounds in the first 5 seconds and does not clip',()=>{for(let i=0;i<PRE.length;i++){const r=levels(i,5,1024);assert.ok(Math.max(...r.db)>-30&&r.peak<=.901,PRE[i][0]+' '+r.db+' '+r.peak)}});
test('coupling: a kicked ring moves a ring with a common partial, and only that ring',()=>{
  const peak=(couple,f)=>{const e=makeLive(48000,2,8192);e.msg({tune:[131,f]});e.msg({set:{couple}});e.msg({hit:{ring:0,a:1}});let m=0;for(let i=0;i<600;i++){e.step();const r=e.rings[1];m=Math.max(m,Math.hypot(r.zr[1],r.zi[1]))}return m};
  const off=peak(0,262),oct=peak(2,262),far=peak(2,4500);assert.ok(oct>.1&&oct>3*off,`${oct} / ${off}`);assert.ok(far<1.5*off,`${far} / ${off}`)});
