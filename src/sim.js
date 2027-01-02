// Sound engine and exact particle state. All four designs use this module.
import {CFG,makeKernel,makePlayer} from './engine.js';
import {contour,ratios,body} from './shapes.js';
import {PARAMS,P,v0} from './params.js';import {REG,makeMods,emptyMod,DST} from './mod.js';import {makeFx,emptyFx,fxVals,delayTime} from './fx.js';
export const TAU=Math.PI*2,{J,D,VH}=CFG(),NP=30000;
const src0=f=>`const ${f.name}=${f};`; // keeps the name after the build
export const DEF=Object.fromEntries(P.map(p=>[p[0],p[7]]));
export const S={...DEF,lor:0,width:.15,breath:.4,lift:.5,root:48,bpm:60,steps:Array(16).fill(null),preset:0,form:null,mask:null,kind:'bell',mod:emptyMod(),fx:emptyFx()};
export const mf=m=>440*2**((m-69)/12);
// partials: table of frequency ratios, new only after a change
let PT=null,pk0='';export const part=()=>{const k=S.str?S.kind+S.str:'';if(k!==pk0){pk0=k;const t=ratios(S.kind,S.str);PT=t&&{id:(part.n=(part.n||0)+1),r:t}}return PT};
// V: the values that the scene shows. A modulated control has its value of this moment (of the note in the scene), all others are as in S
export const V=Object.create(S);const VI=DST.map((d,i)=>[d,i]).filter(([d])=>d.ctl||d.id==='level'||d.id==='bright');
const live=()=>{const u=r.mod?.u;for(const[d,i]of VI){const x=u?u[i]:null,m=x!==null&&x!==undefined;V[d.id]=m?v0(d.p,x):d.ctl?S[d.id]:d.p[7]}};
// ln(ratio / h) of the partials, only when the partial shift is modulated
let BT=null,bk='';const bodyOf=()=>{if(!S.mod.con.some(c=>c.dst==='str'))return null;if(bk!==S.kind){bk=S.kind;BT=body(bk)}return BT};
// partials at this moment: ratios r_h, null = harmonic
const RV=new Float64Array(VH+1);export const now=()=>{const B=r.mod?.u&&r.mod.u[SI]!=null&&bodyOf();if(!B)return part()?.r;for(let h=1;h<=VH;h++)RV[h]=h*Math.exp(V.str*B[h]);return RV},SI=DST.findIndex(d=>d.id==='str');
// ui: positions of the controls, for the modulation
const pars=()=>({...Object.fromEntries(P.map(p=>[p[0],p[8](S[p[0]])])),part:part(),body:bodyOf(),mod:S.mod,ui:{...S.fx,eTime:delayTime(S.fx,S.bpm),...Object.fromEntries(P.map(p=>[p[0],S[p[0]]]))},fx:fxVals(S.fx,S.bpm),bpm:S.bpm,lor:S.lor,width:S.width,breath:S.breath,lift:S.lift,rep:1,keep:1,form:S.form&&{id:S.form.id,t:S.form.t,hold:S.form.hold},mask:S.mask&&{id:S.mask.id,g:S.mask.g}});
// shapes: curves for the particles, contour of the pickup for the picture
const WV=new Map();export const mk={v:new Float32Array(360),rev:0};let mw='';const cont=()=>{const w=V.pick===S.pick?S.pick:Math.exp(Math.round(Math.log(V.pick)*30)/30),k=(S.mask?S.mask.id:0)+'/'+w;if(k===mw)return;mw=k;contour(S.mask,w/57.2958,mk.v);mk.rev++};
export function shape(kind,o){S[kind]=o;if(kind==='form'&&o)WV.set(o.id,o.w);push();changed(kind)}
export const r={th:new Float32Array(NP),p:new Float32Array(NP),vw:new Map(),ks:[],s:0,al:1,t:0,f:130.8,id:'',rng:25,rev:0,on:0,ring:-1,t0:0,f0:0,out:0,peak:0,rot:0,adv:0,rate:.5,sig:3.5,held:0,lev:0,db:-60,am:new Float32Array(VH+1),ph:new Float64Array(VH+1),e:null,oe:null,U:0,src:'P',mod:null,n1:new Float32Array(NP),n2:new Float32Array(NP),th0:new Float32Array(NP),p0:new Float32Array(NP),mix:1,ds:0,now:0,now0:0,kd:0,kt:0};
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
export function fd(th,p,a,b){const D2=V.forget**2;if(D2<1e-4){let h=0;for(let e=0;e<4;e++)h+=f(th+(e&1?a:-a),p+(e&2?b:-b));return h/4}const q=Math.abs(r.now),k=Math.sqrt(2*D2*q),u=k*r.now;let h=0;for(let e=0;e<8;e++){const n=G8[e];h+=f(th-u*(.5*n[0]+.2887*n[1])+(e&1?a:-a),p-k*n[0]+(e&2?b:-b))}return h/8}
// e.raw: the table has no speed distribution, because other notes with a different spread use it also
const cloud=(e,x)=>{let g=1;if(e.u){g=0;for(const u of e.u)g+=Math.cos(u*x);g/=e.u.length}return g*Math.exp(-.5*(e.sig*x)**2-e.gam*x)};
export function cx(h,s){const n=r.vw.get(r.id),v=n||r.old,e=n?r.e:r.oe;if(!v)return[0,0];const x=Math.abs(h*s)/D,i=x|0;if(i>=J)return[0,0];const u=x-i,o=i*4*VH+(h-1)*4+(s<0?2:0),q=o+4*VH,g=Math.exp(-.5*(h*.012)**2-V.forget**2*h*h*Math.abs(s)**3/3)*(e&&e.raw?cloud(e,Math.abs(h*s)):1);return[g*(v[o]+u*(v[q]-v[o])),g*(v[o+1]+u*(v[q+1]-v[o+1]))*(s<0?-1:1)]}
// density ρ(θ), the same harmonics as the sound. With shifted partials it is the wave that the pickup reads: each harmonic turns at its own rate r_h.
export const NR=360,rho=new Float32Array(NR);const rho0=new Float32Array(NR);let d0=-1e9,dt0,dr0=0;
function dens(s){rho.fill(1);let m=1;r.pw=0;const G=S.mask&&S.mask.g,pw=V.pick/57.2958,R=now(),tl=V.bright>0?-.02*V.bright:-.25*V.bright;for(let h=1;h<=VH;h++){let[a,b]=cx(h,s);r.am[h]=Math.hypot(a,b)*Math.exp(-.5*(h*pw)**2)*(G?Math.hypot(G[2*h],G[2*h+1]):1)*V.level*Math.exp(-tl*(h-1));if(Math.abs(a)+Math.abs(b)<1e-3)continue;r.pw+=2*(a*a+b*b)*Math.exp(-((h*pw)**2))*(G?G[2*h]**2+G[2*h+1]**2:1)*V.level**2*Math.exp(-2*tl*(h-1));if(R){const e=r.ph[h],w=Math.exp(-.5*((R[h]-h)*r.rate/25)**2),c=Math.cos(e)*w,q=Math.sin(e)*w,t=a*c+b*q;b=b*c-a*q;a=t} // very fast waves blur, as on a photo with 1/25 s
    const c=Math.cos(h*TAU/NR),q=Math.sin(h*TAU/NR);let x=1,y=0;for(let i=0;i<NR;i++){rho[i]+=2*(a*x-b*y);const z=x*c-y*q;y=x*q+y*c;x=z}}for(let i=0;i<NR;i++){if(rho[i]<0)rho[i]=0;if(rho[i]>m)m=rho[i]}return m}
