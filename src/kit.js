// Tools for realistic pictures: photographic light, exact particles as real geometry, camera lens
import * as T from 'three';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {r,rho,NR,NP,TAU} from './sim.js';
// one invalid pixel would spread through the glare: replace it
T.ShaderChunk.opaque_fragment='if(!(dot(abs(outgoingLight),vec3(1.))<2e4))outgoingLight=vec3(.05);\n'+T.ShaderChunk.opaque_fragment;
export {T};
export const mesh=(g,m,x=0,y=0,z=0,c=1,v=1)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=!!c;o.receiveShadow=!!v;return o};
export const cyl=(a,b,h,n=64)=>new T.CylinderGeometry(a,b,h,n);
export const lathe=(p,n=128)=>new T.LatheGeometry(p.map(q=>new T.Vector2(q[0],q[1])),n);
let AN=8;
export const pic=(u,rep=1,srgb=0,rot=0)=>{const t=new T.TextureLoader().load(u);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(rep,rep);t.rotation=rot;t.anisotropy=AN;if(srgb)t.colorSpace=T.SRGBColorSpace;return t};
// light from a photographed room, plus lamps with sharp edges
export function light(R,hdr,lamps=[],gain=1){AN=Math.min(8,R.capabilities.getMaxAnisotropy());const d=new RGBELoader().parse(hdr.buffer.slice(hdr.byteOffset,hdr.byteOffset+hdr.byteLength)),t=new T.DataTexture(d.data,d.width,d.height,T.RGBAFormat,d.type);t.minFilter=t.magFilter=T.LinearFilter;t.flipY=true;t.needsUpdate=true;t.mapping=T.EquirectangularReflectionMapping;
  const s=new T.Scene(),sp=new T.Mesh(new T.SphereGeometry(40,64,32),new T.MeshBasicMaterial({map:t,side:T.BackSide,color:new T.Color(gain,gain,gain)}));sp.scale.x=-1;s.add(sp);
  for(const[x,y,z,w,h,i,c]of lamps){const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(c||'#fff').multiplyScalar(i),side:T.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);s.add(m)}
  const pm=new T.PMREMGenerator(R),e=pm.fromScene(s,0,.1,100).texture;t.dispose();return e}
export function key(s,x,y,z,i,c,ext=3.2,rad=6){const l=new T.DirectionalLight(c||'#fff',i);l.position.set(x,y,z);l.castShadow=true;const q=l.shadow;q.mapSize.set(2048,2048);Object.assign(q.camera,{left:-ext,right:ext,top:ext,bottom:-ext,near:.5,far:24});q.bias=-.0004;q.normalBias=.012;q.radius=rad;s.add(l);return l}
// density texture ρ(θ)
export const RT=new T.DataTexture(new Float32Array(NR),NR,1,T.RedFormat,T.FloatType);
export const U={s:{value:0},rot:{value:0},rg:{value:20},R:{value:RT},px:{value:1},pk:{value:1}};
const HEAD=`attribute float th,sp,jit;uniform float s,rot,rg,pk;uniform sampler2D R;float dn(float t){return texelFetch(R,ivec2(int(fract(t/6.28318530718)*${NR}.),0),0).r;}\n`;
const attrs=(g,n,C)=>{const a=(v,k)=>new C(v,k);g.setAttribute('th',a(r.th,1));g.setAttribute('sp',a(r.p,1));const j=new Float32Array(NP);for(let i=0;i<NP;i++)j[i]=(i*.3819660113%1)*2-1;g.setAttribute('jit',a(j,1))};
const ticker=(o,g)=>{let v=-1;o.tick=()=>{if(v!==r.rev){v=r.rev;g.attributes.th.needsUpdate=g.attributes.sp.needsUpdate=true}};return o};
// each particle is a real ball with material, reflections and shadow; its place comes from (θ, p)
export function beads(map,n,rad,mat){const b=new T.IcosahedronGeometry(rad,1),g=new T.InstancedBufferGeometry();g.index=b.index;g.setAttribute('position',b.attributes.position);g.setAttribute('normal',b.attributes.position.clone());attrs(g,n,T.InstancedBufferAttribute);g.instanceCount=n;
  const patch=m=>{m.onBeforeCompile=q=>{Object.assign(q.uniforms,U);q.vertexShader=HEAD+q.vertexShader.replace('#include <begin_vertex>',`float t=th+sp*s,v=sp/rg,a=t+rot;vec3 q;${map}vec3 transformed=abs(v)>1.?vec3(0.):position*(.82+.36*fract(jit*37.))+q;`)};m.customProgramCacheKey=()=>map;return m};
  const o=new T.Mesh(g,patch(mat));o.customDepthMaterial=patch(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}));o.castShadow=o.receiveShadow=true;o.frustumCulled=false;return ticker(o,g)}
