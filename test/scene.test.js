// The state of the scene with the silent preview, without a browser: the kernel runs in this thread.
import test from 'node:test';import assert from 'node:assert/strict';
globalThis.matchMedia=()=>({matches:false});globalThis.document={hidden:false};globalThis.window=globalThis;delete globalThis.Worker;URL.createObjectURL=()=>{throw Error('no worker')};
const M=await import('../src/sim.js'),{link,emptyMod}=await import('../src/mod.js'),{P,u0,v0}=await import('../src/params.js');const{S,V,r,cx,tick,push,changed}=M,wait=()=>new Promise(f=>setTimeout(f,1));
let t=performance.now();const go=async s=>{for(let i=0;i<s*50;i++){t+=20;tick(t,.02);await wait()}},near=(a,b,e,m='')=>assert.ok(Math.abs(a-b)<=e,`${m} ${a} ≠ ${b}`),row=i=>P.find(p=>p[0]===i);
const fresh=async(set,con,mac=1)=>{Object.assign(S,M.DEF,set);S.mod=emptyMod();S.mod.mac[0].v=mac;for(const[d,a]of con)link(S.mod,'mac1',d,a);push();changed('mod');t+=20000;await go(.6)};
test('without connections the scene shows the controls',async()=>{await fresh({},[]);assert.ok(r.on);for(const p of P)assert.equal(V[p[0]],S[p[0]]);near(r.sig,.55*2*Math.PI,1e-6)});
test('the scene shows the modulated values, the controls keep theirs',async()=>{await fresh({},[['pick',.2],['halt',-.5],['vol',-.3],['forget',.2],['str',.5]]);near(V.pick,v0(row('pick'),u0(row('pick'),1.1)+.2),1e-6);near(V.halt,.4,1e-6);near(V.vol,.5,1e-3);near(V.forget,.4,1e-6);near(V.str,.5,1e-6);assert.equal(S.pick,1.1);assert.equal(S.str,0);const R=M.now();assert.ok(R&&Math.abs(R[3]-3)>.05);
  S.mod=emptyMod();push();await go(.1);assert.equal(V.pick,1.1);assert.equal(M.now(),undefined)});
test('a modulated spread gives the same density as the control',async()=>{const p=row('temp'),d=u0(p,1.8)-u0(p,.55);await fresh({temp:1.8},[]);const a=[.05,.1,.2].flatMap(s=>[1,2,5].flatMap(h=>cx(h,s))),sg=r.sig;await fresh({},[['temp',d]]);near(r.sig,sg,1e-5);assert.equal(r.e.raw,1);near(V.temp,1.8,1e-6);[.05,.1,.2].flatMap(s=>[1,2,5].flatMap(h=>cx(h,s))).forEach((x,i)=>near(x,a[i],2e-3,'value '+i));assert.ok(a.some(x=>Math.abs(x)>.05))});

// kicks of the preview every 200 ms, 16 ms per picture: mean step of angle, height and density in one picture
test('a kick moves the particles and the density without a jump',async()=>{const n=3000,pic=()=>({q:Array.from({length:n},(_,i)=>M.place(i)),h:M.rho.slice(),g:r.rng,rev:r.rev});
  for(const set of[{},{forget:.5},{num:3,gap:2},{echo:1,etime:.3}]){await fresh(set,[]);let a=pic(),kicks=0;
    for(let i=0;i<110;i++){if(i>20&&i<80&&i%13===0)changed('temp');t+=16;tick(t,.016);await wait();const b=pic();let w=0,p=0,d=0,v=0;
      for(let j=0;j<n;j++){const x=b.q[j][0]-a.q[j][0];w+=Math.abs(x-2*Math.PI*Math.round(x/2/Math.PI))/n;p+=Math.abs(b.q[j][1]-a.q[j][1])/n/b.g;v+=Math.max(Math.abs(a.q[j][1]),Math.abs(b.q[j][1]))*.016/n}
      for(let j=0;j<360;j++)d+=Math.abs(b.h[j]-a.h[j])/360;const at=JSON.stringify(set)+' picture '+i;assert.ok(w<v*1.3+.12,`${at}: angle ${w}, drift ${v}`);assert.ok(p<.08,`${at}: height ${p}`);if(b.rev!==a.rev){kicks++;assert.ok(p<.03,`${at}: height at the kick ${p}`);assert.ok(d<.06,`${at}: density ${d}`)}a=b}
    assert.ok(kicks>=4,'kicks '+kicks)}});
test('after the way to the new places, the particles have the density of the sound',async()=>{for(const set of[{},{num:3,gap:2},{form:null,forget:.3}]){await fresh(set,[]);changed('temp');t+=250;changed('temp');
    for(const at of[.75,1]){t+=at*800-300;tick(t,.016);for(let i=0;i<50;i++){t+=16;tick(t,.016);await wait()}assert.ok(r.mix>.999);for(const n of[6000,11000,30000])for(let h=1;h<4;h++){let c=0,s=0;for(let i=0;i<n;i++){const q=M.place(i)[0];c+=Math.cos(h*q)/n;s+=Math.sin(h*q)/n}const[x,y]=cx(h,r.now);near(Math.hypot(c-x,s-y),0,.06,`${n} particles, harmonic ${h}, s ${r.now}`)}}}});
test('at a new kick each particle takes a place near its old one',async()=>{const way=()=>{let w=0;for(let i=0;i<30000;i++){const x=r.th[i]+r.p[i]*r.now-r.th0[i];assert.ok(Math.abs(x)<3.3);w+=Math.abs(x)/30000}return w},one=()=>assert.equal(new Set(r.th).size>29000,true);
  const next=async()=>{const v=r.rev;changed('temp');for(let i=0;i<40&&r.rev===v;i++){t+=16;tick(t,.016);await wait()}assert.ok(r.rev>v)};
  await fresh({},[]);await go(3);await next();one();const even=way();await go(.06);await next();one();const dense=way();assert.ok(even<.6&&dense<1.2,`mean way ${even}, ${dense}`)}); // places by chance: 1.57
