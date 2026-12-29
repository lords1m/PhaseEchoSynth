import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import * as E from '../src/engine.js';import {PARAMS,P,u0,v0} from '../src/params.js';import {REG,makeMods,emptyMod,cleanMod,loops,DST,SRC,DIV} from '../src/mod.js';
import {body,ratios} from '../src/shapes.js';import {digest,rig} from '../scripts/reference.mjs';
const TAU=2*Math.PI,ref=JSON.parse(fs.readFileSync(new URL('./reference.json',import.meta.url))),near=(a,b,e=1e-9,m='')=>assert.ok(Math.abs(a-b)<=e,`${m} ${a} ≠ ${b}`);
const base=Object.fromEntries(P.map(p=>[p[0],p[7]]));
const mod=(o={})=>{const m=emptyMod();for(const k of['lfo','env','mac'])(o[k]||[]).forEach((x,i)=>Object.assign(m[k][i],x));m.con=(o.con||[]).map((c,i)=>({id:i+1,amt:1,curve:0,via:'',on:1,...c}));return m};
// settings as sim.js sends them
const set=(ui,m,bpm=60)=>{const s={...base,...ui};return{set:{...Object.fromEntries(P.filter(p=>p[0]!=='str').map(p=>[p[0],p[8](s[p[0]])])),lor:0,width:.15,breath:.4,lift:.5,rep:1,keep:1,form:null,mask:null,part:s.str?{id:1,r:ratios('bell',s.str)}:null,body:body('bell'),bpm,ui:s,mod:m}}};
const one=(o,f)=>{const M=makeMods(48000),r=M.note();M.set(mod(o),{...base,...o.ui},o.bpm||60);M.prop(r,{a:3.16,f:261.63,k:1,rn:1,...o.note});M.start(r,o.gate??1);return f(M,r)};
const at=(M,r,t)=>{const dt=t-r.age;if(dt>0){M.tick(M.g,r,dt);M.step(r,dt)}M.calc(r)};

test('without connections the sound is the same to the bit',()=>{assert.deepEqual(digest(E),ref);
  // the same with LFOs, envelopes and a connection that is off
  const wrap={...E,makePlayer:(...a)=>{const p=E.makePlayer(...a);return{...p,msg:m=>{p.msg(m.set?.temp?{set:{...m.set,mod:mod({lfo:[{rate:3}],con:[{src:'lfo1',dst:'temp',on:0}]}),ui:base,bpm:90}}:m)}}}};assert.deepEqual(digest(wrap),ref)});

test('LFO shapes, start phase, polarity and fade',()=>{const v=(l,t)=>one({lfo:[{rate:1,...l}]},(M,r)=>{at(M,r,t);return M.lfo(r,0)});
  for(const[s,...e]of[['sine',0,1,0,-1],['tri',0,1,0,-1],['up',-1,-.5,0,.5],['down',1,.5,0,-.5],['square',1,1,-1,-1]])e.forEach((x,i)=>near(v({shape:s},i/4),x,1e-9,s+i));
  near(v({shape:'sine',phase:.25},0),1);near(v({shape:'square',bi:0},.6),0);near(v({shape:'up',bi:0},.25),.25);near(v({shape:'square',fade:2},.4),.2);
  assert.equal(v({shape:'hold'},.1),v({shape:'hold'},.9));assert.notEqual(v({shape:'hold'},.1),v({shape:'hold'},1.1));
  near(v({shape:'smooth'},1),v({shape:'hold'},1.5));for(let t=0;t<9;t+=.13)assert.ok(Math.abs(v({shape:'smooth'},t))<=1)});
test('LFO modes: free is global, retrigger starts at the kick, one shot stops',()=>{
  one({lfo:[{rate:1},{rate:1,mode:'retrig'},{rate:1,mode:'one',shape:'up'}]},(M,r)=>{at(M,r,1.25);near(M.lfo(r,0),1);near(M.lfo(r,1),1);near(M.lfo(r,2),1,1e-6);M.start(r,1);near(M.lfo(r,0),1);near(M.lfo(r,1),0);near(M.lfo(r,2),-1);at(M,r,.25);near(M.lfo(r,0),0);near(M.lfo(r,1),1)})});
