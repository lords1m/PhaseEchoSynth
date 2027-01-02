// Effects: filter, distortion, chorus/phaser, delay and reverb.
import test from 'node:test';import assert from 'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
const E=await import('../src/engine.js'),{makeFx,emptyFx,cleanFx,fxVals,delayTime}=await import('../src/fx.js'),{P,FX}=await import('../src/params.js'),{PR,parse}=await import('../src/patterns.js'),{cleanMod,emptyMod,DST,DIV}=await import('../src/mod.js'),{KICKS}=await import('../src/shapes.js'),{library}=await import('../src/presets.js'),{rig,digest}=await import('../scripts/reference.mjs'),fs=await import('node:fs');
const sr=48000,ui=Object.fromEntries(P.map(p=>[p[0],p[7]])),fxs=(o,bpm=120)=>fxVals({...emptyFx(),...o},bpm);
// effects alone. inp(i): input; at: {sample: settings}; from: first sample of the result
function alone(o,inp,T,{at={},V}={}){const f=makeFx(sr),n=Math.ceil(T*sr/128)*128,L=new Float32Array(n),R=new Float32Array(n);f.set(fxs(o));for(let i=0;i<n;i++)L[i]=R[i]=inp(i);for(let i=0;i<n;i+=128){if(at[i])at[i](f);f.run(L.subarray(i,i+128),R.subarray(i,i+128),V?V(i,f):null,8)}return{L,R,f}}
const sine=(f,a=.5)=>i=>a*Math.sin(2*Math.PI*f*i/sr),rms=(x,a=0,b=x.length/sr)=>{let s=0;const i0=a*sr|0,i1=b*sr|0;for(let i=i0;i<i1;i++)s+=x[i]**2;return Math.sqrt(s/(i1-i0))},dB=x=>20*Math.log10(x);
const click=n=>i=>i===n?1:0,top=(x,a=0,b=x.length)=>{let m=0;for(let i=a;i<b;i++)m=Math.max(m,Math.abs(x[i]));return m};
// player with effects, settings as sim.js sends them
const set=(fx,{mod,bpm=120,s={}}={})=>{const u={...ui,...s};return{set:{...Object.fromEntries(P.filter(p=>p[0]!=='str').map(p=>[p[0],p[8](u[p[0]])])),lor:0,width:.15,breath:.4,lift:.5,rep:1,keep:1,form:KICKS[s.form]||null,mask:null,part:null,body:null,bpm,ui:{...u,...emptyFx(),...fx,eTime:delayTime({...emptyFx(),...fx},bpm)},mod:cleanMod(mod),fx:fxs(fx,bpm)}}};
const player=(fx,o)=>{const r=rig(E,sr,makeFx(sr));r.msg(set(fx,o));return r},hit=(o={})=>({hit:{ring:0,f:130.8,k:1,a:3,fresh:1,...o}}),join=(r,c=0)=>{const o=new Float32Array(r.out.length/2*128);for(let i=0;i<r.out.length/2;i++)o.set(r.out[2*i+c],i*128);return o};
const one={f:{fOn:1},d:{dOn:1},m:{mOn:1},e:{eOn:1},r:{rOn:1}},all=Object.assign({},...Object.values(one));

test('with all effects off the sound is the same to the bit, also after they were on',()=>{const ref=JSON.parse(fs.readFileSync(new URL('reference.json',import.meta.url)));
  assert.deepEqual(digest({...E,makePlayer:(s,j,e)=>{const p=E.makePlayer(s,j,e,makeFx(s));return{...p,msg:m=>p.msg(m.set?{set:{...m.set,fx:fxs({})}}:m)}}}),ref);
  // the states of the level and of the limit are the same: after the switch-off and the end of the way down, each sample is equal
  const go=on=>{const r=player({});r.msg(hit({hold:1}));r.run(.3);if(on){r.msg(set(all));r.run(.3);r.msg(set({}))}else r.run(.3);r.run(.3);return join(r)},a=go(0),b=go(1),n=sr*.65|0;let d=0;for(let i=n;i<a.length;i++)d=Math.max(d,Math.abs(a[i]-b[i]));assert.equal(d,0)});