// fixed sequence of numbers: the same kick gives the same picture
const Q=[[],[],[],[],[]];for(let i=0;i<NP;i++){const a=(i+.5)*.7548776662%1,b=(i+.5)*.5698402910%1;Q[0].push(Math.sqrt(-2*Math.log(1-a))*Math.cos(TAU*b));Q[1].push((i+.5)*.4142135624%1);Q[2].push(Math.max(-20,Math.min(20,Math.tan(Math.PI*((i+.5)*.7320508076%1-.5)))));Q[3].push(TAU*(i*.61803398875%1));Q[4].push((i+.5)*.6457513111%1)}
for(let k=0;k<5;k++)Q[k]=Float64Array.from(Q[k]);
let nk=0;const G2=Q[0].map((_,i)=>Q[0][(i*7919+13)%NP]),noise=()=>{const q=Q[0],{n1,n2}=r;let j=(nk++*4099)%NP,k=j*31%NP;for(let i=0;i<NP;i++){n1[i]=q[k];n2[i]=G2[j];if(++j===NP)j=0;if((k+=31)>=NP)k-=NP}};noise();
// A kick changes the order of the particles at once. The picture goes there in a short time: from the place where each particle is on the screen (th0, p0) to its new place. mix: 0 = old, 1 = new.
// place(i) = [angle, speed] on the screen, the same calculation as in the shaders
export const place=i=>{const m=r.mix,t=r.th[i]+r.p[i]*r.now+r.kt*(.5*r.n1[i]+.2887*r.n2[i]),p=r.p[i]+r.kd*r.n1[i];return m<1?[(r.th0[i]+r.p0[i]*r.ds)*(1-m)+t*m,r.p0[i]*(1-m)+p*m]:[t,p]};
const ease=(ms,tc)=>{const u=ms/tc;return u>9?1:1-(1+u)*Math.exp(-u)}; // starts and ends without a jump: 50 % after 1.7 tc, 90 % after 3.9 tc
let pend=0,m0=-1e9,tc=80;const leave=()=>{if(pend||!r.rev)return;pend=1;const{th,p,n1,n2,th0,p0,mix:m,now:s,ds,kd,kt}=r,o=1-m;for(let i=0;i<NP;i++){th0[i]=(th0[i]+p0[i]*ds)*o+(th[i]+p[i]*s+kt*(.5*n1[i]+.2887*n2[i]))*m;p0[i]=p0[i]*o+(p[i]+kd*n1[i])*m}}; // = place(i)
function arrive(t,dt){if(pend){pend=0;tc=Math.max(45,Math.min(80,(t-m0)*.25));m0=t-dt*1e3;r.now0=r.now-dt*r.al;const{th,p,th0,now:s}=r;for(let i=0;i<NP;i++)th0[i]+=TAU*Math.floor((th[i]+p[i]*s-th0[i])/TAU+.5)}r.mix=ease(t-m0,tc);r.ds=r.now-r.now0}
// A new cloud has fixed places. Each particle takes one near its place on the screen: both lists in the order of the angle, turned so that the mean way is 0.
// The scenes draw the first 6000, 11000 or all particles: each part changes places only inside itself, thus each scene has the same new cloud as before.
const PART=[0,6000,11000,NP],ORD=PART.slice(1).map((b,k)=>Uint16Array.from({length:b-PART[k]},(_,i)=>i+PART[k]).sort((x,y)=>Q[3][x]-Q[3][y])),SRC=new Uint16Array(NP),OLD=new Uint16Array(NP),NEW=new Uint16Array(NP),BIN=new Uint16Array(NP),CNT=new Uint32Array(4097);
function near(keep){const ps=Q[1],ang=Q[3],{th0}=r;for(let k=0;k<ORD.length;k++){const a=PART[k],b=PART[k+1],all=ORD[k];let L=0;for(let n=0;n<all.length;n++)if(ps[all[n]]>=keep)NEW[L++]=all[n];CNT.fill(0);for(let i=a;i<b;i++)if(ps[i]>=keep){const u=th0[i]/TAU;CNT[(BIN[i]=Math.min(4095,(u-Math.floor(u))*4096|0))+1]++}for(let c=0;c<4096;c++)CNT[c+1]+=CNT[c];
  for(let i=a;i<b;i++)if(ps[i]>=keep)OLD[CNT[BIN[i]]++]=i;let d=0;for(let n=0;n<L;n++)d+=ang[NEW[n]]/TAU-BIN[OLD[n]]/4096;let j=L?((-Math.round(d))%L+L)%L:0;for(let n=0;n<L;n++){SRC[OLD[n]]=NEW[j];if(++j===L)j=0}}}