test('tempo: straight, triplet and dotted; position in the bar',()=>{assert.deepEqual([DIV['4/1'],DIV['1/4'],DIV['1/32'],DIV['1/8.']],[16,1,.125,.75]);near(DIV['1/4T'],2/3);
  one({bpm:120,lfo:[{sync:1,div:'1/4'},{sync:1,div:'1/8T'},{sync:1,div:'1/2.'}]},(M,r)=>{near(M.rate(r,0),2);near(M.rate(r,1),6);near(M.rate(r,2),2/3);M.align(3.75);near(M.g[0],3.75);near(M.g[2],1.25)});
  const r=rig(E);r.msg(set({},mod({lfo:[{sync:1,div:'1/4'}],con:[{src:'lfo1',dst:'pick',amt:.1}]}),125));r.run(.37);r.msg({seq:{ring:0,f:110,len:15/125,steps:Array(16).fill({k:1,a:3})}});r.run(1);
  const e=r.ev.filter(e=>e.kick!=null).at(-1),q=r.ev.filter(e=>e.kick!=null).length-1,now=r.pl.state().t;near((r.pl.M.g[0]-(now-e.n/48000)*125/60-q/4+9)%1%.9999,0,2e-3,'phase at a step')});

test('envelope: delay, attack, hold, decay, sustain, release and curve',()=>{const env=[{delay:.1,a:.2,h:.1,d:.4,s:.5,r:.2,curve:0}];
  one({env},(M,r)=>{for(const[t,v]of[[.05,0],[.2,.5],[.35,1],[.6,.75],[.8,.5],[2,.5]]){at(M,r,t);near(M.env(r,0),v,1e-9,'t='+t)}M.release(r);at(M,r,2.1);near(M.env(r,0),.25);at(M,r,2.3);near(M.env(r,0),0)});
  one({env},(M,r)=>{at(M,r,.2);M.release(r);at(M,r,.3);near(M.env(r,0),.25,1e-9,'release in the attack');M.start(r,1);near(M.env(r,0),.25,1e-9,'no jump at the next kick')});
  one({env,gate:0},(M,r)=>{at(M,r,.9);near(M.env(r,0),.25,1e-9,'a step releases after the decay')});
  one({env:[{...env[0],curve:.5}]},(M,r)=>{at(M,r,.2);near(M.env(r,0),.75)})});

test('sources of a note',()=>one({note:{a:10,f:523.25,k:8,rn:5,x:[0,6,.4,.75]}},(M,r)=>{near(r.vel,1);near(r.key,.25,1e-3);near(r.pad,1);near(r.press,.4);near(r.timb,.5);near(r.bend,.5);const a=r.rnd;M.prop(r,{a:1,f:440,k:1,rn:5});assert.equal(r.rnd,a);near(r.vel,.5);M.prop(r,{a:1,f:440,k:1,rn:6,v:.3});assert.notEqual(r.rnd,a);near(r.vel,.3)}));
test('connections add, the sum stays in the range, the depth is in the range 0..1 of the control',()=>{const u=(con,ui={},id='pick')=>one({ui,mac:[{v:1},{v:.5}],con},(M,r)=>M.u(r,M.T[id])),pk=P.find(p=>p[0]==='pick'),c=u0(pk,1.1);
  near(u([{src:'mac1',dst:'pick',amt:.2},{src:'mac2',dst:'pick',amt:.3}]),c+.35);near(u([{src:'mac1',dst:'pick',amt:.9},{src:'mac2',dst:'pick',amt:.9}]),1);near(u([{src:'mac1',dst:'pick',amt:-1}]),0);
  one({mac:[{v:1}],con:[{src:'mac1',dst:'pick',amt:.25}]},(M,r)=>near(M.val(r,M.T.pick),v0(pk,c+.25)/57.2958));near(u([{src:'mac2',dst:'pick',amt:.4,curve:.5}]),c+.1);near(u([{src:'mac1',dst:'pick',amt:.2,on:0}]),c)});
