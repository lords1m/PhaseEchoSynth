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
  // Effects in the order of the signal: key, name, types, controls. key + 'On' is the switch, key + 'Type' the type. For the modulation, a target has the name of its effect and of its control
  const id=v=>v,hz=v=>v<1e3?v.toFixed(v<9.95?2:0)+' Hz':(v/1e3).toFixed(v<9950?2:1)+' kHz',ms=v=>Math.round(v*1e3)+' ms';
  const FX=[
    {k:'f',name:'Filter',types:{lp:'Low-pass',hp:'High-pass',bp:'Band-pass'},c:[['fCut','Cutoff','',20,2e4,hz,1,1200,id],['fRes','Resonance','',0,1,pc,0,.3,id]]},
    {k:'d',name:'Distortion',types:{soft:'Soft',hard:'Hard',fold:'Fold'},c:[['dDrive','Drive','',0,40,v=>v.toFixed(1)+' dB',0,12,v=>10**(v/20)],['dTone','Tone','',200,2e4,hz,1,8e3,id],['dMix','Mix','',0,1,pc,0,.7,id]]},
    {k:'m',name:'Chorus/Phaser',types:{chorus:'Chorus',phaser:'Phaser'},c:[['mRate','Rate','',.02,10,hz,1,.6,id],['mDepth','Depth','',0,1,pc,0,.5,id],['mFb','Feedback','',0,.9,pc,0,.2,id],['mMix','Mix','',0,1,pc,0,.5,id]]},
    {k:'e',name:'Delay',c:[['eTime','Time','',.001,2,ms,1,.35,id],['eFb','Feedback','',0,.95,pc,0,.4,id],['eTone','Tone','',200,2e4,hz,1,6e3,id],['eMix','Mix','',0,1,pc,0,.3,id]]},
    {k:'r',name:'Reverb',c:[['rSize','Size','',0,1,pc,0,.6,id],['rDecay','Decay','',.1,20,v=>v.toFixed(v<10?2:1)+' s',1,2.2,id],['rDamp','Damping','',0,1,pc,0,.4,id],['rPre','Pre-delay','',0,.25,ms,0,.01,id],['rMix','Mix','',0,1,pc,0,.25,id]]}];
  // position of a control 0..1 ↔ value
  const u0=(p,v)=>p[6]?Math.log(v/p[3])/Math.log(p[4]/p[3]):(v-p[3])/(p[4]-p[3]),v0=(p,u)=>p[6]?p[3]*(p[4]/p[3])**u:p[3]+u*(p[4]-p[3]);
  return{P,FX,u0,v0,GAP:1.7,NUM:3}} // GAP, NUM: spacing and number of groups when only one of the two controls makes groups
export const{P,FX,u0,v0,GAP,NUM}=PARAMS();