// events of the two engines: 'A' = the sound that you hear, 'P' = the silent preview
let ctx,node,main,boot,carry=0,next=0,hush=0,until=0;const pads=new Set();
// The engine calculates the sound before you hear it (up to some 100 ms with a wireless headphone).
// Each event of 'A' has its time in the sound and waits here until the loudspeaker plays that time.
const Q0=[];let clk=null; // clk: performance.now() at the loudspeaker = time in the sound + clk
const late=()=>{const o=ctx.outputLatency;return Math.min(1e3,((o>0?o:0)+(ctx.baseLatency||0)||.03)*1e3)};
const clock=()=>{const c=performance.now()-ctx.currentTime*1e3+late();clk=clk===null||Math.abs(c-clk)>60?c:clk+(c-clk)*.05};
function queue(c,run){const o={c:c*1e3,run};let i=Q0.length;while(i&&Q0[i-1].c>o.c)i--;Q0.splice(i,0,o);if(document.hidden)hear(performance.now())}
function hear(t){while(Q0.length&&Q0[0].c+clk<=t){const o=Q0.shift();o.run(o.c+clk)}}
const heard=(c,e)=>{if(clk===null)clock();queue(c+(e.at||0)/ctx.sampleRate,t=>ev('A',e,t))},heardState=(c,st)=>{clock();queue(c,t=>sync('A',st,t))};
// tables: view of each kick, deleted when no ring uses it. The rings of the sound: last kick, stored kicks, table
const gone=new Set(),RG={A:new Map(),P:new Map()};
function ev(src,e,t){if(e.gone!=null){const k=src+e.gone;if(k===r.id&&r.vw.has(k)){r.old=r.vw.get(k);r.oe=r.e}if(!r.vw.delete(k))gone.add(k);return}if(e.step!=null)return bus.step(e.step);if(e.note!=null)return bus.note(e.note);if(e.panic){RG[src].clear();if(src===r.src)r.on=0;return}
  const n=e.kick,W=WV.get(e.form)||SN,A=e.A/e.k,o=RG[src].get(n);let ks=e.keep&&o?o.ks:[];if(e.keep<.002)ks=[];ks=[...ks,{A,W,k:e.k,q:e.q,keep:e.keep,L:lut(e.sig,e.gam,e.u)}].slice(-10);
  const g={e,W,A,ks,t,view:src+e.view};RG[src].set(n,g);if(src!==r.src)noShow(src);
  // the scene shows the newest note; of a chord, the highest note
  if(!r.on||r.ring===n||t-r.t0>=30||e.f>=r.f0)see(src,n,g,1)}
