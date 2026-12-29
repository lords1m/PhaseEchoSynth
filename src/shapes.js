// Shapes for one turn of the ring.
// Kick shape w(θ): the speed of a particle changes by A·w(kθ). Pickup shape g(α): the signal is the density times g, summed around the ring.
const TAU=Math.PI*2;let ids=0;
const HK=12,HM=80,MT=512;
const tab=(n,f)=>Float32Array.from({length:n},(_,i)=>f(i/n*TAU));
function coef(t,H){const n=t.length,o=[];for(let h=0;h<=H;h++){let a=0,b=0;for(let i=0;i<n;i++){const q=(h*i%n)/n*TAU;a+=t[i]*Math.cos(q);b+=t[i]*Math.sin(q)}o.push([a/n,b/n])}return o}
const sum=(c,x,g=()=>1)=>{let v=0;for(let h=1;h<c.length;h++)v+=2*g(h)*(c[h][0]*Math.cos(h*x)+c[h][1]*Math.sin(h*x));return v};
// Kick: smooth curve with 12 harmonics, mean 0, largest value 1. hold = time (x A) at which the bunches are strongest
export function makeKick(name,t){const c=coef(t,HK),lz=h=>{const x=Math.PI*h/(HK+1);return Math.sin(x)/x},raw=tab(4096,x=>sum(c,x,lz));let m=0;for(const v of raw)m=Math.max(m,Math.abs(v));if(m<1e-3)return null;const w=raw.map(v=>v/m),t2=Float32Array.from({length:256},(_,i)=>w[i*16]);
  let best=0,hold=1.2;for(let s=.2;s<3.4;s+=.05){let e=0;for(let h=1;h<=20;h++){let a=0,b=0;for(let i=0;i<256;i++){const q=i/256*TAU+s*t2[i];a+=Math.cos(h*q);b+=Math.sin(h*q)}e+=(a*a+b*b)/65536}if(e>best*1.02){best=e;hold=s}}
  return{id:++ids,name,w,t:t2,hold}}
// Pickup: Fourier values G_h = ∫ g(α) e^{ihα} dα, with the same loudness for all shapes
export function makeMask(name,t){const c=coef(t,HM),g=new Float32Array(2*(HM+1));let s=0,r=0;for(let h=1;h<=HM;h++){const e=(c[h][0]**2+c[h][1]**2)/h;if(h<=40){s+=1/h;r+=e}}if(r<1e-9)return null;const k=Math.sqrt(s/r);for(let h=1;h<=HM;h++){g[2*h]=c[h][0]*k;g[2*h+1]=c[h][1]*k}return{id:++ids,name,g}}
// height of the pickup contour (0..1) for 360 angles, with the pickup width
export function contour(mask,w,out){let lo=1e9,hi=-1e9;w=Math.max(w,.017);const E=Float32Array.from({length:HM+1},(_,h)=>Math.exp(-.5*(h*w)**2));for(let i=0;i<360;i++){const x=i/360*TAU;let v=0;for(let h=1;h<=HM;h++)v+=E[h]*(mask?mask.g[2*h]*Math.cos(h*x)+mask.g[2*h+1]*Math.sin(h*x):Math.cos(h*x));out[i]=v;lo=Math.min(lo,v);hi=Math.max(hi,v)}for(let i=0;i<360;i++)out[i]=(out[i]-lo)/(hi-lo);return out}
const K={saw:['Sawtooth',x=>(Math.PI-x)/Math.PI],square:['Square',x=>x<Math.PI?1:-1],pulse:['Pulse',x=>{const d=x-Math.PI;return-d*Math.exp(-.5*(d/.38)**2)}],two:['Double wave',x=>Math.sin(x)+.75*Math.sin(3*x)]};
export const KICKS={sine:null};for(const k in K)KICKS[k]=makeKick(K[k][0],tab(MT,K[k][1]));
export const KNAME={sine:'Sine',...Object.fromEntries(Object.entries(K).map(([k,v])=>[k,v[0]]))};
// a voice: resonances at fixed positions on the ring (correct near A3)
const voice=F=>{const a=[];for(let h=1;h<=40;h++){let e=0;for(const[f,b,g]of F)e+=g/(1+((h*220-f)/b)**2);a.push(e)}return tab(MT,x=>{let v=0;a.forEach((e,i)=>v+=e*Math.cos((i+1)*x+.9*Math.sin(i*1.7)));return v})};
const near=(x,c,w)=>{const d=Math.abs((x-c+Math.PI*3)%TAU-Math.PI);return Math.exp(-.5*(d/w)**2)};
const P={heads:['Two heads',tab(MT,x=>near(x,0,.03)+near(x,Math.PI/2,.03))],half:['Half ring',tab(MT,x=>Math.cos(x)>0?1:0)],organ:['Organ',tab(MT,x=>Math.cos(x)+.7*Math.cos(2*x)+.8*Math.cos(3*x)+.55*Math.cos(4*x)+.45*Math.cos(6*x)+.4*Math.cos(8*x))],
  va:['Voice A',voice([[730,90,1],[1090,110,.7],[2440,160,.3]])],vo:['Voice O',voice([[400,70,1],[800,90,.55],[2600,160,.08]])],vi:['Voice I',voice([[280,60,1],[2250,130,.55],[2900,170,.4]])]};
