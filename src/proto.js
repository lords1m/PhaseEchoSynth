// Page of the prototype: controls and picture for live.js
import {makeLive} from './live.js';
const $=i=>document.getElementById(i),TAU=Math.PI*2,NN=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const amount=v=>v?v.toFixed(2)+' ×':'off';
// interaction: left half repels up to 20 thresholds, right half attracts up to 3
const inter=u=>Math.abs(u)<.03?0:u<0?-20*u*u:3*u;
const C=[['Feedback','The pickup reads the ring and drives a kicker on the same ring.',[['fb','Amount',0,5,.05,amount],['pos','Kicker position',0,360,5,v=>v+'°'],['delay','Delay',0,1,.01,v=>v.toFixed(2)+' s']]],
 ['Coupling','Rings with a common partial move each other.',[['couple','Amount',0,5,.05,amount]]],
 ['Interaction','The particles attract or repel each other. From 1 ×, a tone can hold itself.',[['iu','Repel / attract',-1,1,.01,v=>amount(inter(v))]]],
 ['Ring','',[['sigma','Speed spread',.1,1.5,.01,v=>v.toFixed(2)+' Hz'],['bath','Cooling',0,3,.05,v=>v.toFixed(2)+' /s'],['k','Kick number',1,4,1,v=>'k = '+v],['vol','Output level',0,1,.01,v=>Math.round(v*100)+' %']]]];
const DEF={fb:0,pos:90,delay:0,couple:0,iu:0,sigma:.35,bath:.4,k:1,vol:.8},S={...DEF,chord:'open',just:1,root:48};
const CH={open:['Fifths and octaves',[1,3/2,2,9/4,3,4,9/2,6]],major:['Major chord',[1,5/4,3/2,2,5/2,3,4,5]],penta:['Minor pentatonic',[1,6/5,4/3,3/2,9/5,2,12/5,8/3]]};
const PRE=[['Plain',{},[[0,2]],'All three forces are off. The kick makes a tone, and the tone goes away.'],
 ['Self-playing',{fb:4,pos:60,delay:.3},[[0,1.5]],'Feedback only. The tone comes back after the kick and stays. Move the kicker position to 180°: the feedback then damps the tone.'],
 ['Sympathetic',{couple:1.5,iu:.2,bath:.6,chord:'major'},[[0,1]],'Coupling, with a weak attraction that makes the rings sensitive. Only the lowest ring gets a kick. The other rings start to sound, and they hold the chord together. Move the coupling to 0: the chord goes away.'],
 ['Clumps',{iu:.7},[[0,1.5]],'Attraction only, above the threshold. The kick heats the ring. When the ring is cool again, the particles form a clump and the tone grows.'],
 ['Plasma',{iu:-1,sigma:.4,bath:.05},[[0,1.5]],'Repulsion only. The density swings back and forth, and the tone pulses.'],
 ['All together',{fb:2.5,pos:45,delay:.25,couple:1.5,iu:.3,bath:.7,chord:'open'},[[0,2]],'All three forces. One kick, then wait: the sound develops without more input. A kick on a different ring disturbs it.']];
