// Patterns: name, settings, pitch (MIDI note), tempo and steps as position:pad:strength
const mod=({con,...o})=>({...o,con:con.map(([src,dst,amt,x],i)=>({id:i+1,src,dst,amt,...x}))});
export const parse=t=>{const a=Array(16).fill(null);t.split(' ').forEach(x=>{const[i,k,v]=x.split(':').map(Number);a[i]={k,a:v}});return a};
export const PR=[['Quiet trigger',{},48,60,'0:1:3 3:7:0.9'],['Echo drum',{temp:2.2,pick:3.1},36,125,'0:1:9 2:2:1.7 8:1:9 10:2:1.7'],['Ghost interval',{temp:.35,pick:.4},33,75,'0:4:4 3:6:2'],['Cross pattern',{temp:.9,pick:1.5},45,112,'0:1:6 3:3:1.2 6:2:3 8:5:1.5 11:1:5 13:4:0.9'],['Hollow bass',{temp:.5,pick:1.6,form:'square',mask:'heads'},33,118,'0:1:5 3:1:1.4 4:1:5 7:2:3 10:1:5 12:1:2.4 14:3:3'],['Talking ring',{temp:.35,pick:.8,form:'saw',mask:'va'},45,96,'0:1:4 3:2:1.5 6:1:4 8:1:6 11:3:2 14:2:3'],
 ['Split rings',{temp:.14,pick:.6,num:4,gap:1.55},40,70,'0:1:5 6:2:1.6 8:1:3.2 13:3:1.2'],['Bell tower',{temp:.12,pick:.7,str:1,kind:'bell'},57,60,'0:1:3 4:1:2.2 6:2:3 8:1:4 11:1:2 13:3:2.4'],['Gongs',{temp:.12,pick:1,num:3,gap:.9,str:1,kind:'plate'},38,54,'0:1:4 6:1:2.2 8:2:3 12:1:5'],
 ['Second wave',{temp:.3,pick:.7,echo:1.1,etime:.62,ek:2},43,60,'0:1:4 8:1:3'],
 // modulation: connections as [source, target, depth, more fields]
 ['Slow lens',{temp:.12,pick:2.4,mod:mod({lfo:[{shape:'tri',rate:.12},{rate:.05}],con:[['lfo1','pick',.4],['lfo2','width',.25]]})},45,66,'0:1:4 6:2:2.4 10:1:3 14:3:2.2'],
 ['Slingshot',{temp:.16,pick:.7,flow:.25,mod:mod({env:[{a:.004,h:.05,d:.45,s:0,r:.2,curve:.4}],con:[['env1','flow',.45],['env1','bright',-.25]]})},40,92,'0:1:5 4:2:3 7:1:4 10:3:2.4 12:1:6'],
 ['Hard and soft',{temp:.14,pick:.8,mod:mod({con:[['vel','temp',.75,{curve:.4}],['vel','bright',.5],['rnd','pick',.12]]})},43,104,'0:1:9 2:1:2 3:1:2.2 5:2:4 6:1:2 8:1:9 10:1:2.4 11:2:2 13:1:5 14:1:2'],
 ['One hand',{temp:.2,pick:3,mod:mod({mac:[{name:'Open',v:.25}],lfo:[{shape:'sine',sync:1,div:'1/8T',mode:'retrig',fade:.4}],con:[['mac1','pick',-.6],['mac1','str',.35],['mac1','temp',.3],['lfo1','level',.35,{via:'mac1'}]]})},38,84,'0:1:5 3:2:2.6 6:1:3.4 8:1:5 11:3:2.4 14:2:3']];
