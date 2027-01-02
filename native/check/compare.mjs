// The C++ engine against src/engine.js: both play the same messages, the error must stay below −80 dB of the signal (RMS).
// node native/check/compare.mjs <path of pes-render> [name of a scene]
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';import {fileURLToPath} from 'node:url';
import * as E from '../../src/engine.js';import {rig,SCENES} from '../../scripts/reference.mjs';import {P,FX,v0} from '../../src/params.js';import {KICKS,MASKS,ratios,body} from '../../src/shapes.js';import {DST,cleanMod} from '../../src/mod.js';import {makeFx,emptyFx,fxVals,delayTime} from '../../src/fx.js';
const LIMIT=-80,base=Object.fromEntries(P.map(p=>[p[0],p[7]]));
// settings as src/sim.js sends them
const set=(ui={},{con=[],lfo=[],env=[],mac=[],fx={},bpm=120,form='sine',mask='point',kind='bell',...o}={})=>{const s={...base,...ui},m=cleanMod({lfo,env,mac,con:con.map((c,i)=>({id:i+1,amt:1,curve:0,via:'',on:1,...c}))}),f={...emptyFx(),...fx};
  return{set:{...Object.fromEntries(P.filter(p=>p[0]!=='str').map(p=>[p[0],p[8](s[p[0]])])),lor:0,width:.15,breath:.4,lift:.5,rep:1,keep:1,form:KICKS[form],mask:MASKS[mask],part:s.str?{id:1+Math.round(s.str*1000),r:ratios(kind,s.str)}:null,body:m.con.some(c=>c.dst==='str')?body(kind):null,bpm,ui:{...s,...f,eTime:delayTime(f,bpm)},mod:m,fx:fxVals(f,bpm),...o}}};
