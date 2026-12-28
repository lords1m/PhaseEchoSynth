// Sound engine and exact particle state. All four designs use this module.
import {CFG,makeKernel,makePlayer} from './engine.js';
import {contour,ratios} from './shapes.js';
export const TAU=Math.PI*2,{J,D,VH}=CFG(),NP=30000;
const src0=f=>`const ${f.name}=${f};`; // keeps the name after the build
export const S={temp:.55,lor:0,forget:0,flow:1,halt:.9,pick:1.1,vol:.8,width:.15,breath:.4,lift:.5,root:48,bpm:60,steps:Array(16).fill(null),preset:0,form:null,mask:null,num:1,gap:0,str:0,kind:'bell'};
export const DEF={temp:.55,lor:0,forget:0,flow:1,halt:.9,pick:1.1,vol:.8,num:1,gap:0,str:0};
export const mf=m=>440*2**((m-69)/12);
// partials: table of frequency ratios, new only after a change
let PT=null,pk0='';export const part=()=>{const k=S.str?S.kind+S.str:'';if(k!==pk0){pk0=k;const t=ratios(S.kind,S.str);PT=t&&{id:(part.n=(part.n||0)+1),r:t}}return PT};
const pars=()=>({num:S.num,gap:S.gap**2*TAU,part:part(),temp:S.temp,lor:S.lor,forget:S.forget**2,flow:S.flow,halt:S.halt,pick:S.pick/57.2958,vol:S.vol,width:S.width,breath:S.breath,lift:S.lift,rep:1,keep:1,form:S.form&&{id:S.form.id,t:S.form.t,hold:S.form.hold},mask:S.mask&&{id:S.mask.id,g:S.mask.g}});
// shapes: curves for the particles, contour of the pickup for the picture
const WV=new Map();export const mk={v:new Float32Array(360),rev:0};let mw='';const cont=()=>{const k=(S.mask?S.mask.id:0)+'/'+S.pick;if(k===mw)return;mw=k;contour(S.mask,S.pick/57.2958,mk.v);mk.rev++};
export function shape(kind,o){S[kind]=o;if(kind==='form'&&o)WV.set(o.id,o.w);push();changed(kind)}
export const r={th:new Float32Array(NP),p:new Float32Array(NP),vw:{},ks:[],s:0,al:1,t:0,f:130.8,id:0,rng:25,rev:0,on:0,peak:0,rot:0,adv:0,rate:.5,kickAt:-1e9,sig:3.5,held:0,lev:0,db:-60,am:new Float32Array(VH+1),U:0,src:'P',n1:new Float32Array(NP),n2:new Float32Array(NP)};
export const bus={step:()=>{},note:()=>{},say:()=>{}};
// speed distribution (Gauss and Lorentz convolved), peak 1
const LU=new Map();
function lut(sig,gam,gr){const key=sig.toFixed(4)+gam.toFixed(4)+(gr||'');if(LU.has(key))return LU.get(key);const n=2048,pm=gam?Math.max(6*sig,60*gam):6*sig,G=new Float32Array(n),gs=(n-1)/pm;
  if(!gam)for(let i=0;i<n;i++)G[i]=Math.exp(-.5*(i/gs/sig)**2);
  else{const em=Math.min(7/sig,20/gam),N=400,h=em/N;let z=0;for(let i=0;i<n;i++){let s=0;for(let k=0;k<=N;k++)s+=Math.exp(-.5*(sig*k*h)**2-gam*k*h)*Math.cos(i/gs*k*h)*(k===0||k===N?1:k&1?4:2);if(!i)z=s;G[i]=s/z}}
  if(gr){const U=gr[gr.length-1],q=pm+U,G2=new Float32Array(n),g2=(n-1)/q;let m=0;for(let i=0;i<n;i++){let s=0;for(const u of gr){const x=Math.abs(i/g2-u)*gs;if(x<n-1)s+=G[x|0]}G2[i]=s;m=Math.max(m,s)}for(let i=0;i<n;i++)G2[i]/=m;const o={G:G2,gs:g2};if(LU.size>10)LU.clear();LU.set(key,o);return o}
  const o={G,gs};if(LU.size>10)LU.clear();LU.set(key,o);return o}
