/* Modulation. Four parts, all without DOM:
     REG         registry: sources, targets and the fields of the LFOs and envelopes
     makeMods    calculates the sources and connections in the audio engine
     cleanMod    checks the data of a preset
     loops       finds feedback
   A new source is one entry in SRC. A new target is one entry in DST and one line in engine.js where it has its effect.
   The matrix, the panel and the presets read the registry and need no change.
   REG and makeMods go into the worklet as text: they use only PARAMS, REG and their own names. */
import {PARAMS} from './params.js';
export function REG(){const{P,FX,u0,v0}=PARAMS(),id=v=>v,sg=v=>v>0?'+':v<0?'−':'±',hz=v=>v.toFixed(v<1?2:v<10?1:0)+' Hz',pc=v=>Math.round(v*100)+' %',sec=v=>v<.0011?'0 ms':v<1?Math.round(v*1e3)+' ms':v.toFixed(1)+' s';
  const cap=x=>x<-1?-1:x>1?1:x;
  // val(r, M): r = values of one note, M = functions of makeMods. bi(mod): the source goes from −1 to 1, not from 0 to 1. hue: colour in all designs. grp: group in the list, if it is not a value of the note
  const lfo=(i,hue)=>({id:'lfo'+(i+1),name:'LFO '+(i+1),tab:'lfo',i,hue,bi:m=>!!m.lfo[i].bi,val:(r,M)=>M.lfo(r,i)}),env=(i,hue)=>({id:'env'+(i+1),name:'Env '+(i+1),tab:'env',i,hue,bi:()=>false,val:(r,M)=>M.env(r,i)}),mac=(i,hue)=>({id:'mac'+(i+1),name:'Macro '+(i+1),tab:'mac',i,hue,bi:()=>false,val:(r,M)=>M.mac[i]});
  const SRC=[lfo(0,250),lfo(1,215),lfo(2,185),env(0,145),env(1,115),mac(0,55),mac(1,40),mac(2,70),mac(3,25),
    {id:'vel',name:'Velocity',hue:5,hint:'Strength of the impulse',bi:()=>false,val:r=>r.vel},
    {id:'key',name:'Key',hue:345,hint:'Pitch of the note, 0 at C4',bi:()=>true,val:r=>r.key},
    {id:'rnd',name:'Random',hue:325,hint:'New value for each note',bi:()=>true,val:r=>r.rnd},
    {id:'pad',name:'Trigger no.',hue:305,hint:'Number of the trigger, 1 to 8',bi:()=>false,val:r=>r.pad},
    {id:'press',name:'Pressure',grp:'MPE',hue:285,hint:'MPE: channel pressure',bi:()=>false,val:r=>r.press},
    {id:'timb',name:'CC 74',grp:'MPE',hue:270,hint:'MPE: timbre, 0 in the middle',bi:()=>true,val:r=>r.timb},
    {id:'bend',name:'Bend',grp:'MPE',hue:90,hint:'MPE: pitch bend, ±1 = 12 semitones',bi:()=>true,val:r=>r.bend}];
  // when: run = all the time, kick = value at the kick, cloud = value at a kick that starts a new cloud of particles. all: one value for all notes. jump: no smoothing at a kick
  const dst=(p,when='run',o)=>({id:p[0],name:p[1],p,when,all:0,jump:1,...o}),WHEN={temp:'cloud',num:'cloud',gap:'cloud',echo:'kick',etime:'kick',ek:'kick'};
  const DST=[...P.map(p=>dst(p,WHEN[p[0]],{ctl:1,...(p[0]==='vol'?{all:1,jump:0}:{})})),
    dst(['force','Impulse strength','',.1,10,hz,1,3.16,id],'kick'),
    dst(['pitch','Pitch','',-24,24,v=>sg(v)+Math.abs(v).toFixed(1)+' st',0,0,id]),
    dst(['level','Note level','',0,2,pc,0,1,id]),
    dst(['bright','Brightness','',-1,1,v=>sg(v)+Math.abs(Math.round(v*100))+' %',0,0,v=>v>0?-.02*v:-.25*v]), // damping for each partial
    dst(['width','Stereo width','',0,.5,v=>Math.round(v*200)+' %',0,.15,id],'run',{jump:0}),
    ...[0,1,2].map(i=>dst([`lfo${i+1}.rate`,`LFO ${i+1} rate`,'',.02,40,hz,1,1,id],'run',{lfo:i,tab:'lfo'})),
    // effects: after the sum of all notes, so one value for all. The tab Effects shows them
    ...FX.flatMap(e=>e.c.filter(p=>/^(fCut|fRes|dDrive|mRate|mDepth|eTime|rDecay|.Fb|.Mix)$/.test(p[0])).map(p=>({...dst(p,'run',{all:1,jump:0,fx:1,tab:'fx'}),name:e.name+' '+p[1].toLowerCase()})))];
  const CON=['','Depth','',-1,1,v=>sg(v)+Math.abs(Math.round(v*100))+' %',0,0,id]; // the depth of a connection is a target also: 'c' + its number
  // fields of an LFO and of an envelope, in the form of a control
  const LF=[['rate','Rate','',.02,40,hz,1,1],['phase','Start phase','',0,1,v=>Math.round(v*360)+'°',0,0],['fade','Fade in','',.001,10,sec,1,.001]];
  const EF=[['delay','Delay','',.001,5,sec,1,.001],['a','Attack','',.001,10,sec,1,.01],['h','Hold','',.001,5,sec,1,.001],['d','Decay','',.001,10,sec,1,.4],['s','Sustain','',0,1,pc,0,.5],['r','Release','',.001,10,sec,1,.5],['curve','Curve','',-1,1,v=>sg(v)+Math.abs(Math.round(v*100))+' %',0,.5]];
  const SHAPES={sine:'Sine',tri:'Triangle',up:'Saw up',down:'Saw down',square:'Square',hold:'Sample & hold',smooth:'Smooth random'},MODES={free:'Free',retrig:'Retrigger',one:'One shot'};
  const DIV={};for(const d of['4/1','2/1','1/1','1/2','1/4','1/8','1/16','1/32']){const[a,b]=d.split('/').map(Number);DIV[d+'.']=6*a/b;DIV[d]=4*a/b;DIV[d+'T']=8*a/b/3} // length in beats
  return{SRC,DST,CON,LF,EF,SHAPES,MODES,DIV,MAX:32,RAS:16,u0,v0,cap}} // RAS: steps of the kick strength, as for the pads