test('via scales the depth; a bipolar via goes from 0 to 1',()=>{const y=(via,m2,l={})=>one({mac:[{v:1},{v:m2}],lfo:[{shape:'square',...l}],con:[{src:'mac1',dst:'flow',amt:.2,via}]},(M,r)=>r.d[M.T.flow]);near(y('mac2',.5),.1);near(y('mac2',0),0);near(y('lfo1',0),.2);near(y('lfo1',0,{phase:.5}),0)});
test('depth and LFO rate are targets',()=>{one({mac:[{v:1},{v:.25}],con:[{src:'mac1',dst:'flow',amt:.1},{src:'mac2',dst:'c1',amt:.5}]},(M,r)=>near(r.d[M.T.flow],.35));
  one({mac:[{v:1}],lfo:[{rate:1}],con:[{src:'mac1',dst:'lfo1.rate',amt:1}]},(M,r)=>near(M.rate(r,0),40,1e-9))});
test('loops are found, stay finite and give the same result again',()=>{const con=[{src:'mac1',dst:'c2',amt:1},{src:'lfo1',dst:'c1',amt:1},{src:'lfo1',dst:'lfo1.rate',amt:1},{src:'mac1',dst:'c4',amt:1},{src:'lfo2',dst:'flow',amt:.3}],m=mod({mac:[{v:1}],con});assert.deepEqual([...loops(m)].sort(),[1,2,3,4]);
  const go=()=>{const r=rig(E);r.msg(set({},m));r.msg({hit:{ring:0,f:110,k:1,a:3,fresh:1}});r.run(.6);for(const b of r.out)for(const v of b)assert.ok(Number.isFinite(v)&&Math.abs(v)<=1);return r.out};const a=go(),b=go();assert.deepEqual(a,b)});

test('values for a kick are those at the time of the kick, not of the order',()=>{const r=rig(E),rate=1.7,sp=P.find(p=>p[0]==='temp');r.msg(set({},mod({lfo:[{rate}],con:[{src:'lfo1',dst:'temp',amt:.4},{src:'lfo1',dst:'force',amt:.5}]})));
  r.msg({seq:{ring:0,f:110,len:.12,steps:Array(16).fill({k:1,a:3})}});r.run(2.2);const k=r.ev.filter(e=>e.kick!=null);assert.ok(k.length>12);let early=0;
  for(const e of k){const t=e.n/48000,x=Math.sin(TAU*rate*t),s=v0(sp,u0(sp,.55)+.4*x);near(e.sig/TAU,s,1e-6,'spread');near(e.A/TAU,.1*100**Math.min(1,Math.log(3/.1)/Math.log(100)+Math.round(.5*x*16)/16),1e-6,'strength');early=Math.max(early,Math.abs(s-v0(sp,u0(sp,.55)+.4*Math.sin(TAU*rate*(t-.15)))))}assert.ok(early>.2)});
test('envelope for a kick: value directly before the kick; velocity: value of the new note',()=>{const r=rig(E),sp=P.find(p=>p[0]==='temp');r.msg(set({},mod({env:[{a:1,curve:0}],con:[{src:'env1',dst:'temp',amt:.5}]})));r.msg({hit:{ring:0,f:110,k:1,a:3,fresh:1,hold:1}});r.run(.5);r.msg({hit:{ring:0,f:110,k:1,a:3,fresh:1,hold:1}});r.run(.1);
  const k=r.ev.filter(e=>e.kick!=null);near(k[0].sig/TAU,.55,1e-6);near(k[1].sig/TAU,v0(sp,u0(sp,.55)+.5*(k[1].n-k[0].n)/48000),1e-6);
  const q=rig(E);q.msg(set({},mod({con:[{src:'vel',dst:'temp',amt:1}]})));for(const a of[.1,1]){q.msg({hit:{ring:0,f:110,k:1,a,fresh:1}});q.run(.2)}near(q.ev.filter(e=>e.kick!=null)[1].sig/TAU,v0(sp,Math.min(1,u0(sp,.55)+.5)),1e-6)});