const hit=(o={})=>({hit:{ring:0,f:130.8,k:1,a:3,fresh:1,...o}});
const steps=o=>Array.from({length:16},(_,i)=>o[i]||null);
const more={
  echo(r){r.msg(set({echo:1,etime:.5,ek:2}));r.msg(hit());r.run(1.3);r.msg(set({echo:.6,etime:.3,ek:3,temp:.15}));r.msg(hit({hold:1,f:98,k:2}));r.run(.8);r.msg({off:0});r.run(.4)},
  'echo in a melody'(r){r.msg(set({echo:.7,etime:.35,ek:2,temp:.2},{form:'saw',mask:'half'}));const ev=[];for(let i=0;i<8;i++)ev.push({t:i*.5,d:.4,ring:i%3,f:130.8*2**(i%5/12),a:2+i%3});r.msg({song:{id:3,sp:2,len:4,ev}});r.run(2.6)},
  modulation(r){r.msg(set({},{lfo:[{rate:3.1},{sync:1,div:'1/8',shape:'tri',mode:'retrig'},{rate:7,shape:'smooth',fade:.3}],env:[{a:.05,d:.3,s:.3,r:.2},{delay:.1,a:.2,curve:-.5}],mac:[{v:.4}],con:[{src:'lfo1',dst:'pick',amt:.4},{src:'lfo2',dst:'pitch',amt:.05},{src:'env1',dst:'flow',amt:-.4},{src:'env2',dst:'bright',amt:-.5},{src:'mac1',dst:'halt',amt:-.3},{src:'rnd',dst:'level',amt:.2},{src:'lfo3',dst:'width',amt:.6},{src:'lfo3',dst:'c1',amt:.5},{src:'vel',dst:'forget',amt:.2,curve:.5},{src:'lfo1',dst:'vol',amt:.1,via:'env1'},{src:'key',dst:'lfo1.rate',amt:.3}]}));
    r.msg({seq:{ring:0,f:65.4,len:15/120,steps:steps({0:{k:1,a:4},3:{k:2,a:1.2},6:{k:1,a:2.5},9:{k:3,a:1.5},12:{k:1,a:3}})}});r.run(1.9);r.msg(hit({hold:1,f:98}));r.run(.5);r.msg({seq:null});r.msg({off:0});r.run(.4)},
  'modulated cloud'(r){r.msg(set({num:3,gap:.1},{lfo:[{rate:2},{rate:.7,shape:'hold'}],con:[{src:'lfo1',dst:'temp',amt:.5},{src:'lfo2',dst:'num',amt:.4},{src:'rnd',dst:'gap',amt:.3},{src:'vel',dst:'force',amt:.3},{src:'lfo1',dst:'echo',amt:.6},{src:'rnd',dst:'etime',amt:.2}]}));
    const ev=[];for(let i=0;i<12;i++)ev.push({t:i*.25,d:.3,ring:i%5,f:130.8*2**((i*5%12)/12),a:1.6+i%3,v:.3+i%4*.2});r.msg({song:{id:1,sp:2,len:4,ev}});r.run(2.2)},
  'partial shift'(r){r.msg(set({str:.6}));r.msg(hit({hold:1}));r.run(.5);r.msg({off:0});r.msg(set({str:.3},{kind:'plate',mask:'vo'}));r.msg(hit({k:2,f:82}));r.run(.6)},
  'modulated partial shift'(r){r.msg(set({str:.3},{kind:'drum',lfo:[{rate:2.3}],con:[{src:'lfo1',dst:'str',amt:.5},{src:'lfo1',dst:'flow',amt:-.3}]}));r.msg(hit({hold:1}));r.run(.6);r.msg(hit({ring:1,f:165,hold:1}));r.run(.5)},
  expression(r){r.msg(set({temp:.2},{con:[{src:'press',dst:'pick',amt:-.3},{src:'bend',dst:'width',amt:.5},{src:'timb',dst:'bright',amt:.4}]}));const x=[];for(let i=0;i<40;i++)x.push(i*.05,Math.sin(i/5)*2,.5+.4*Math.sin(i/3),.5+.4*Math.cos(i/7));r.msg({song:{id:1,sp:2,len:4,ev:[{t:0,d:1.5,ring:0,f:130.8,a:3,x},{t:.5,d:1.5,ring:1,f:196,a:3,x},{t:1,d:1.5,ring:2,f:261.6,a:3}]}});r.run(1.8)},
  effects(r){r.msg(set({},{fx:{fOn:1,fCut:2500,fRes:.4,dOn:1,dDrive:12,mOn:1,eOn:1,eSync:1,eDiv:'1/8',rOn:1,rMix:.3},lfo:[{rate:1.5}],con:[{src:'lfo1',dst:'fCut',amt:.3},{src:'lfo1',dst:'eTime',amt:.1}]}));r.msg(hit());r.run(.9);r.msg(set({},{fx:{fOn:1,fType:'hp',dOn:1,dType:'fold',mOn:1,mType:'phaser',eOn:1,ePp:1,rOn:1}}));r.msg(hit({k:2}));r.run(.9)},
  'high sample rate'(r){r.msg(set({num:2,gap:.4},{form:'pulse',mask:'organ'}));r.msg(hit());r.run(.5)},
  'kicks on a state'(r){r.msg(set({forget:.3,flow:.6},{form:'two'}));r.msg(hit());for(const k of[2,3,1,4]){r.run(.21);r.msg({hit:{ring:0,k,a:1.2,f:130.8}})}r.run(.3);r.msg(set({flow:-.8,forget:.1}));r.msg({hit:{ring:0,k:2,a:1.5,f:110}});r.run(.5)}};
const ALL={...SCENES,...more},RATE={steps:44100,'high sample rate':96000},withFx=n=>n==='effects';
const plain=x=>ArrayBuffer.isView(x)?Array.from(x,v=>Number.isFinite(v)?v:0):x;
function play(name){const sr=RATE[name]||48000,r=rig(E,sr,withFx(name)?makeFx(sr):undefined),msgs=[],msg=r.msg,run=r.run;
  r.msg=m=>{msgs.push({msg:JSON.parse(JSON.stringify(m,(k,v)=>k==='w'?undefined:plain(v)))});msg(m)};r.run=(s,n=128)=>{msgs.push({run:Math.round(s*sr/n),n});run(s,n)};ALL[name](r);
  const n=r.out.reduce((s,b)=>s+b.length,0),o=new Float32Array(n);let at=0;for(let i=0;i<r.out.length;i+=2){const[L,R]=[r.out[i],r.out[i+1]];for(let k=0;k<L.length;k++){o[at++]=L[k];o[at++]=R[k]}}
  return{json:JSON.stringify({sr,fx:withFx(name),msgs}),out:o}}
