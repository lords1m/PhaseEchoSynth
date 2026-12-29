// Reader for Standard MIDI Files: notes in beats, with voices for the rings of the engine
let ids=0;
const VOICES=12;
export function readMidi(u8,name=''){const d=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);let p=0;const str=n=>{let s='';for(let i=0;i<n;i++)s+=String.fromCharCode(d.getUint8(p++));return s},vl=()=>{let v=0,b;do{b=d.getUint8(p++);v=v<<7|b&127}while(b&128);return v};
  if(str(4)!=='MThd')throw Error('This is not a MIDI file.');const hl=d.getUint32(p);p+=4;const h0=p;p+=2;const nt=d.getUint16(p);p+=2;const div=d.getUint16(p);p=h0+hl;if(div&0x8000)throw Error('This MIDI file uses SMPTE time.');
  const notes=[],tempo=[],msgs=[];let title='',sig=4,end=0;
  for(let k=0;k<nt&&p<d.byteLength-8;k++){const id=str(4),L=d.getUint32(p);p+=4;const e=p+L;if(id!=='MTrk'){p=e;continue}let t=0,st=0;
    while(p<e){t+=vl();let b=d.getUint8(p);if(b&128){p++;if(b<240)st=b}else b=st;
      if(b===255){const ty=d.getUint8(p++),n=vl(),q=p;if(ty===81)tempo.push([t,d.getUint8(p)<<16|d.getUint8(p+1)<<8|d.getUint8(p+2)]);else if(ty===88)sig=d.getUint8(p)*4/2**d.getUint8(p+1);else if(ty===3&&!title){title=str(n)}else if(ty===47)end=Math.max(end,t);p=q+n;continue}
      if(b===240||b===247){p+=vl();continue}const c=b&15,m=b>>4,x=d.getUint8(p++),y=m===12||m===13?0:d.getUint8(p++);msgs.push({t,c,m:m===9&&!y?8:m,x,y,i:msgs.length})}
    p=e}
  // channels in time order (all tracks): pedal, and for MPE the bend, pressure and timbre of each note
  msgs.sort((a,b)=>a.t-b.t||a.i-b.i);
  const ch=Array.from({length:16},()=>({bend:0,range:2,press:-1,timbre:.5,rpn:[127,127],ped:false,open:new Map(),sus:[]}));
  // MPE: the configuration message (RPN 6) on channel 1 or 16 declares the member channels
  let mpe=false;const zone=(m,n)=>{if(!n)return;mpe=true;const from=m?15-n:1;for(let i=from;i<from+n&&i<16;i++)if(i>=0)ch[i].range=48};
  const manager=c=>mpe&&(c===0||c===15),state=c=>[c.bend*c.range,c.press,c.timbre];
  const note=(c,t)=>{for(const n of ch[c].open.values()){const v=state(ch[c]),x=n.x;if(v.some((q,i)=>q!==x[x.length-3+i])){const at=Math.max(n.t,t);if(x[x.length-4]===at)x.splice(-3,3,...v);else x.push(at,...v)}}};
  const stop=(n,t)=>{n.d=Math.max(1,t-n.t)},lift=(c,t)=>{for(const n of c.sus)stop(n,t);c.sus=[]};
  for(const{t,c,m,x,y}of msgs){const C=ch[c];
    if(m===14){C.bend=((y<<7|x)-8192)/8192;note(c,t)}
    else if(m===13){C.press=x/127;note(c,t)}
    else if(m===11){if(x===101)C.rpn[0]=y;else if(x===100)C.rpn[1]=y;
      else if(x===6&&!C.rpn[0]){if(C.rpn[1]===0)C.range=y;else if(C.rpn[1]===6&&(c===0||c===15))zone(c===15,y)}
      else if(x===74){C.timbre=y/127;note(c,t)}
      else if(x===64)for(const i of manager(c)?ch.keys():[c]){ch[i].ped=y>=64;if(y<64)lift(ch[i],t)}}
    else if((m===8||m===9)&&(c!==9||mpe)){
      // the same key again ends the note that the pedal holds
      for(const o of ch)o.sus=o.sus.filter(n=>m!==9||n.n!==x||(stop(n,t),false));
      const o=C.open.get(x);if(o){C.open.delete(x);o.up=t;if(C.ped)C.sus.push(o);else stop(o,t)}
      if(m===9){const n={t,d:0,up:0,n:x,v:y,c,x:[t,...state(C)]};notes.push(n);C.open.set(x,n)}}}
  const last0=msgs.length?msgs[msgs.length-1].t:0;for(const C of ch){for(const n of C.open.values()){stop(n,last0);n.up=last0}lift(C,last0)}
  if(!notes.length)throw Error('This MIDI file has no notes.');
  // all tempo changes become beats at the first tempo
  tempo.sort((a,b)=>a[0]-b[0]);if(!tempo.length||tempo[0][0]>0)tempo.unshift([0,500000]);const u0=tempo[0][1],beat=t=>{let s=0;for(let i=0;i<tempo.length&&tempo[i][0]<t;i++)s+=(Math.min(t,tempo[i+1]?.[0]??t)-tempo[i][0])*tempo[i][1]/u0;return s/div};
  // ring 0 gets the channel with the highest notes. With MPE each note has its own channel: then it gets the highest note.
  const mean=new Map();for(const n of notes){const m=mean.get(n.c)||[0,0];m[0]+=n.n;m[1]++;mean.set(n.c,m)}const lead=[...mean].sort((a,b)=>b[1][0]/b[1][1]-a[1][0]/a[1][1])[0][0];
  const top=n=>mpe?n.top:n.c===lead;
  notes.sort((a,b)=>a.t-b.t||(b.c===lead)-(a.c===lead)||b.n-a.n);
  if(mpe){let on=[];for(let i=0;i<notes.length;i++){const n=notes[i];on=on.filter(o=>o.up>n.t);n.top=on.every(o=>o.n<=n.n)&&(!i||notes[i-1].t!==n.t);on.push(n)}}
  const V=Array.from({length:VOICES},()=>null),ev=[];
  for(const n of notes.slice(0,8000)){const t=beat(n.t),d=Math.max(.06,beat(n.t+n.d)-t),free=i=>!V[i]||V[i].t+V[i].d<=t+.01;let r=top(n)&&free(0)?0:-1;for(let i=1;r<0&&i<VOICES;i++)if(free(i))r=i;
    // no free ring: take the oldest note whose key is up (the pedal holds it), then the oldest note
    if(r<0){const age=i=>V[i].t+(V[i].up>t?1e9:0);r=1;for(let i=2;i<VOICES;i++)if(age(i)<age(r))r=i;if(V[r].t>t-.01)continue}
    if(V[r])V[r].d=Math.min(V[r].d,Math.max(.02,t-V[r].t-.02));const e={t,d,ring:r,n:n.n,a:+(1.3*2**(Math.round(n.v/16)/4.2)).toFixed(2),v:+(n.v/127).toFixed(3)};
    const x=n.x;if(x.length>4||x[1]||x[2]>=0||x[3]!==.5)e.x=x.map((q,i)=>i%4?+q.toFixed(3):+(beat(q)-t).toFixed(3));
    V[r]=Object.assign(e,{up:beat(n.up)});ev.push(e)}
  const last=Math.max(beat(end),...ev.map(e=>e.t+e.d)),bar=sig>0?sig:4;return{id:++ids,name:title||name,bpm:Math.round(6e7/u0),bar,len:Math.max(bar,Math.ceil((last-.02)/bar)*bar),ev}}
