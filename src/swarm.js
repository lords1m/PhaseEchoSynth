// Page of Swarm: controls, steps, MIDI and sound start
import {makeLive} from './live.js';import {scene,SHOW} from './swarm-scene.js';import {readMidi} from './midi.js';
import {KICKS,KNAME,makeKick,MASKS,MNAME,makeMask,contour,period,BNAME} from './shapes.js';
import {DEF,CH,PRE,SOFT,inter,freqs,pars,parse,seqMsg} from './swarm-presets.js';
import m1 from '../midi/bach-prelude-c.mid';import m2 from '../midi/beethoven-ode-to-joy.mid';import m3 from '../midi/greensleeves.mid';import m4 from '../midi/night-arpeggio.mid';import m5 from '../midi/low-pulse.mid';import m6 from '../midi/debussy-clair-de-lune.mid';
const $=i=>document.getElementById(i),TAU=Math.PI*2,NN=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'],mf=m=>440*2**((m-69)/12),note=f=>{const m=Math.round(69+12*Math.log2(f/440));return NN[m%12]+(Math.floor(m/12)-1)};
const x2=v=>v?v.toFixed(2)+' ×':'off',pc=v=>Math.round(v*100)+' %',hz=v=>v.toFixed(2)+' Hz';
// controls: id, name, min, max, step, text
const C=[['Feedback',[['fb','Amount',0,5,.05,x2],['pos','Kicker position',0,360,5,v=>v+'°'],['delay','Delay',0,1,.01,v=>v.toFixed(2)+' s']]],
 ['Between the rings',[['couple','Coupling',0,5,.05,x2]],'notes'],
 ['Between the particles',[['iu','Repel / attract',-1,1,.01,v=>x2(inter(v))]]],
 ['Speeds',[['sigma','Speed spread',.1,1.5,.01,hz],['bath','Cooling',0,3,.05,v=>v.toFixed(2)+' /s'],['num','Speed groups',1,5,1,v=>v],['gu','Group spacing',0,3,.02,v=>hz(v*v)],['flow','Drift rate',-1,2,.05,v=>v.toFixed(2)+' ×']]],
 ['Kick',[['k','Kick number',1,8,1,v=>'k = '+v],['gate','Note length',0,16,.25,v=>v?v+' steps':'endless']]],
 ['Sound',[['str','Partial shift',0,1,.01,pc],['pick','Pickup width',.2,12,.1,v=>v.toFixed(1)+'°'],['width','Stereo width',0,.6,.01,pc],['vol','Output level',0,1,.01,pc]],'body']];
const ALL=C.flatMap(c=>c[1]),opt=o=>Object.entries(o).map(([k,v])=>`<option value="${k}">${Array.isArray(v)?v[0]:v}</option>`).join('');
$('ctl').innerHTML=C.map(([n,l,x])=>`<section><h2>${n}</h2>${l.map(([i,n,a,b,s])=>`<label class="c">${n}<input type="range" id="c-${i}" min="${a}" max="${b}" step="${s}"><output id="o-${i}"></output></label>`).join('')}${x==='notes'?`<label class="c">Notes<select id="chord">${opt(CH)}</select></label><label class="c">Tuning<select id="just"><option value="1">Pure ratios</option><option value="0">Equal temperament</option></select></label>`:x==='body'?`<label class="c">Partials<select id="kind"><option value="">Harmonic</option>${opt(BNAME)}</select></label>`:''}</section>`).join('')+
 `<section class="wide"><h2>Shapes for one turn of the ring</h2><div class="waves">${[['form','Kick shape',KNAME],['mask','Pickup shape',MNAME]].map(([i,n,o])=>`<div class="wave" id="w-${i}"><span>${n}</span><canvas role="img" aria-label="${n}. Draw here to change it."></canvas><select aria-label="${n}">${opt(o)}<option value="own" hidden>Drawn</option>${i==='mask'?'<option value="open">From a sound file…</option>':''}</select></div>`).join('')}</div></section>`;