const freqs=()=>{const f0=440*2**((S.root-69)/12);return CH[S.chord][1].map(r=>f0*(S.just?r:2**(Math.round(12*Math.log2(r))/12)))};
const pars=()=>({fb:S.fb,pos:S.pos,delay:S.delay,couple:S.couple,inter:inter(S.iu),sigma:S.sigma,bath:S.bath,vol:S.vol,wake:0});
// a short measurement selects the number of particles for this computer
const tmp=makeLive(48000,8,1024);tmp.msg({set:{inter:1,fb:1,couple:1}});for(let i=0;i<60;i++)tmp.step();const t0=performance.now();for(let i=0;i<60;i++)tmp.step();const load=(performance.now()-t0)/80;
const NP=load>.2?1024:load>.1?2048:4096;
let st=(()=>{const e=makeLive(48000,8,NP);e.step();return e.state()})(),ctx,boot,node,local,watch=0,last=[0,2];
const send=m=>node?node.port.postMessage(m):local?.msg(m);
function audio(){if(ctx){if(ctx.state!=='running')ctx.resume();return boot}const AC=window.AudioContext||window.webkitAudioContext;try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
  ctx=new AC({latencyHint:'playback'});ctx.resume();return boot=(async()=>{try{
    const code=`const ${makeLive.name}=${makeLive};registerProcessor('live',class extends AudioWorkletProcessor{constructor(){super();this.e=${makeLive.name}(sampleRate,8,${NP});this.c=0;this.port.onmessage=e=>this.e.msg(e.data)}process(i,o){const[L,R]=o[0];this.e.render(L,R||new Float32Array(L.length));if(++this.c%12===0){const s=this.e.state();this.port.postMessage(s,[s.pt.buffer,s.z.buffer])}return true}})`;
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code],{type:'text/javascript'})));node=new AudioWorkletNode(ctx,'live',{numberOfInputs:0,outputChannelCount:[2]});node.port.onmessage=e=>st=e.data;node.connect(ctx.destination)}
    catch{local=makeLive(ctx.sampleRate,8,NP);const p=ctx.createScriptProcessor(2048,0,2);window._sp=p;p.onaudioprocess=e=>{local.render(e.outputBuffer.getChannelData(0),e.outputBuffer.getChannelData(1));st=local.state()};p.connect(ctx.destination)}
    send({tune:freqs()});send({set:pars()})})()}