const noShow=src=>{r.src=src;r.on=0;r.old=null;r.ring=-1};
// show one ring. hit: 1 = at the moment of its kick
function see(src,n,g,hit){const e=g.e,go=r.on&&r.ring===n,keep=go?e.keep:0,D2=V.forget**2,kd=Math.sqrt(2*D2*Math.abs(e.q)),kt=kd*e.q;leave();near(keep);
  for(let i=0;i<NP;i++){if(Q[1][i]>=keep){const j=SRC[i];r.th[i]=Q[3][j];r.p[i]=e.sig*Q[0][j]+e.gam*Q[2][j]+(e.u?e.u[Q[4][j]*e.u.length|0]:0)}else{r.th[i]=(r.th[i]+r.p[i]*e.q+kt*(.5*r.n1[i]+.2887*r.n2[i]))%TAU;r.p[i]+=kd*r.n1[i]}r.p[i]+=g.A*g.W[(e.k*r.th[i]*651.8986)&4095]}noise();
  if(r.vw.has(r.id)){r.old=r.vw.get(r.id);r.oe=r.e}r.e=e;r.ring=n;r.id=g.view;r.ks=g.ks;r.t0=g.t;r.f0=e.f;if(hit){r.s=0;r.al=V.flow;r.t=g.t;r.f=e.f}r.on=1;r.rev++;r.sig=e.sig+e.gam;r.U=e.u?e.u[e.u.length-1]:0;if(e.wipe||!hit){r.adv=0;r.ph.fill(0)}
  // the speed scale follows the force, so that a larger speed spread is a wider band
  r.to=8+r.ks.reduce((a,x)=>a+x.A,0)*.95+1.3*r.sig+r.U}
