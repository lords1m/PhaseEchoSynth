/* Phasenraum-Echo-Synthese. Drei Teile, alle ohne DOM:
   CFG         gemeinsames Raster
   makeKernel  rechnet nach jedem Stoß den neuen Zustand F_h(η) (läuft im Worker)
   makePlayer  liest den Zustand entlang η = h·s und summiert die Harmonischen (läuft im AudioWorklet)
   Zustand: F_h(η) = <exp(−i(hθ + ηp))>. Freier Flug schiebt η um h·s, ein Stoß dreht nur Phasen.
   Gruppen: Der Anfangszustand ist eine Summe gleicher Wolken bei den Geschwindigkeiten ±u_j, also F_0(η) · Mittel(cos u_j η).
   Teiltöne: Harmonische h dreht beim Lesen mit f·r_h statt f·h (r_h = h ist harmonisch).
   Modulation (mod.js): Ohne Verbindung rechnet der Player wie ohne Modulation. Mit Verbindung liest er seine Regler je Klang aus M.
   Auf leerem Ring ist die Tabelle ein Produkt K_h(η)·g(η); g hängt nur von Streuung und Gruppen ab. Sind diese moduliert, liefert der Kernel K (raw)
   und der Player multipliziert g beim Lesen: Jeder Klang hat eigene Werte, und trotzdem genügt eine Tabelle.
   Doppelstoß: Mit echo > 0 folgt jedem Stoß (Zahl k, Stärke A) nach etime Sekunden ein zweiter mit der Zahl n·k (n = ek), der den Zustand behält.
   Die Ordnung des ersten Stoßes kehrt dann bei s = T/(n−1) zurück, T = Drift zwischen den Stößen. Genau dort ist der Ton 0, die Spitzen liegen kurz davor und danach.
   Effekte (fx.js): Ist mindestens einer an, geht die Summe nach der automatischen Anhebung durch fx, danach folgen Output level und Limiter.
   Sind alle aus, rechnet master wie bisher in einem Schritt. Die Zustände slow, env und lvl sind dieselben, darum knackt der Wechsel nicht.
   Die Stärke ist auf T bezogen: echo = 1 gibt die größte Amplitude J1(A2·T/(n·k)) der ersten Ordnung, für jedes T und n gleich. */
import {makeMods} from './mod.js';
function CFG(){return{N:256,B:85,J:2000,D:.002,H:80,CH:128,VH:80}} // Ortspunkte, Band, η-Zeilen, Raster [s], hörbare Harmonische, Zeilen je Paket, Harmonische fürs Bild

