/* Phasenraum-Echo-Synthese. Drei Teile, alle ohne DOM:
   CFG         gemeinsames Raster
   makeKernel  rechnet nach jedem Stoß den neuen Zustand F_h(η) (läuft im Worker)
   makePlayer  liest den Zustand entlang η = h·s und summiert die Harmonischen (läuft im AudioWorklet)
   Zustand: F_h(η) = <exp(−i(hθ + ηp))>. Freier Flug schiebt η um h·s, ein Stoß dreht nur Phasen.
   Gruppen: Der Anfangszustand ist eine Summe gleicher Wolken bei den Geschwindigkeiten ±u_j, also F_0(η) · Mittel(cos u_j η).
   Teiltöne: Harmonische h dreht beim Lesen mit f·r_h statt f·h (r_h = h ist harmonisch). */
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
  /* job: {ring,id,q Driftschritte,A [rad/s],k,keep,sig,gam,dif,w Abnehmer,wave Stoßform,u Gruppen [rad/s], symmetrisch um 0} */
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
      let g0=1;if(m.u){g0=0;for(const u of m.u)g0+=Math.cos(u*eta);g0/=m.u.length}x[0]+=(1-keep)*g0*Math.exp(-.5*(m.sig*eta)**2-m.gam*eta);
      dif();
      for(let i=0;i<N;i++){const c=zr[i],s=zi[i],a=x[i],b=y[i];x[i]=(a*c-b*s)/N;y[i]=(a*s+b*c)/N;zr[i]=c*wr[i]-s*wi[i];zi[i]=c*wi[i]+s*wr[i]}
      dit();
      let o=j*W*2;for(let h=-B;h<=B;h++){const d=h&(N-1);Fn[o++]=x[d];Fn[o++]=y[d]}
      if(row===0){buf=pool.pop()||new Float32Array(CH*4*H);start=j}
      const t=win[j];o=row*4*H;for(let h=1;h<=H;h++){const p=pick[h]*t,d=N-h;buf[o++]=x[h]*p;buf[o++]=y[h]*p;buf[o++]=x[d]*p;buf[o++]=y[d]*p}
      o=j*4*VH;for(let h=1;h<=VH;h++){const p=pick[h]*t,d=N-h;view[o++]=x[h]*p;view[o++]=y[h]*p;view[o++]=x[d]*p;view[o++]=y[d]*p}
      if(++row===CH||j===J){if(m.mute)pool.push(buf);else send('player',{ring:m.ring,id:m.id,c:start/CH,rows:j+1,buf},[buf.buffer]);row=0}
    }
    R.a=Fn;R.b=G;R.pu=R.used;R.used=1;if(!m.mute)send('view',{ring:m.ring,id:m.id,view},[view.buffer])}
  return{msg(m){if(m.free)pool.length<48&&pool.push(m.free);else if(m.undo!=null){const R=rings.get(m.undo);if(R){const t=R.a;R.a=R.b;R.b=t;R.used=R.pu}}else if(m.clear!=null){const R=rings.get(m.clear);if(R)R.used=0}else kick(m)},rings,W}}