const S={...DEF,chord:'open',just:1,root:48,bpm:20},OWN={};let grid=parse(PRE[0][5]),song=null,playing=0,cur='p0',latch=0;
const MEL=[[m1,{}],[m6,{sigma:1.2}],[m2,{fb:3,pos:20,iu:.3}],[m3,{sigma:.8}],[m4,{fb:3,pos:30,delay:.05,iu:0}],[m5,{sigma:.6,iu:.7}]].map(([b,p])=>({song:readMidi(b,'',8),p:{...SOFT,...p}}));
// sound: the engine runs in the AudioWorklet; before the start, a small silent engine moves the picture
const mk=(sr,n)=>makeLive(sr,8,n),tmp=mk(48000,1024);tmp.msg({set:{inter:1,fb:1,couple:1}});for(let i=0;i<60;i++)tmp.step();const t0=performance.now();for(let i=0;i<60;i++)tmp.step();const load=(performance.now()-t0)/80,NP=load>.2?1024:load>.1?2048:4096;
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;let prev=mk(48000,1024),st=prev.state(),fresh=1,ctx,boot,node,local;
const send=m=>node?node.port.postMessage(m):local?local.msg(m):prev?.msg(m);
const push=()=>send({set:pars(S,OWN)});
const cue=()=>send(song?{seq:null,song:playing?songMsg():null}:{song:null,seq:playing||(prev&&!ctx)?seqMsg(S,grid):null});
const songMsg=()=>({id:song.id,sp:S.bpm/60,len:song.len,ev:song.ev.map(e=>({t:e.t,d:e.d,ring:e.ring,a:e.a,x:e.x,f:mf(e.n+S.root-48)}))});
function audio(){if(ctx){if(ctx.state!=='running')ctx.resume();return boot}const AC=window.AudioContext||window.webkitAudioContext;try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
  ctx=new AC({latencyHint:'interactive'});ctx.resume();return boot=(async()=>{try{
    const code=`const ${makeLive.name}=${makeLive};registerProcessor('swarm',class extends AudioWorkletProcessor{constructor(){super();this.e=${makeLive.name}(sampleRate,8,${NP});this.c=0;this.port.onmessage=e=>this.e.msg(e.data)}process(i,o){const[L,R]=o[0];this.e.render(L,R||new Float32Array(L.length));if(++this.c%10===0){const s=this.e.state();this.port.postMessage(s,[s.pt.buffer,s.z.buffer])}return true}})`;
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code],{type:'text/javascript'})));const n=new AudioWorkletNode(ctx,'swarm',{numberOfInputs:0,outputChannelCount:[2]});n.port.onmessage=e=>{st=e.data;fresh=1};n.connect(ctx.destination);node=n}
    catch{local=mk(ctx.sampleRate,Math.min(NP,2048));const p=ctx.createScriptProcessor(2048,0,2);window._sp=p;p.onaudioprocess=e=>{local.render(e.outputBuffer.getChannelData(0),e.outputBuffer.getChannelData(1));st=local.state();fresh=1};p.connect(ctx.destination)}
    prev=null;push();send({tune:freqs(S)})})()}
async function run(v){if(v)try{await audio()}catch{return say('This browser cannot start the sound.')}playing=v;cue();if(!v)send({off:-1});labels()}
async function hit(r,a,f){try{await audio()}catch{return}send({hit:{ring:r,f:f||freqs(S)[r],a,k:S.k}})}
const off=r=>send({off:r});
let tm=0;const say=t=>{$('msg').textContent=t;$('msg').hidden=false;clearTimeout(tm);tm=setTimeout(()=>$('msg').hidden=true,5000)};
// labels and controls
$('pads').innerHTML=Array.from({length:8},(_,i)=>`<button class="pad" aria-label="Ring ${i+1}"><i></i><b>${i+1}</b><small></small></button>`).join('');const pads=[...document.querySelectorAll('.pad')];
function menu(){$('preset').innerHTML=`<optgroup label="Patterns">${PRE.map((p,i)=>`<option value="p${i}">${p[0]}</option>`).join('')}</optgroup><optgroup label="Melodies (MIDI)"></optgroup>`;const g=$('preset').lastChild;MEL.forEach((m,i)=>g.append(new Option(m.song.name,'m'+i)));g.append(new Option('Open a MIDI file…','open'));$('preset').value=cur}
function labels(){$('play').textContent=playing?'Stop':'Start';$('root').textContent=song?(S.root>48?'+':S.root<48?'−':'±')+Math.abs(S.root-48):note(mf(S.root));$('bpm').value=S.bpm;$('preset').value=cur;$('latch').setAttribute('aria-pressed',!!latch);document.body.classList.toggle('song',!!song);freqs(S).forEach((f,i)=>{$('g'+i).textContent=note(f)})}
function paint(){for(const[i,,,,,f]of ALL){const e=$('c-'+i);e.value=S[i];$('o-'+i).textContent=f(S[i]);e.setAttribute('aria-valuetext',f(S[i]))}$('chord').value=S.chord;$('just').value=S.just;$('kind').value=S.str?S.kind:'';for(const i of['form','mask'])wave(i)}
for(const[i]of ALL)$('c-'+i).oninput=e=>{S[i]=+e.target.value;
  // one group and no spacing are the same state
  if(i==='num')S.gu=S.num===1?0:S.gu||1.2;if(i==='gu')S.num=S.gu?Math.max(S.num,2):1;paint();push();if(i==='gate')cue()};