test('each effect, each type, changes the sound',()=>{const go=fx=>{const r=player(fx);r.msg(hit());r.run(.8);return join(r)},dry=go({}),q=rms(dry);
  for(const e of FX)for(const t of e.types?Object.keys(e.types):[''])for(const c of[go({[e.k+'On']:1,...(t&&{[e.k+'Type']:t})})]){let d=0;c.forEach((v,i)=>d+=(v-dry[i])**2);d=Math.sqrt(d/c.length);assert.ok(d>.1*q,`${e.name} ${t}: ${(d/q).toFixed(3)}`)}});

test('filter: each type attenuates on the correct side of the cutoff',()=>{const g=(t,f)=>dB(rms(alone({fOn:1,fType:t,fCut:1000,fRes:0},sine(f),.3).L,.15,.3)/(.5/Math.SQRT2));
  assert.ok(Math.abs(g('lp',100))<.5&&g('lp',8000)<-30);assert.ok(Math.abs(g('hp',8000))<.5&&g('hp',100)<-30);assert.ok(Math.abs(g('bp',1000))<.5&&g('bp',100)<-12&&g('bp',8000)<-12);
  assert.ok(Math.abs(g('lp',1000)+3)<.3&&Math.abs(g('hp',1000)+3)<.3)});
test('filter: stable when the cutoff jumps between its limits in each block at full resonance',()=>{const{L,f}=alone({fOn:1,fRes:1},i=>(i*7919%1000)/500-1,1,{V:(i,f)=>{const V=new Float64Array(8*f.names.length);for(let q=0;q<8;q++){V.set(f.base,q*f.names.length);V[q*f.names.length]=q&1?20:2e4}return V}});assert.ok(L.every(Number.isFinite)&&top(L)<30,top(L))});

test('distortion: the level stays about the same when Drive goes up',()=>{const q=[1,2,3,4,5,6,7,8].map(h=>sine(110.3*h,.35*Math.SQRT2/Math.sqrt(8)*(h&1?1:-1))),x=i=>q.reduce((s,f)=>s+f(i),0);
  for(const t of['soft','hard','fold']){const l=[0,10,20,30,40].map(d=>dB(rms(alone({dOn:1,dType:t,dDrive:d,dMix:1,dTone:2e4},x,.4).L,.1,.4)));assert.ok(Math.max(...l)-Math.min(...l)<6,t+' '+l.map(v=>v.toFixed(1)))}});
test('distortion: oversampling lowers the aliasing by 20 dB and more',()=>{const f=5000,at=(x,f)=>{let a=0,b=0;const n=sr*.2;for(let i=0;i<n;i++){const w=.5-.5*Math.cos(2*Math.PI*i/n),p=2*Math.PI*f*i/sr;a+=w*x[i+4800]*Math.cos(p);b+=w*x[i+4800]*Math.sin(p)}return Math.hypot(a,b)};
  const x=alone({dOn:1,dType:'hard',dDrive:30,dMix:1,dTone:2e4},sine(f),.4).L,y=Float32Array.from({length:x.length},(_,i)=>Math.max(-1,Math.min(1,sine(f)(i)*10**1.5)));const al=x=>Math.hypot(...[13000,3000,7000].map(a=>at(x,a)))/at(x,f);assert.ok(dB(al(x))<dB(al(y))-20,dB(al(x)/al(y)))}); // 7, 9 and 11 times 5 kHz, folded at 24 kHz

test('chorus and phaser: left and right are different',()=>{for(const t of['chorus','phaser']){const{L,R}=alone({mOn:1,mType:t},sine(440),1);let d=0;L.forEach((v,i)=>d+=(v-R[i])**2);assert.ok(Math.sqrt(d/L.length)>.02,t)}});