// many very small particles (points)
export function dust(map,n,frag,opt={}){const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(NP*3),3));attrs(g,n,T.BufferAttribute);g.setDrawRange(0,n);const X=new Float32Array(NP*3);let e=7;for(let i=0;i<NP*3;i++){e=e+0x6D2B79F5|0;let t=Math.imul(e^e>>>15,1|e);t=t+Math.imul(t^t>>>7,61|t)^t;X[i]=((t^t>>>14)>>>0)/4294967296}g.setAttribute('x',new T.BufferAttribute(X,3));
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,...opt,uniforms:{...U,...opt.uniforms},vertexShader:HEAD+`attribute vec3 x;uniform float px;varying float w,d;varying vec3 W;void main(){float t=th+sp*s,v=sp/rg,a=t+rot,z=1.;vec3 q;w=x.z;d=dn(t);${map}vec4 mv=modelViewMatrix*vec4(q,1.);W=(modelMatrix*vec4(q,1.)).xyz;gl_PointSize=abs(v)>1.?0.:max(1.,z*px/-mv.z);gl_Position=projectionMatrix*mv;}`,fragmentShader:`varying float w,d;varying vec3 W;${frag}`});
  const o=new T.Points(g,m);o.frustumCulled=false;return ticker(o,g)}
// solid ring, height = ρ(θ), rounded top
export function ridge(r0,r1,mat,base,sc,lim,round=.03){const c=(r0+r1)/2,h=(r1-r0)/2,K=8,M=K+3,n=NR,g=new T.BufferGeometry(),P=new Float32Array((n+1)*M*3),ix=[],pr=[[r0,-1]];for(let i=0;i<=K;i++){const a=Math.PI*(1-i/K);pr.push([c+h*Math.cos(a),round*Math.sin(a)])}pr.push([r1,-1]);
  for(let i=0;i<n;i++)for(let j=0;j<M-1;j++){const p=i*M+j,u=p+M;ix.push(p,u,p+1,p+1,u,u+1)}g.setIndex(ix);const at=new T.BufferAttribute(P,3);at.setUsage(T.DynamicDrawUsage);g.setAttribute('position',at);const o=new T.Mesh(g,mat);o.frustumCulled=false;o.castShadow=o.receiveShadow=true;let k=sc;
  o.tick=()=>{k+=(Math.min(sc,lim/Math.max(1,r.peak))-k)*.2;for(let i=0;i<=n;i++){const a=i/n*TAU+r.rot,s=Math.sin(a),q=Math.cos(a),y=base+rho[i%n]*k;for(let j=0;j<M;j++){const e=(i*M+j)*3;P[e]=s*pr[j][0];P[e+1]=pr[j][1]<0?base:y+pr[j][1];P[e+2]=q*pr[j][0]}}at.needsUpdate=true;g.computeVertexNormals();const N=g.attributes.normal,L=n*M;for(let j=0;j<M;j++){const x=N.getX(j)+N.getX(L+j),y=N.getY(j)+N.getY(L+j),z=N.getZ(j)+N.getZ(L+j),l=Math.hypot(x,y,z)||1;N.setXYZ(j,x/l,y/l,z/l);N.setXYZ(L+j,x/l,y/l,z/l)}};return o}
// thin clear glass: only the reflections, plus a little absorption at the edge
export function glass(g,tint='#0d2a1c',ab=.55){const o=new T.Group(),a=new T.Mesh(g,new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{c:{value:new T.Color(tint)},k:{value:ab}},vertexShader:'varying float f;void main(){vec4 m=modelViewMatrix*vec4(position,1.);f=1.-abs(dot(normalize(normalMatrix*normal),normalize(-m.xyz)));gl_Position=projectionMatrix*m;}',fragmentShader:'varying float f;uniform vec3 c;uniform float k;void main(){float q=f>0.&&f<=1.?f:0.;gl_FragColor=vec4(c,k*q*q*q*q+.02);}'}));
  const mt=sd=>new T.MeshPhysicalMaterial({color:'#000',roughness:.02,ior:1.5,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:sd,envMapIntensity:1}),b=new T.Mesh(g,mt(T.BackSide)),f=new T.Mesh(g,mt(T.FrontSide));f.material.depthWrite=true;b.renderOrder=2;a.renderOrder=6;f.renderOrder=7;o.add(b,a,f);return o}
