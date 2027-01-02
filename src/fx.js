/* Effects after the sum of all notes: filter → distortion → chorus/phaser → delay → reverb.
   makeFx    calculates the effects. No DOM, no Web Audio, no import and no outer name: the worklet gets its text (see sim.js), the ScriptProcessor and the tests call it
   emptyFx   settings with all effects off
   cleanFx   checks the settings of a preset
   fxVals    settings → values for makeFx (gain, seconds, tempo)
   The delay repeats the audio signal. The echo of engine.js (Echo strength) is a second kick in the movement of the particles. The two are not related. */
import {FX} from './params.js';import {DIV} from './mod.js';

export function makeFx(sr){
  const TAU=2*Math.PI,B=16; // B: samples of a block. The controls take a new value for each block and go there in a straight line
  const names=['fCut','fRes','dDrive','dTone','dMix','mRate','mDepth','mFb','mMix','eTime','eFb','eTone','eMix','ePp','rSize','rDecay','rDamp','rPre','rMix'],N=names.length;
  const[CUT,RES,DRIVE,DTONE,DMIX,RATE,DEPTH,MFB,MMIX,TIME,EFB,ETONE,EMIX,PP,SIZE,DECAY,DAMP,PRE,RMIX]=names.keys();
  // limits for each value, also for a wrong one. The longest delay is 4/1 dotted at 40 BPM
  const LO=[20,0,1,200,0,.02,0,0,0,.001,0,200,0,0,0,.1,0,0,0],HI=[2e4,1,100,2e4,1,10,1,.9,1,36,.95,2e4,1,1,1,20,1,.25,1];
  const base=Float64Array.of(1200,.3,4,8e3,.7,.6,.5,.2,.5,.35,.4,6e3,.3,0,.6,2.2,.4,.01,.25),t=base.slice(),a=base.slice(),z=base.slice(); // base: settings, t: value now with modulation, a → z: smooth value at the start and at the end of the block
  const smooth=Float64Array.from({length:N},(_,i)=>i===TIME||i===PRE||i===SIZE?1:1-Math.exp(-B/sr/.006)); // these three move the read position of a buffer and have their own way
  const OF=[CUT,DRIVE,RATE,TIME,SIZE,N],on=[0,0,0,0,0],w=new Float64Array(5),act=[0,0,0,0,0],cold=[0,0,0,0,0],RAMP=B/(.02*sr); // act: the effect calculates, cold: blocks before its sound starts, to fill the filters of the distortion; OF: first value of each effect, w: 0 → 1 in 20 ms after the switch
  const X=new Float64Array(B),Y=new Float64Array(B),ch=[X,Y];let live=0;
  // a value near 0 becomes 0: no denormals, which are slow. NaN becomes 0 also
  const nz=x=>x>1e-20||x<-1e-20?x:0,clear=b=>b.fill(0),move=(x,to,d)=>x<to?Math.min(to,x+d):Math.max(to,x-d);

  /* ---- 1 filter: state variable filter with trapezoidal integration (Simper), 12 dB per octave. It is stable at each speed of the cutoff ---- */
  const FS=new Float64Array(4),FW=Float64Array.of(1,0,0);let fType=0,fg=0; // FW: parts of low-pass, high-pass and band-pass: a change of the type is a crossfade
  const tan=f=>Math.tan(Math.PI*Math.min(f,.45*sr)/sr),damp=r=>1.4142/17**r;
  function filter(n,w0,w1){
    const g1=tan(z[CUT]),g0=fg||g1,k0=damp(a[RES]),k1=damp(z[RES]),dg=(g1-g0)/n,dk=(k1-k0)/n,dw=(w1-w0)/n,l0=FW[0],h0=FW[1],b0=FW[2];
    for(let i=0;i<3;i++)FW[i]=move(FW[i],i===fType?1:0,RAMP);const dl=(FW[0]-l0)/n,dh=(FW[1]-h0)/n,db=(FW[2]-b0)/n;fg=g1;
    for(let c=0;c<2;c++){const x=ch[c];let s1=FS[2*c],s2=FS[2*c+1],g=g0,k=k0,u=w0,l=l0,h=h0,b=b0;
      for(let i=0;i<n;i++){g+=dg;k+=dk;u+=dw;l+=dl;h+=dh;b+=db;const v=x[i],a1=1/(1+g*(g+k)),v3=v-s2,v1=a1*(s1+g*v3),v2=s2+g*v1;s1=2*v1-s1;s2=2*v2-s2;x[i]=v+u*(l*v2+h*(v-k*v1-v2)+b*k*v1-v)}
      FS[2*c]=nz(s1);FS[2*c+1]=nz(s2)}}

  /* ---- 2 distortion with four times the sample rate. The two filters (65 steps, windowed sinc) delay by 8 samples each, so the dry part has the same delay ---- */
  const T=16,UP=[1,2,3].map(p=>{const h=Float64Array.from({length:T},(_,k)=>{const x=(4*k+p-32)/4,r=(4*k+p-32)/33;return Math.sin(Math.PI*x)/(Math.PI*x)*(.42+.5*Math.cos(Math.PI*r)+.08*Math.cos(2*Math.PI*r))}),s=h.reduce((x,y)=>x+y);return h.map(x=>x/s)});
  const DN=new Float64Array(33);for(let m=1;m<33;m++)if(m&3)DN[m]=UP[((32+m)&3)-1][(32+m)>>2]/4;
  const DH=[0,1].map(()=>new Float64Array(T+B)),DU=[0,1].map(()=>new Float64Array(4*(T+B))),DL=new Float64Array(2);let dType=0,dNow=0,dOld=0,dF=1,dComp=0,dKey=-1; // dType: type of the control; dOld → dNow: crossfade of the curves, position dF
  const bend=(x,k)=>k===0?Math.tanh(x):k===1?(x>1?1:x<-1?-1:x):Math.sin(1.5707963*x);
  // level: a signal with the typical level of the sum (Gauss, σ) has the same level after the curve. From a table of its quantiles, for the sine in closed form
  const SG=.25,QG=[.0627,.1891,.3186,.4538,.5978,.7554,.9346,1.1503,1.4395,1.9600];
  const level=(G,k)=>{if(k===2)return SG/Math.sqrt((1-Math.exp(-2*(1.5707963*G*SG)**2))/2);let s=0,q=0;for(let i=0;i<10;i++){const y=bend(G*SG*QG[i],k);s+=y*y;q+=QG[i]*QG[i]}return SG*Math.sqrt(q/s)};
  function distort(n,w0,w1){
    if(dF>=1&&dNow!==dType){dOld=dNow;dNow=dType;dF=0}const f0=dF,k=dNow,old=dOld,G0=a[DRIVE],dG=(z[DRIVE]-G0)/n/4,key=z[DRIVE]*4+k;dF=Math.min(1,dF+RAMP);
    const c1=key===dKey&&dComp?dComp:level(z[DRIVE],k),C0=dComp||c1,dC=(c1-C0)/n,df=(dF-f0)/n/4;dComp=c1;dKey=key;
    const A=z[DTONE]>19990?1:1-Math.exp(-TAU*z[DTONE]/sr),m0=a[DMIX]*w0,dm=(z[DMIX]*w1-m0)/n,dw=(w1-w0)/n,P1=UP[0],P2=UP[1],P3=UP[2];
    for(let c=0;c<2;c++){const x=ch[c],h=DH[c],u=DU[c];for(let i=0;i<n;i++)h[T+i]=x[i];
      let G=G0,f=f0;for(let i=0;i<n;i++){let p1=0,p2=0,p3=0;const o=T+i;for(let j=0;j<T;j++){const v=h[o-j];p1+=P1[j]*v;p2+=P2[j]*v;p3+=P3[j]*v}
        const q=4*o;u[q]=h[o-8];u[q+1]=p1;u[q+2]=p2;u[q+3]=p3;for(let j=q;j<q+4;j++){G+=dG;f+=df;const v=u[j]*G;u[j]=f>=1?bend(v,k):bend(v,old)*(1-f)+bend(v,k)*f}}
      let s=DL[c],C=C0,m=m0,e=w0;for(let i=0;i<n;i++){const o=4*(T+i)-32;let y=u[o]*.25;for(let j=1;j<32;j+=4)y+=DN[j]*(u[o-j]+u[o+j])+DN[j+1]*(u[o-j-1]+u[o+j+1])+DN[j+2]*(u[o-j-2]+u[o+j+2]);
        C+=dC;m+=dm;e+=dw;s+=(y*C-s)*A;x[i]=x[i]*(1-e)+h[i]*(e-m)+s*m}
      DL[c]=nz(s);h.copyWithin(0,n,n+T);u.copyWithin(0,4*n,4*(n+T))}}

  /* ---- 3 chorus: two moving voices for each side. Phaser: six all-pass filters for each side. Left and right are a quarter of a turn apart. The mix keeps the power ---- */
  const CN=2**Math.ceil(Math.log2(.04*sr)),CB=[new Float32Array(CN),new Float32Array(CN)],PS=[new Float64Array(7),new Float64Array(7)],PC=new Float64Array(2),MP=Float64Array.of(-1,-1,-1,-1);let cw=0,mPh=0,mType=0,mF=0; // mF: 0 chorus, 1 phaser
  function swirl(n,w0,w1){
    mPh+=a[RATE]*n/sr;mPh-=Math.floor(mPh);const f0=mF;mF=move(mF,mType,RAMP);const df=(mF-f0)/n,fb0=a[MFB],dfb=(z[MFB]-fb0)/n,m0=a[MMIX]*w0,dm=(z[MMIX]*w1-m0)/n,dw=(w1-w0)/n,M=CN-1;
    for(let c=0;c<2;c++){const x=ch[c],b=CB[c],p=mPh+c*.25,sn=Math.sin(TAU*p),e1=sr*.001*(8+6*z[DEPTH]*sn),e2=sr*.001*(14+6*z[DEPTH]*Math.sin(TAU*(p+.45))),o=2*c;
      let d1=MP[o]<0?e1:MP[o],d2=MP[o+1]<0?e2:MP[o+1];const i1=(e1-d1)/n,i2=(e2-d2)/n;MP[o]=e1;MP[o+1]=e2;
      const g=Math.tan(Math.PI*Math.min(.45*sr,750*2**(2.2*z[DEPTH]*sn))/sr),A1=(g-1)/(g+1),q=PS[c];let A=PC[c]||A1,f=f0,fb=fb0,m=m0;const dA=(A1-A)/n;PC[c]=A1;let s0=q[0],s1=q[1],s2=q[2],s3=q[3],s4=q[4],s5=q[5],y=q[6];
      for(let i=0;i<n;i++){const v=x[i],W=cw+i;d1+=i1;d2+=i2;A+=dA;f+=df;fb+=dfb;m+=dm;const gain=Math.sqrt(1-fb*fb);let out=0;
        // chorus
        {const k=d1|0,r=d1-k,y0=b[(W-k)&M],y1=b[(W-k-1)&M],yp=b[(W-k+1)&M],y2=b[(W-k-2)&M],k2=d2|0,r2=d2-k2,v0=b[(W-k2)&M],v1=b[(W-k2-1)&M],vp=b[(W-k2+1)&M],v2=b[(W-k2-2)&M];
          const s=y0+.5*r*(y1-yp+r*(2*yp-5*y0+4*y1-y2+r*(3*(y0-y1)+y2-yp)))+v0+.5*r2*(v1-vp+r2*(2*vp-5*v0+4*v1-v2+r2*(3*(v0-v1)+v2-vp))),e=v*(w0+dw*(i+1))+fb*.5*s;b[W&M]=e>1e-15||e<-1e-15?e:0;out=.75*s*(1-f)}
        // phaser
        if(f>0){let u=v+fb*y;y=A*u+s0;s0=u-A*y;u=y;y=A*u+s1;s1=u-A*y;u=y;y=A*u+s2;s2=u-A*y;u=y;y=A*u+s3;s3=u-A*y;u=y;y=A*u+s4;s4=u-A*y;u=y;y=A*u+s5;s5=u-A*y;out+=y*f}
        x[i]=(v*(1-m)+out*gain*m)/Math.sqrt(m*m+(1-m)*(1-m))}
      q[0]=nz(s0);q[1]=nz(s1);q[2]=nz(s2);q[3]=nz(s3);q[4]=nz(s4);q[5]=nz(s5);q[6]=nz(y)}cw=(cw+n)&M}

  /* ---- read position of a delay. A small change is a glide of the position; a large change is a crossfade of 30 ms to the new position. Neither makes a click ----
     s: position at the start and at the end of the block, next position (0 = none), crossfade at the start and at the end */
  const tap=()=>new Float64Array(5),FADE=B/(.03*sr),GLIDE=1-Math.exp(-B/sr/.05);
  function steer(s,to){s[0]=s[1];if(!s[0]){s[0]=s[1]=to;return}if(s[2]){if(s[4]>=1){s[0]=s[1]=s[2];s[2]=s[3]=s[4]=0}else{s[3]=s[4];s[4]=Math.min(1,s[3]+FADE);return}}
    const d=to-s[0];if(Math.abs(d)<.02)s[1]=to;else if(Math.abs(d)<.012*sr)s[1]=s[0]+d*GLIDE;else{s[2]=to;s[3]=0;s[4]=FADE}}
  // value of ring b at d samples before position p (cubic). have: number of samples since the buffer was cleared; older ones do not count. So "clear" is one number, also for a buffer of some megabytes
  function read(b,len,p,d,have){const k=d|0,r=d-k;if(k+2>have)return 0;let i=p-k;if(i<0)i+=len;const y0=b[i];if(r===0)return y0;const i1=i?i-1:len-1,i2=i1?i1-1:len-1,ip=i+1===len?0:i+1,y1=b[i1],y2=b[i2],yp=b[ip];return y0+.5*r*(y1-yp+r*(2*yp-5*y0+4*y1-y2+r*(3*(y0-y1)+y2-yp)))}

  /* ---- 4 delay ---- */
  const EN=Math.ceil(HI[TIME]*sr)+4*B,EB=[new Float32Array(EN),new Float32Array(EN)],ET=tap(),ES=new Float64Array(2);let ew=0,have=0,eq=1e12; // eq: samples since the last loud input of the buffer
  const dry=x=>Math.min(1,2-2*x),wet=x=>Math.min(1,2*x); // mix of delay and reverb: up to 50 % the direct sound stays as it is
  const sat=x=>x>2?4-4/x:x<-2?-4-4/x:x; // the loop is linear up to 2 and never goes above 4
  function delay(n,w0,w1){
    const m=t[TIME]*sr;steer(ET,t[TIME]===base[TIME]?Math.round(m):m);const A=z[ETONE]>19990?1:1-Math.exp(-TAU*z[ETONE]/sr),fb0=a[EFB],dfb=(z[EFB]-fb0)/n,p0=a[PP],dp=(z[PP]-p0)/n;
    const d0=ET[0],dd=(ET[1]-d0)/n,d2=ET[2],f0=ET[3],df=(ET[4]-f0)/n,g0=1+(dry(a[EMIX])-1)*w0,dg=(1+(dry(z[EMIX])-1)*w1-g0)/n,h0=wet(a[EMIX])*w0,dh=(wet(z[EMIX])*w1-h0)/n,dw=(w1-w0)/n,L=EB[0],R=EB[1];let l=ES[0],r=ES[1],mx=0,p=ew;
    for(let i=0;i<n;i++){const u=i+1,d=d0+dd*u,fb=fb0+dfb*u,pp=p0+dp*u,e=w0+dw*u,g=g0+dg*u,h=h0+dh*u;let yl=read(L,EN,p,d,have),yr=read(R,EN,p,d,have);if(d2){const f=f0+df*u;yl+=(read(L,EN,p,d2,have)-yl)*f;yr+=(read(R,EN,p,d2,have)-yr)*f}
      l+=(yl-l)*A;r+=(yr-r)*A;const x=X[i],y=Y[i];
      const u1=sat(e*(x+pp*.5*(y-x))+fb*(l+pp*(r-l))),u2=sat(e*y*(1-pp)+fb*(r+pp*(l-r)));L[p]=u1>1e-15||u1<-1e-15?u1:0;R[p]=u2>1e-15||u2<-1e-15?u2:0;const q=Math.max(u1,-u1,u2,-u2);if(q>mx)mx=q;
      X[i]=x*g+l*h;Y[i]=y*g+r*h;if(++p===EN)p=0;if(have<EN)have++}
    ES[0]=nz(l);ES[1]=nz(r);ew=p;eq=mx*wet(z[EMIX])>.003?0:eq+n}

  /* ---- 5 reverb: early diffusion, then 16 delays with a Hadamard matrix (no loss) and a loss for each delay, so that the level falls by 60 dB in the time Decay ---- */
  const MS=[29.7,33.1,36.9,40.3,43.7,47.9,51.3,55.7,59.3,63.1,67.9,71.9,77.3,83.9,89.1,97.3],RN=Math.ceil(.0973*sr)+4*B,RB=MS.map(()=>new Float32Array(RN)),RL=Float64Array.from(MS),R1=new Float64Array(16),RG=new Float64Array(16),RD=new Float64Array(16),RS=new Float64Array(16),V=new Float64Array(16*B);
  const AL=[[4.7,3.6,12.7,9.3],[4.9,3.9,12.1,8.9]].map(c=>c.map(x=>Math.round(x*sr/1e3))),AB=AL.map(c=>c.map(n=>new Float32Array(n))),AP=AL.map(c=>c.map(()=>0)),AG=[.7,.7,.6,.6];
  const PN=Math.ceil(HI[PRE]*sr)+4*B,PB=[new Float32Array(PN),new Float32Array(PN)],PT=tap(),XR=new Float64Array(B),YR=new Float64Array(B),GL=1-Math.exp(-B/sr/.25);let pw=0,phave=0,rw=0,rq=1e12,rn=0,rset=0; // RG, RD: gain and damping of each delay, rn: level of the output
  function reverb(n,w0,w1){
    const r0=rset?rn:0;steer(PT,Math.max(2,Math.round(t[PRE]*sr)));
    // size: the delays glide to their new length. In rest, a length is a whole number
    let moved=!rset;for(let j=0;j<16;j++){const to=Math.round(MS[j]*.001*sr*(.2+.8*t[SIZE]));RL[j]=rset?R1[j]:to;const d=to-RL[j];R1[j]=Math.abs(d)<.02?to:RL[j]+d*GL;if(d)moved=true}
    if(moved||a[DECAY]!==z[DECAY]||a[DAMP]!==z[DAMP]){const T=z[DECAY],q=1/(T*(1-.95*z[DAMP]))-1/T;let s=0;for(let j=0;j<16;j++){const l=-6.907755*R1[j]/sr,g=Math.exp(l/T),r=Math.exp(l*q);RG[j]=g;RD[j]=(1-r)/(1+r);s+=g*g}rn=.29*(1-s/16)**.4;rset=1}
    const e0=PT[0],de=(PT[1]-e0)/n,e2=PT[2],f0=PT[3],df=(PT[4]-f0)/n,dw=(w1-w0)/n;let mx=0,p=pw;
    for(let c=0;c<2;c++){const x=ch[c],b=PB[c],o=c?YR:XR;let hv=phave;p=pw;for(let i=0;i<n;i++){const u=i+1,v=x[i]*(w0+dw*u),d=e0+de*u;b[p]=v>1e-15||v<-1e-15?v:0;let y=read(b,PN,p,d,hv);if(e2)y+=(read(b,PN,p,e2,hv)-y)*(f0+df*u);o[i]=y;if(++p===PN)p=0;if(hv<PN)hv++;const q=v<0?-v:v;if(q>mx)mx=q}
      for(let j=0;j<4;j++){const b=AB[c][j],N=b.length,g=AG[j];let q=AP[c][j];for(let i=0;i<n;i++){const d=b[q],v=o[i]+g*d;b[q]=v>1e-15||v<-1e-15?v:0;o[i]=d-g*v;if(++q===N)q=0}AP[c][j]=q}if(c)phave=hv}pw=p;
    for(let j=0;j<16;j++){const b=RB[j],d0=RL[j],d1=R1[j],g=RG[j],h=RD[j],k=1-h,o=j*B;let s=RS[j];
      if(d0===d1&&d0===(d0|0)){let q=rw-d0;if(q<0)q+=RN;for(let i=0;i<n;i++){s=b[q]*k+s*h;V[o+i]=s*g;if(++q===RN)q=0}}
      else for(let i=0;i<n;i++){const d=d0+(d1-d0)*(i+1)/n,I=d|0,r=d-I;let q=rw+i-I;if(q<0)q+=RN;else if(q>=RN)q-=RN;const q1=q?q-1:RN-1;s=(b[q]+(b[q1]-b[q])*r)*k+s*h;V[o+i]=s*g}RS[j]=nz(s)}
    const g0=1+(dry(a[RMIX])-1)*w0,dg=(1+(dry(z[RMIX])-1)*w1-g0)/n,h0=wet(a[RMIX])*w0*(r0||rn),dh=(wet(z[RMIX])*w1*rn-h0)/n;
    for(let i=0;i<n;i++){let l=0,r=0;for(let j=0;j<16;j+=4){const o=j*B+i;l+=V[o]-V[o+2*B];r+=V[o+B]-V[o+3*B]}const g=g0+dg*(i+1),h=h0+dh*(i+1);X[i]=X[i]*g+l*h;Y[i]=Y[i]*g+r*h;const q=Math.max(l,-l,r,-r)*rn;if(q>mx)mx=q}
    for(let s=1;s<16;s*=2)for(let j=0;j<16;j++)if(!(j&s)){const o=j*B,q=(j+s)*B;for(let i=0;i<n;i++){const u=V[o+i],v=V[q+i];V[o+i]=u+v;V[q+i]=u-v}}
    for(let j=0;j<16;j++){const b=RB[j],o=j*B,x=j&1?YR:XR,g=j&2?-1:1;let q=rw;for(let i=0;i<n;i++){const v=.25*V[o+i]+g*x[i];b[q]=v>1e-15||v<-1e-15?v:0;if(++q===RN)q=0}}
    rw+=n;if(rw>=RN)rw-=RN;rq=mx*wet(z[RMIX])>.003?0:rq+n}

  /* ---- all together ---- */
  const run5=[filter,distort,swirl,delay,reverb];
  const wipe=[()=>{clear(FS);fg=0},()=>{DH.forEach(clear);DU.forEach(clear);clear(DL);dComp=0},()=>{CB.forEach(clear);PS.forEach(clear);PC.fill(0);MP.fill(-1)},()=>{have=0;clear(ES);ET.fill(0);eq=1e12},()=>{RB.forEach(clear);AB.forEach(c=>c.forEach(clear));clear(RS);phave=0;PT.fill(0);rset=0;rq=1e12}];
  // types: a switched-off effect takes its new type at once
  const ty=[i=>{fType=i;if(!act[0])for(let k=0;k<3;k++)FW[k]=k===i?1:0},i=>{dType=i;if(!act[1]){dNow=i;dF=1;dComp=0}},i=>{mType=i;if(!act[2])mF=i}],TY=[['lp','hp','bp'],['soft','hard','fold'],['chorus','phaser']],KEY='fdmer';
  const lim=(i,v)=>v<LO[i]?LO[i]:v>HI[i]?HI[i]:v,alive=()=>{live=0;for(let e=0;e<5;e++)if(on[e]||act[e])live=1};
  return{names,base,
    mem:()=>[FS,DL,...DH,...DU,...CB,...PS,ES,...EB,RS,...RB,...PB,...AB.flat()], // for the tests
    // o: {fOn, fType, fCut, …}. Unknown names and wrong values have no effect
    set(o){for(let i=0;i<N;i++){const v=o[names[i]];if(typeof v==='number'&&v===v)base[i]=t[i]=lim(i,v)}for(let e=0;e<5;e++){const k=KEY[e],s=o[k+'On'];if(s!==undefined)on[e]=s?1:0;if(e<3){const i=TY[e].indexOf(o[k+'Type']);if(i>=0)ty[e](i)}}alive()},
    live:()=>live,
    // the sound goes on without a new note: the delay or the reverb still have something to play
    ring:()=>live&&((on[3]&&eq<ET[1]+.05*sr)||(on[4]&&rq<(t[PRE]+.1)*sr))?1:0,
    clear(){for(const f of wipe)f()},
    // L, R: signal, changed in its place. V: values with modulation, one line of N for each of its rows blocks; after the last line the values stay
    run(L,R,V,rows){const len=L.length;
      for(let o=0,q=0;o<len;o+=B,q++){const n=Math.min(B,len-o);
        if(!V)for(let i=0;i<N;i++)t[i]=base[i];else if(q<rows)for(let i=0;i<N;i++){const v=V[q*N+i];if(v===v)t[i]=lim(i,v)}
        for(let i=0;i<N;i++){a[i]=z[i];const d=t[i]-z[i];z[i]=d<1e-6*t[i]&&d>-1e-6*t[i]?t[i]:z[i]+d*smooth[i]}
        for(let i=0;i<n;i++){const l=L[o+i],r=R[o+i];X[i]=l<1e3&&l>-1e3?l:0;Y[i]=r<1e3&&r>-1e3?r:0}
        for(let e=0;e<5;e++){const w0=w[e];if(!on[e]&&!act[e])continue;
          if(!act[e]){act[e]=1;cold[e]=e===1?4:0;for(let i=OF[e];i<OF[e+1];i++)a[i]=z[i]=t[i]} // no way from the old values
          if(cold[e])cold[e]--;else w[e]=move(w0,on[e],RAMP);run5[e](n,w0,w[e]);if(!on[e]&&!w[e]){act[e]=0;wipe[e]();alive()}}
        for(let i=0;i<n;i++){L[o+i]=X[i];R[o+i]=Y[i]}}}}}