test('the drift is modulated between the order and the kick also, without a jump',()=>{const r=rig(E);r.msg(set({},mod({lfo:[{rate:9,shape:'sine'}],con:[{src:'lfo1',dst:'flow',amt:.5}]})));r.msg({seq:{ring:0,f:110,len:.12,steps:Array(16).fill(0).map((_,i)=>i%2?null:{k:1,a:3})}});let last=null,mx=0;const slope=[];
  for(let i=0;i<500;i++){r.run(128/48000);const g=r.pl.rings.get(0);if(!g||!g.on)continue;const e=r.ev.filter(e=>e.kick!=null).length;if(last&&last[1]===e){mx=Math.max(mx,Math.abs(g.s-last[0]));if(g.next)slope.push(g.s-last[0])}last=[g.s,e]}assert.ok(mx<128/48000*3,'step '+mx);assert.ok(Math.max(...slope)-Math.min(...slope)>.002,'the path is not straight')});

// a macro that moves a control must sound as the control itself
test('modulated value = same value of the control',()=>{const cases=[['temp',2.1],['num',3,{gap:1.7}],['gap',2.4,{num:3}],['forget',.7],['flow',.4],['halt',.4],['pick',4],['str',.6],['vol',.35]],run=(ui,m,keep)=>{const r=rig(E);r.msg(set(ui,m));r.msg({hit:{ring:0,f:110,k:1,a:3,fresh:1,hold:1}});r.run(.25);if(keep)r.msg({hit:{ring:0,f:110,k:2,a:1.2,hold:1}});r.run(.5);return r.out};
  for(const[id,v,ui={}]of cases){const p=P.find(p=>p[0]===id),b=ui[id]??p[7],d=u0(p,v)-u0(p,b);const a=run({...ui,[id]:v},mod()),c=run(ui,mod({mac:[{v:1}],con:[{src:'mac1',dst:id,amt:d}]}),0);let e=0,s=0;for(let i=60;i<a.length;i++)for(let j=0;j<128;j++){e=Math.max(e,Math.abs(a[i][j]-c[i][j]));s=Math.max(s,Math.abs(a[i][j]))}assert.ok(s>.01);assert.ok(e<s*.01,`${id}: difference ${e}, level ${s}`)}});
test('pitch, level, brightness and width have an effect',()=>{const run=con=>{const r=rig(E);r.msg(set({},mod({mac:[{v:1}],con})));r.msg({hit:{ring:0,f:110,k:1,a:3,fresh:1}});r.run(.3);return r},rms=(r,c=0)=>{let s=0;for(let i=60+c;i<r.out.length;i+=2)for(const v of r.out[i])s+=v*v;return Math.sqrt(s)};
  const a=run([]),oct=run([{src:'mac1',dst:'pitch',amt:.25}]);near(oct.pl.state().rings[0].f,220,1e-6);assert.ok(rms(run([{src:'mac1',dst:'level',amt:-.5}]))<1e-6);
  const hf=r=>{let s=0;for(let i=60;i<r.out.length;i+=2)for(let j=1;j<128;j++)s+=(r.out[i][j]-r.out[i][j-1])**2;return Math.sqrt(s)/rms(r)};const dark=hf(run([{src:'mac1',dst:'bright',amt:-.5}])),plain=hf(a);assert.ok(dark<.7*plain,dark+' '+plain);
  const side=r=>{let s=0;for(let i=60;i<r.out.length;i+=2)for(let j=0;j<128;j++)s+=(r.out[i][j]-r.out[i+1][j])**2;return Math.sqrt(s)/rms(r)};assert.ok(side(run([{src:'mac1',dst:'width',amt:-.3}]))<1e-3);assert.ok(side(a)>.05)});
