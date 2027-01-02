// Controls: range, text and conversion to the values of the engine, for the user interface, the presets and the engine.
// The worklet and the worker get the text of PARAMS (see src0 in sim.js): no import and no outer name in it.
export function PARAMS(){const TAU=Math.PI*2,pc=v=>Math.round(v*100)+' %';
  // [id, name, sign, min, max, text, logarithmic, default, value for the engine]
  const P=[['temp','Speed spread','σ',.1,4,v=>v.toFixed(2)+' Hz',1,.55,v=>v],
    ['num','Speed groups','n',1,5,v=>v.toFixed(0),0,1,v=>v],
    ['gap','Group spacing','Δ',0,4,v=>(v*v).toFixed(v&&v<1?2:v<3.16?1:0)+' Hz',0,0,v=>v**2*TAU],
    ['forget','Diffusion','D',0,2,v=>(v*v).toFixed(2),0,0,v=>v**2],
    ['flow','Drift rate','α',-1,2,v=>v.toFixed(2)+' ×',0,1,v=>v],
    ['halt','Hold strength','',0,1,pc,0,.9,v=>v],
    ['echo','Echo strength','',0,2,pc,0,0,v=>v],
    ['etime','Echo time','T',.1,2,v=>v.toFixed(2)+' s',1,.5,v=>v],
    ['ek','Echo number','',2,6,v=>v.toFixed(0),0,2,v=>v],
    ['str','Partial shift','',0,1,pc,0,0,v=>v],
    ['pick','Pickup width','w',.2,12,v=>v.toFixed(1)+'°',1,1.1,v=>v/57.2958],
    ['vol','Output level','',0,1,pc,0,.8,v=>v]];
  // position of a control 0..1 ↔ value
  const u0=(p,v)=>p[6]?Math.log(v/p[3])/Math.log(p[4]/p[3]):(v-p[3])/(p[4]-p[3]),v0=(p,u)=>p[6]?p[3]*(p[4]/p[3])**u:p[3]+u*(p[4]-p[3]);
  return{P,u0,v0,GAP:1.7,NUM:3}} // GAP, NUM: spacing and number of groups when only one of the two controls makes groups
export const{P,u0,v0,GAP,NUM}=PARAMS();
