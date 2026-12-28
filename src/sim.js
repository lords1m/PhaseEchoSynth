// Sound engine and exact particle state. All four designs use this module.
import {CFG,makeKernel,makePlayer} from './engine.js';
export const TAU=Math.PI*2,{J,D,VH}=CFG(),NP=30000;
const src=f=>`const ${f.name}=${f};`; // keeps the name after the build
export const S={temp:.55,lor:0,forget:0,flow:1,halt:.9,pick:1.1,vol:.8,width:.15,breath:.4,lift:.5,root:48,bpm:60,steps:Array(16).fill(null),preset:0};
export const DEF={temp:.55,lor:0,forget:0,flow:1,halt:.9,pick:1.1,vol:.8};
export const mf=m=>440*2**((m-69)/12);
const pars=()=>({temp:S.temp,lor:S.lor,forget:S.forget**2,flow:S.flow,halt:S.halt,pick:S.pick/57.2958,vol:S.vol,width:S.width,breath:S.breath,lift:S.lift,rep:1,keep:1});
export const r={th:new Float32Array(NP),p:new Float32Array(NP),vw:{},ks:[],s:0,al:1,t:0,f:130.8,id:0,rng:25,rev:0,on:0,peak:0,rot:0,kickAt:-1e9};
export const bus={step:()=>{},say:()=>{}};
// speed distribution (Gauss and Lorentz convolved), peak 1
const LU=new Map();
function lut(sig,gam){const key=sig.toFixed(4)+gam.toFixed(4);if(LU.has(key))return LU.get(key);const n=2048,pm=gam?Math.max(6*sig,60*gam):6*sig,G=new Float32Array(n),gs=(n-1)/pm;
  if(!gam)for(let i=0;i<n;i++)G[i]=Math.exp(-.5*(i/gs/sig)**2);
  else{const em=Math.min(7/sig,20/gam),N=400,h=em/N;let z=0;for(let i=0;i<n;i++){let s=0;for(let k=0;k<=N;k++)s+=Math.exp(-.5*(sig*k*h)**2-gam*k*h)*Math.cos(i/gs*k*h)*(k===0||k===N?1:k&1?4:2);if(!i)z=s;G[i]=s/z}}
  const o={G,gs};if(LU.size>10)LU.clear();LU.set(key,o);return o}
const SN=Float32Array.from({length:4097},(_,i)=>Math.sin(i*TAU/4096));
// f(θ,p): exact calculation back through the stored kicks
export function f(th,p){let w=1,v=0;const ks=r.ks;th-=p*r.now;for(let i=ks.length-1;i>=0;i--){const c=ks[i];p-=c.A*SN[(c.k*th*651.8986)&4095];const x=Math.abs(p)*c.L.gs,g=x<2047?c.L.G[x|0]:0;v+=w*(1-c.keep)*g;w*=c.keep;if(w<.01)return v;if(!i)v+=w*g;th-=p*c.q}return v}
export function cx(h,s){const v=r.vw[r.id]||r.old;if(!v)return[0,0];const x=Math.abs(h*s)/D,i=x|0;if(i>=J)return[0,0];const u=x-i,o=i*4*VH+(h-1)*4+(s<0?2:0),q=o+4*VH,g=Math.exp(-.5*(h*S.pick/57.2958)**2-S.forget**2*h*h*Math.abs(s)**3/3);return[g*(v[o]+u*(v[q]-v[o])),g*(v[o+1]+u*(v[q+1]-v[o+1]))*(s<0?-1:1)]}
// density ρ(θ), the same harmonics as the sound
export const NR=360,rho=new Float32Array(NR);
function dens(s){rho.fill(1);let m=1;for(let h=1;h<=VH;h++){const[a,b]=cx(h,s);if(Math.abs(a)+Math.abs(b)<1e-3)continue;const c=Math.cos(h*TAU/NR),q=Math.sin(h*TAU/NR);let x=1,y=0;for(let i=0;i<NR;i++){rho[i]+=2*(a*x-b*y);const z=x*c-y*q;y=x*q+y*c;x=z}}for(let i=0;i<NR;i++){if(rho[i]<0)rho[i]=0;if(rho[i]>m)m=rho[i]}return m}
// fixed sequence of numbers: the same kick gives the same picture
const Q=[[],[],[],[]];for(let i=0;i<NP;i++){const a=(i+.5)*.7548776662%1,b=(i+.5)*.5698402910%1;Q[0].push(Math.sqrt(-2*Math.log(1-a))*Math.cos(TAU*b));Q[1].push((i+.5)*.4142135624%1);Q[2].push(Math.max(-20,Math.min(20,Math.tan(Math.PI*((i+.5)*.7320508076%1-.5)))));Q[3].push(TAU*(i*.61803398875%1))}
function ev(e){if(e.step!=null)bus.step(e.step,Math.max(0,e.at/(ctx?ctx.sampleRate:24000)*1e3));if(e.panic){r.on=0;r.ks=[];r.vw={};r.old=null;r.rev++}
  if(e.kick===0){const A=e.A/e.k,keep=r.on?e.keep:0;for(let i=0;i<NP;i++){if(Q[1][i]>=keep){r.th[i]=Q[3][i];r.p[i]=e.sig*Q[0][i]+e.gam*Q[2][i]}else r.th[i]=(r.th[i]+r.p[i]*e.q)%TAU;r.p[i]+=A*Math.sin(e.k*r.th[i])}
    if(keep<.002)r.ks=[];r.ks.push({A,k:e.k,q:e.q,keep,L:lut(e.sig,e.gam)});if(r.ks.length>10)r.ks.shift();r.old=r.vw[r.id];r.id=e.id;r.s=0;r.al=1;r.t=r.kickAt=performance.now();r.f=e.f;r.on=1;r.rev++;if(e.wipe)r.rot=0;r.to=Math.max(TAU*2.5,2.6*(e.sig+e.gam)+r.ks.reduce((a,x)=>a+x.A,0)*.95)}}