$('kind').onchange=e=>{if(e.target.value){S.kind=e.target.value;S.str=S.str||1}else S.str=0;paint();push()};
const tune=()=>{labels();if(!song)send({tune:freqs(S)});cue()};$('chord').onchange=e=>{S.chord=e.target.value;tune()};$('just').onchange=e=>{S.just=+e.target.value;tune()};
const tr=d=>{S.root=Math.max(24,Math.min(72,S.root+d));tune()};$('dn').onclick=()=>tr(-1);$('up').onclick=()=>tr(1);$('bpm').onchange=e=>{S.bpm=Math.max(20,Math.min(180,Math.round(+e.target.value)||60));labels();cue()};
$('play').onclick=()=>run(playing?0:1);$('latch').onclick=()=>{latch=!latch;if(!latch&&!playing)off(-1);labels()};
function load0(v){const M=v[0]==='m'?MEL[+v.slice(1)]:null,p=M?[0,M.p,S.chord,48,M.song.bpm]:PRE[+v.slice(1)];cur=v;Object.assign(S,DEF,{vol:S.vol},p[1],{chord:p[2],root:p[3],bpm:p[4]});song=M?M.song:null;if(!M)grid=parse(p[5]);$('say').textContent=M?'':p[6];paint();labels();steps();send({seq:null,song:null});push();send({tune:freqs(S)});send({panic:1})}
$('preset').onchange=e=>{const v=e.target.value;if(v==='open'){$('preset').value=cur;$('file').click();return}load0(v);run(1)};
$('file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{MEL.push({song:readMidi(new Uint8Array(await f.arrayBuffer()),f.name.replace(/\.midi?$/i,''),8),p:SOFT});cur='m'+(MEL.length-1);menu();load0(cur);run(1)}catch(x){say(x instanceof RangeError?'The browser cannot read this MIDI file.':x.message)}};
// steps: strong, soft, empty
$('grid').innerHTML=Array.from({length:8},(_,k)=>7-k).map(r=>`<span id="g${r}"></span>`+Array.from({length:16},(_,i)=>`<button data-r="${r}" data-i="${i}"></button>`).join('')).join('');const cells=[...document.querySelectorAll('#grid button')];
function steps(){for(const b of cells){const q=grid[b.dataset.r][b.dataset.i];b.classList.toggle('on',!!q);b.classList.toggle('soft',!!q&&q.a<=1);b.textContent=q&&q.k>1?q.k:'';b.setAttribute('aria-label',`Ring ${+b.dataset.r+1}, step ${+b.dataset.i+1}: ${q?`${q.a} Hz, k = ${q.k}`:'empty'}`)}}
$('grid').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(song){load0('p0')}const q=grid[b.dataset.r],i=b.dataset.i;q[i]=!q[i]?{a:2,k:S.k}:q[i].a>1?{a:.7,k:q[i].k}:null;steps();cue()};$('clear').onclick=()=>{if(song)load0('p0');grid=parse('1:1:1');grid[0][0]=null;steps();cue()};
// pads: high = strong
const down=new Map();const press=(id,r,a)=>{down.set(id,r);pads[r].classList.add('down');hit(r,a)},lift=id=>{const r=down.get(id);if(r==null)return;down.delete(id);if([...down.values()].includes(r))return;pads[r].classList.remove('down');if(!latch)boot?.then(()=>off(r))};
pads.forEach((b,i)=>{b.onpointerdown=e=>{e.preventDefault();b.focus({preventScroll:true});try{b.setPointerCapture(e.pointerId)}catch{}const q=b.getBoundingClientRect(),u=Math.max(0,Math.min(1,1-(e.clientY-q.top)/q.height));press(e.pointerId,i,.3*20**u)};b.onpointerup=b.onpointercancel=e=>lift(e.pointerId);b.oncontextmenu=e=>e.preventDefault();b.onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&!e.repeat){e.preventDefault();press('b'+i,i,e.shiftKey?.7:2)}};b.onkeyup=()=>lift('b'+i);b.onblur=()=>lift('b'+i)});
addEventListener('keydown',e=>{if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.target.tagName==='SELECT'||e.target.type==='number')return;const d=/^Digit([1-8])$/.exec(e.code);if(d)press(e.code,d[1]-1,e.shiftKey?.7:2);else if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();run(playing?0:1)}});addEventListener('keyup',e=>lift(e.code));addEventListener('blur',()=>[...down.keys()].forEach(lift));
// MIDI keyboard: eight voices, velocity = force, pitch bend, sustain pedal
const V=Array.from({length:8},()=>({n:-1,on:0,ped:0,t:0}));let ped=0;$('midi').hidden=!navigator.requestMIDIAccess;
function midi([s,n,v]){const m=s>>4;if(m===9&&v){let r=V.findIndex(q=>q.n===n);if(r<0){const age=q=>q.t+(q.on?1e12:q.ped?1e11:0);r=V.reduce((a,q,i)=>age(q)<age(V[a])?i:a,0)}V[r]={n,on:1,ped:0,t:performance.now()};hit(r,+(1.3*2**(v/67-.95)).toFixed(2),mf(n))}
  else if(m===8||m===9){const r=V.findIndex(q=>q.n===n&&q.on);if(r>=0){V[r].on=0;V[r].t=performance.now();if(ped)V[r].ped=1;else if(!latch)off(r)}}
  else if(m===11&&n===64){ped=v>=64;if(!ped)V.forEach((q,r)=>{if(q.ped){q.ped=0;if(!q.on&&!latch)off(r)}})}else if(m===14)send({bend:((v<<7|n)-8192)/4096})}