const SN=Float32Array.from({length:4097},(_,i)=>Math.sin(i*TAU/4096));
// f(θ,p): exact calculation back through the stored kicks
export function f(th,p){let w=1,v=0;const ks=r.ks;th-=p*r.now;for(let i=ks.length-1;i>=0;i--){const c=ks[i];p-=c.A*c.W[(c.k*th*651.8986)&4095];const x=Math.abs(p)*c.L.gs,g=x<2047?c.L.G[x|0]:0;v+=w*(1-c.keep)*g;w*=c.keep;if(w<.01)return v;if(!i)v+=w*g;th-=p*c.q}return v}
const G8=[[-1.15,.32],[-.67,-1.15],[-.32,.67],[-.05,-.32],[.16,1.15],[.49,-.67],[.89,.05],[1.53,-.05]];
export function fd(th,p,a,b){const D2=S.forget**2;if(D2<1e-4){let h=0;for(let e=0;e<4;e++)h+=f(th+(e&1?a:-a),p+(e&2?b:-b));return h/4}const q=Math.abs(r.now),k=Math.sqrt(2*D2*q),u=k*r.now;let h=0;for(let e=0;e<8;e++){const n=G8[e];h+=f(th-u*(.5*n[0]+.2887*n[1])+(e&1?a:-a),p-k*n[0]+(e&2?b:-b))}return h/8}
export function cx(h,s){const v=r.vw[r.src+r.id]||r.old;if(!v)return[0,0];const x=Math.abs(h*s)/D,i=x|0;if(i>=J)return[0,0];const u=x-i,o=i*4*VH+(h-1)*4+(s<0?2:0),q=o+4*VH,g=Math.exp(-.5*(h*.012)**2-S.forget**2*h*h*Math.abs(s)**3/3);return[g*(v[o]+u*(v[q]-v[o])),g*(v[o+1]+u*(v[q+1]-v[o+1]))*(s<0?-1:1)]}
// density ρ(θ), the same harmonics as the sound. With shifted partials it is the wave that the pickup reads: each harmonic turns at its own rate r_h.
export const NR=360,rho=new Float32Array(NR);
function dens(s){rho.fill(1);let m=1;r.pw=0;const G=S.mask&&S.mask.g,pw=S.pick/57.2958,R=part()?.r;for(let h=1;h<=VH;h++){let[a,b]=cx(h,s);r.am[h]=Math.hypot(a,b)*Math.exp(-.5*(h*pw)**2)*(G?Math.hypot(G[2*h],G[2*h+1]):1);if(Math.abs(a)+Math.abs(b)<1e-3)continue;r.pw+=2*(a*a+b*b)*Math.exp(-((h*pw)**2))*(G?G[2*h]**2+G[2*h+1]**2:1);if(R){const e=(R[h]-h)*r.adv,w=Math.exp(-.5*((R[h]-h)*r.rate/25)**2),c=Math.cos(e)*w,q=Math.sin(e)*w,t=a*c+b*q;b=b*c-a*q;a=t} // very fast waves blur, as on a photo with 1/25 s
    const c=Math.cos(h*TAU/NR),q=Math.sin(h*TAU/NR);let x=1,y=0;for(let i=0;i<NR;i++){rho[i]+=2*(a*x-b*y);const z=x*c-y*q;y=x*q+y*c;x=z}}for(let i=0;i<NR;i++){if(rho[i]<0)rho[i]=0;if(rho[i]>m)m=rho[i]}return m}