test('delay: the repeats come at the set time, in ms and with the tempo, with the set feedback',()=>{for(const[o,T,bpm]of[[{eTime:.25},.25],[{eTime:.001},.001],[{eSync:1,eDiv:'1/8'},.25],[{eSync:1,eDiv:'1/16T'},1/12],[{eSync:1,eDiv:'1/8.'},.375]]){const{L}=alone({eOn:1,eFb:.5,eTone:2e4,eMix:.5,...o},click(4800),T*3+.3),n=Math.round(T*sr);
    assert.ok(Math.abs(L[4800]-1)<1e-6);for(const[k,v]of[[1,1],[2,.5],[3,.25]])assert.ok(Math.abs(L[4800+k*n]-v)<.01,`${JSON.stringify(o)} ${k}: ${L[4800+k*n]}`);assert.ok(top(L,4801,4800+n-2)<.01)}
  const{L,R}=alone({eOn:1,ePp:1,eTime:.1,eFb:.5,eTone:2e4,eMix:.5},click(4800),.5);assert.ok(L[9600]>.9&&Math.abs(R[9600])<.01&&R[14400]>.4&&Math.abs(L[14400])<.01,'ping-pong')});
test('delay: the longest time of the list at the lowest tempo fits in the buffer',()=>{const T=Math.max(...Object.values(DIV))*60/40,f=makeFx(8000);f.set(fxVals({...emptyFx(),eOn:1,eSync:1,eDiv:'4/1.',eTone:2e4,eMix:.5},40));const L=new Float32Array(128),n=Math.round(T*8000)+1280;let at=-1;for(let i=0;i<=n;i+=128){L.fill(0);if(i===1280)L[0]=1;f.run(L,L.slice(),null,0);if(i>1280&&at<0)for(let j=0;j<128;j++)if(Math.abs(L[j])>.5){at=i+j;break}}assert.equal(at,n)});

test('reverb: falls by 60 dB in the time Decay, for each size; Damping makes high tones shorter',()=>{const rt=(o,hp)=>{let x=alone({rOn:1,rMix:1,rPre:0,rDamp:0,...o},click(4800),1.3*o.rDecay+.2).L;if(hp)x=x.map((v,i)=>v-(x[i-1]||0));const e=new Float64Array(x.length+1);for(let i=x.length-1;i>=0;i--)e[i]=e[i+1]+x[i]**2;const t=d=>{let i=4801;while(dB(e[i]/e[4801])/2>d)i++;return i/sr};return 2*(t(-35)-t(-5))};
  for(const D of[.5,1.5])for(const S of[0,.6,1]){const t=rt({rDecay:D,rSize:S});assert.ok(Math.abs(t/D-1)<.08,`${D} s, size ${S}: ${t}`)}assert.ok(rt({rDecay:1.5,rDamp:.8},1)<.6*rt({rDecay:1.5},1))});
test('reverb: pre-delay',()=>{const first=p=>{const x=alone({rOn:1,rMix:1,rPre:p},click(4800),.6).L;return x.findIndex(v=>Math.abs(v)>1e-4)};assert.ok(Math.abs(first(.2)-first(.05)-.15*sr)<20)});

test('no click: switches, types, delay time, size and pre-delay change while a low tone sounds',()=>{const x=sine(100),peak=(a,from)=>{let m=0;for(let i=from+2;i<a.length;i++)m=Math.max(m,Math.abs(a[i]-2*a[i-1]+a[i-2]));return m},n=sr*.5-sr*.5%128; // the second difference shows each step
  const base={fOn:1,fCut:900,fRes:0,eOn:1,eTime:.2,rOn:1,rMix:.4};for(const[name,a,b]of[['filter on',{},{fOn:1}],['filter type',base,{...base,fType:'hp'}],['cutoff',{fOn:1,fCut:15000},{fOn:1,fCut:60}],['distortion on',{},{dOn:1,dDrive:6}],['distortion type',{dOn:1,dDrive:6,dType:'soft'},{dOn:1,dDrive:6,dType:'fold'}],['chorus on',{},{mOn:1}],['chorus to phaser',{mOn:1},{mOn:1,mType:'phaser'}],
    ['delay on',{},{eOn:1}],['delay off',{eOn:1},{}],['delay time',base,{...base,eTime:.71}],['small change of the time',base,{...base,eTime:.204}],['ping-pong',{eOn:1},{eOn:1,ePp:1}],['reverb on',{},{rOn:1}],['reverb off',{rOn:1,rMix:1},{}],['size',{rOn:1,rMix:1},{rOn:1,rMix:1,rSize:.1}],['pre-delay',{rOn:1,rMix:1},{rOn:1,rMix:1,rPre:.2}]]){
    const{L}=alone(a,x,1,{at:{[n]:f=>f.set(fxs(b))}}),d=peak(L,n-sr*.1|0);assert.ok(d<4e-3,`${name}: ${d.toExponential(2)}`)}}); // the tone alone has 8.6e-5; a step of 1 % is 1e-2