export function makeMods(sr){const{SRC,DST,DIV,MAX,u0,v0,cap}=REG(),NS=SRC.length,ND=DST.length,TAU=Math.PI*2,T={};DST.forEach((d,i)=>T[d.id]=i);const S0=Object.fromEntries(SRC.map((s,i)=>[s.id,i])),RT=[T['lfo1.rate'],T['lfo2.rate'],T['lfo3.rate']];
  const use=new Uint8Array(ND+MAX),need=new Uint8Array(NS),bi=new Uint8Array(NS),bu=new Float64Array(ND);
  const cs=new Uint8Array(MAX),cd=new Uint8Array(MAX),cv=new Int8Array(MAX),ck=new Uint8Array(MAX),lag=new Uint8Array(MAX),ca=new Float64Array(MAX),ce=new Float64Array(MAX); // connections in the order of calculation
  let n=0,L=[],E=[];const rt=new Float64Array(3),bt=new Float64Array(3);
  // reproducible chance: the same numbers give the same value −1..1
  const rnd=(a,b)=>{let x=Math.imul(a|0,374761393)+Math.imul(b|0,668265263)+1274126177|0;x=Math.imul(x^x>>>13,1274126177);x^=x>>>16;return(x>>>0)/2147483648-1};
  // values of one note. s: sources, d: sums of the connections, y: the same after smoothing, o: depth sums of the last block, k: sums at the kick, ph: phases since the kick, st/rl: envelope level at the kick and at the release
  const note=()=>({idle:1,age:0,gate:0,rel:-1,rn:0,vel:0,key:0,rnd:0,pad:0,press:0,timb:0,bend:0,g:M.g,ph:new Float64Array(3),st:new Float64Array(2),rl:new Float64Array(2),s:new Float64Array(NS),d:new Float64Array(ND+MAX),y:new Float64Array(ND),o:new Float64Array(MAX),k:new Float64Array(ND)});
  const copy=(a,b)=>{b.idle=a.idle;b.age=a.age;b.gate=a.gate;b.rel=a.rel;b.rn=a.rn;b.vel=a.vel;b.key=a.key;b.rnd=a.rnd;b.pad=a.pad;b.press=a.press;b.timb=a.timb;b.bend=a.bend;b.ph.set(a.ph);b.st.set(a.st);b.rl.set(a.rl);b.d.set(a.d);b.y.set(a.y);b.o.set(a.o)};
  function lfo(r,i){const c=L[i],one=c.mode==='one',fr=c.mode==='free',q=(fr?r.g[i]:one?Math.min(r.ph[i],1-1e-9):r.ph[i])+c.phase,k=Math.floor(q),p=q-k,b=fr?i:i+4*r.rn+4;let x;
    switch(c.shape){case'tri':x=p<.25?4*p:p<.75?2-4*p:4*p-4;break;case'up':x=2*p-1;break;case'down':x=1-2*p;break;case'square':x=p<.5?1:-1;break;case'hold':x=rnd(k,b);break;case'smooth':{const a=rnd(k,b);x=a+(rnd(k+1,b)-a)*(.5-.5*Math.cos(Math.PI*p));break}default:x=Math.sin(TAU*p)}
    if(!c.bi)x=(x+1)/2;return c.fade>.0011?x*Math.min(1,r.age/c.fade):x}
  // envelope. A kick with a key (pad, MIDI) stays on the sustain level until the release; a step has no key and releases after the decay
  const bow=(x,e)=>x>=1?1:1-(1-x)**e;
  function env(r,i){const c=E[i];if(r.idle||!c)return 0;const e=c.e;if(r.rel>=0)return r.rl[i]*(1-bow((r.age-r.rel)/c.r,e));let t=r.age-c.delay;if(c.delay>.0011&&t<0)return r.st[i];if(c.delay<=.0011)t=r.age;
    if(t<c.a)return r.st[i]+(1-r.st[i])*bow(t/c.a,e);t-=c.a;if(t<c.h)return 1;t-=c.h;if(t<c.d)return 1-(1-c.s)*bow(t/c.d,e);t-=c.d;return r.gate?c.s:c.s*(1-bow(t/c.r,e))}
  const cl=u=>u<0?0:u>1?1:u;
  const M={on:0,bu,fm:0,cloud:0,fx:0,T,ND,use,g:new Float64Array(3),mac:[0,0,0,0],cur:null,lfo,env,rnd,note,copy,
    // mod: data of the preset, ui: positions of the controls, bpm
    set(mod,ui,bpm){L=mod.lfo;E=mod.env.map(c=>({...c,e:4**c.curve}));M.mac=mod.mac.map(m=>m.v);SRC.forEach((s,i)=>bi[i]=s.bi(mod)?1:0);
      L.forEach((c,i)=>{bt[i]=c.sync?DIV[c.div]||1:0;rt[i]=c.sync?bpm/60/bt[i]:c.rate});
      DST.forEach((d,i)=>bu[i]=Math.max(0,Math.min(1,u0(d.p,d.lfo!=null?rt[d.lfo]:ui[d.id]??d.p[7]))));
      const con=mod.con.slice(0,MAX),slot=new Map(con.map((c,k)=>['c'+c.id,k])),at=c=>T[c.dst]??(slot.has(c.dst)?ND+slot.get(c.dst):-1),ok=c=>c.on&&c.src in S0&&at(c)>=0,mark=[],ord=[];
      // first the connections that change the depth of others. In a loop, one of them uses the sum of the last block
      const go=k=>{mark[k]=1;for(let j=0;j<con.length;j++)if(ok(con[j])&&con[j].dst==='c'+con[k].id){if(!mark[j])go(j);if(mark[j]===1)mark[k+MAX]=1}mark[k]=2;ord.push(k)};con.forEach((c,k)=>ok(c)&&!mark[k]&&go(k));
      use.fill(0);need.fill(0);n=0;for(const k of ord){const c=con[k];cs[n]=S0[c.src];cd[n]=at(c);cv[n]=c.via in S0?S0[c.via]:-1;ck[n]=k;ca[n]=c.amt;ce[n]=c.curve?4**c.curve:1;lag[n]=mark[k+MAX]?1:0;use[cd[n]]=1;need[cs[n]]=1;if(cv[n]>=0)need[cv[n]]=1;n++}
      M.on=n?1:0;M.fm=RT.some(i=>use[i])?1:0;M.cloud=use[T.temp]||use[T.num]||use[T.gap];M.fx=DST.some((d,i)=>d.fx&&use[i])?1:0},
    // synchronous free LFOs keep the position in the bar
    align(beats){for(let i=0;i<3;i++)if(bt[i]&&L[i].mode==='free'&&!use[RT[i]])M.g[i]=beats/bt[i]},
    calc(r){const s=r.s,d=r.d,o=r.o;for(let i=0;i<NS;i++)if(need[i])s[i]=SRC[i].val(r,M);for(let k=0;k<MAX;k++)o[k]=d[ND+k];d.fill(0);
      for(let j=0;j<n;j++){let x=s[cs[j]],a=ca[j];const e=ce[j],k=ck[j],v=cv[j];if(e!==1)x=x<0?-((-x)**e):x**e;if(use[ND+k])a=cap(a+2*(lag[j]?o[k]:d[ND+k]));if(v>=0)a*=bi[v]?(s[v]+1)/2:s[v];d[cd[j]]+=x*a}},
    // smoothing with 4 ms
    ease(r,dt){const c=1-Math.exp(-dt/.004),y=r.y,d=r.d;for(let i=0;i<ND;i++)if(use[i])y[i]+=(d[i]-y[i])*c},
    rate(r,i){return use[RT[i]]&&r?M.val(r,RT[i]):rt[i]},
    step(r,dt){r.age+=dt;for(let i=0;i<3;i++)r.ph[i]+=M.rate(r,i)*dt},
    tick(g,r,dt){for(let i=0;i<3;i++)g[i]+=M.rate(r,i)*dt},
    // position 0..1 and value of a target for one note
    u(r,i){return cl(bu[i]+r.y[i])},
    val(r,i){const p=DST[i].p;return p[8](v0(p,M.u(r,i)))},
    // properties of a note: a strength in Hz, v velocity, f pitch, k pad
    prop(r,p){r.rn=p.rn;r.vel=p.v??Math.max(0,Math.min(1,Math.log(p.a/.1)/Math.log(100)));r.key=cap((69+12*Math.log2(p.f/440)-60)/48);r.rnd=rnd(p.rn,77);r.pad=(p.k-1)/7;M.mpe(r,p.x,0)},
    mpe(r,x,i){r.press=x&&x[i+2]>0?x[i+2]:0;r.timb=x?cap(2*x[i+3]-1):0;r.bend=x?cap(x[i+1]/12):0},
    start(r,gate){for(let i=0;i<2;i++)r.st[i]=env(r,i);r.idle=0;r.age=0;r.rel=-1;r.gate=gate;r.ph.fill(0);if(n){M.calc(r);for(let i=0;i<ND;i++)if(DST[i].jump)r.y[i]=r.d[i]}},
    release(r){if(r.rel<0&&!r.idle){for(let i=0;i<2;i++)r.rl[i]=env(r,i);r.rel=r.age}},
    reset(r){r.k.fill(0);r.idle=1;r.age=0;r.rel=-1;r.gate=0;r.ph.fill(0);r.y.fill(0);r.d.fill(0)},
    // for the picture: positions of the used targets, sources, cycles of the LFOs, time of the envelopes, number of the note
    show(r){return{u:n?Array.from(use.subarray(0,ND),(v,i)=>!v?null:DST[i].when==='run'?M.u(r,i):cl(bu[i]+r.k[i])):null,s:SRC.map(s=>s.val(r,M)),ph:L.map((c,i)=>(c.mode==='free'?r.g[i]:c.mode==='one'?Math.min(r.ph[i],1-1e-9):r.ph[i])+c.phase),rn:r.rn,age:r.idle?-1:r.age,rel:r.rel,gate:r.gate}}};
  const Q=PARAMS();M.GAP=Q.P.find(p=>p[0]==='gap')[8](Q.GAP);M.NUM=Q.NUM;return M}