// ½-inch measurement microphone: this is the pickup
export function mic(steel,dark){const g=new T.Group();g.add(mesh(lathe([[0,.0],[.03,0],[.032,-.004],[.032,-.05],[.029,-.052],[.029,-.056],[.032,-.058],[.032,-.17],[.05,-.26],[.05,-.8],[0,-.8]],48),steel));const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,64,64);x.fillStyle='#000';for(let i=0;i<4;i++)for(let k=0;k<(i?i*6:1);k++){const a=k/(i*6||1)*TAU;x.beginPath();x.arc(32+i*8*Math.cos(a),32+i*8*Math.sin(a),2.6,0,7);x.fill()}
  const cap=mesh(new T.CircleGeometry(.0295,40),new T.MeshStandardMaterial({color:'#b9bab8',metalness:1,roughness:.35,map:new T.CanvasTexture(c)}),0,.0006,0);cap.rotation.x=-Math.PI/2;g.add(cap,mesh(cyl(.026,.026,.18,24),dark,0,-.88,0));return g}
export const cable=(pts,rad,mat)=>mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p))),60,rad,10),mat);
// lens: depth of field, glare, tone curve of film, vignette, fine grain
export class Lens{constructor(R){this.R=R;this.u={A:{value:null},D:{value:null},res:{value:new T.Vector2()},nf:{value:new T.Vector2(.1,60)},fo:{value:6},ap:{value:1},mx:{value:12},gl:{value:.05},t:{value:0},ex:{value:1},sat:{value:1.08}};
  this.m=new T.ShaderMaterial({uniforms:this.u,depthTest:false,depthWrite:false,vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`varying vec2 v;uniform sampler2D A,D;uniform vec2 res,nf;uniform float fo,ap,mx,gl,t,ex,sat;
  float z(vec2 u){float d=texture2D(D,u).r;return nf.x*nf.y/(nf.y-d*(nf.y-nf.x));}float coc(float d){return clamp(ap*(1./fo-1./d)*res.y,-mx,mx);}float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){vec2 px=1./res;float c0=coc(z(v)),r0=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283;vec3 s=min(textureLod(A,v,0.).rgb,vec3(24.));float w=.0125;s*=w;
   for(int i=1;i<=40;i++){float e=float(i)/40.,f=e*mx,a=float(i)*2.39996+r0;vec2 u=v+vec2(cos(a),sin(a))*f*px;float c=coc(z(u)),q=c<0.?abs(c):min(abs(c),max(abs(c0),0.)+.0);float k=smoothstep(f-.7,f+.7,q)*step(.6,q)*e;s+=min(textureLod(A,u,min(2.,f*.12)).rgb,vec3(24.))*k;w+=k;}s/=w;
   vec3 b=vec3(0.);for(int l=2;l<7;l++){float L=float(l);vec2 o=px*exp2(L)*.6;b+=(textureLod(A,v+o,L).rgb+textureLod(A,v-o,L).rgb+textureLod(A,v+vec2(o.x,-o.y),L).rgb+textureLod(A,v+vec2(-o.x,o.y),L).rgb)*.05;}s=mix(s,b,gl);
   vec2 e=(v-.5)*vec2(min(1.3,res.x/res.y),1.);s*=ex*pow(1./(1.+dot(e,e)*1.1),2.);float y=dot(s,vec3(.2126,.7152,.0722));s=max(vec3(0.),mix(vec3(y),s,sat));gl_FragColor=vec4(s,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
   gl_FragColor.rgb+=(h(gl_FragCoord.xy+t)-.5)*.022;}`});this.s=new T.Scene();this.q=new T.Mesh(new T.PlaneGeometry(2,2),this.m);this.q.frustumCulled=false;this.s.add(this.q);this.c=new T.Camera()}
  size(w,h){this.rt?.dispose();const d=new T.DepthTexture(w,h,T.UnsignedIntType);this.rt=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,samples:4,depthTexture:d,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});this.u.A.value=this.rt.texture;this.u.D.value=d;this.u.res.value.set(w,h);this.u.mx.value=Math.min(16,h*.014)}
  draw(s,c){const R=this.R;R.setRenderTarget(this.rt);R.render(s,c);R.setRenderTarget(null);this.u.nf.value.set(c.near,c.far);this.u.t.value=(this.u.t.value+1)%64;R.render(this.s,this.c)}}