// settings. Ids as in FX (params.js); eSync, eDiv: time of the delay from the tempo, ePp: ping-pong
export const emptyFx=()=>({...Object.fromEntries(FX.flatMap(e=>[[e.k+'On',0],...(e.types?[[e.k+'Type',Object.keys(e.types)[0]]]:[]),...e.c.map(p=>[p[0],p[7]])])),eSync:0,eDiv:'1/8',ePp:0});
const has=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k),flag=v=>v===1||v===true?1:0;
// only known fields with permitted values
export function cleanFx(o){const r=emptyFx();if(!o||typeof o!=='object')return r;
  for(const e of FX){r[e.k+'On']=flag(o[e.k+'On']);if(e.types&&has(e.types,o[e.k+'Type']))r[e.k+'Type']=o[e.k+'Type'];for(const[i,,,a,b]of e.c)if(typeof o[i]==='number'&&Number.isFinite(o[i]))r[i]=Math.max(a,Math.min(b,o[i]))}
  r.eSync=flag(o.eSync);r.ePp=flag(o.ePp);if(has(DIV,o.eDiv))r.eDiv=o.eDiv;return r}
// time of the delay in seconds: from the control, or from the tempo
export const delayTime=(s,bpm)=>s.eSync?DIV[s.eDiv]*60/bpm:s.eTime;
export const fxVals=(s,bpm)=>{const r={...s};for(const e of FX)for(const p of e.c)r[p[0]]=p[8](s[p[0]]);r.eTime=delayTime(s,bpm);return r};
