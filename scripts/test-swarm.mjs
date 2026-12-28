// node scripts/test-swarm.mjs [pattern number]: level of each pattern, in dB for each second. npm test checks that each pattern sounds.
import {makeLive} from '../src/live.js';import {PRE,DEF,pars,freqs,parse,seqMsg} from '../src/swarm-presets.js';
export function levels(i,T=8,NP=2048){const[,p,chord,root,bpm,g]=PRE[i],S={...DEF,...p,chord,root,bpm,just:1},e=makeLive(48000,8,NP),L=new Float32Array(128),R=new Float32Array(128),o=[];let q=0,m=0,rings=0;
  e.msg({set:pars(S)});e.msg({tune:freqs(S)});e.msg({panic:1});e.msg({seq:seqMsg(S,parse(g))});
  for(let k=0;k<T*375;k++){e.render(L,R);for(let j=0;j<128;j++){q+=L[j]**2+R[j]**2;m=Math.max(m,Math.abs(L[j]),Math.abs(R[j]))}if(k%375===374){o.push(Math.round(10*Math.log10(q/2/48000+1e-12)));q=0}}
  return{db:o,peak:m,e:[...e.state().e].map(v=>+v.toFixed(2))}}
if(process.argv[1].endsWith('test-swarm.mjs')){const i=+process.argv[2],r=levels(i,14,4096);console.log(PRE[i][0].padEnd(12),r.db.join(' '),'peak',r.peak.toFixed(2),'rings',r.e.join(' '))}