function sync(src,st,t){if(src==='A'){r.out=st.lvl;if(st.lvl>.0015||st.fx||st.rings.some(o=>o.wait))until=Math.max(until,t+300)}if(src!==r.src)return;const sh=st.rings.find(o=>o.n===r.ring);r.mod=sh&&r.on?sh.m:st.m;
  // when the note in the scene is over, show the loudest note that you still hear
  const now=st.rings.find(o=>o.n===r.ring);let b=now;for(const o of st.rings)if(RG[src].has(o.n)&&(!b||o.lv>b.lv))b=o;if(b&&b!==now&&b.lv>.05&&b.lv>20*(now?now.lv:0)&&t-r.t0>120)see(src,b.n,RG[src].get(b.n),0);
  for(const o of st.rings)if(o.n===r.ring){r.s=o.s;r.al=o.al;r.held=o.held;r.t=t;r.f=o.f}}
function view(src,m){const k=src+m.id;if(!gone.delete(k))r.vw.set(k,m.view)}
// one kernel (worker, or the main thread if there is no worker)
function kernel(src,toP){let w,k;const local=()=>{w=null;k=makeKernel((z,m)=>setTimeout(()=>z==='player'?toP(m):view(src,m)))};
  try{w=new Worker(URL.createObjectURL(new Blob([code0],{type:'text/javascript'})));w.onmessage=e=>e.data.z==='player'?toP(e.data.m):view(src,e.data.m);w.onerror=local}catch{local()}return{job:(m,t)=>w?w.postMessage({job:m},t||[]):k.msg(m),get w(){return w}}}
const code0=src0(CFG)+src0(makeKernel)+`let out=null;const k=${makeKernel.name}((z,m,t)=>z==='player'&&out?out.postMessage(m,t):postMessage({z,m},t));onmessage=e=>{const d=e.data;if(d.port){out=d.port;out.onmessage=e=>k.msg(e.data)}else k.msg(d.job)}`;
// the preview has no effects: it gets no makeFx
let pv;const pk=kernel('P',m=>pv.msg(m));pv=makePlayer(24000,pk.job,e=>ev('P',e,performance.now()));
export const send=m=>node?node.port.postMessage(m):main?.msg(m);
export const push=()=>{send({set:pars()});pv.msg({set:pars()})};
export function audio(){if(ctx){if(ctx.state!=='running')ctx.resume();return boot}const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return Promise.reject();try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
  ctx=new AC({latencyHint:'interactive'});ctx.resume();const K=kernel('A',m=>main?.msg(m));return boot=(async()=>{try{if(!K.w)throw 0;
    const code=src0(CFG)+src0(PARAMS)+src0(REG)+src0(makeMods)+src0(makeFx)+src0(makePlayer)+`registerProcessor('ring',class extends AudioWorkletProcessor{constructor(){super();const P=this.port;let W;this.p=${makePlayer.name}(sampleRate,(m,t)=>W.postMessage(m,t||[]),e=>P.postMessage({ev:e,t:currentTime}),${makeFx.name}(sampleRate));this.c=0;P.onmessage=e=>{const d=e.data;if(d.port){W=d.port;W.onmessage=e=>this.p.msg(e.data)}else this.p.msg(d)}}process(i,o){const[L,Q]=o[0];this.p.render(L,Q||new Float32Array(L.length));if(++this.c%6==0)this.port.postMessage({st:this.p.state(),t:currentTime+L.length/sampleRate});return true}})`;
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code],{type:'text/javascript'})));const n=new AudioWorkletNode(ctx,'ring',{numberOfInputs:0,outputChannelCount:[2]}),c=new MessageChannel();K.w.postMessage({port:c.port1},[c.port1]);n.port.postMessage({port:c.port2},[c.port2]);n.port.onmessage=e=>e.data.ev?heard(e.data.t,e.data.ev):heardState(e.data.t,e.data.st);n.connect(ctx.destination);node=n}
    catch{let at=ctx.currentTime;main=makePlayer(ctx.sampleRate,K.job,e=>heard(at,e),makeFx(ctx.sampleRate));const p=ctx.createScriptProcessor(1024,0,2);window._sp=p;p.onaudioprocess=e=>{at=e.playbackTime;main.render(e.outputBuffer.getChannelData(0),e.outputBuffer.getChannelData(1));heardState(at+e.outputBuffer.duration,main.state())};p.connect(ctx.destination)}push()})()}