function makeKernel(send){ // send(ziel, nachricht, transfer)
  const{N,B,J,D,H,CH,VH}=CFG(),W=2*B+1,TAU=2*Math.PI,rings=new Map(),pool=[];
  const co=new Float64Array(N/2),si=new Float64Array(N/2);for(let i=0;i<N/2;i++){co[i]=Math.cos(TAU*i/N);si[i]=Math.sin(TAU*i/N)}
  const rev=new Uint16Array(N);for(let i=0,b=Math.log2(N);i<N;i++){let r=0;for(let k=0;k<b;k++)r|=(i>>k&1)<<(b-1-k);rev[i]=r}
  const x=new Float64Array(N),y=new Float64Array(N),zr=new Float64Array(N),zi=new Float64Array(N),wr=new Float64Array(N),wi=new Float64Array(N);
  const win=new Float64Array(J+1);for(let j=0,m=J/10;j<=J;j++)win[j]=j<J-m?1:.5+.5*Math.cos(Math.PI*(j-J+m)/m);
  function dif(){ // h → θ, Ausgabe in Bitumkehr
    for(let L=N;L>1;L>>=1){const q=L>>1,t=N/L;for(let k=0;k<q;k++){const c=co[k*t],s=si[k*t];for(let i=k;i<N;i+=L){const u=i+q,ar=x[i]-x[u],ai=y[i]-y[u];x[i]+=x[u];y[i]+=y[u];x[u]=ar*c-ai*s;y[u]=ar*s+ai*c}}}}
  function dit(){ // θ (Bitumkehr) → h
    for(let L=2;L<=N;L<<=1){const q=L>>1,t=N/L;for(let k=0;k<q;k++){const c=co[k*t],s=-si[k*t];for(let i=k;i<N;i+=L){const u=i+q,ar=x[u]*c-y[u]*s,ai=x[u]*s+y[u]*c;x[u]=x[i]-ar;y[u]=y[i]-ai;x[i]+=ar;y[i]+=ai}}}}
  /* job: {ring,id,q Driftschritte,A [rad/s],k,keep,sig,gam,dif,w Abnehmer,raw Tabelle ohne g(η),wave Stoßform,u Gruppen [rad/s], symmetrisch um 0} */
  function kick(m){
    let R=rings.get(m.ring);if(!R)rings.set(m.ring,R={a:new Float32Array((J+1)*W*2),b:new Float32Array((J+1)*W*2),used:0});
    const G=R.a,Fn=R.b,keep=R.used?m.keep:0,q=m.q,T=Math.abs(q)*D,DV=m.dif||0;
    for(let i=0;i<N;i++){const g=-D*m.A/m.k*(m.wave?m.wave[m.k*rev[i]%N]:Math.sin(m.k*TAU*rev[i]/N));wr[i]=Math.cos(g);wi[i]=Math.sin(g);zr[i]=1;zi[i]=0}
    const pick=new Float64Array(H+1);for(let h=0;h<=H;h++)pick[h]=Math.exp(-.5*(h*m.w)**2);
    const eh=new Float64Array(W);for(let h=-B;h<=B;h++)eh[h+B]=DV?Math.exp(-DV*h*h*T**3/3):1;
    const view=new Float32Array((J+1)*4*VH);let buf,row=0,start=0;
    for(let j=0;j<=J;j++){
      const eta=j*D;x.fill(0);y.fill(0);
      if(keep>0){const ej=DV?Math.exp(-DV*T*eta*eta):1;
        for(let h=-B;h<=B;h++){let i=j+h*q,s=1,c=h;if(i<0){i=-i;s=-1;c=-h}if(i>J)continue;
          const o=(i*W+c+B)*2,g=keep*win[i]*(DV?ej*eh[h+B]*Math.exp(-DV*eta*h*q*D*T):1),d=h&(N-1);x[d]=G[o]*g;y[d]=s*G[o+1]*g}}
      let g0=1;if(m.u){g0=0;for(const u of m.u)g0+=Math.cos(u*eta);g0/=m.u.length}const e=g0*Math.exp(-.5*(m.sig*eta)**2-m.gam*eta);x[0]+=m.raw?1:(1-keep)*e;
      dif();
      for(let i=0;i<N;i++){const c=zr[i],s=zi[i],a=x[i],b=y[i];x[i]=(a*c-b*s)/N;y[i]=(a*s+b*c)/N;zr[i]=c*wr[i]-s*wi[i];zi[i]=c*wi[i]+s*wr[i]}
      dit();
      let o=j*W*2;for(let h=-B;h<=B;h++){const d=h&(N-1);Fn[o++]=m.raw?x[d]*e:x[d];Fn[o++]=m.raw?y[d]*e:y[d]}
      if(row===0){buf=pool.pop()||new Float32Array(CH*4*H);start=j}
      const t=win[j];o=row*4*H;for(let h=1;h<=H;h++){const p=pick[h]*t,d=N-h;buf[o++]=x[h]*p;buf[o++]=y[h]*p;buf[o++]=x[d]*p;buf[o++]=y[d]*p}
      o=j*4*VH;for(let h=1;h<=VH;h++){const p=pick[h]*t,d=N-h;view[o++]=x[h]*p;view[o++]=y[h]*p;view[o++]=x[d]*p;view[o++]=y[d]*p}
      if(++row===CH||j===J){if(m.mute)pool.push(buf);else send('player',{ring:m.ring,id:m.id,c:start/CH,rows:j+1,buf},[buf.buffer]);row=0}
    }
    R.a=Fn;R.b=G;R.pu=R.used;R.used=1;if(!m.mute)send('view',{ring:m.ring,id:m.id,view},[view.buffer])}
  return{msg(m){if(m.free)pool.length<48&&pool.push(m.free);else if(m.undo!=null){const R=rings.get(m.undo);if(R){const t=R.a;R.a=R.b;R.b=t;R.used=R.pu}}else if(m.clear!=null){const R=rings.get(m.clear);if(R)R.used=0}else kick(m)},rings,W}}