function makePlayer(sr,job,ev){ // job(nachricht, transfer) → Kernel, ev(nachricht) → Oberfläche
  /* Reproduzierbarkeit: Ein Stoß auf leerem Ring beginnt immer bei Drehwinkel 0 und mit vollständiger Tabelle.
     Zeiten liegen auf dem 16-Sample-Raster, der Sequencer bestellt LOOK Sekunden im Voraus. */
  const{D,J,H,CH}=CFG(),TAU=2*Math.PI,SUB=16,MEM=J*D,grid=x=>Math.round(x/SUB)*SUB,FAST=grid(sr*.01),SLOW=grid(sr*.03),LOOK=grid(sr*.15),NEED=1000,CMAX=14;
  const P={temp:.5,lor:0,keep:.8,forget:0,flow:1,halt:.9,breath:.4,pick:.02,width:.15,vol:.8,lift:.5,rep:1,form:null,mask:null,num:1,gap:0,part:null}; // num groups with the distance gap [rad/s]; part {id,r[H+1]}: frequency ratios of the partials, null = harmonic; form {id,t[256],hold}: kick shape, null = sine; mask {id,g}: pickup shape, null = point
  const groups=()=>P.num>1&&P.gap?Array.from({length:P.num},(_,j)=>(j-(P.num-1)/2)*P.gap):null,HR=Float64Array.from({length:H+1},(_,h)=>h);
  const early=r=>(P.form?P.form.hold:1.2)/Math.max(3,r.A);
  const rings=new Map(),cache=new Map();let now=0,n0=0,ids=0,seq=null,song=null,env=0,lvl=0,slow=0,log=[],later=[];
  const ring=n=>{let r=rings.get(n);if(!r)rings.set(n,r={n,f:110,s:0,al:1,hs:0,held:0,A:1,sum:0,tab:null,next:null,pend:[],xf:0,on:0,cr:new Float64Array(H+1),ci:new Float64Array(H+1),dr:new Float64Array(H+1),di:new Float64Array(H+1),lfo:0,fresh:1,U:0,zr:new Float64Array(H+1).fill(1),zi:new Float64Array(H+1),wr:new Float64Array(H+1),wi:new Float64Array(H+1),br:new Float64Array(H+1),bi:new Float64Array(H+1),x:null,xi:0,x0:0,xs:1,pb:1,gain:1,tilt:0,tf:0,tp:-1,R:HR});return r};
  // rotation of each partial: angle per sample (w) and per block (b)
  const turn=r=>{r.tf=r.f*r.pb;r.tp=P.part?P.part.id:0;r.R=P.part?P.part.r:HR;for(let h=1;h<=H;h++){const a=TAU*r.tf*r.R[h]/sr;r.wr[h]=Math.cos(a);r.wi[h]=-Math.sin(a);r.br[h]=Math.cos(a*SUB);r.bi[h]=-Math.sin(a*SUB)}};
  // note expression (MPE): x = [time in beats, bend in semitones, pressure 0..1 or -1, timbre 0..1, ...], xs = samples per beat
  function express(r){const x=r.x,t=(now-r.x0)/r.xs;while(r.xi+4<x.length&&x[r.xi+4]<=t)r.xi+=4;const i=r.xi,b=x[i+1],g=x[i+2]<0?1:.45+1.1*x[i+2],k=(.5-x[i+3])*.09;
    const pb=2**(b/12);if(Math.abs(pb-r.pb)>2e-4||(!b&&r.pb!==1))r.pb=pb;r.gain+=(g-r.gain)*.25;r.tilt+=(Math.max(-.01,k)-r.tilt)*.25}
  const wipes=(r,p)=>r.fresh||p.fresh||!r.tab||Math.abs(r.s)>=MEM,ck=(A,k)=>[A,k,P.temp,P.lor,P.forget,P.form?P.form.id:0,P.num>1&&P.gap?P.num+"x"+P.gap:0].join();
  function hit(m,at,sq,again){const r=ring(m.ring);if(m.f&&!sq)r.f=m.f;const p={A:m.a*TAU,k:m.k||1,fresh:m.fresh,f:m.f,hold:m.hold?1:0,sq,skip:m.skip,x:m.x,xs:m.xs};
    if(at==null){at=now+(cache.has(ck(p.A,p.k))&&(p.fresh||wipes(r,p))?FAST:SLOW);
      if(r.next&&r.next.sq&&r.next.at>at){const X=r.next;job({undo:r.n});r.next=null;drop(X.T);r.sum=X.sum0;r.fresh=X.fr0;r.pend.unshift(X.p)}} // Live-Stoß kommt vor einem vorbestellten Schritt
    p.at=grid(at);p.song=m.song;r.pend.push(p);r.pend.sort((a,b)=>a.at-b.at);
    if(!sq){if(!log.length||p.at-log[log.length-1].at>4*sr)log=[];if(log.length<200)log.push(p.lg={at:p.at,m:{...m}})}}
  function msg(m){
    if(m.set){if('forget'in m.set&&m.set.forget!==P.forget)for(const r of rings.values())r.fresh=1;Object.assign(P,m.set)}
    if(m.hit)hit(m.hit);
    if(m.off!=null){release(m.off);if(log.length)log.push({at:now,off:m.off})}
    if(m.tune)ring(m.tune.ring).f=m.tune.f;
    if(m.stale)for(const r of rings.values())r.fresh=1;
    if(m.again&&log.some(e=>e.m)){const t0=log[0].at,b=now+LOOK+SLOW,seen=new Set();for(const r of rings.values()){r.pend=[];r.held=0}for(const e of log){if(e.m){hit({...e.m,fresh:e.m.fresh||!seen.has(e.m.ring)},b+e.at-t0,2);seen.add(e.m.ring)}else later.push({at:grid(b+e.at-t0),off:e.off})}}
    if(m.seq!==undefined){const o=seq;seq=m.seq;if(seq){seq.i=o?o.i:0;seq.at=o?Math.max(o.at,now+SLOW):now+LOOK+SLOW}}
    if(m.song!==undefined){ // melody: {id,sp beats per second,len beats,ev:[{t,d,ring,f,a}]}
      const o=song;song=m.song;if(song){const same=o&&o.id===song.id;song.i=same?o.i:0;song.t0=same?now-(now-o.t0)*o.sp/song.sp:now+LOOK+SLOW}
      else{later=later.filter(x=>x.rel==null);for(const r of rings.values()){r.pend=r.pend.filter(p=>!p.song);r.held=0;if(r.next&&r.next.p.song)r.next.hold=0}}}
    if(m.panic){for(const r of rings.values()){r.pend=[];const t=[r.tab,r.next];r.next=r.tab=null;t.forEach(x=>x&&drop(x.T));r.held=0;r.on=0;r.s=0;r.zr.fill(1);r.zi.fill(0);r.fresh=1;r.cr.fill(0);r.ci.fill(0)}later=[];env=slow=0;ev({panic:1})}
    if(m.buf){let t=null;for(const r of rings.values())for(const X of[r.next,r.tab])if(X&&X.T.id===m.id)t=X.T;if(t){t.ch[m.c]=m.buf;t.rows=m.rows;if(t.key&&t.rows>J&&!cache.has(t.key)){t.c=1;cache.set(t.key,t);if(cache.size>CMAX){const[k0,t0]=cache.entries().next().value;cache.delete(k0);t0.c=0;drop(t0)}}}else job({free:m.buf},[m.buf.buffer])}}
  const release=n=>{const r=rings.get(n);if(r){r.held=0;if(r.next)r.next.hold=0;for(const p of r.pend)if(!p.sq)p.hold=0}};
  const drop=t=>{if(!t||t.c)return;for(const r of rings.values())if((r.tab&&r.tab.T===t)||(r.next&&r.next.T===t))return;for(const b of t.ch)if(b)job({free:b},[b.buffer]);t.ch=[];ev({gone:t.id,at:now-n0})};
  function ask(r,p){ // Stoß beim Kernel bestellen; s läuft bis dahin genau auf einen Rasterpunkt
    const left=Math.max(SUB,p.at-now),wipe=wipes(r,p),fr0=r.fresh,sum0=r.sum,q=Math.round((r.s+r.al*left/sr)/D),keep=wipe?0:1-(1-P.keep)*Math.min(1,p.A/TAU/3),key=wipe?ck(p.A,p.k):'',hitc=key&&cache.get(key);
    if(wipe){r.fresh=0;r.sum=0}r.sum=r.sum*(keep>0?1:0)+p.A/p.k;const id=++ids;if(hitc){cache.delete(key);cache.set(key,hitc)}
    r.next={id,T:hitc||{id,rows:0,ch:[],key},at:p.at,q,s0:r.s,t0:now,A:p.A,k:p.k,keep,wipe,f:p.f,hold:p.hold,sq:p.sq,x:p.x,xs:p.xs,p,lg:p.lg,sum0,fr0,u:groups(),sig:P.temp*TAU,gam:P.lor*TAU,form:P.form?P.form.id:0};
    if(!(hitc&&p.skip))job({ring:r.n,id,q,A:p.A,k:p.k,keep,sig:r.next.sig,gam:r.next.gam,dif:P.forget,w:0,mute:!!hitc,wave:P.form?P.form.t:null,u:r.next.u})}
  function render(L,R){
    const len=L.length;n0=now;L.fill(0);R.fill(0);
    if(seq)while(seq.at-LOOK<=now+len){const st=seq.steps[seq.i],i0=seq.steps.findIndex(s=>s&&s.k);if(st&&st.k)hit({ring:0,f:seq.f,k:st.k,a:st.a,fresh:P.rep&&(st.a>=2||seq.i===i0)},seq.at,1);ev({step:seq.i,at:seq.at-now});seq.at+=seq.len*sr;seq.i=(seq.i+1)%seq.steps.length}
    if(song)for(let g=0;g<64;g++){const x=song.ev[song.i],at=song.t0+x.t/song.sp*sr;if(at-LOOK>now+len)break;hit({ring:x.ring,x:x.x,xs:sr/song.sp,f:x.f,k:1,a:x.a,fresh:1,hold:1,skip:x.ring>0,song:1},Math.max(now,at),1);later.push({at:grid(at+x.d/song.sp*sr),rel:x.ring});ev({note:song.i,at:at-now});if(++song.i>=song.ev.length){song.i=0;song.t0+=song.len/song.sp*sr}}
    for(let o=0;o<len;o+=SUB){const n=Math.min(SUB,len-o),dt=n/sr;
      for(const r of rings.values()){
        if(!r.next&&r.pend.length&&r.pend[0].at-(r.pend[0].sq?LOOK:SLOW)<=now)ask(r,r.pend.shift());
        const X=r.next;
        if(X){const t=X.at-now;
          if(t>0){r.s=X.s0+(X.q*D-X.s0)*Math.min(1,(now-X.t0)/Math.max(1,X.at-X.t0))}
          else if(X.T.rows>=NEED){ // neuer Zustand ist da: umschalten
            const old=r.tab;r.tab=X;r.next=null;if(old)drop(old.T);if(X.f)r.f=X.f;if(X.hold)r.held=1;if(X.lg)X.lg.at=now;
            if(X.wipe){for(let h=1;h<=H;h++){const c=r.zr[h],q=r.zi[h],a=r.cr[h];r.cr[h]=a*c-r.ci[h]*q;r.ci[h]=a*q+r.ci[h]*c}r.zr.fill(1);r.zi.fill(0)}
            r.x=X.x||null;r.xs=X.xs;r.x0=now;r.xi=0;r.pb=1;r.gain=r.x&&r.x[2]>=0?.45+1.1*r.x[2]:1;r.tilt=r.x?Math.max(-.01,(.5-r.x[3])*.09):0;
            r.s=0;r.U=X.u?X.u[X.u.length-1]:0;r.A=X.A;r.on=1;r.xf=1;r.al=P.flow;r.hs=0;r.lfo=0;
            // view: number of the table, which other rings can use also
            ev({kick:r.n,view:X.T.id,at:now-n0,q:X.q*D,A:X.A,k:X.k,keep:X.keep,wipe:X.wipe,n:now,sig:X.sig,gam:X.gam,f:r.f,form:X.form,u:X.u})}
          else r.s=X.q*D}
        if(!r.on)continue;if(later.length)for(const x of later)if(!x.done&&x.at<=now&&x.rel===r.n){r.held=0;x.done=1}else if(x.at<=now&&x.off===r.n){release(r.n);x.done=1}
        if(!r.next){const sh=early(r),h=r.held&&P.flow>0&&r.s>sh?P.halt:0;
          r.al+=(P.flow*(1-h)-r.al)*Math.min(1,dt/.02);r.hs+=((h?1:0)-r.hs)*Math.min(1,dt/.15);
          r.s=Math.max(-MEM,Math.min(MEM,r.s+r.al*dt));r.lfo+=dt}
        const s=r.e=r.s+r.hs*P.breath*.3*Math.min(.2,1.2/Math.max(3,r.A))*Math.sin(TAU*.7*r.lfo),as=Math.abs(s)/D,neg=s<0,tab=r.tab.T;
        if(r.x&&!(now&112))express(r);
        if(r.tf!==r.f*r.pb||r.tp!==(P.part?P.part.id:0))turn(r);const side=(r.sum+r.U+4.5*P.temp*TAU+20*P.lor*TAU)/TAU,br=Math.cos(P.width),bi=Math.sin(P.width);
        const G=P.mask&&P.mask.g,pq=Math.exp(-.5*P.pick**2),p2=pq*pq;let pw=1,pf=pq;let cb=1,sb=0,lp=r.gain;const ld=r.tilt?Math.exp(-r.tilt):1;r.xf*=.8;const xf=r.xf>.02;
        for(let h=1;h<=H;h++){
          const t=cb*br-sb*bi;sb=cb*bi+sb*br;cb=t;pw*=pf;pf*=p2;const amp=lp;lp*=ld;
          let tr=0,ti=0;const pos=h*as,i=pos|0;
          if(r.tf*r.R[h]+h*side<.46*sr&&i+2<tab.rows&&i+2<=J){const u=pos-i,c=(h-1)*4+(neg?2:0),i1=i+1,i2=i+2,im=i?i-1:1;
            const g=(a,d)=>{const b=tab.ch[a>>7];return b?b[(a&127)*320+c+d]:0};
            const a0=g(i,0),a1=g(i1,0),a2=g(i2,0),b0=g(i,1),b1=g(i1,1),b2=g(i2,1);let am=g(im,0),bm=g(im,1);
            if(!i){const b=tab.ch[0],k=320+(h-1)*4+(neg?0:2);am=b[k];bm=-b[k+1]}
            tr=a0+.5*u*(a1-am+u*(2*am-5*a0+4*a1-a2+u*(3*(a0-a1)+a2-am)));ti=b0+.5*u*(b1-bm+u*(2*bm-5*b0+4*b1-b2+u*(3*(b0-b1)+b2-bm)));
            if(neg)ti=-ti;tr*=pw*amp;ti*=pw*amp;
            if(G){const a=G[2*h],b=G[2*h+1],q=tr*a-ti*b;ti=tr*b+ti*a;tr=q}if(P.forget){const g=Math.exp(-P.forget*h*h*Math.abs(s)**3/3);tr*=g;ti*=g}}
          if(xf){if(r.xf===.8){r.dr[h]=r.cr[h]-tr;r.di[h]=r.ci[h]-ti}tr+=r.dr[h]*(r.xf-.02);ti+=r.di[h]*(r.xf-.02)}
          let cr=r.cr[h],ci=r.ci[h];r.cr[h]=tr;r.ci[h]=ti;
          let pr=r.zr[h],pi=r.zi[h];if(n===SUB&&Math.abs(cr)+Math.abs(ci)+Math.abs(tr)+Math.abs(ti)<1e-6){const a=r.br[h],b=r.bi[h];r.zr[h]=pr*a-pi*b;r.zi[h]=pr*b+pi*a;continue}
          const er=(tr-cr)/n,ei=(ti-ci)/n,wr=r.wr[h],wi=r.wi[h];
          for(let k=0;k<n;k++){const a=cr*pr-ci*pi,b=cr*pi+ci*pr;L[o+k]+=a*cb-b*sb;R[o+k]+=a*cb+b*sb;cr+=er;ci+=ei;const q=pr*wr-pi*wi;pi=pr*wi+pi*wr;pr=q}const m1=1.5-.5*(pr*pr+pi*pi);r.zr[h]=pr*m1;r.zi[h]=pi*m1}}
      now+=n;if(later.length)later=later.filter(x=>!x.done&&x.at>now-sr)}
    const g0=P.vol*.42,at=1-Math.exp(-1/(sr*.004)),re=1-Math.exp(-1/(sr*.12));let g=g0;for(let i=0;i<len;i++){const q=Math.max(Math.abs(L[i]),Math.abs(R[i]));slow+=(q-slow)*(q>slow?at:re);if(!(i&7)&&P.lift)g=g0*Math.min(5,Math.pow(1.2/(slow+.03),.65*P.lift));let a=L[i]*g,b=R[i]*g;const m=Math.max(Math.abs(a),Math.abs(b));env=m>env?m:env+(m-env)*2e-4*48000/sr;const k=env>.9?.9/env:1;L[i]=a*k;R[i]=b*k;lvl=Math.max(lvl*.99995,m*k)}}
  // s, al: position that you hear and its rate; lv: level of this ring
  function state(){const o=[];for(const r of rings.values())if(r.on){let v=0;for(let h=1;h<=H;h++)v+=r.cr[h]**2+r.ci[h]**2;const X=r.next;o.push({n:r.n,s:r.e,al:X?(now<X.at?(X.q*D-X.s0)*sr/Math.max(1,X.at-X.t0):0):r.al,f:r.f*r.pb,held:r.held,lv:Math.sqrt(v)})}const l=lvl;lvl=0;return{rings:o,lvl:l,t:now/sr}}
  return{msg,render,state,P,rings,cache}}
export{CFG,makeKernel,makePlayer};