export const MASKS={point:null};for(const k in P)MASKS[k]=makeMask(...P[k]);
export const MNAME={point:'Point',...Object.fromEntries(Object.entries(P).map(([k,v])=>[k,v[0]]))};
// one period from a sound file: loudest part, pitch from the autocorrelation, average of some periods
export function period(x,sr){const n=4096;if(x.length<n)throw Error('This sound is too short.');let at=0,mx=-1;for(let i=0;i+n<=x.length;i+=1024){let e=0;for(let k=0;k<n;k+=4)e+=x[i+k]**2;if(e>mx){mx=e;at=i}}if(mx<1e-6)throw Error('This sound is silent.');
  const lo=Math.floor(sr/1000),hi=Math.min(n>>1,Math.floor(sr/45)),A=new Float32Array(hi+2);let e0=0;for(let i=0;i<n/2;i++)e0+=x[at+i]**2;for(let l=lo;l<=hi;l++){let s=0,e=0;for(let i=0;i<n/2;i++){s+=x[at+i]*x[at+i+l];e+=x[at+i+l]**2}A[l]=s/Math.sqrt(e0*e+1e-12)}let mxa=0;for(let l=lo;l<=hi;l++)mxa=Math.max(mxa,A[l]);let L=lo;for(let l=lo+1;l<hi;l++)if(A[l]>=.92*mxa&&A[l]>=A[l-1]&&A[l]>=A[l+1]){L=l;break}
  const y=A[L-1],z=A[L],w=A[L+1],d=y-2*z+w,T=L+(d?.5*(y-w)/d:0),c=Math.max(1,Math.min(6,Math.floor(n/2/T))),o=new Float32Array(MT);for(let i=0;i<MT;i++){let v=0;for(let k=0;k<c;k++){const p=at+(k+i/MT)*T,q=p|0,u=p-q;v+=x[q]*(1-u)+x[q+1]*u}o[i]=v/c}return o}

// Partials: frequency of partial h as a multiple of the pitch. 0 % = harmonic (1, 2, 3 …), 100 % = the body. Between them, each partial glides on a logarithmic scale.
const list=f=>Float64Array.from({length:HM+1},(_,h)=>h?f(h):0),plate=(()=>{const a=[],q=1.4**2;for(let m=1;m<40;m++)for(let n=1;n<40;n++)a.push((m*m+n*n*q)/(1+q));return a.sort((x,y)=>x-y)})(); // supported plate, sides 1.4 : 1
const DRUM='1000 1593 2136 2295 2653 2917 3155 3500 3598 3647 4059 4132 4230 4601 4610 4832 4903 5084 5131 5412 5540 5553 5651 5977 6019 6153 6163 6209 6483 6529 6669 6746 6849 6944 7071 7169 7325 7402 7468 7515 7605 7665 7859 7893 8071 8131 8157 8157 8314 8450 8645 8652 8660 8768 8781 8820 8999 9130 9168 9220 9239 9391 9464 9541 9612 9671 9679 9808 9988 10077 10092 10092 10121 10127 10186 10369 10569 10569 10575 10608'.split(' ').map(v=>v/1000); // zeros of the Bessel functions
const BELL=[.5,1,1.2,1.5,2,2.5,2.67,3,4,5.33,6.7,8.2]; // hum, prime, tierce, quint, nominal … typical tuned church bell
const BAR=[4.73004,7.8532,10.99561,14.13717];
const BODY={string:['Stiff string',list(h=>h*Math.sqrt((1+.002*h*h)/1.002))],bar:['Metal bar',list(h=>((BAR[h-1]||(h+.5)*Math.PI)/BAR[0])**2)],plate:['Metal plate',list(h=>plate[h-1])],drum:['Drumhead',list(h=>DRUM[h-1])],bell:['Bell',list(h=>BELL[h-1]||8.2*((h-3)/9)**1.4)]};
export const BNAME=Object.fromEntries(Object.entries(BODY).map(([k,v])=>[k,v[0]]));
export const ratios=(kind,a)=>a?list(h=>h**(1-a)*BODY[kind][1][h]**a):null;
// the same for the modulation: ln(ratio / h) at 100 %, then ratio = h · exp(a · body)
export const body=kind=>list(h=>Math.log(BODY[kind][1][h]/h));