function makePlayer(sr,job,ev,fx){ // job(nachricht, transfer) → Kernel, ev(nachricht) → Oberfläche, fx: effects (fx.js) or nothing
  /* Reproduzierbarkeit: Ein Stoß auf leerem Ring beginnt immer bei Drehwinkel 0 und mit vollständiger Tabelle.
     Zeiten liegen auf dem 16-Sample-Raster, der Sequencer bestellt LOOK Sekunden im Voraus. */
  const{D,J,H,CH}=CFG(),TAU=2*Math.PI,SUB=16,MEM=J*D,grid=x=>Math.round(x/SUB)*SUB,FAST=grid(sr*.01),SLOW=grid(sr*.03),LOOK=grid(sr*.15),NEED=1000,CMAX=14;
  const P={temp:.5,lor:0,keep:.8,forget:0,flow:1,halt:.9,breath:.4,pick:.02,width:.15,vol:.8,lift:.5,rep:1,form:null,mask:null,num:1,gap:0,part:null,body:null,echo:0,etime:.5,ek:2}; // num groups with the distance gap [rad/s]; part {id,r[H+1]}: frequency ratios of the partials, null = harmonic; body[H+1]: ln(ratio / h) at 100 % shift, for the modulation; form {id,t[256],hold}: kick shape, null = sine; mask {id,g}: pickup shape, null = point
  const groups=()=>P.num>1&&P.gap?Array.from({length:P.num},(_,j)=>(j-(P.num-1)/2)*P.gap):null,HR=Float64Array.from({length:H+1},(_,h)=>h);
  const early=r=>(P.form?P.form.hold:1.2)/Math.max(3,r.A);
  const brk=r=>r.ep?Infinity:r.eh||early(r),J1=1.8412; // brk: position where a held note stops. ep: an echo kick follows, eh: position of the echo; J1: maximum of the Bessel function J1
  const rings=new Map(),cache=new Map();let now=0,n0=0,ids=0,seq=null,song=null,env=0,lvl=0,slow=0,log=[],later=[],count=0,calm=0;
  const M=makeMods(sr),{T,use}=M,STR=128,W=M.note(),K={A:0,sig:0,u:null,dif:0,q:0,path:0};W.g=new Float64Array(3);let gv=new Float64Array(16),gl=.8; // W, K: note and values for the look ahead; gv: output level of each block
  const FN=fx?fx.names.length:0,FT=fx?fx.names.map(n=>T[n]??-1):[],FB=256,FV=new Float64Array(FB*FN),ET=fx?fx.names.indexOf('eTime'):0; // FV: values of the effects for each block
  const idle=M.note(),mv=(r,i,v)=>use[i]?M.val(r.m,i):v; // value of a control for this note
  const beats=()=>seq?seq.n/4-(seq.at-now)/(seq.len*4*sr):song?song.bt+(now-song.t0)/sr*song.sp:null,align=()=>{const b=beats();if(b!==null)M.align(b)};
  const ring=n=>{let r=rings.get(n);if(!r)rings.set(n,r={n,f:110,s:0,al:1,hs:0,held:0,A:1,sum:0,tab:null,next:null,pend:[],xf:0,on:0,cr:new Float64Array(H+1),ci:new Float64Array(H+1),dr:new Float64Array(H+1),di:new Float64Array(H+1),lfo:0,fresh:1,U:0,zr:new Float64Array(H+1).fill(1),zi:new Float64Array(H+1),wr:new Float64Array(H+1),wi:new Float64Array(H+1),br:new Float64Array(H+1),bi:new Float64Array(H+1),x:null,xi:0,x0:0,xs:1,pb:1,gain:1,tilt:0,tf:0,tp:-1,R:HR,m:M.note(),Rm:null,sh:-1,e0:null,e1:null,path:null,sg:0,ep:0,eh:0,sk:null});return r};
  // rotation of each partial: angle per sample (w) and per block (b)
  const turn=r=>{r.tf=r.f*r.pb;r.tp=P.part?P.part.id:0;r.R=P.part?P.part.r:HR;for(let h=1;h<=H;h++){const a=TAU*r.tf*r.R[h]/sr;r.wr[h]=Math.cos(a);r.wi[h]=-Math.sin(a);r.br[h]=Math.cos(a*SUB);r.bi[h]=-Math.sin(a*SUB)}};
  // the same with modulated pitch f and partial shift a (-1: not modulated). Harmonic partials need one rotation only
  function spin(r,f,a){r.tf=f;r.sh=a;r.tp=-1;if(a>=0){const B=P.body,q=r.Rm||=new Float64Array(H+1);for(let h=1;h<=H;h++)q[h]=h*Math.exp(a*B[h]);r.R=q}else r.R=P.part?P.part.r:HR;
    const w=TAU*f/sr;if(r.R===HR){const c=Math.cos(w),s=-Math.sin(w),C=Math.cos(w*SUB),S=-Math.sin(w*SUB);let a=1,b=0,p=1,q=0;for(let h=1;h<=H;h++){const x=a*c-b*s;b=a*s+b*c;a=x;const y=p*C-q*S;q=p*S+q*C;p=y;r.wr[h]=a;r.wi[h]=b;r.br[h]=p;r.bi[h]=q}}
    else for(let h=1;h<=H;h++){const a=w*r.R[h];r.wr[h]=Math.cos(a);r.wi[h]=-Math.sin(a);r.br[h]=Math.cos(a*SUB);r.bi[h]=-Math.sin(a*SUB)}}
  // note expression (MPE): x = [time in beats, bend in semitones, pressure 0..1 or -1, timbre 0..1, ...], xs = samples per beat
  function express(r){const x=r.x,t=(now-r.x0)/r.xs;while(r.xi+4<x.length&&x[r.xi+4]<=t)r.xi+=4;const i=r.xi,b=x[i+1],g=x[i+2]<0?1:.45+1.1*x[i+2],k=(.5-x[i+3])*.09;
    const pb=2**(b/12);if(Math.abs(pb-r.pb)>2e-4||(!b&&r.pb!==1))r.pb=pb;r.gain+=(g-r.gain)*.25;r.tilt+=(Math.max(-.01,k)-r.tilt)*.25;M.mpe(r.m,x,i)}
  const wipes=(r,p)=>r.fresh||p.fresh||!r.tab||Math.abs(r.s)>=MEM,ck=(A,k)=>[A,k,P.temp,P.lor,P.forget,P.form?P.form.id:0,P.num>1&&P.gap?P.num+"x"+P.gap:0].join();
  const key=(A,k)=>M.cloud?[A,k,'raw',P.form?P.form.id:0].join():ck(A,k);
  // values of the controls at the time of a kick, up to LOOK ahead. The envelopes and LFOs have the value directly before the kick, the note properties are those of the new note.
  // When the drift rate or the hold strength is modulated, the position goes on the path that is calculated here.
  function look(r,p,at){const len=Math.max(SUB,at-now),path=r.on&&(use[T.flow]||use[T.halt])&&len<=LOOK+STR,st=path||M.fm?STR:len;M.copy(r.m,W);W.g.set(M.g);let s=r.s,al=r.al,i=0;if(path&&!r.path)r.path=new Float32Array(Math.ceil(LOOK/STR)+4);if(path)r.path[0]=s;
    for(let t=0;t<len;t+=st){const dt=Math.min(st,len-t)/sr;M.calc(W);M.ease(W,dt);
      if(path){const f=use[T.flow]?M.val(W,T.flow):P.flow,h=r.held&&f>0&&s>brk(r)?use[T.halt]?M.val(W,T.halt):P.halt:0;al+=(f*(1-h)-al)*Math.min(1,dt/.02);s=Math.max(-MEM,Math.min(MEM,s+al*dt));r.path[++i]=s}
      M.tick(W.g,M.cur===r.m?W:M.cur,dt);M.step(W,dt)}
    M.calc(W);W.y.set(W.d.subarray(0,M.ND));K.dif=use[T.forget]?M.val(W,T.forget):P.forget;K.path=path;K.q=Math.round(s/D);
    if(path){const e=K.q*D-s;for(let j=1;j<=i;j++)r.path[j]+=e*Math.min(1,j*STR/len)}
    M.prop(W,p.m);M.calc(W);W.y.set(W.d.subarray(0,M.ND));K.A=p.A;if(use[T.force]){const n=Math.round(W.d[T.force]*16);if(n){const u=Math.log(p.A/TAU/.1)/Math.log(100);K.A=TAU*.1*100**Math.max(0,Math.min(1,u+n/16))}}
    K.sig=(use[T.temp]?M.val(W,T.temp):P.temp)*TAU;K.u=groups();
    if(use[T.num]||use[T.gap]){let n=use[T.num]?Math.round(M.val(W,T.num)):P.num,g=use[T.gap]?M.val(W,T.gap):P.gap;const lo=.05**2*TAU;if(use[T.num]){if(g<lo)g=M.GAP}else if(n<2&&g>=lo)n=M.NUM;K.u=n>1&&g>=lo?Array.from({length:n},(_,j)=>(j-(n-1)/2)*g):null}
    K.ex=use[T.echo]?M.val(W,T.echo):P.echo;K.et=use[T.etime]?M.val(W,T.etime):P.etime;K.en=use[T.ek]?M.val(W,T.ek):P.ek;return K}
  // g(η) of a cloud for all rows, with recurrences
  function cloud(e,sig,gam,u){e.fill(0);const n=u?u.length:1;for(let k=0;k<n;k++){const c=u?2*Math.cos(u[k]*D):2;let a=1,b=c/2;for(let j=0;j<=J+1;j++){e[j]+=a;const x=c*b-a;a=b;b=x}}
    const s=(sig*D)**2,z=Math.exp(-s);let g=1/n,q=Math.exp(-.5*s-gam*D);for(let j=0;j<=J+1;j++){e[j]*=g;g*=q;q*=z;if(g<1e-20)g=0}return e}
  function hit(m,at,sq,again){const r=ring(m.ring);if(m.f&&!sq)r.f=m.f;const p={A:m.a*TAU,k:m.k||1,fresh:m.fresh,f:m.f,hold:m.hold?1:0,sq,skip:m.skip,x:m.x,xs:m.xs};const rn=m.rn??count++;p.m={a:m.a,v:m.v,k:p.k,f:m.f||r.f,x:m.x,rn};
    if(at==null){at=now+(cache.has(key(use[T.force]?look(r,p,now+FAST).A:p.A,p.k))&&(p.fresh||wipes(r,p))?FAST:SLOW);
      if(r.next&&r.next.sq&&r.next.at>at){const X=r.next;job({undo:r.n});r.next=null;drop(X.T);r.sum=X.sum0;r.fresh=X.fr0;r.pend.unshift(X.p)}} // Live-Stoß kommt vor einem vorbestellten Schritt
    p.at=grid(at);p.song=m.song;r.pend.push(p);r.pend.sort((a,b)=>a.at-b.at);
    if(!sq){if(!log.length||p.at-log[log.length-1].at>4*sr)log=[];if(log.length<200)log.push(p.lg={at:p.at,m:{...m,rn}})}}
  function msg(m){
    if(m.set){const mod=m.set.mod;if('forget'in m.set&&m.set.forget!==P.forget)for(const r of rings.values())r.fresh=1;Object.assign(P,m.set);if(mod){M.set(mod,m.set.ui||{},m.set.bpm||60);align()}}
    if(m.set&&m.set.fx&&fx)fx.set(m.set.fx);
    if(m.hit)hit(m.hit);
    if(m.off!=null){release(m.off);if(log.length)log.push({at:now,off:m.off})}
    if(m.tune)ring(m.tune.ring).f=m.tune.f;
    if(m.stale)for(const r of rings.values())r.fresh=1;
    if(m.again&&log.some(e=>e.m)){const t0=log[0].at,b=now+LOOK+SLOW,seen=new Set();for(const r of rings.values()){r.pend=[];r.held=0}for(const e of log){if(e.m){hit({...e.m,fresh:e.m.fresh||!seen.has(e.m.ring)},b+e.at-t0,2);seen.add(e.m.ring)}else later.push({at:grid(b+e.at-t0),off:e.off})}}
    if(m.seq!==undefined){const o=seq;seq=m.seq;if(seq){seq.i=o?o.i:0;seq.at=o?Math.max(o.at,now+SLOW):now+LOOK+SLOW;seq.n=o?o.n:0;if(!o)count=0;align()}}
    if(m.song!==undefined){ // melody: {id,sp beats per second,len beats,ev:[{t,d,ring,f,a}]}
      const o=song;song=m.song;if(song){const same=o&&o.id===song.id;song.i=same?o.i:0;song.t0=same?now-(now-o.t0)*o.sp/song.sp:now+LOOK+SLOW;song.bt=same?o.bt:0;if(!same)count=0;align()}
      else{later=later.filter(x=>x.rel==null);for(const r of rings.values()){r.pend=r.pend.filter(p=>!p.song);r.held=0;if(r.next&&r.next.p.song)r.next.hold=0}}}
    if(m.panic){for(const r of rings.values()){r.pend=[];const t=[r.tab,r.next];r.next=r.tab=null;t.forEach(x=>x&&drop(x.T));r.held=r.ep=r.eh=0;r.sk=null;r.on=0;r.s=0;r.zr.fill(1);r.zi.fill(0);r.fresh=1;r.cr.fill(0);r.ci.fill(0);M.reset(r.m)}later=[];M.cur=null;count=0;env=slow=0;fx&&fx.clear();ev({panic:1})}
    if(m.buf){let t=null;for(const r of rings.values())for(const X of[r.next,r.tab])if(X&&X.T.id===m.id)t=X.T;if(t){t.ch[m.c]=m.buf;t.rows=m.rows;if(t.key&&t.rows>J&&!cache.has(t.key)){t.c=1;cache.set(t.key,t);if(cache.size>(use[T.force]||P.echo||use[T.echo]?18:CMAX)){const[k0,t0]=cache.entries().next().value;cache.delete(k0);t0.c=0;drop(t0)}}}else job({free:m.buf},[m.buf.buffer])}}
  const release=n=>{const r=rings.get(n);if(r){r.held=0;if(r.next)r.next.hold=0;for(const p of r.pend)if(!p.sq)p.hold=0}};
  const drop=t=>{if(!t||t.c)return;for(const r of rings.values())if((r.tab&&r.tab.T===t)||(r.next&&r.next.T===t))return;for(const b of t.ch)if(b)job({free:b},[b.buffer]);t.ch=[];ev({gone:t.id,at:now-n0})};
  function ask(r,p){ // Stoß beim Kernel bestellen; s läuft bis dahin genau auf einen Rasterpunkt
    const ec=p.ec; // echo kick: it keeps the state. It does not come when the state is lost or a new note comes at the same time. A new note cancels the echo kick of the old one
    if(ec){if(!r.tab||Math.abs(r.s)>=MEM||(r.pend.length&&r.pend[0].at-p.at<SLOW)){r.ep=0;return}}else{r.pend=r.pend.filter(x=>!x.ec);r.ep=0}
    const left=Math.max(SUB,p.at-now),wipe=!ec&&wipes(r,p),fr0=r.fresh,sum0=r.sum,X=M.on?look(r,p,p.at):null,q=X&&X.path?X.q:Math.round((r.s+r.al*left/sr)/D),len=Math.abs(q)*D;if(ec&&(len<.02||len>=MEM)){r.ep=0;return}
    const A=ec?Math.min(10*TAU,ec.x*J1*p.k/len):X?X.A:p.A,dif=X?X.dif:P.forget,sig=ec?r.tab.sig:X?X.sig:P.temp*TAU,gam=ec?r.tab.gam:P.lor*TAU,fid=P.form?P.form.id:0,raw=X&&M.cloud&&wipe?1:0,u=ec?r.tab.u:X?X.u:groups(),keep=ec?1:wipe?0:1-(1-P.keep)*Math.min(1,A/TAU/3),id0=wipe?key(A,p.k):ec&&ec.key?[ec.key,q,A,p.k,dif,fid].join():'';
    let hitc=id0&&cache.get(id0);const old=hitc;if(ec&&id0&&!hitc)for(const o of rings.values())for(const Y of[o.next,o.tab])if(Y&&Y.T.key===id0)hitc=Y.T; // notes of a chord share the table that the kernel calculates now
    if(wipe){r.fresh=0;r.sum=0}r.sum=r.sum*(keep>0?1:0)+A/p.k;const id=++ids;if(old){cache.delete(id0);cache.set(id0,old)}
    r.next={id,T:hitc||{id,rows:0,ch:[],key:id0},at:p.at,q,s0:r.s,t0:now,A,k:p.k,keep,wipe,f:p.f,hold:p.hold,sq:p.sq,x:p.x,xs:p.xs,p,lg:p.lg,sum0,fr0,u,sig,gam,form:fid,raw,env:null,path:X?X.path:0,ky:null,ec,plan:null};
    if(!ec){const x=X?X.ex:P.echo,n=Math.round(X?X.en:P.ek);if(x>.005)r.next.plan={x,n,t:X?X.et:P.etime,k:p.k,key:wipe?[A,p.k,sig,gam,dif,fid,u].join():''}}
    if(X&&!ec){const k=r.next.ky=W.y.slice();k[T.force]=Math.log(A/TAU/.1)/Math.log(100)-M.bu[T.force]} // for the picture: what this kick takes
    if(raw){const e=r.tab&&r.tab.env===r.e0&&r.e0?r.e1||=new Float32Array(J+2):r.e0||=new Float32Array(J+2);r.next.env=cloud(e,r.next.sig,r.next.gam,u)}
    // sk: first kick that the kernel did not calculate, because its table was there. An echo kick needs its state
    const jb={ring:r.n,id,q,A,k:p.k,keep,raw,sig,gam,dif,w:0,mute:!!hitc,wave:P.form?P.form.t:null,u};if(hitc&&p.skip){if(!ec)r.sk={...jb,mute:true}}else{if(ec&&r.sk)job(r.sk);r.sk=null;job(jb)}}
  // read, tone, voice and master are functions of their own and use no outer variables that change in the loop. As a part of render, a melody in Safari (JavaScriptCore) needed up to ten times as long, and the sound stopped
  const RD=new Float64Array(2);
  function read(ch,i,i1,i2,im,u,c,h,neg){const A=ch[i>>7],B=ch[i1>>7],C=ch[i2>>7],Z=ch[im>>7],a=(i&127)*320+c,b=(i1&127)*320+c,d=(i2&127)*320+c,e=(im&127)*320+c;
    const a0=A?A[a]:0,a1=B?B[b]:0,a2=C?C[d]:0,b0=A?A[a+1]:0,b1=B?B[b+1]:0,b2=C?C[d+1]:0;let am=Z?Z[e]:0,bm=Z?Z[e+1]:0;
    if(!i){const b=ch[0],k=320+(h-1)*4+(neg?0:2);am=b[k];bm=-b[k+1]}
    RD[0]=a0+.5*u*(a1-am+u*(2*am-5*a0+4*a1-a2+u*(3*(a0-a1)+a2-am)));RD[1]=b0+.5*u*(b1-bm+u*(2*bm-5*b0+4*b1-b2+u*(3*(b0-b1)+b2-bm)))}
  function tone(L,R,o,n,h,cr,ci,er,ei,wr,wi,cb,sb,zr,zi){let pr=zr[h],pi=zi[h];for(let k=0;k<n;k++){const a=cr*pr-ci*pi,b=cr*pi+ci*pr;L[o+k]+=a*cb-b*sb;R[o+k]+=a*cb+b*sb;cr+=er;ci+=ei;const q=pr*wr-pi*wi;pi=pr*wi+pi*wr;pr=q}const m=1.5-.5*(pr*pr+pi*pi);zr[h]=pr*m;zi[h]=pi*m}
  // all harmonics of one note for 16 samples
  function voice(L,R,o,n,r,s,as,neg,ch,rows,E,G,fo,lim,side,pq,br,bi,lp,ld){
    const tf=r.tf,rr=r.R,x0=r.xf,xf=x0>.02,CR=r.cr,CI=r.ci,DR=r.dr,DI=r.di,ZR=r.zr,ZI=r.zi,WR=r.wr,WI=r.wi,BR=r.br,BI=r.bi,p2=pq*pq;let pw=1,pf=pq,cb=1,sb=0;
    for(let h=1;h<=H;h++){
      const t=cb*br-sb*bi;sb=cb*bi+sb*br;cb=t;pw*=pf;pf*=p2;const amp=lp;lp*=ld;
      let tr=0,ti=0;const pos=h*as,i=pos|0;
      if(tf*rr[h]+h*side<lim&&i+2<rows&&i+2<=J){const u=pos-i,c=(h-1)*4+(neg?2:0),i1=i+1,i2=i+2,im=i?i-1:1;
        read(ch,i,i1,i2,im,u,c,h,neg);tr=RD[0];ti=RD[1];
        if(E){const a=E[i],b=E[i1],c=E[i2],d=E[im],e=a+.5*u*(b-d+u*(2*d-5*a+4*b-c+u*(3*(a-b)+c-d)));tr*=e;ti*=e}
        if(neg)ti=-ti;tr*=pw*amp;ti*=pw*amp;
        if(G){const a=G[2*h],b=G[2*h+1],q=tr*a-ti*b;ti=tr*b+ti*a;tr=q}if(fo){const g=Math.exp(-fo*h*h*Math.abs(s)**3/3);tr*=g;ti*=g}}
      if(xf){if(x0===.8){DR[h]=CR[h]-tr;DI[h]=CI[h]-ti}tr+=DR[h]*(x0-.02);ti+=DI[h]*(x0-.02)}
      const cr=CR[h],ci=CI[h];CR[h]=tr;CI[h]=ti;
      const pr=ZR[h],pi=ZI[h];if(n===SUB&&Math.abs(cr)+Math.abs(ci)+Math.abs(tr)+Math.abs(ti)<1e-6){const a=BR[h],b=BI[h];ZR[h]=pr*a-pi*b;ZI[h]=pr*b+pi*a;continue}
      tone(L,R,o,n,h,cr,ci,(tr-cr)/n,(ti-ci)/n,WR[h],WI[h],cb,sb,ZR,ZI)}}
  // automatic level and limit
  function master(L,R,lv){const len=L.length,at=1-Math.exp(-1/(sr*.004)),re=1-Math.exp(-1/(sr*.12)),lift=P.lift;let g0=P.vol*.42,g=g0,sl=slow,en=env,l=lvl;
    for(let i=0;i<len;i++){const q=Math.max(Math.abs(L[i]),Math.abs(R[i]));sl+=(q-sl)*(q>sl?at:re);if(lv&&!(i&7))g=g0=.42*(gl+=(gv[i>>4]-gl)*(i&8?1:.5));if(!(i&7)&&lift)g=g0*Math.min(5,Math.pow(1.2/(sl+.03),.65*lift));const a=L[i]*g,b=R[i]*g,m=Math.max(Math.abs(a),Math.abs(b));en=m>en?m:en+(m-en)*2e-4*48000/sr;const k=en>.9?.9/en:1;L[i]=a*k;R[i]=b*k;l=Math.max(l*.99995,m*k)}slow=sl;env=en;lvl=l}
  // the same with effects: sum → automatic level → effects → output level → limit
  function raise(L,R){const len=L.length,at=1-Math.exp(-1/(sr*.004)),re=1-Math.exp(-1/(sr*.12)),lift=P.lift;let g=1,sl=slow;
    for(let i=0;i<len;i++){const q=Math.max(Math.abs(L[i]),Math.abs(R[i]));sl+=(q-sl)*(q>sl?at:re);if(!(i&7)&&lift)g=Math.min(5,Math.pow(1.2/(sl+.03),.65*lift));L[i]*=g;R[i]*=g}slow=sl}
  function limit(L,R,lv){const len=L.length,c=2e-4*48000/sr;let g=P.vol*.42,en=env,l=lvl;
    for(let i=0;i<len;i++){if(lv&&!(i&7))g=.42*(gl+=(gv[i>>4]-gl)*(i&8?1:.5));const a=L[i]*g,b=R[i]*g,m=Math.max(Math.abs(a),Math.abs(b));en=m>en?m:en+(m-en)*c;const k=en>.9?.9/en:1;L[i]=a*k;R[i]=b*k;l=Math.max(l*.99995,m*k)}env=en;lvl=l}
  // values of the effects for block q. A delay in time with the tempo can be longer than the range of the control: then the modulation changes it by the same factor
  function wet(q){if(q>=FB)return;const r=M.cur||idle,o=q*FN,b=fx.base;for(let j=0;j<FN;j++){const i=FT[j];FV[o+j]=i>=0&&use[i]?M.val(r,i)*(j===ET&&b[j]>2?b[j]/2:1):b[j]}}
  function render(L,R){
    const len=L.length;n0=now;L.fill(0);R.fill(0);
    if(seq)while(seq.at-LOOK<=now+len){const st=seq.steps[seq.i],i0=seq.steps.findIndex(s=>s&&s.k);if(st&&st.k)hit({ring:0,f:seq.f,k:st.k,a:st.a,fresh:P.rep&&(st.a>=2||seq.i===i0)},seq.at,1);ev({step:seq.i,at:seq.at-now});seq.at+=seq.len*sr;seq.n++;seq.i=(seq.i+1)%seq.steps.length}
    if(song)for(let g=0;g<64;g++){const x=song.ev[song.i],at=song.t0+x.t/song.sp*sr;if(at-LOOK>now+len)break;hit({ring:x.ring,v:x.v,x:x.x,xs:sr/song.sp,f:x.f,k:1,a:x.a,fresh:1,hold:1,skip:x.ring>0,song:1},Math.max(now,at),1);later.push({at:grid(at+x.d/song.sp*sr),rel:x.ring});ev({note:song.i,at:at-now});if(++song.i>=song.ev.length){song.i=0;song.t0+=song.len/song.sp*sr;song.bt+=song.len}}
    const lv=use[T.vol],fl=fx&&fx.live()?1:0,fm=fl&&M.fx;if(!lv)gl=P.vol;if(gv.length<len/SUB)gv=new Float64Array(Math.ceil(len/SUB));
    for(let o=0;o<len;o+=SUB){const n=Math.min(SUB,len-o),dt=n/sr;
      for(const r of rings.values()){
        if(!r.next&&r.pend.length&&r.pend[0].at-(r.pend[0].sq?LOOK:SLOW)<=now&&(!M.on||now>=calm)){calm=now+64;ask(r,r.pend.shift())} // with modulation, the notes of a chord are ordered one after the other: look() takes time
        const X=r.next;
        if(X){const t=X.at-now;
          if(t>0){if(X.path){const q=now-X.t0,i=q/STR|0,a=r.path[i];r.s=a+(r.path[i+1]-a)*Math.min(1,(q-i*STR)/Math.min(STR,X.at-X.t0-i*STR))}else r.s=X.s0+(X.q*D-X.s0)*Math.min(1,(now-X.t0)/Math.max(1,X.at-X.t0))}
          else if(X.T.rows>=NEED){ // neuer Zustand ist da: umschalten
            const old=r.tab;r.tab=X;r.next=null;if(old)drop(old.T);if(X.f)r.f=X.f;if(X.hold)r.held=1;if(X.lg)X.lg.at=now;
            if(X.wipe){for(let h=1;h<=H;h++){const c=r.zr[h],q=r.zi[h],a=r.cr[h];r.cr[h]=a*c-r.ci[h]*q;r.ci[h]=a*q+r.ci[h]*c}r.zr.fill(1);r.zi.fill(0)}
            r.ep=0;if(X.ec)r.eh=(Math.abs(X.q)*D+early(X.ec))/(X.ec.n-1); // the note goes on: no new envelope, no new expression
            else{r.eh=0;r.x=X.x||null;r.xs=X.xs;r.x0=now;r.xi=0;r.pb=1;r.gain=r.x&&r.x[2]>=0?.45+1.1*r.x[2]:1;r.tilt=r.x?Math.max(-.01,(.5-r.x[3])*.09):0;
            M.prop(r.m,X.p.m);M.start(r.m,r.held);if(X.ky)r.m.k.set(X.ky);else r.m.k.fill(0);M.cur=r.m;r.sh=-2;r.sg=X.sig/TAU;
            if(X.plan){const c=X.plan;r.ep=1;r.pend.push({A:X.A,k:c.k*c.n,sq:1,ec:{...c,A:X.A},at:grid(now+c.t*sr),song:X.p.song,skip:X.p.skip,m:X.p.m});r.pend.sort((a,b)=>a.at-b.at)}}
            r.s=0;r.U=X.u?X.u[X.u.length-1]:0;r.A=X.ec?X.ec.A:X.A;r.on=1;r.xf=1;r.al=mv(r,T.flow,P.flow);r.hs=0;r.lfo=0;
            // view: number of the table, which other rings can use also
            ev({kick:r.n,view:X.T.id,at:now-n0,q:X.q*D,A:X.A,k:X.k,keep:X.keep,wipe:X.wipe,n:now,sig:X.sig,gam:X.gam,f:r.f,form:X.form,u:X.u,raw:X.raw,ec:X.ec?1:0})}
          else r.s=X.q*D}
        if(!r.on)continue;if(later.length)for(const x of later)if(!x.done&&x.at<=now&&x.rel===r.n){r.held=0;x.done=1}else if(x.at<=now&&x.off===r.n){release(r.n);x.done=1}
        const m=r.m;if(m.gate&&!r.held)M.release(m);if(M.on){M.calc(m);M.ease(m,dt)}
        if(!r.next){const fl=mv(r,T.flow,P.flow),sh=brk(r),h=r.held&&fl>0&&r.s>sh?mv(r,T.halt,P.halt):0;
          r.al+=(fl*(1-h)-r.al)*Math.min(1,dt/.02);r.hs+=((h?1:0)-r.hs)*Math.min(1,dt/.15);
          r.s=Math.max(-MEM,Math.min(MEM,r.s+r.al*dt));r.lfo+=dt}
        const s=r.e=r.s+r.hs*P.breath*.3*Math.min(.2,1.2/Math.max(3,r.A))*Math.sin(TAU*.7*r.lfo),as=Math.abs(s)/D,neg=s<0,tab=r.tab.T;
        if(r.x&&!(now&112))express(r);
        const sp=use[T.pitch]||(use[T.str]&&P.body);
        if(sp){const f=r.f*r.pb*(use[T.pitch]?2**(M.val(m,T.pitch)/12):1),a=use[T.str]&&P.body?M.val(m,T.str):-1;if(r.sh===-2||((f!==r.tf||a!==r.sh||r.tp!==-1)&&((a<0&&!P.part)||!((now/SUB+r.n)&3))))spin(r,f,a)}
        else if(r.tf!==r.f*r.pb||r.tp!==(P.part?P.part.id:0))turn(r);const wd=mv(r,T.width,P.width),fo=mv(r,T.forget,P.forget),E=r.tab.env,side=(r.sum+r.U+4.5*(M.cloud?r.sg:P.temp)*TAU+20*P.lor*TAU)/TAU,br=Math.cos(wd),bi=Math.sin(wd);
        const tl=use[T.bright]?r.tilt+M.val(m,T.bright):r.tilt;r.xf*=.8;
        voice(L,R,o,n,r,s,as,neg,tab.ch,tab.rows,E,P.mask&&P.mask.g,fo,.46*sr,side,Math.exp(-.5*mv(r,T.pick,P.pick)**2),br,bi,use[T.level]?r.gain*M.val(m,T.level):r.gain,tl?Math.exp(-tl):1);M.step(m,dt)}
      if(lv)gv[o/SUB]=M.cur?M.val(M.cur,T.vol):P.vol;if(fm)wet(o/SUB);M.tick(M.g,M.cur,dt);now+=n;if(later.length)later=later.filter(x=>!x.done&&x.at>now-sr)}
    if(fl){raise(L,R);fx.run(L,R,fm?FV:null,FB);limit(L,R,lv)}else master(L,R,lv)}
  // s, al: position that you hear and its rate; lv: level of this ring
  function state(){const o=[];for(const r of rings.values())if(r.on){let v=0;for(let h=1;h<=H;h++)v+=r.cr[h]**2+r.ci[h]**2;const X=r.next;o.push({n:r.n,s:r.e,al:X&&!X.path?(now<X.at?(X.q*D-X.s0)*sr/Math.max(1,X.at-X.t0):0):r.al,f:use[T.pitch]?r.tf:r.f*r.pb,held:r.held,wait:r.ep||Math.abs(r.s)<r.eh?1:0,lv:Math.sqrt(v),m:P.mod?M.show(r.m):null})}const l=lvl;lvl=0;return{rings:o,lvl:l,fx:fx&&fx.ring()?1:0,t:now/sr,m:P.mod?M.show(M.cur||idle):null}}
  return{msg,render,state,P,rings,cache,M}}
export{CFG,makeKernel,makePlayer};