// extreme values of all controls: lowest, highest and mixed
const ext=k=>Object.assign({},all,...FX.flatMap((e,j)=>e.c.map((p,i)=>({[p[0]]:p[k===2?3+(i+j)%2:3+k]}))));
test('extreme values: finite, 0.9 at most, no denormals in the buffers',()=>{for(const k of[0,1,2])for(const t of[0,1,2]){const fx={...ext(k),dType:['soft','hard','fold'][t],fType:['lp','hp','bp'][t],mType:t&1?'phaser':'chorus',ePp:t&1},f=makeFx(sr),r=rig(E,sr,f);r.msg(set(fx,{s:{vol:1}}));for(let i=0;i<6;i++)r.msg(hit({ring:i,f:55*2**(i*.7),a:10,hold:1}));r.run(.7);r.msg({off:0});r.run(.3);
  for(const b of r.out)for(const v of b)assert.ok(Number.isFinite(v)&&Math.abs(v)<=.9,`${k} ${t} ${v}`);for(const b of f.mem())for(const v of b)assert.ok(v===0||Math.abs(v)>1e-30,'denormal '+v)}});
test('wrong values and wrong input do not stay in the effects',()=>{const{L,f}=alone(all,i=>i>4800&&i<4900?[NaN,Infinity,1e30][i%3]:sine(200)(i),.5,{at:{9600:f=>f.set({eFb:5,rDecay:-1,fCut:NaN,fRes:Infinity,eTime:1e9,dDrive:'x'})}});assert.ok(L.every(Number.isFinite));assert.ok(f.base.every(Number.isFinite));assert.equal(f.base[f.names.indexOf('eFb')],.95)});

test('Panic makes silence: nothing of the old sound comes back',()=>{const fx={...all,eTime:.3,eFb:.95,eMix:.8,rDecay:20,rMix:.8},r=player(fx);r.msg(hit());r.run(.5);assert.equal(r.pl.state().fx,1);assert.ok(rms(join(r),.3,.5)>.01);r.msg({panic:1});const n=r.out.length;r.run(1.5);assert.ok(r.out.slice(n).every(b=>b.every(v=>v===0)));assert.equal(r.pl.state().fx,0);
  r.msg(hit());r.run(.3);assert.ok(top(join(r),sr*2)>.02,'a new note sounds '+top(join(r),sr*2))});
test('after the last note the delay and the reverb go on, and the player reports it until they are silent',()=>{for(const[fx,T]of[[{eOn:1,eTime:1,eFb:.3,eMix:.5},1.05],[{rOn:1,rDecay:2,rMix:.6},.9]]){const s={temp:2},r=player(fx,{s}),d=player({},{s});for(const x of[r,d]){x.msg(hit());x.run(T+.2)}const a=rms(join(r),T,T+.2),b=rms(join(d),T,T+.2);assert.ok(a>20*b&&a>.002,`${a} ${b}`);
    let n=0,loud=0;while(r.pl.state().fx&&n++<200){r.run(.1)}assert.ok(n>5&&n<200,n);const e=r.out.length;r.run(1.2);for(const b of r.out.slice(e))loud=Math.max(loud,top(b));assert.ok(loud<2e-3,loud)}});

