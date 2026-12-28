// 3D scene of Swarm: eight concentric rings on a turned plate. The particles glow; two arms carry the pickups and the kickers.
import * as T from 'three';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import studio from './assets/studio.hdr';import holzF from './assets/holz_f.webp';import holzN from './assets/holz_n.webp';import holzR from './assets/holz_r.webp';
const TAU=Math.PI*2,NR=8,NA=128;export const SHOW=260;
export const rad=n=>2.12-n*.2; // ring 1 is the largest
export function scene(cv,pick){
  const R=new T.WebGLRenderer({canvas:cv,antialias:false,powerPreference:'high-performance'});R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=.95;R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;
  const s=new T.Scene(),cam=new T.PerspectiveCamera(26,1,.1,60);s.background=new T.Color('#1b1117');s.fog=new T.Fog('#1b1117',12,22);
  const d=new RGBELoader().parse(studio.buffer.slice(studio.byteOffset,studio.byteOffset+studio.byteLength)),t=new T.DataTexture(d.data,d.width,d.height,T.RGBAFormat,d.type);t.minFilter=t.magFilter=T.LinearFilter;t.flipY=true;t.needsUpdate=true;t.mapping=T.EquirectangularReflectionMapping;s.environment=new T.PMREMGenerator(R).fromEquirectangular(t).texture;s.environmentIntensity=.32;
  const pic=(u,rep,srgb)=>{const x=new T.TextureLoader().load(u);x.wrapS=x.wrapT=T.RepeatWrapping;x.repeat.set(rep,rep);x.anisotropy=8;if(srgb)x.colorSpace=T.SRGBColorSpace;return x};
  const mesh=(g,m,x=0,y=0,z=0)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;return o},M=o=>new T.MeshStandardMaterial(o),cyl=(a,b,h,n=48)=>new T.CylinderGeometry(a,b,h,n);
  const table=mesh(new T.CircleGeometry(16,64),M({map:pic(holzF,5,1),normalMap:pic(holzN,5),roughnessMap:pic(holzR,5),color:'#5a4038'}),0,-.3,0);table.rotation.x=-Math.PI/2;s.add(table);
  // plate: one groove for each ring
  const p=[[0,-.3],[2.42,-.3],[2.46,-.27],[2.46,-.06],[2.42,-.02],[2.26,-.02]];for(let n=0;n<NR;n++){const r=rad(n);p.push([r+.062,-.02],[r+.05,-.075],[r-.05,-.075],[r-.062,-.02])}p.push([.5,-.02],[0,-.02]);
  s.add(mesh(new T.LatheGeometry(p.map(q=>new T.Vector2(...q)),256),new T.MeshPhysicalMaterial({color:'#3b3036',metalness:1,roughness:.36,anisotropy:.7})));
  const key=new T.DirectionalLight('#ffe4c8',1.5);key.position.set(-4,7,2);key.castShadow=true;key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-3,right:3,top:3,bottom:-3,near:1,far:14});key.shadow.radius=5;key.shadow.bias=-.0005;s.add(key);
  // density of each ring: a line of light in the groove
  const den=new Float32Array(NA*NR),DT=new T.DataTexture(den,NA,NR,T.RedFormat,T.FloatType);const U={R:{value:DT},rot:{value:0},s:{value:0},rg:{value:12},on:{value:new Float32Array(NR)}};
  for(let n=0;n<NR;n++){const g=new T.RingGeometry(rad(n)-.05,rad(n)+.05,256,1).rotateX(-Math.PI/2),o=new T.Mesh(g,new T.ShaderMaterial({uniforms:U,transparent:true,depthWrite:false,blending:T.AdditiveBlending,vertexShader:'varying vec3 P;void main(){P=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`varying vec3 P;uniform sampler2D R;uniform float rot;uniform float on[8];void main(){float a=fract((atan(P.x,P.z)-rot)/6.2831853)*${NA}.,i=floor(a),q=a-i;float d=mix(texelFetch(R,ivec2(int(i)%${NA},${n}),0).r,texelFetch(R,ivec2((int(i)+1)%${NA},${n}),0).r,q),e=(length(P.xz)-${rad(n).toFixed(3)})/.05;gl_FragColor=vec4(vec3(1.,.42,.13)*(.025+on[${n}]*.2*pow(max(d,0.),1.5))*(1.-e*e),1.);}`}));o.position.y=-.068;s.add(o)}
  // particles
  const N=NR*SHOW,b=new T.IcosahedronGeometry(.0125,1),g=new T.InstancedBufferGeometry();g.index=b.index;g.setAttribute('position',b.attributes.position);const tp=new T.InstancedBufferAttribute(new Float32Array(N*2),2),rg=new Float32Array(N*2);for(let i=0;i<N;i++){rg[2*i]=i/SHOW|0;rg[2*i+1]=(i*.7548776662%1)*2-1}g.setAttribute('tp',tp);g.setAttribute('rn',new T.InstancedBufferAttribute(rg,2));g.instanceCount=N;
  const pt=new T.Mesh(g,new T.ShaderMaterial({uniforms:U,vertexShader:`attribute vec2 tp,rn;uniform float s,rot,rg;uniform float on[8];varying vec3 c;void main(){float a=tp.x+tp.y*s+rot,v=clamp(tp.y/rg,-1.,1.),r=2.12-.2*rn.x+rn.y*.026,o=on[int(rn.x+.5)];vec3 q=vec3(r*sin(a),.1+v*.17,r*cos(a));
    c=mix(mix(vec3(1.,.27,.06),vec3(1.,.74,.45),smoothstep(-.7,0.,v)),vec3(.12,.85,.72),smoothstep(0.,.7,v))*mix(.16,1.7,o);gl_Position=projectionMatrix*modelViewMatrix*vec4(position*mix(.6,1.,o)+q,1.);}`,fragmentShader:'varying vec3 c;void main(){gl_FragColor=vec4(c,1.);}'}));pt.frustumCulled=false;s.add(pt);
  // arms: steel = pickup, copper = kicker
  const arm=(mat,tip)=>{const o=new T.Group(),h=[];o.add(mesh(new T.BoxGeometry(.05,.035,2.2),mat,0,.42,1.22),mesh(cyl(.075,.085,.72),mat,0,.08,2.34),mesh(new T.SphereGeometry(.05,24,16),mat,0,.44,2.34));for(let n=0;n<NR;n++){const q=new T.Group();q.position.set(0,.36,rad(n));q.add(mesh(cyl(.032,.024,.1,24),mat,0,.02),mesh(cyl(.026,.026,.012,24),tip,0,-.036));o.add(q);h.push(q)}s.add(o);o.heads=h;return o};
  const steel=M({color:'#cfd0ce',metalness:1,roughness:.24}),cop=M({color:'#c06a38',metalness:1,roughness:.27}),tip=M({color:'#2a0f05',emissive:'#ff6a22',emissiveIntensity:0}),eye=M({color:'#111',roughness:.4});
  const pk=arm(steel,eye),kk=arm(cop,tip);s.add(mesh(cyl(.26,.3,.5),M({color:'#4a3a35',metalness:1,roughness:.42}),0,.2,0),mesh(cyl(.17,.17,.03),cop,0,.46,0));
  // exchange between two rings: an arc of light
  const arcs=[];for(let i=0;i<NR;i++)for(let j=i+1;j<NR;j++){const a=arcs.length*2.399963,x=rad(i),y=rad(j),h=.22+.16*(j-i),C=new T.QuadraticBezierCurve3(new T.Vector3(x*Math.sin(a),.02,x*Math.cos(a)),new T.Vector3((x+y)/2*Math.sin(a+.12),h*2,(x+y)/2*Math.cos(a+.12)),new T.Vector3(y*Math.sin(a),.02,y*Math.cos(a)));const o=new T.Mesh(new T.TubeGeometry(C,24,.006,6),new T.MeshBasicMaterial({color:'#ffd2a0',transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false}));o.ij=[i,j];o.visible=false;s.add(o);arcs.push(o)}
  const rt=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,samples:4}),E=new EffectComposer(R,rt),bl=new UnrealBloomPass(new T.Vector2(4,4),.26,.45,.95);E.addPass(new RenderPass(s,cam));E.addPass(bl);E.addPass(new OutputPass());
  // camera: drag turns it, a click on a ring kicks the ring
  let yaw=.45,pit=.82,dn=null,W=0,Hh=0;const ray=new T.Raycaster(),pl=new T.Plane(new T.Vector3(0,1,0),0);
  cv.onpointerdown=e=>{dn=[e.clientX,e.clientY,yaw,pit,0];cv.setPointerCapture(e.pointerId)};cv.onpointermove=e=>{if(!dn)return;const x=e.clientX-dn[0],y=e.clientY-dn[1];if(Math.hypot(x,y)>6)dn[4]=1;if(dn[4]){yaw=dn[2]-x*.006;pit=Math.max(.35,Math.min(1.5,dn[3]+y*.005))}};cv.onpointercancel=()=>dn=null;
  cv.onpointerup=e=>{if(dn&&!dn[4]){const b=cv.getBoundingClientRect(),q=new T.Vector3();ray.setFromCamera(new T.Vector2((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2),cam);if(ray.ray.intersectPlane(pl,q)){const n=Math.round((2.12-Math.hypot(q.x,q.z))/.2);if(n>=0&&n<NR)pick(n)}}dn=null};
  const on=new Float32Array(NR);let rot=0,rng=12,at=0;
  return{ // st: state of the engine, S: controls
    data(st){tp.array.set(st.pt);tp.needsUpdate=true;at=performance.now();for(let n=0;n<NR;n++)for(let i=0;i<NA;i++){let v=1;for(let h=1;h<=12;h++){const a=h*i/NA*TAU;v+=2*(st.z[(n*13+h)*2]*Math.cos(a)-st.z[(n*13+h)*2+1]*Math.sin(a))}den[n*NA+i]=v}DT.needsUpdate=true},
    draw(st,S,dt,calm){const w=cv.clientWidth,h=cv.clientHeight,pr=Math.min(2,devicePixelRatio||1);if(w!==W||h!==Hh){W=w;Hh=h;R.setPixelRatio(pr);R.setSize(w,h,false);E.setPixelRatio(pr);E.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix()}
      const D=Math.max(6.6+3*Math.sin(pit),10.9/Math.min(1.35,cam.aspect));cam.position.set(D*Math.sin(yaw)*Math.cos(pit),D*Math.sin(pit),D*Math.cos(yaw)*Math.cos(pit));cam.lookAt(0,0,0);
      if(!calm)rot=(rot+dt*.35)%TAU;U.rot.value=rot;U.s.value=calm?0:Math.min(.06,(performance.now()-at)/1e3)*S.flow;
      let q=0;for(let i=1;i<st.pt.length;i+=8)q+=st.pt[i]**2;rng+=(Math.max(10,2.1*Math.sqrt(q/(st.pt.length/8)))-rng)*.06;U.rg.value=rng;
      for(let n=0;n<NR;n++){const v=Math.min(1,Math.sqrt(st.e[n])*1.6);on[n]+=(v-on[n])*(v>on[n]?.5:.07);U.on.value[n]=on[n]}
      kk.rotation.y=S.pos*TAU/360;kk.visible=S.fb>0;tip.emissiveIntensity=S.fb*1.1;const k=.7+S.pick*.16;for(const o of pk.heads)o.scale.set(k,1,k);
      for(const o of arcs){const[i,j]=o.ij,v=Math.min(1,(st.flow[i*NR+j]+st.flow[j*NR+i])*.45)*Math.min(on[i],1)*Math.min(on[j],1);o.material.opacity+=(v-o.material.opacity)*.15;o.visible=o.material.opacity>.01}
      E.render(dt)}}}