// fixed sequence of numbers: the same kick gives the same picture
const Q=[[],[],[],[],[]];for(let i=0;i<NP;i++){const a=(i+.5)*.7548776662%1,b=(i+.5)*.5698402910%1;Q[0].push(Math.sqrt(-2*Math.log(1-a))*Math.cos(TAU*b));Q[1].push((i+.5)*.4142135624%1);Q[2].push(Math.max(-20,Math.min(20,Math.tan(Math.PI*((i+.5)*.7320508076%1-.5)))));Q[3].push(TAU*(i*.61803398875%1));Q[4].push((i+.5)*.6457513111%1)}
let nk=0;const G2=Q[0].map((_,i)=>Q[0][(i*7919+13)%NP]),noise=()=>{const o=(nk++*4099)%NP;for(let i=0;i<NP;i++){const j=(i+o)%NP;r.n1[i]=Q[0][(j*31)%NP];r.n2[i]=G2[j]}};noise();
// events of the two engines: 'A' = the sound that you hear, 'P' = the silent preview
let ctx,node,main,prev,boot,carry=0,next=0,hush=0;const pads=new Set();
function ev(src,e){if(e.step!=null)bus.step(e.step,Math.max(0,e.at/ctx.sampleRate*1e3));if(e.note!=null)bus.note(e.note,Math.max(0,e.at/ctx.sampleRate*1e3));if(e.panic&&src===r.src)r.on=0;
  if(e.kick!==0)return;const W=WV.get(e.form)||SN,A=e.A/e.k,keep=r.on&&src===r.src?e.keep:0,D2=S.forget**2,kd=Math.sqrt(2*D2*Math.abs(e.q)),kt=kd*e.q;
  if(src!==r.src){r.src=src;r.ks=[];r.old=null}
  for(let i=0;i<NP;i++){if(Q[1][i]>=keep){r.th[i]=Q[3][i];r.p[i]=e.sig*Q[0][i]+e.gam*Q[2][i]+(e.u?e.u[Q[4][i]*e.u.length|0]:0)}else{r.th[i]=(r.th[i]+r.p[i]*e.q+kt*(.5*r.n1[i]+.2887*r.n2[i]))%TAU;r.p[i]+=kd*r.n1[i]}r.p[i]+=A*W[(e.k*r.th[i]*651.8986)&4095]}noise();
  if(keep<.002)r.ks=[];r.ks.push({A,W,k:e.k,q:e.q,keep,L:lut(e.sig,e.gam,e.u)});if(r.ks.length>10)r.ks.shift();r.old=r.vw[src+r.id];r.id=e.id;r.s=0;r.al=S.flow;r.t=r.kickAt=performance.now();r.f=e.f;r.on=1;r.rev++;r.sig=e.sig+e.gam;r.U=e.u?e.u[e.u.length-1]:0;if(e.wipe)r.adv=0;
  // the speed scale follows the force, so that a larger speed spread is a wider band
  r.to=8+r.ks.reduce((a,x)=>a+x.A,0)*.95+1.3*r.sig+r.U}
function sync(src,st){if(src!==r.src)return;for(const o of st.rings)if(o.n===0&&o.id===r.id){r.s=o.s;r.al=o.al;r.held=o.held;r.t=performance.now();r.f=o.f}}
function view(src,m){if(m.ring!==0)return;r.vw[src+m.id]=m.view;for(const k in r.vw)if(k[0]===src&&+k.slice(1)<m.id-1)delete r.vw[k]}
// one kernel (worker, or the main thread if there is no worker)
function kernel(src,toP){let w,k;const local=()=>{w=null;k=makeKernel((z,m)=>setTimeout(()=>z==='player'?toP(m):view(src,m)))};
  try{w=new Worker(URL.createObjectURL(new Blob([code0],{type:'text/javascript'})));w.onmessage=e=>e.data.z==='player'?toP(e.data.m):view(src,e.data.m);w.onerror=local}catch{local()}return{job:(m,t)=>w?w.postMessage({job:m},t||[]):k.msg(m),get w(){return w}}}
const code0=src0(CFG)+src0(makeKernel)+`let out=null;const k=${makeKernel.name}((z,m,t)=>z==='player'&&out?out.postMessage(m,t):postMessage({z,m},t));onmessage=e=>{const d=e.data;if(d.port){out=d.port;out.onmessage=e=>k.msg(e.data)}else k.msg(d.job)}`;
let pv;const pk=kernel('P',m=>pv.msg(m));pv=makePlayer(24000,pk.job,e=>ev('P',e));
export const send=m=>node?node.port.postMessage(m):main?.msg(m);
export const push=()=>{send({set:pars()});pv.msg({set:pars()})};
export function audio(){if(ctx){if(ctx.state!=='running')ctx.resume();return boot}const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return Promise.reject();try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
  ctx=new AC({latencyHint:'interactive'});ctx.resume();const K=kernel('A',m=>main?.msg(m));return boot=(async()=>{try{if(!K.w)throw 0;
    const code=src0(CFG)+src0(makePlayer)+`registerProcessor('ring',class extends AudioWorkletProcessor{constructor(){super();const P=this.port;let W;this.p=${makePlayer.name}(sampleRate,(m,t)=>W.postMessage(m,t||[]),e=>P.postMessage({ev:e}));this.c=0;P.onmessage=e=>{const d=e.data;if(d.port){W=d.port;W.onmessage=e=>this.p.msg(e.data)}else this.p.msg(d)}}process(i,o){const[L,Q]=o[0];this.p.render(L,Q||new Float32Array(L.length));if(++this.c%6==0)this.port.postMessage({st:this.p.state()});return true}})`;
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code],{type:'text/javascript'})));const n=new AudioWorkletNode(ctx,'ring',{numberOfInputs:0,outputChannelCount:[2]}),c=new MessageChannel();K.w.postMessage({port:c.port1},[c.port1]);n.port.postMessage({port:c.port2},[c.port2]);n.port.onmessage=e=>e.data.ev?ev('A',e.data.ev):sync('A',e.data.st);n.connect(ctx.destination);node=n}
    catch{main=makePlayer(ctx.sampleRate,K.job,e=>ev('A',e));const p=ctx.createScriptProcessor(1024,0,2);window._sp=p;p.onaudioprocess=e=>{main.render(e.outputBuffer.getChannelData(0),e.outputBuffer.getChannelData(1));sync('A',main.state())};p.connect(ctx.destination)}push()})()}
