/* Live engine of the prototype. No DOM and no imports: the source text also runs in the AudioWorklet.
   engine.js calculates a state only when a kick comes. Here each particle moves in small steps of SUB samples, so forces can act all the time:
     feedback     the pickup drives a kicker on the same ring (amount, position, delay)
     coupling     a partial of one ring drives the partials of the other rings that have almost the same frequency
     interaction  the particles attract (+) or repel (−) each other
   All three forces have the form F(θ) = −Σ Im[U_h·exp(ihθ)]. U_h comes from the density Z_h = <exp(−ihθ)>, therefore one FFT per ring and step is enough.
   The unit of the three amounts is the threshold 2σ²: at interaction = 1 and without the other forces, a uniform ring starts to clump.
   θ is measured in the frame that turns with the pitch, thus p is small (some Hz) and SUB can be long. */
function makeLive(sr,NR=8,NP=4096){
  const G=256,H=48,HF=16,SUB=64,TAU=2*Math.PI,dt=SUB/sr,DL=Math.ceil(1.05/dt),NT=65536,TOP=G-1e-4; // TOP: a Float32 above it becomes G
  const P={sigma:.35,bath:.4,inter:0,fb:0,pos:90,delay:0,couple:0,wake:1,vol:.8,width:.15,pick:.02}; // sigma [Hz], bath [1/s], pos [°], delay [s], wake 1: the noise can start a ring
  let seed=1;const rnd=()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  const gauss=new Float32Array(NT+NP);for(let i=0;i<NT+NP;i++)gauss[i]=Math.sqrt(-2*Math.log(1-rnd()))*Math.cos(TAU*rnd());
  const co=new Float64Array(G/2),si=new Float64Array(G/2),rev=new Uint16Array(G);for(let i=0;i<G/2;i++){co[i]=Math.cos(TAU*i/G);si[i]=Math.sin(TAU*i/G)}
  for(let i=0,b=Math.log2(G);i<G;i++){let r=0;for(let k=0;k<b;k++)r|=(i>>k&1)<<(b-1-k);rev[i]=r}
  const x=new Float64Array(G),y=new Float64Array(G),rho=new Float64Array(G),F=new Float32Array(G+1),u=new Float64Array(HF+1),v=new Float64Array(HF+1);
  const fix=Float64Array.from({length:H+1},(_,h)=>{const a=Math.PI*h/G;return h?(a/Math.sin(a))**2:1}); // the linear weights make high partials weaker
  function fft(){ // x, y in bit-reversed order; exp(−i…)
    for(let L=2;L<=G;L<<=1){const q=L>>1,t=G/L;for(let k=0;k<q;k++){const c=co[k*t],s=-si[k*t];for(let i=k;i<G;i+=L){const j=i+q,a=x[j]*c-y[j]*s,b=x[j]*s+y[j]*c;x[j]=x[i]-a;y[j]=y[i]-b;x[i]+=a;y[i]+=b}}}}
  const rings=Array.from({length:NR},(_,n)=>({n,live:0,f:110*(n+1),ph:0,ur:new Float64Array(HF+1),ui:new Float64Array(HF+1),th:new Float32Array(NP),p:new Float32Array(NP),zr:new Float64Array(H+1),zi:new Float64Array(H+1),
    s:new Float64Array(H+1),ar:new Float64Array(H+1),ai:new Float64Array(H+1),cr:new Float64Array(H+1).fill(1),ci:new Float64Array(H+1),hr:new Float32Array(DL*(HF+1)),hi:new Float32Array(DL*(HF+1)),kick:[]}));
  function quiet(r){for(let i=0;i<NP;i++){r.th[i]=(i+.5)*.61803398875%1*G;r.p[i]=P.sigma*TAU*gauss[(i*7+r.n*5003)%NT]}r.zr.fill(0);r.zi.fill(0);r.s.fill(0);r.ar.fill(0);r.ai.fill(0);r.hr.fill(0);r.hi.fill(0);r.kick=[];r.live=0}
  rings.forEach(quiet);
  let hp=0,pairs=[],env=0,watch=0,lvl=0,count=0;
  // pairs of partials with a difference below 80 Hz. A fifth shares the partials 3 and 2, 6 and 4, …
  function pair(){pairs=[];for(const a of rings)for(const b of rings)if(a!==b)for(let i=1;i<=HF;i++)for(let j=1;j<=HF;j++){const d=(i*a.f-j*b.f)/80;if(Math.abs(d)<1)pairs.push({a,b,i,j,w:(1-d*d)/Math.sqrt(i*j)})}}
  pair();
  function step(){
    const K0=2*(P.sigma*TAU)**2,back=(hp-Math.round(Math.min(1,Math.max(0,P.delay))/dt)+DL)%DL,drive=P.inter||P.fb||P.couple,vx=dt*G/TAU;
    for(const r of rings){r.ur.fill(0);r.ui.fill(0);const o=hp*(HF+1);for(let h=1;h<=HF;h++){r.hr[o+h]=r.zr[h];r.hi[o+h]=r.zi[h]}}
    if(P.couple)for(const q of pairs){const e=TAU*(q.j*q.b.ph-q.i*q.a.ph),c=Math.cos(e),s=Math.sin(e),g=P.couple*q.w,a=q.a.zr[q.i]*g,b=q.a.zi[q.i]*g;q.b.ur[q.j]+=a*c-b*s;q.b.ui[q.j]+=a*s+b*c}
    for(const r of rings){
      const th=r.th,p=r.p;
      // a ring sleeps until a kick or a coupled ring moves it: before that, feedback is off and attraction stays below the threshold
      if(r.kick.length)r.live=1;else if(!r.live&&P.couple){let e=0;for(let h=1;h<=HF;h++)e=Math.max(e,r.zr[h]**2+r.zi[h]**2);if(e>Math.max(.01,16/NP))r.live=1}
      const on=r.live||P.wake,fb=on?P.fb:0,inter=on?P.inter:Math.min(.5,P.inter);
      for(const k of r.kick){const A=k.a*TAU/k.k;for(let i=0;i<NP;i++)p[i]+=A*Math.sin(k.k*TAU*th[i]/G)}r.kick.length=0;
      if(drive){let m=0;x.fill(0);y.fill(0);const o=back*(HF+1);
        for(let h=1;h<=HF;h++){let a=r.ur[h],b=r.ui[h];const w=1/h;a+=inter*w*r.zr[h];b+=inter*w*r.zi[h];
          if(fb){const e=h*P.pos*TAU/360,c=Math.cos(e)*fb*w,s=Math.sin(e)*fb*w,z=r.hr[o+h],q=r.hi[o+h];a+=z*c-q*s;b+=z*s+q*c}
          a*=K0;b*=K0;m-=b*r.zr[h]-a*r.zi[h]; // m: mean force
          x[rev[h]]=-b;y[rev[h]]=-a}
        // Σ (−b − ia)·exp(−ihθ) has the real part −b·cos − a·sin = −Im[(a+ib)·exp(ihθ)]
        fft();for(let i=0;i<G;i++)F[i]=(x[i]-m)*dt;F[G]=F[0]; // the motor of the ring holds the mean speed: the pitch stays
      }else F.fill(0);
      const cool=(count+r.n&3)===0&&P.bath>0,g=cool?Math.exp(-P.bath*4*dt):1,q=cool?Math.sqrt(1-g*g)*P.sigma*TAU:0,o=cool?rnd()*NT|0:0;
      rho.fill(0);
      for(let i=0;i<NP;i++){let a=th[i],j=a|0,f=a-j,b=p[i]+F[j]+f*(F[j+1]-F[j]);if(cool)b=b*g+q*gauss[o+i];p[i]=b;a+=b*vx;if(a>=G)a-=G;else if(a<0)a+=G;if(!(a>=0&&a<G))a=((a%G)+G)%G;if(!(a<TOP))a=0;th[i]=a;j=a|0;f=a-j;rho[j]+=1-f;rho[j+1&255]+=f}
      for(let i=0;i<G;i++){x[rev[i]]=rho[i]/NP;y[i]=0}fft();
      for(let h=1;h<=H;h++){r.zr[h]=x[h]*fix[h];r.zi[h]=y[h]*fix[h]}
      r.ph=(r.ph+r.f*dt)%1}
    hp=(hp+1)%DL;count++}
  const tr=new Float64Array(H+1),ti=new Float64Array(H+1);
  function voice(L,R,o,n){ // audio of one step: the amplitudes move linearly to the new state
    const lag=1-Math.exp(-dt/.04);
    for(const r of rings){const w0=TAU*r.f/sr;for(let h=1;h<=H;h++){
      const e=r.zr[h]**2+r.zi[h]**2;r.s[h]+=(e-r.s[h])*lag;
      // a finite number of particles makes noise with the power 1/NP; partials near this power become silent
      let g=Math.max(0,1-5/(NP*r.s[h]+1e-9))*Math.exp(-.5*(h*P.pick)**2);if(h*r.f>.42*sr)g=0;
      const a1=r.zr[h]*g,b1=r.zi[h]*g,a0=r.ar[h],b0=r.ai[h];let c=r.cr[h],s=r.ci[h];r.ar[h]=a1;r.ai[h]=b1;
      if(Math.abs(a1)+Math.abs(b1)+Math.abs(a0)+Math.abs(b0)<1e-5){const q=w0*h*n,a=Math.cos(q),b=-Math.sin(q);r.cr[h]=c*a-s*b;r.ci[h]=c*b+s*a;continue}
      const wr=Math.cos(w0*h),wi=-Math.sin(w0*h),cb=Math.cos(h*P.width),sb=Math.sin(h*P.width),da=(a1-a0)/n,db=(b1-b0)/n;let a=a0,b=b0;
      for(let k=0;k<n;k++){const X=(a*c-b*s)*cb,Y=(a*s+b*c)*sb;L[o+k]+=X-Y;R[o+k]+=X+Y;a+=da;b+=db;const q=c*wr-s*wi;s=c*wi+s*wr;c=q}
      const m=1.5-.5*(c*c+s*s);r.cr[h]=c*m;r.ci[h]=s*m}}}
  function msg(m){if(m.set)Object.assign(P,m.set);
    if(m.tune){m.tune.forEach((f,i)=>{if(rings[i])rings[i].f=f});pair()}
    if(m.hit)rings[m.hit.ring].kick.push({k:m.hit.k||1,a:m.hit.a});
    if(m.panic){rings.forEach(quiet);env=0}
    if(m.watch!=null)watch=m.watch}
  function render(L,R){const n=L.length;L.fill(0);R.fill(0);
    for(let o=0;o<n;o+=SUB){step();voice(L,R,o,Math.min(SUB,n-o))}
    const g=P.vol*.3,rel=Math.exp(-1/(sr*.25));for(let i=0;i<n;i++){const a=L[i]*g,b=R[i]*g,m=Math.max(Math.abs(a),Math.abs(b));env=m>env?m:m+(env-m)*rel;const k=env>.9?.9/env:1;L[i]=a*k;R[i]=b*k;lvl=Math.max(lvl,m*k)}}
  function state(){const r=rings[watch],M=900,st=NP/M,pt=new Float32Array(2*M),z=new Float32Array(NR*2*13);for(let i=0;i<M;i++){const j=i*st|0;pt[2*i]=r.th[j]/G;pt[2*i+1]=r.p[j]/TAU}
    for(const q of rings)for(let h=1;h<=12;h++){z[(q.n*13+h)*2]=q.ar[h];z[(q.n*13+h)*2+1]=q.ai[h]}
    const l=lvl;lvl=0;return{watch,pt,z,lvl:l}}
  return{msg,render,state,P,rings,step}}
export{makeLive};
