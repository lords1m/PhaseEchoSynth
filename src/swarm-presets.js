// Start values, notes and patterns of Swarm. No DOM: scripts/test-swarm.mjs reads this file too.
import {KICKS,MASKS,ratios} from './shapes.js';
const TAU=Math.PI*2;
export const DEF={fb:0,pos:90,delay:0,couple:0,iu:0,sigma:.35,bath:.4,num:1,gu:0,flow:1,k:1,str:0,kind:'bell',pick:1.1,width:.15,vol:.8,gate:0,form:'sine',mask:'point'};
export const inter=u=>Math.abs(u)<.03?0:u<0?-20*u*u:3*u; // left half repels up to 20 thresholds, right half attracts up to 3
export const CH={open:['Fifths and octaves',[1,3/2,2,9/4,3,4,9/2,6]],major:['Major chord',[1,5/4,3/2,2,5/2,3,4,5]],minor:['Minor chord',[1,6/5,3/2,2,12/5,3,4,24/5]],penta:['Minor pentatonic',[1,6/5,4/3,3/2,9/5,2,12/5,8/3]],scale:['Major scale',[1,9/8,5/4,4/3,3/2,5/3,15/8,2]],over:['Harmonic series',[1,2,3,4,5,6,7,8]]};
export const freqs=S=>{const f0=440*2**((S.root-69)/12);return CH[S.chord][1].map(r=>f0*(S.just?r:2**(Math.round(12*Math.log2(r))/12)))};
let PT=null,pk='';const part=S=>{const k=S.str?S.kind+S.str:'';if(k!==pk){pk=k;PT=ratios(S.kind,S.str)}return PT};
// own: shapes that the user draws
export const pars=(S,own={})=>({fb:S.fb,pos:S.pos,delay:S.delay,couple:S.couple,inter:inter(S.iu),sigma:S.sigma,bath:S.bath,num:S.num,gap:S.gu*S.gu*TAU,flow:S.flow,part:part(S),pick:S.pick/57.2958,width:S.width,vol:S.vol,wake:0,form:(S.form==='own'?own.form:KICKS[S.form])?.t||null,mask:(S.mask==='own'?own.mask:MASKS[S.mask])?.g||null});
export const parse=t=>{const g=Array.from({length:8},()=>Array(16).fill(null));for(const x of t.split(' ')){const[r,s,a,k]=x.split(':').map(Number);g[r-1][s-1]={a,k:k||1}}return g};
export const seqMsg=(S,grid)=>{const f=freqs(S);return{len:15/S.bpm,gate:S.gate,steps:Array.from({length:16},(_,i)=>grid.flatMap((q,r)=>q[i]?[{ring:r,f:f[r],a:q[i].a,k:q[i].k}]:[]))}};
// name, settings, notes, root, BPM, steps (ring:step:force:k), what happens
export const PRE=[
 ['First light',{fb:4,pos:60,delay:.3},'open',48,20,'1:1:1.5','Feedback: one kick, then the tone comes back and stays. Move the kicker position to 180° to damp it.'],
 ['Choir',{couple:1.5,iu:.2,bath:.6},'major',48,20,'1:1:1','Coupling: only ring 1 gets a kick. The other rings join, one after the other.'],
 ['Tides',{iu:-1,sigma:.4,bath:.05},'minor',48,30,'1:1:1.5 3:5:1.2 5:9:1.2 6:13:1','Repulsion: the density swings, and the tones pulse.'],
 ['Embers',{iu:.7,sigma:.8,bath:1.2,gate:7},'penta',48,60,'1:1:2 4:4:1.5 6:7:1.5 3:9:2 5:12:1.5 8:14:1.2','Attraction: each tone goes away, then the clump forms and the tone grows.'],
 ['Carillon',{str:1,kind:'bell',couple:1,sigma:.14,bath:1,pick:.7},'scale',60,70,'1:1:1.6 5:3:1.2 3:5:1.2 8:7:1.6 6:9:1 5:11:1.2 2:13:1.2 4:15:.8','Partials of a bell, with a little coupling.'],
 ['Engine room',{fb:5,pos:30,delay:.05,sigma:1.4,bath:3,gate:1.6,form:'saw',mask:'heads',pick:1.6},'penta',33,112,'1:1:5 1:4:3 1:7:5 4:9:4 1:11:3 3:13:4 5:15:3 6:16:2','Fast rings: a large speed spread makes the feedback quick enough for a bass line.'],
 ['Split choir',{num:3,gu:1.1,sigma:.12,couple:.8,bath:.1,pick:.7},'over',36,50,'1:1:2 2:5:1.5 3:7:1.5 5:9:1.2 4:11:1.5 7:13:1','Three speed groups: each tone goes away and returns.'],
 ['Echo steps',{sigma:.35,bath:0,pick:.8},'open',45,75,'1:1:1.5 1:5:.6:2 3:3:1.5 3:7:.6:2 5:9:1.5 5:13:.6:2','No forces: a second kick with k = 2 brings an echo, as in the Nachhall-Ring.'],
 ['Swarm',{fb:2.5,pos:45,delay:.25,couple:1.5,iu:.3,bath:.7,mask:'va'},'open',45,20,'1:1:2 4:9:1','All forces together: two kicks, and the sound develops alone.']];
export const SOFT={iu:.6,sigma:1,bath:2.5,couple:.3,pick:.8};