export let playing=0;
export const seqMsg=()=>playing?{f:mf(S.root),len:15/S.bpm,steps:S.steps.map(q=>q&&{k:q.k,a:q.a})}:null;
// melody from a MIDI file; the pitch control moves it in semitones from C3
const songMsg=()=>playing&&S.song?{id:S.song.id,sp:S.bpm/60,len:S.song.len,ev:S.song.ev.map(e=>({...e,f:mf(e.n+S.root-48)}))}:null;
export const cue=()=>send({seq:S.song?null:seqMsg(),song:songMsg()});
export async function run(v){if(v)try{await audio()}catch{return}playing=v;cue()}
export async function kick(k,a,hold){pads.add(1);try{await audio()}catch{return}until=Math.max(until,performance.now()+500+late());send({hit:{ring:0,f:mf(S.root),k,a,fresh:a>=2?1:0,hold:hold()?1:0}})}
export const off=()=>{pads.clear();send({off:0})};
// Preview: when there is no sound, the scene shows the effect of the controls without sound.
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,busy=t=>playing||pads.size||t<until;
let hold=0,want=0;
function show(t,h){hold=h;next=t+(h?1e9:5600);pv.msg({off:0});pv.msg({set:pars()});pv.msg({hit:{ring:0,f:mf(S.root),k:h?3:1,a:3,fresh:1,hold:h}});if(!h)hush=S.echo?0:t+900}
export function changed(id){const t=performance.now();if(busy(t))return;if(id==='halt'){if(!hold||r.src!=='P')show(t,1);want=0;next=t+3200;return}
  if(id==='temp'||id==='form'||id==='num'||id==='gap'||id==='echo'||id==='etime'||id==='ek'){if(t-last>180)show(t,0),last=t;else want=t+200}else if(r.src==='A'||!r.on||id==='root')show(t,0);else want=t+(id==='flow'?350:id==='vol'?220:900)}
let last=0;
export function tick(t,dt){if(ctx)hear(t);if(!document.hidden){carry+=dt*24000;const n=Math.min(2400,carry&~15);carry-=n;if(!busy(t)){
    if(want&&t>want){want=0;show(t,0)}else if(t>next){if(calm&&r.on)next=1e12;else show(t,0)}
    if(hush&&t>hush){hush=0;pv.msg({hit:{ring:0,k:3,a:1.4}})}
    if(n){pv.render(new Float32Array(n),new Float32Array(n));sync('P',pv.state(),t)}}else{hush=want=0;next=t}}
  live();cont();r.now=Math.max(-J*D,Math.min(J*D,r.s+r.al*Math.max(0,Math.min(120,t-r.t))/1e3));
  // slow motion of the ring: the rate follows the pitch; a brake that holds makes it slower
  const h=r.held?V.halt:0;r.br=(r.br||0)+(h-(r.br||0))*.2;r.rate=calm?0:Math.min(2.4,.5*r.f/130.8)*(1-.9*r.br);r.rot=(r.rot+dt*r.rate)%TAU;r.adv+=dt*r.rate;const R=now();if(R)for(let h=1;h<=VH;h++)r.ph[h]+=(R[h]-h)*dt*r.rate;
  r.kd=Math.sqrt(2*V.forget**2*Math.abs(r.now));r.kt=r.kd*r.now;arrive(t,dt);
  // the density goes to its new curve in the same way: after a kick, and when the table of this kick comes from the worker
  if(r.to)r.rng+=(r.to-r.rng)*.12;const tb=r.vw.get(r.id)||r.old;if(tb!==dt0||r.rev!==dr0){dt0=tb;dr0=r.rev;rho0.set(rho);d0=t-dt*1e3}r.peak=dens(r.now);const dm=ease(t-d0,tc);if(dm<1){r.peak=1;for(let i=0;i<NR;i++){rho[i]=rho0[i]+(rho[i]-rho0[i])*dm;if(rho[i]>r.peak)r.peak=rho[i]}}
  // output level: of the sound, the measured level of all notes; of the preview, as the engine calculates it (compression included). Peak meter: fast up, slow down
  const x=r.on&&Math.abs(r.now)<3.98?Math.sqrt(r.pw):0,y=.42*V.vol*Math.min(5,(1.2/(x+.03))**.325)*x,db=Math.max(-60,20*Math.log10(Math.min(.9,r.src==='A'?r.out:y)+1e-4));r.db=db>r.db?r.db+(db-r.db)*.6:Math.max(db,r.db-24*dt);r.lev=Math.max(0,Math.min(1,(r.db+46)/46))}
