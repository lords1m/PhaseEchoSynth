// Writes notes as an MPE file (Standard MIDI File, lower zone: channel 1 = manager, channels 2 to 16 = one note each).
// Notes: {at, d in beats, n, v}. Pedal: [at, value]. The expression comes from velocity, pitch and length.
import fs from 'node:fs';
const T=480,RANGE=48,vl=n=>{const b=[n&127];while(n>>=7)b.unshift(n&127|128);return b},clamp=v=>Math.max(0,Math.min(127,Math.round(v)));
export function writeMpe(path,title,bpm,num4,notes,pedal=[]){
  const us=Math.round(6e7/bpm),ev=[],tx=[...Buffer.from(title)],add=(t,o,...b)=>ev.push({t:Math.round(t*T),o,b});
  add(0,0,255,3,tx.length,...tx);add(0,0,255,88,4,num4,2,24,8);add(0,0,255,81,3,us>>16,us>>8&255,us&255);
  add(0,1,176,101,0);add(0,1,176,100,6);add(0,1,176,6,15);
  for(const[at,v]of pedal)add(at,2,176,64,v);
  const freed=Array(15).fill(-1);let end=0;
  for(const n of[...notes].sort((a,b)=>a.at-b.at||a.n-b.n)){
    // the channel that is free for the longest time
    let k=0;for(let i=1;i<15;i++)if(freed[i]<freed[k])k=i;const c=k+1,off=n.at+n.d-6/T;freed[k]=off;end=Math.max(end,n.at+n.d);
    const sec=(off-n.at)*60/bpm,press=clamp(n.v*.75+10),tim=clamp(46+(n.v-64)*.7+(n.n-60)*.25),bend=s=>{const x=Math.round(8192+s/RANGE*8192);return[224|c,x&127,x>>7]};
    add(n.at,3,...bend(0));add(n.at,3,208|c,press);add(n.at,3,176|c,74,tim);add(n.at,4,144|c,n.n,n.v);
    // pressure and brightness fall slowly; long high notes get a small vibrato
    for(let s=.1;s<Math.min(sec,6);s+=.1){const at=n.at+s*bpm/60,fade=Math.exp(-s/5);add(at,5,208|c,clamp(press*(.55+.45*fade)));add(at,5,176|c,74,clamp(tim*(.6+.4*fade)));
      if(n.n>=67&&sec>1&&s>.45)add(at,5,...bend(.09*Math.min(1,(s-.45)*2)*Math.sin(2*Math.PI*4.6*(s-.45))))}
    add(off,2,128|c,n.n,0)}
  ev.sort((a,b)=>a.t-b.t||a.o-b.o);let t=0;const b=[];for(const e of ev){b.push(...vl(e.t-t),...e.b);t=e.t}b.push(...vl(Math.max(0,Math.round(end*T)-t)),255,47,0);
  const head=Buffer.from([77,84,104,100,0,0,0,6,0,0,0,1,T>>8,T&255,77,84,114,107,0,0,0,0]);head.writeUInt32BE(b.length,18);
  fs.writeFileSync(path,Buffer.concat([head,Buffer.from(b)]));console.log(path,notes.length,'notes')}
