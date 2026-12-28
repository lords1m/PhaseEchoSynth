// Cuts "Clair de lune" out of a performance of the Suite bergamasque (MAESTRO v3.0.0, CC BY-NC-SA 4.0) and adds MPE.
// Run: node scripts/make-clair-de-lune.mjs <file.midi>
// File: maestro-v3.0.0/2006/MIDI-Unprocessed_03_R1_2006_01-05_ORIG_MID--AUDIO_03_R1_2006_04_Track04_wav.midi
import fs from 'node:fs';
import {writeMpe} from './mpe.mjs';
const FROM=474,TO=735; // seconds: the third movement
const u=fs.readFileSync(process.argv[2]),div=u.readUInt16BE(12),msgs=[];let p=14,us=5e5;
const vl=()=>{let v=0,b;do{b=u[p++];v=v<<7|b&127}while(b&128);return v};
for(let k=u.readUInt16BE(10);k--;){const e=p+8+u.readUInt32BE(p+4);p+=8;let t=0,st=0;
  while(p<e){t+=vl();let b=u[p];if(b&128){p++;if(b<240)st=b}else b=st;
    if(b===255){const ty=u[p++],n=vl();if(ty===81)us=u.readUIntBE(p,3);p+=n;continue}if(b===240||b===247){const n=vl();p+=n;continue}
    const m=b>>4,x=u[p++],y=m===12||m===13?0:u[p++];msgs.push({t,m,x,y})}}
msgs.sort((a,b)=>a.t-b.t);
const notes=[],pedal=[],open=new Map();let t0=null,down=false;
for(const e of msgs){const s=e.t*us/1e6/div;if(s<FROM||s>TO)continue;
  if((e.m===9||e.m===8)){const o=open.get(e.x);if(o){o.d=s-t0-o.at;open.delete(e.x)}if(e.m===9&&e.y){t0??=s;const n={at:s-t0,d:0,n:e.x,v:e.y};notes.push(n);open.set(e.x,n)}}
  else if(e.m===11&&e.x===64&&t0!==null&&e.y>=64!==down){down=e.y>=64;pedal.push([s-t0,down?127:0])}}
if(down)pedal.push([Math.max(...notes.map(n=>n.at+n.d)),0]);
// 60 BPM: one beat is one second of the performance
writeMpe('midi/debussy-clair-de-lune.mid','Debussy: Clair de lune',60,4,notes,pedal);