$('midi').onclick=async()=>{try{const a=await navigator.requestMIDIAccess(),bind=()=>{const l=[...a.inputs.values()];l.forEach(i=>i.onmidimessage=e=>midi(e.data));$('midi').textContent=l.length?'MIDI: '+l.map(i=>i.name).join(', ').slice(0,28):'Waiting for a MIDI keyboard'};a.onstatechange=bind;bind();await audio()}catch{say('The browser did not give access to MIDI.')}};window._midi=midi;
// curve editors
const DR={};function wave(i){const e=$('w-'+i),c=e.querySelector('canvas'),d=Math.min(2,devicePixelRatio||1),W=c.width=c.clientWidth*d,H=c.height=c.clientHeight*d,x=c.getContext('2d'),p=8*d,own=DR[i],o=S[i]==='own'?OWN[i]:(i==='form'?KICKS:MASKS)[S[i]],v=i==='mask'&&!own?contour(o,S.pick/57.2958,new Float32Array(360)):null;x.strokeStyle='#54404a';x.lineWidth=d;x.beginPath();const y=i==='form'?H/2:H-p;x.moveTo(0,y);x.lineTo(W,y);x.stroke();x.strokeStyle='#ff9d52';x.lineWidth=2.5*d;x.lineJoin='round';x.beginPath();
  for(let k=0;k<=180;k++){const u=k/180,q=own?own[Math.min(127,u*128|0)]:v?v[(k*2+180)%360]:.5+.5*(o?o.w[(u*4096)&4095]:Math.sin(u*TAU));x.lineTo(u*W,H-p-q*(H-2*p))}x.stroke();const q=e.querySelector('select');if(OWN[i])q.querySelector('[value=own]').textContent=OWN[i].name;q.value=S[i]}