async function hit(ring,a){last=[ring,a];watch=ring;pads.forEach((p,i)=>p.classList.toggle('on',i===ring));await audio();send({watch:ring});send({hit:{ring,a,k:S.k}})}
// controls
$('ctl').innerHTML=C.map(([n,t,l])=>`<section><h2>${n}</h2>${t?`<p class="cap">${t}</p>`:''}${l.map(([i,n,a,b,s])=>`<label>${n}<input type="range" id="c-${i}" min="${a}" max="${b}" step="${s}"><output id="o-${i}"></output></label>`).join('')}${n==='Coupling'?`<label>Notes<select id="chord">${Object.entries(CH).map(([k,v])=>`<option value="${k}">${v[0]}</option>`).join('')}</select></label><label>Tuning<select id="just"><option value="1">Pure ratios</option><option value="0">Equal temperament</option></select></label>`:''}</section>`).join('');
const ALL=C.flatMap(c=>c[2]);
$('pads').innerHTML=Array.from({length:8},(_,i)=>`<button class="pad" aria-label="Ring ${i+1}"><canvas></canvas><b></b></button>`).join('');const pads=[...document.querySelectorAll('.pad')];
function paint(){for(const[i,,,,,f]of ALL){$('c-'+i).value=S[i];$('o-'+i).textContent=f(S[i]);$('c-'+i).setAttribute('aria-valuetext',f(S[i]))}$('chord').value=S.chord;$('just').value=S.just;freqs().forEach((f,i)=>{const m=Math.round(69+12*Math.log2(f/440));pads[i].querySelector('b').textContent=NN[m%12]+(Math.floor(m/12)-1)})}
for(const[i]of ALL)$('c-'+i).oninput=e=>{S[i]=+e.target.value;paint();send({set:pars()})};
$('chord').onchange=e=>{S.chord=e.target.value;paint();send({tune:freqs()})};$('just').onchange=e=>{S.just=+e.target.value;paint();send({tune:freqs()})};
const pre=$('pre');pre.innerHTML=PRE.map((p,i)=>`<button data-i="${i}" aria-pressed="false">${p[0]}</button>`).join('');$('say').textContent='Select an example. It starts to sound immediately.';
pre.onclick=async e=>{const i=e.target.dataset.i;if(i==null)return;const p=PRE[i];Object.assign(S,DEF,{vol:S.vol,chord:'open'},p[1]);paint();pre.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b===e.target));$('say').textContent=p[3];await audio();send({set:pars()});send({tune:freqs()});send({panic:1});for(const[r,a]of p[2])hit(r,a)};
pads.forEach((b,i)=>{b.onpointerdown=e=>{const q=b.getBoundingClientRect(),u=Math.max(0,Math.min(1,1-(e.clientY-q.top)/q.height));hit(i,.3*20**u)};b.onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&!e.repeat){e.preventDefault();hit(i,e.shiftKey?.6:2)}}});
addEventListener('keydown',e=>{const d=/^Digit([1-8])$/.exec(e.code);if(d&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.target.tagName!=='SELECT')hit(d[1]-1,e.shiftKey?.6:2)});
let tm=0;const repeat=v=>{clearInterval(tm);tm=v?setInterval(()=>hit(...last),4000):0;$('rep').setAttribute('aria-pressed',!!v)};$('rep').onclick=()=>{repeat(!tm);if(tm)hit(...last)};
$('stop').onclick=()=>{repeat(0);S.fb=S.couple=S.iu=0;pre.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',false));paint();send({set:pars()});send({panic:1});$('say').textContent='Feedback, coupling and interaction are off.'};
// picture
const fit=c=>{const d=Math.min(2,devicePixelRatio||1),w=Math.round(c.clientWidth*d),h=Math.round(c.clientHeight*d);if(c.width!==w||c.height!==h){c.width=w;c.height=h}const x=c.getContext('2d');x.clearRect(0,0,w,h);return[x,w,h,d]};
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;let rot=0,t1=performance.now(),span=4,lev=0;
function big(){const[x,w,h,d]=fit($('big')),cx=w/2,cy=h/2,m=Math.min(w,h)/2,R=m*.6;let q=0;for(let i=1;i<st.pt.length;i+=2)q+=st.pt[i]**2;span+=(Math.max(1,3*Math.sqrt(q/(st.pt.length/2)))-span)*.08;
  x.strokeStyle='#3a5246';x.lineWidth=d;x.beginPath();x.arc(cx,cy,R,0,TAU);x.stroke();
  for(const s of[1,-1]){x.fillStyle=s>0?'#7fb4e0':'#e0a06f';x.beginPath();for(let i=0;i<st.pt.length;i+=2){const p=st.pt[i+1];if((p>=0?1:-1)!==s)continue;const a=(st.pt[i]+rot)*TAU-TAU/4,r=R+Math.max(-1,Math.min(1,p/span))*m*.34;x.rect(cx+r*Math.cos(a)-d,cy+r*Math.sin(a)-d,2*d,2*d)}x.fill()}
  const mark=(deg,t)=>{const a=(deg-90)*TAU/360;x.fillStyle='#edf0e6';x.beginPath();x.arc(cx+R*Math.cos(a),cy+R*Math.sin(a),5*d,0,TAU);x.fill();x.font=`600 ${14*d}px Archivo,sans-serif`;x.textAlign='center';x.textBaseline='middle';x.lineWidth=5*d;x.strokeStyle='#11211a';const X=cx+(R-34*d)*Math.cos(a),Y=cy+(R-22*d)*Math.sin(a);x.strokeText(t,X,Y);x.fillText(t,X,Y)};
  mark(0,'pickup');if(S.fb)mark(S.pos,'kicker')}
function small(n){const[x,w,h,d]=fit(pads[n].querySelector('canvas')),R=Math.min(w,h)*.27;x.strokeStyle='#edf0e6';x.lineWidth=2*d;x.beginPath();for(let i=0;i<=96;i++){const a=i/96*TAU;let v=0;for(let k=1;k<=12;k++)v+=2*(st.z[(n*13+k)*2]*Math.cos(k*a)-st.z[(n*13+k)*2+1]*Math.sin(k*a));const r=R*(1+.65*Math.tanh(v*.6)),b=a+rot*TAU-TAU/4;x.lineTo(w/2+r*Math.cos(b),h/2+r*Math.sin(b))}x.stroke()}
paint();pads[0].classList.add('on');(function loop(){requestAnimationFrame(loop);const t=performance.now(),dt=Math.min(.1,(t-t1)/1e3);t1=t;if(!calm)rot=(rot+dt*.08)%1;big();for(let i=0;i<8;i++)small(i);lev=Math.max(st.lvl,lev*.93);document.querySelector('#lv i').style.transform=`scaleX(${Math.min(1,lev)})`})();