// data
const R0=REG();export const{SRC,DST,CON,LF,EF,SHAPES,MODES,DIV,MAX}=R0;
export const srcOf=i=>SRC.find(s=>s.id===i);
export const emptyMod=()=>({lfo:[0,1,2].map(()=>({shape:'sine',rate:1,sync:0,div:'1/4',phase:0,fade:.001,mode:'free',bi:1})),env:[0,1].map(()=>Object.fromEntries(EF.map(f=>[f[0],f[7]]))),mac:[1,2,3,4].map(i=>({name:'Macro '+i,v:0})),con:[]});
// target of a connection: entry of the registry, or the depth of another connection
export const dstOf=(mod,i)=>{const d=DST.find(d=>d.id===i);if(d)return d;const k=mod.con.findIndex(c=>'c'+c.id===i);return k<0?null:{id:i,name:'Depth of '+(k+1),p:CON,when:'run',all:0,con:mod.con[k]}};
const isN=v=>typeof v==='number'&&Number.isFinite(v),num=(v,a,b,d)=>isN(v)?Math.max(a,Math.min(b,v)):d,pick=(v,o,d)=>typeof v==='string'&&Object.hasOwn(o,v)?v:d,word=(v,d)=>typeof v==='string'?v.replace(/\s+/g,' ').trim().slice(0,16)||d:d;
// only known fields with permitted values; unknown sources and targets go away, also a depth target without its connection
export function cleanMod(o){const e=emptyMod();if(!o||typeof o!=='object')return e;const l=k=>Array.isArray(o[k])?o[k].map(x=>x&&typeof x==='object'?x:{}):[];
  const f=(F,x)=>Object.fromEntries(F.map(p=>[p[0],num(x[p[0]],p[3],p[4],p[7])]));const lf=l('lfo'),en=l('env'),ma=l('mac');
  e.lfo=e.lfo.map((d,i)=>{const x=lf[i]||{};return{shape:pick(x.shape,SHAPES,d.shape),...f(LF,x),sync:x.sync?1:0,div:pick(x.div,DIV,d.div),mode:pick(x.mode,MODES,d.mode),bi:x.bi===undefined||x.bi?1:0}});
  e.env=e.env.map((d,i)=>f(EF,en[i]||{}));e.mac=e.mac.map((d,i)=>({name:word(ma[i]?.name,d.name),v:num(ma[i]?.v,0,1,0)}));
  const ids=new Set(),S=new Set(SRC.map(s=>s.id)),D=new Set(DST.map(d=>d.id));let c=l('con').filter(x=>Number.isInteger(x.id)&&x.id>0&&x.id<1e6&&!ids.has(x.id)&&ids.add(x.id)&&S.has(x.src)&&typeof x.dst==='string').slice(0,MAX);
  for(let n=-1;n!==c.length;){n=c.length;const have=new Set(c.map(x=>'c'+x.id));c=c.filter(x=>D.has(x.dst)||have.has(x.dst))}
  e.con=c.map(x=>({id:x.id,src:x.src,dst:x.dst,amt:num(x.amt,-1,1,0),curve:num(x.curve,-1,1,0),via:S.has(x.via)?x.via:'',on:x.on===undefined||x.on?1:0}));return e}
// connections in a feedback loop. They are permitted: the loop uses the value of the last block, and each value has its limits
export function loops(mod){const con=mod.con.filter(c=>c.on),next=c=>con.filter(q=>c.dst==='c'+q.id||(/\.rate$/.test(c.dst)&&(q.src===c.dst.slice(0,4)||q.via===c.dst.slice(0,4)))),bad=new Set();
  for(const c of con){const seen=new Set(),todo=next(c);while(todo.length){const q=todo.pop();if(q===c){bad.add(c.id);break}if(!seen.has(q)){seen.add(q);todo.push(...next(q))}}}return bad}
// change the matrix. link: the connection from src to dst, new if there is none (null: the matrix is full)
export function link(mod,src,dst,amt=.25){let c=mod.con.find(c=>c.src===src&&c.dst===dst);if(c)return c;if(mod.con.length>=MAX)return null;c={id:1+Math.max(0,...mod.con.map(c=>c.id)),src,dst,amt,curve:0,via:'',on:1};mod.con=[...mod.con,c];return c}
// remove a connection and the connections to its depth
export function unlink(mod,id){mod.con=mod.con.filter(c=>c.id!==id);for(const c of mod.con.filter(c=>c.dst==='c'+id))unlink(mod,c.id)}
