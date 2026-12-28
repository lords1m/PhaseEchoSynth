// npm test: compares the live engine with the theory. Fixed random numbers: each run gives the same values.
import assert from 'node:assert/strict';import {test} from 'node:test';import {makeLive} from '../src/live.js';
const run=(set,{T=6,hit,tune=[131]}={})=>{const e=makeLive(48000,tune.length,2048);e.msg({tune});e.msg({set});if(hit)e.msg({hit:{ring:0,k:1,a:hit}});const z=[];for(let i=0;i<T*750;i++){e.step();const r=e.rings[0];z.push(Math.hypot(r.zr[1],r.zi[1]))}return{e,z,end:z.slice(-750).reduce((a,b)=>a+b)/750}};
test('without forces the kick gives the exact Bessel function',()=>{ // |Z1(s)| = J1(A·s)·exp(−(σs)²/2)
  const{z}=run({bath:0},{T:.3,hit:1.5}),s=150*64/48000,A=1.5*2*Math.PI*s;let J=0;for(let i=0;i<1000;i++){const a=(i+.5)*Math.PI/1000;J+=Math.cos(a-A*Math.sin(a))/1000}
  const x=Math.abs(J)*Math.exp(-.5*(.35*2*Math.PI*s)**2);assert.ok(Math.abs(z[150]-x)<.03,`${z[150]} / ${x}`)});
test('attraction: noise below the threshold, a clump above it',()=>{assert.ok(run({inter:.5},{T:8}).end<.1);assert.ok(run({inter:2.5},{T:8}).end>.6)});
test('feedback: the kicker position decides between growth and damping',()=>{assert.ok(run({fb:3,pos:0},{T:8}).end>.6);assert.ok(run({fb:3,pos:180},{T:8}).end<.05)});
test('the motor holds the pitch and all values stay finite',()=>{const{e}=run({fb:4,pos:60,delay:.3,inter:1},{hit:3});let m=0;for(const p of e.rings[0].p)m+=p/2048;assert.ok(Number.isFinite(m)&&Math.abs(m)/2/Math.PI<.1,m+' Hz')});
test('a sleeping ring stays silent until a kick',()=>{const w={wake:0,fb:4,pos:0,inter:2};assert.ok(run(w,{T:8}).end<.1);assert.ok(run(w,{T:8,hit:1}).end>.6)});
test('coupling: a kicked ring moves a ring with a common partial, and only that ring',()=>{
  const peak=(couple,f)=>{const e=makeLive(48000,2,8192);e.msg({tune:[131,f]});e.msg({set:{couple}});e.msg({hit:{ring:0,a:1}});let m=0;for(let i=0;i<600;i++){e.step();const r=e.rings[1];m=Math.max(m,Math.hypot(r.zr[1],r.zi[1]))}return m};
  const off=peak(0,262),oct=peak(2,262),far=peak(2,4500);assert.ok(oct>.1&&oct>3*off,`${oct} / ${off}`);assert.ok(far<1.5*off,`${far} / ${off}`)});