test('modulated diffusion does not reset the rings, modulated spread needs one table only',()=>{const r=rig(E);r.msg(set({forget:.4},mod({lfo:[{rate:4.3}],con:[{src:'lfo1',dst:'forget',amt:.15}]})));for(let i=0;i<5;i++){r.msg({hit:{ring:0,f:110,k:1,a:1.2}});r.run(.15)}assert.deepEqual(r.jobs.map(j=>j.keep>0),[false,true,true,true,true]);assert.equal(new Set(r.jobs.map(j=>j.dif)).size,5);
  const q=rig(E);q.msg(set({},mod({con:[{src:'rnd',dst:'temp',amt:.4}]})));for(let i=0;i<12;i++){q.msg({hit:{ring:i%4+1,f:110,k:1,a:3,fresh:1,skip:1}});q.run(.06)}assert.equal(new Set(q.ev.filter(e=>e.kick!=null).map(e=>e.sig)).size>8,true);assert.equal(q.jobs.filter(j=>!j.mute).length,1)});
test('a new note gets its value at once and pads repeat the same chance after a new start',()=>{const go=()=>{const r=rig(E);r.msg(set({},mod({con:[{src:'rnd',dst:'pitch',amt:.5},{src:'rnd',dst:'pick',amt:.3}]})));r.run(.05);r.msg({seq:{ring:0,f:110,len:.1,steps:Array(16).fill({k:1,a:3})}});r.run(1);return r.out};assert.deepEqual(go(),go())});

test('the text of the functions works alone, as in the worklet',()=>{const src=f=>`const ${f.name}=${f};`,ctx=vm.createContext({console});const Q=vm.runInContext(src(E.CFG)+src(PARAMS)+src(REG)+src(makeMods)+src(E.makePlayer)+src(E.makeKernel)+'({CFG,makePlayer,makeKernel})',ctx);const r=rig(Q);r.msg(set({},mod({lfo:[{rate:3}],con:[{src:'lfo1',dst:'pick',amt:.3}]})));r.msg({hit:{ring:0,f:110,k:1,a:3,fresh:1}});r.run(.2);assert.ok(r.out.some(b=>b.some(v=>Math.abs(v)>.01)))});
test('presets: unknown sources and targets go away, values stay in their range',()=>{assert.deepEqual(cleanMod(undefined),emptyMod());assert.deepEqual(cleanMod({lfo:7,env:[null],mac:'x',con:{}}),emptyMod());
  const c=(id,src,dst,o)=>({id,src,dst,amt:.5,...o}),m=cleanMod({lfo:[{shape:'constructor',rate:1e9,div:'9/9',mode:'one',bi:0,x:1}],env:[{a:-4,s:2}],mac:[{name:'  My   macro ',v:4}],con:[c(1,'lfo1','pick',{amt:9,via:'nope'}),c(2,'nope','pick'),c(3,'lfo1','nope'),c(4,'vel','c1'),c(5,'vel','c3'),c(6,'vel','c5'),c(1,'vel','temp'),c(7,'mac1','lfo2.rate',{on:0}),c(8,'constructor','__proto__')]});
  assert.deepEqual(m.con.map(c=>c.id),[1,4,7]);assert.deepEqual(m.con[0],{id:1,src:'lfo1',dst:'pick',amt:1,curve:0,via:'',on:1});assert.deepEqual([m.lfo[0].shape,m.lfo[0].rate,m.lfo[0].div,m.lfo[0].mode,m.lfo[0].bi,'x'in m.lfo[0]],['sine',40,'1/4','one',0,false]);assert.deepEqual([m.env[0].a,m.env[0].s,m.mac[0].name,m.mac[0].v],[.001,1,'My macro',1]);
  assert.equal(cleanMod({con:Array.from({length:50},(_,i)=>c(i+1,'vel','pick'))}).con.length,32);assert.deepEqual(cleanMod(JSON.parse(JSON.stringify(m))),m)});
test('registry: ids are unique, each entry is complete',()=>{const ids=[...SRC,...DST].map(x=>x.id);assert.equal(new Set(ids).size,ids.length);for(const d of DST){assert.ok(['run','kick','cloud'].includes(d.when));assert.equal(typeof d.p[5](d.p[7]),'string');assert.ok(d.p[7]>=d.p[3]&&d.p[7]<=d.p[4])}});
