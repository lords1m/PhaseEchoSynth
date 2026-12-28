// Reader for Standard MIDI Files: notes in beats, with voices for the rings of the engine
let ids=0;
export function readMidi(u8,name=''){const d=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);let p=0;const str=n=>{let s='';for(let i=0;i<n;i++)s+=String.fromCharCode(d.getUint8(p++));return s},vl=()=>{let v=0,b;do{b=d.getUint8(p++);v=v<<7|b&127}while(b&128);return v};
  if(str(4)!=='MThd')throw Error('This is not a MIDI file.');const hl=d.getUint32(p);p+=4;const h0=p;p+=2;const nt=d.getUint16(p);p+=2;const div=d.getUint16(p);p=h0+hl;if(div&0x8000)throw Error('This MIDI file uses SMPTE time.');
  const notes=[],tempo=[];let title='',sig=4,end=0;
  for(let k=0;k<nt&&p<d.byteLength-8;k++){const id=str(4),L=d.getUint32(p);p+=4;const e=p+L;if(id!=='MTrk'){p=e;continue}let t=0,st=0;const open=new Map();
    while(p<e){t+=vl();let b=d.getUint8(p);if(b&128){p++;if(b<240)st=b}else b=st;
      if(b===255){const ty=d.getUint8(p++),n=vl(),q=p;if(ty===81)tempo.push([t,d.getUint8(p)<<16|d.getUint8(p+1)<<8|d.getUint8(p+2)]);else if(ty===88)sig=d.getUint8(p)*4/2**d.getUint8(p+1);else if(ty===3&&!title){title=str(n)}else if(ty===47)end=Math.max(end,t);p=q+n;continue}
      if(b===240||b===247){p+=vl();continue}const c=b&15,m=b>>4,x=d.getUint8(p++),y=m===12||m===13?0:d.getUint8(p++);if(m!==8&&m!==9||c===9)continue;const key=c<<7|x,o=open.get(key);if(o){o.d=t-o.t;open.delete(key)}if(m===9&&y){const n={t,d:0,n:x,v:y,c};notes.push(n);open.set(key,n)}}
    for(const o of open.values())o.d=Math.max(1,t-o.t);p=e}
  if(!notes.length)throw Error('This MIDI file has no notes.');
  // all tempo changes become beats at the first tempo
  tempo.sort((a,b)=>a[0]-b[0]);if(!tempo.length||tempo[0][0]>0)tempo.unshift([0,500000]);const u0=tempo[0][1],beat=t=>{let s=0;for(let i=0;i<tempo.length&&tempo[i][0]<t;i++)s+=(Math.min(t,tempo[i+1]?.[0]??t)-tempo[i][0])*tempo[i][1]/u0;return s/div};
  // the channel with the highest notes goes to ring 0, which the scene shows
  const mean=new Map();for(const n of notes){const m=mean.get(n.c)||[0,0];m[0]+=n.n;m[1]++;mean.set(n.c,m)}const lead=[...mean].sort((a,b)=>b[1][0]/b[1][1]-a[1][0]/a[1][1])[0][0];
  notes.sort((a,b)=>a.t-b.t||(b.c===lead)-(a.c===lead)||b.n-a.n);const V=Array.from({length:6},()=>null),ev=[];
  for(const n of notes.slice(0,8000)){const t=beat(n.t),d=Math.max(.06,beat(n.t+n.d)-t),free=i=>!V[i]||V[i].t+V[i].d<=t+.01;let r=n.c===lead&&free(0)?0:-1;for(let i=1;r<0&&i<6;i++)if(free(i))r=i;if(r<0){r=1;for(let i=2;i<6;i++)if(V[i].t<V[r].t)r=i;if(V[r].t>t-.01)continue}
    if(V[r])V[r].d=Math.min(V[r].d,Math.max(.02,t-V[r].t-.02));const e={t,d,ring:r,n:n.n,a:+(1.3*2**(Math.round(n.v/16)/4.2)).toFixed(2)};V[r]=e;ev.push(e)}
  const last=Math.max(beat(end),...ev.map(e=>e.t+e.d)),bar=sig>0?sig:4;return{id:++ids,name:title||name,bpm:Math.round(6e7/u0),bar,len:Math.max(bar,Math.ceil((last-.02)/bar)*bar),ev}}