export let playing=0;
export const seqMsg=()=>playing?{f:mf(S.root),len:15/S.bpm,steps:S.steps.map(q=>q&&{k:q.k,a:q.a})}:null;
// melody from a MIDI file; the pitch control moves it in semitones from C3
const songMsg=()=>playing&&S.song?{id:S.song.id,sp:S.bpm/60,len:S.song.len,ev:S.song.ev.map(e=>({...e,f:mf(e.n+S.root-48)}))}:null;
export const cue=()=>send({seq:S.song?null:seqMsg(),song:songMsg()});
export async function run(v){if(v)try{await audio()}catch{return}playing=v;cue()}
export async function kick(k,a,hold){pads.add(1);try{await audio()}catch{return}send({hit:{ring:0,f:mf(S.root),k,a,fresh:a>=2?1:0,hold:hold()?1:0}})}
export const off=()=>{pads.clear();send({off:0});r.kickAt=Math.max(r.kickAt,performance.now()-2500)};
// Preview: when there is no sound, the scene shows the effect of the controls without sound.
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,busy=t=>playing||pads.size||(r.src==='A'&&t-r.kickAt<4200);
let hold=0,want=0;
function show(t,h){hold=h;next=t+(h?1e9:5600);pv.msg({off:0});pv.msg({set:pars()});pv.msg({hit:{ring:0,f:mf(S.root),k:h?3:1,a:3,fresh:1,hold:h}});if(!h)hush=t+900}
export function changed(id){const t=performance.now();if(playing||pads.size||(r.src==='A'&&t-r.kickAt<500))return;if(id==='halt'){if(!hold||r.src!=='P')show(t,1);want=0;next=t+3200;return}
  if(id==='temp'||id==='form'||id==='num'||id==='gap'){if(t-last>180)show(t,0),last=t;else want=t+200}else if(r.src==='A'||!r.on||id==='root')show(t,0);else want=t+(id==='flow'?350:id==='vol'?220:900)}
let last=0;
export function tick(t,dt){cont();if(!document.hidden){carry+=dt*24000;const n=Math.min(2400,carry&~15);carry-=n;if(!busy(t)){
    if(want&&t>want){want=0;show(t,0)}else if(t>next){if(calm&&r.on)next=1e12;else show(t,0)}
    if(hush&&t>hush){hush=0;pv.msg({hit:{ring:0,k:3,a:1.4}})}
    if(n){pv.render(new Float32Array(n),new Float32Array(n));sync('P',pv.state())}}else{hush=want=0;next=t}}
  r.now=Math.max(-J*D,Math.min(J*D,r.s+r.al*Math.min(120,t-r.t)/1e3));
  // slow motion of the ring: the rate follows the pitch; a brake that holds makes it slower
  const h=r.held?S.halt:0;r.br=(r.br||0)+(h-(r.br||0))*.2;r.rate=calm?0:Math.min(2.4,.5*r.f/130.8)*(1-.9*r.br);r.rot=(r.rot+dt*r.rate)%TAU;r.adv+=dt*r.rate;
  if(r.to)r.rng+=(r.to-r.rng)*.12;r.peak=dens(r.now);
  // output level as the engine calculates it (compression included), peak meter: fast up, slow down
  const x=r.on&&Math.abs(r.now)<3.98?Math.sqrt(r.pw):0,y=.42*S.vol*Math.min(5,(1.2/(x+.03))**.325)*x,db=Math.max(-60,20*Math.log10(Math.min(.9,y)+1e-4));r.db=db>r.db?r.db+(db-r.db)*.6:Math.max(db,r.db-24*dt);r.lev=Math.max(0,Math.min(1,(r.db+46)/46))}