function sync(st){for(const o of st.rings)if(o.n===0&&o.id===r.id){r.s=o.s;r.al=o.al;r.t=performance.now();r.f=o.f}}
const view=m=>{if(m.ring!==0)return;r.vw[m.id]=m.view;for(const k in r.vw)if(+k<m.id-1)delete r.vw[k]};
let ctx,node,pl,worker,kern,boot,demo=1,carry=0;
const job=(m,t)=>worker?worker.postMessage({job:m},t||[]):kern.msg(m),toP=m=>pl?.msg(m);
const local=()=>{worker=null;kern=makeKernel((z,m)=>setTimeout(()=>z==='player'?toP(m):view(m)))};
try{worker=new Worker(URL.createObjectURL(new Blob([src(CFG)+src(makeKernel)+`let out=null;const k=${makeKernel.name}((z,m,t)=>z==='player'&&out?out.postMessage(m,t):postMessage({z,m},t));onmessage=e=>{const d=e.data;if(d.port){out=d.port;out.onmessage=e=>k.msg(e.data)}else k.msg(d.job)}`],{type:'text/javascript'})));
  worker.onmessage=e=>e.data.z==='player'?toP(e.data.m):view(e.data.m);worker.onerror=local}catch{local()}
pl=makePlayer(24000,job,ev); // silent preview before the first touch
export const send=m=>node?node.port.postMessage(m):pl.msg(m);
export const push=()=>send({set:pars()});
export function audio(){if(ctx){if(ctx.state!=='running')ctx.resume();return boot}const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return Promise.reject();try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
  ctx=new AC({latencyHint:'interactive'});ctx.resume();return boot=(async()=>{demo=0;pl.msg({panic:1});try{if(!worker)throw 0;
    const code=src(CFG)+src(makePlayer)+`registerProcessor('ring',class extends AudioWorkletProcessor{constructor(){super();const P=this.port;let W;this.p=${makePlayer.name}(sampleRate,(m,t)=>W.postMessage(m,t||[]),e=>P.postMessage({ev:e}));this.c=0;P.onmessage=e=>{const d=e.data;if(d.port){W=d.port;W.onmessage=e=>this.p.msg(e.data)}else this.p.msg(d)}}process(i,o){const[L,Q]=o[0];this.p.render(L,Q||new Float32Array(L.length));if(++this.c%6==0)this.port.postMessage({st:this.p.state()});return true}})`;
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code],{type:'text/javascript'})));const n=new AudioWorkletNode(ctx,'ring',{numberOfInputs:0,outputChannelCount:[2]}),c=new MessageChannel();worker.postMessage({port:c.port1},[c.port1]);n.port.postMessage({port:c.port2},[c.port2]);n.port.onmessage=e=>e.data.ev?ev(e.data.ev):sync(e.data.st);n.connect(ctx.destination);node=n;pl=null}
    catch{pl=makePlayer(ctx.sampleRate,job,ev);const p=ctx.createScriptProcessor(1024,0,2);window._sp=p;p.onaudioprocess=e=>{pl.render(e.outputBuffer.getChannelData(0),e.outputBuffer.getChannelData(1));sync(pl.state())};p.connect(ctx.destination)}push()})()}
export let playing=0;
export const seqMsg=()=>playing?{f:mf(S.root),len:15/S.bpm,steps:S.steps.map(q=>q&&{k:q.k,a:q.a})}:null;
export async function run(v){if(v)try{await audio()}catch{return}playing=v;send({seq:seqMsg()})}
export async function kick(k,a,hold){try{await audio()}catch{return}send({hit:{ring:0,f:mf(S.root),k,a,fresh:a>=2?1:0,hold:hold()?1:0}})}
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
export function tick(t,dt){if(pl&&!ctx&&!document.hidden){carry+=dt*24000;const n=Math.min(2400,carry&~15);carry-=n;if(n){pl.render(new Float32Array(n),new Float32Array(n));sync(pl.state())}
    if(demo&&t>demo){demo=calm?1e12:t+5600;pl.msg({set:pars()});pl.msg({hit:{ring:0,f:130.8,k:1,a:3,fresh:1}});setTimeout(()=>demo&&pl.msg({hit:{ring:0,k:3,a:1.4}}),900)}}
  r.now=Math.max(-J*D,Math.min(J*D,r.s+r.al*Math.min(120,t-r.t)/1e3));if(!calm)r.rot=(r.rot+dt*.5)%TAU;if(r.to)r.rng+=(r.to-r.rng)*.12;r.peak=dens(r.now)}