function drawn(i){const t=DR[i];DR[i]=null;const get=u=>{const a=u|0,q=u-a;return t[a]*(1-q)+t[(a+1)%128]*q},o=i==='form'?makeKick('Drawn',Float32Array.from({length:512},(_,k)=>get(k/4)*2-1)):makeMask('Drawn',Float32Array.from({length:512},(_,k)=>get((k+256)%512/4)));if(o){OWN[i]=o;S[i]='own';push()}else say('This curve is flat. Draw a curve with a peak.');wave(i)}
for(const i of['form','mask']){const e=$('w-'+i),c=e.querySelector('canvas');let l=null;e.querySelector('select').onchange=v=>{if(v.target.value==='open'){wave(i);$('snd').click();return}S[i]=v.target.value;push();wave(i)};
  const pt=v=>{const b=c.getBoundingClientRect(),x=Math.max(0,Math.min(127,(v.clientX-b.left)/b.width*128|0)),y=Math.max(0,Math.min(1,1-(v.clientY-b.top-8)/(b.height-16))),n=l?Math.abs(x-l[0]):0;for(let k=0;k<=n;k++)DR[i][l?l[0]+(x>l[0]?k:-k):x]=l&&n?l[1]+(y-l[1])*k/n:y;l=[x,y];wave(i)};
  c.onpointerdown=v=>{v.preventDefault();c.setPointerCapture(v.pointerId);l=null;const o=S[i]==='own'?OWN[i]:(i==='form'?KICKS:MASKS)[S[i]],m=i==='mask'?contour(o,S.pick/57.2958,new Float32Array(360)):0;DR[i]=Array.from({length:128},(_,k)=>m?m[(Math.round(k*2.8125)+180)%360]:.5+.5*(o?o.w[k*32]:Math.sin(k/128*TAU)));pt(v)};c.onpointermove=v=>{if(DR[i]&&c.hasPointerCapture(v.pointerId))pt(v)};c.onpointerup=c.onpointercancel=()=>{if(DR[i])drawn(i)}}
$('snd').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const A=window.OfflineAudioContext||window.webkitOfflineAudioContext;let b;try{b=await new A(1,1,44100).decodeAudioData(await f.arrayBuffer())}catch{throw Error('The browser cannot read this sound file.')}const o=makeMask('Sound file',period(b.getChannelData(0),b.sampleRate));if(!o)throw Error('This sound is silent.');OWN.mask=o;S.mask='own';push();wave('mask')}catch(x){say(x.message)}};
addEventListener('resize',()=>{wave('form');wave('mask')});
// start
let view;try{view=scene($('cv'),n=>{press('v',n,2);setTimeout(()=>lift('v'),latch?0:900)})}catch(e){console.error(e);}
menu();load0('p0');cue();if(!view){$('cv').hidden=true;$('cv').parentNode.style.minHeight='32px';say('This browser cannot show 3D graphics (WebGL 2). The sound and the controls work.')}document.fonts?.ready.then(()=>paint());
let last=performance.now(),carry=0,now=-2;(function loop(){requestAnimationFrame(loop);const t=performance.now(),dt=Math.min(.1,(t-last)/1e3);last=t;
  if(prev&&!ctx&&!calm&&!document.hidden){carry=Math.min(24,carry+dt*750);const n=carry|0;carry-=n;if(n){const b=new Float32Array(n*64);prev.render(b,new Float32Array(n*64));st=prev.state();fresh=1}}
  if(fresh){fresh=0;view?.data(st);pads.forEach((p,i)=>{p.firstChild.style.transform=`scaleY(${Math.min(1,Math.sqrt(st.e[i])*.5).toFixed(3)})`;const n=note(st.f[i]);if(p._n!==n)p.lastChild.textContent=p._n=n});
    if(st.step!==now){now=st.step;for(const b of cells)b.classList.toggle('now',+b.dataset.i===now)}$('state').textContent=!ctx?'preview, no sound':st.lvl>.003?'sound':'silence'}
  view?.draw(st,S,dt,calm)})();