test('modulation: all targets of the effects, one value for all notes; the sound changes',()=>{const T=DST.filter(d=>d.fx);assert.deepEqual(T.map(d=>d.id).sort(),['dDrive','dMix','eFb','eMix','eTime','fCut','fRes','mDepth','mFb','mMix','mRate','rDecay','rMix']);assert.ok(T.every(d=>d.all===1&&!d.jump&&d.when==='run'));
  for(const d of T){const fx={[d.id[0]+'On']:1,mMix:.5,mDepth:.5,eTime:.1},go=amt=>{const m=emptyMod();m.lfo[0].rate=3;m.con=[{id:1,src:'lfo1',dst:d.id,amt,on:1}];const r=player(fx,{mod:m});r.msg(hit({hold:1}));r.run(.6);return join(r)},a=go(0),b=go(.4);let s=0;a.forEach((v,i)=>s+=(v-b[i])**2);assert.ok(Math.sqrt(s/a.length)>.01*rms(a),d.id);assert.ok(b.every(Number.isFinite))}});
test('modulation: a delay with the tempo that is longer than the control changes by the same factor',()=>{const m=emptyMod();m.mac[0].v=1;m.con=[{id:1,src:'mac1',dst:'eTime',amt:-Math.log(2)/Math.log(2000),on:1}];const r=player({eOn:1,eSync:1,eDiv:'4/1',eTone:2e4,eMix:.5,eFb:0},{mod:m,bpm:180,s:{temp:4}});r.msg(hit());r.run(3.1);const x=join(r),t=4*4*60/180/2;assert.ok(top(x,(t-.3)*sr|0,(t-.02)*sr|0)<.01);assert.ok(top(x,t*sr|0,(t+.2)*sr|0)>.05)});

test('presets keep the effects: save, load, export and import',()=>{const R=P.map(p=>[p[0],p[3],p[4],p[7]]),fx={...emptyFx(),...all,fType:'bp',dType:'fold',mType:'phaser',fCut:333,eSync:1,eDiv:'1/8T',ePp:1,rDecay:7},A=library(R),[p]=A.add({name:'Wet',set:ui,fx});assert.deepEqual(p.fx,fx);assert.deepEqual(library(R).get(p.id).fx,fx);const t=A.file();A.remove(p.id);A.merge(t);assert.deepEqual(A.all[0].fx,fx);assert.equal(A.merge(t).known,1);
  const[q]=A.add({name:'Old',set:ui});assert.deepEqual(q.fx,emptyFx())});
test('presets: wrong values of the effects',()=>{assert.deepEqual(cleanFx(null),emptyFx());assert.deepEqual(cleanFx({fOn:'yes',fType:'constructor',fCut:NaN,dType:'toString',eDiv:'9/9',x:1,eSync:{}}),emptyFx());const c=cleanFx({eFb:7,fCut:1,rPre:-1,eOn:true});assert.equal(c.eFb,.95);assert.equal(c.fCut,20);assert.equal(c.rPre,0);assert.equal(c.eOn,1)});

test('patterns: two use effects, all others have none',()=>{const W=PR.filter(p=>p[1].fx);assert.equal(W.length,2);for(const[name,s,root,bpm,st]of W){for(const[k,v]of Object.entries(s.fx))assert.deepEqual(cleanFx(s.fx)[k],v,name+' '+k);
  const go=fx=>{const r=player(fx,{mod:s.mod,bpm,s});r.msg({seq:{ring:0,f:440*2**((root-69)/12),len:15/bpm,steps:parse(st)}});r.run(2.5);return join(r)},a=go(s.fx),b=go({});let d=0;a.forEach((v,i)=>d+=(v-b[i])**2);assert.ok(top(a)<=.9&&rms(a)>.02,name);assert.ok(Math.sqrt(d/a.length)>.2*rms(b),name)}});

test('makeFx runs from its text alone, as in the worklet',()=>{const f=new Function('return '+makeFx)(),go=m=>{const x=m(sr),L=Float32Array.from({length:4800},(_,i)=>sine(220)(i)),R=L.slice();x.set(fxs(all));x.run(L,R,null,0);return[L,R]};assert.deepEqual(go(f),go(makeFx))});