// largest difference of the tables and texts
function tables(o){const e=[],far=(n,a,b,t)=>{let d=0;if(a.length!==b.length)return e.push(`${n}: ${a.length} values, not ${b.length}`);for(let i=0;i<a.length;i++)d=Math.max(d,Math.abs(a[i]-b[i]));if(d>t)e.push(`${n}: ${d}`)};
  for(const k in o.kicks){far('kick '+k,o.kicks[k].t,KICKS[k].t,1e-6);far('hold '+k,[o.kicks[k].hold],[KICKS[k].hold],1e-9)}for(const k in o.masks)far('mask '+k,o.masks[k],MASKS[k].g,2e-6);for(const k in o.ratios)far('ratios '+k,o.ratios[k],ratios(k,.6),1e-9);
  if(o.targets.length!==DST.length)e.push('number of targets');DST.forEach((d,i)=>{const a=o.targets[i],b=[d.id,d.name,d.p[3],d.p[4],d.p[6]?1:0,d.p[7]];if(JSON.stringify(a)!==JSON.stringify(b))e.push(`target ${a} ≠ ${b}`)});
  const text=(n,p)=>o.texts[n]?.forEach((t,i)=>{const w=p[5](v0(p,i/200));if(t!==w)e.push(`text ${n} ${i}: "${t}" ≠ "${w}"`)});DST.forEach(d=>text(d.name,d.p));FX.flatMap(x=>x.c).forEach(p=>text(p[0],p));return e}
if(!isMainThread){const r=play(workerData);parentPort.postMessage(r)}
else{const exe=path.resolve(process.argv[2]||''),only=process.argv[3],exec=promisify(execFile),dir=fs.mkdtempSync(path.join(os.tmpdir(),'pes-'));let bad=0;
  const t=tables(JSON.parse((await exec(exe,['shapes'],{maxBuffer:1e8})).stdout));console.log(t.length?`tables and texts: ${t.length} differences\n  `+t.slice(0,20).join('\n  '):'tables and texts: equal');bad+=t.length;
  const one=async name=>{const r=await new Promise((ok,no)=>new Worker(fileURLToPath(import.meta.url),{workerData:name}).on('message',ok).on('error',no)),f=path.join(dir,name.replace(/ /g,'-'));fs.writeFileSync(f+'.json',r.json);await exec(exe,['scene',f+'.json',f+'.wav']);
    const b=fs.readFileSync(f+'.wav'),x=new Float32Array(b.buffer.slice(b.byteOffset+44,b.byteOffset+b.length)),y=r.out;let s=0,d=0,first=-1;const q=Math.min(x.length,y.length);for(let i=0;i<q;i++){s+=y[i]**2;d+=(x[i]-y[i])**2;if(first<0&&Math.abs(x[i]-y[i])>1e-3)first=i>>1}
    const db=10*Math.log10(d/s+1e-30),ok=db<LIMIT&&x.length===y.length&&s/q>1e-6;if(!ok)bad++;return`${ok?'ok  ':'FAIL'} ${name.padEnd(26)} ${db.toFixed(1)} dB   signal ${(10*Math.log10(s/q)).toFixed(1)} dBFS, ${(y.length/2)} samples${ok?'':`, lengths ${x.length/2}/${y.length/2}, first difference at ${first}`}`};
  const names=Object.keys(ALL).filter(n=>!only||n===only),out=[];let i=0;await Promise.all(Array.from({length:Math.min(4,os.cpus().length)},async()=>{while(i<names.length){const k=i++;out[k]=await one(names[k])}}));console.log(out.join('\n'));fs.rmSync(dir,{recursive:true});console.log(bad?`${bad} errors`:`all below ${LIMIT} dB`);process.exitCode=bad?1:0}
