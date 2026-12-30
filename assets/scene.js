// The two 3D scenes of the site, shared by the English and the Turkish page:
//   #sky    opening scene, the aircraft flying a figure-8 around two poles
//   #model  viewer, rotate the aircraft and take it apart
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const GOLD=0xD4A847, GOLD_HI=0xF3D58A;
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone=matchMedia('(max-width:760px)');
const turkish=document.documentElement.lang==='tr';

function webglOK(){
  try{ return !!document.createElement('canvas').getContext('webgl2'); }catch(e){ return false; }
}
if(!webglOK()){ document.documentElement.classList.add('no-webgl'); throw new Error('WebGL unavailable'); }

/* ---------- Aircraft: our CAD (MECHANICS/V1.0/cad/export_web.py) ---------- */
// In metres, nose to +Z, up +Y, origin at the centre of gravity. One node per module, plus "prop" (turns about its own axis).
const SCALE=5.6/1.9; // drawn 5.6 units wide for the real 1.90 m span
const WHEELS=-.328*SCALE;
const model=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL('aircraft/togan.glb',import.meta.url).href);
model.catch(e=>console.error('Aircraft model did not load',e));

function buildAircraft(renderer, onReady){
  const pm=new THREE.PMREMGenerator(renderer), reflection=pm.fromScene(new RoomEnvironment(),.04).texture; pm.dispose();
  const plane=new THREE.Group(); plane.userData={prop:null,disc:null,parts:{}};
  model.then(g=>{
    const m=g.scene.clone(true), mats=new Map(); m.scale.setScalar(SCALE); plane.add(m);
    m.traverse(o=>{
      if(!o.isMesh) return;
      let k=mats.get(o.material);
      if(!k){
        k=o.material.clone(); k.envMap=reflection; k.envMapIntensity=.45;
        if(k.name.startsWith('nav_')){ k.emissive.copy(k.color); k.emissiveIntensity=2.5; }
        mats.set(o.material,k);
      }
      o.material=k; o.castShadow=o.receiveShadow=true;
    });
    for(const c of m.children) plane.userData.parts[c.name]=c;
    const prop=plane.userData.prop=m.getObjectByName('prop');
    // Faint disc, so the turning propeller reads as motion
    const disc=plane.userData.disc=new THREE.Mesh(new THREE.CircleGeometry(.178,48),new THREE.MeshBasicMaterial({color:GOLD_HI,transparent:true,opacity:.06,side:THREE.DoubleSide,depthWrite:false}));
    disc.position.copy(prop.position); m.add(disc);
    onReady();
  },onReady);
  return plane;
}

function makeRenderer(canvas){
  const r=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
  r.setPixelRatio(Math.min(devicePixelRatio,2));
  r.toneMapping=THREE.ACESFilmicToneMapping; r.toneMappingExposure=1.05;
  r.shadowMap.enabled=true; r.shadowMap.type=THREE.PCFSoftShadowMap;
  return r;
}
function sunLight(scene,strength,half,size){
  const sun=new THREE.DirectionalLight(0xffe2ac,strength); sun.castShadow=true; sun.shadow.mapSize.set(size,size);
  Object.assign(sun.shadow.camera,{left:-half,right:half,top:half,bottom:-half,near:1,far:120}); sun.shadow.normalBias=.02; sun.shadow.bias=-.0004;
  scene.add(sun,sun.target); return sun;
}
// Runs draw(dt, now) while the canvas is on screen; keeps the size right and lowers the resolution on slow devices
function run(canvas,renderer,resized,draw){
  let visible=!('IntersectionObserver' in window), last=0, slow=0, id=0;
  const size=()=>{ const w=canvas.clientWidth,h=canvas.clientHeight; if(w&&h){ renderer.setSize(w,h,false); resized(w,h); } };
  const frame=now=>{
    id=visible?requestAnimationFrame(frame):0;
    const gap=now-last, dt=Math.min(.05,Math.max(0,gap/1000)); last=now;
    slow=gap>30&&gap<250?slow+1:Math.max(0,slow-1);
    if(slow>40&&renderer.getPixelRatio()>1){ renderer.setPixelRatio(Math.max(1,renderer.getPixelRatio()-.5)); size(); slow=0; }
    draw(dt,now);
  };
  const start=()=>{ if(visible&&!id){ last=performance.now(); id=requestAnimationFrame(frame); } };
  size();
  if('ResizeObserver' in window) new ResizeObserver(()=>{ size(); draw(0,performance.now()); }).observe(canvas); else addEventListener('resize',size);
  if(!visible) new IntersectionObserver(es=>{ visible=es[es.length-1].isIntersecting; start(); }).observe(canvas); else start();
}

/* ---------- Opening scene ---------- */
(function hero(){
  const canvas=document.getElementById('sky');
  const renderer=makeRenderer(canvas), scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(38,1,.5,900);
  const SUN=new THREE.Vector3(-.62,.55,-.56).normalize(), POLE=45;
  scene.add(new THREE.HemisphereLight(0xb9d0ff,0x2a2a30,1.1));
  const sun=sunLight(scene,1.9,5,1024);
  const rim=new THREE.DirectionalLight(0x8fb2ff,.9); rim.position.set(20,12,30); scene.add(rim);

  // Dusk sky with a low ridge; the ground fades into the same colours, so there is no edge at the horizon
  const SKY=`
    vec3 sky(vec3 d){
      float a=atan(d.x,d.z), e=d.y, s=max(0.,dot(normalize(d.xz),normalize(vec2(${SUN.x.toFixed(3)},${SUN.z.toFixed(3)}))));
      vec3 c=mix(vec3(.165,.235,.36),vec3(.045,.083,.14),smoothstep(0.,.5,e));
      c+=vec3(.52,.32,.10)*pow(s,3.)*exp(-max(e,0.)*9.)*.85;
      float far=.050+.020*sin(a*3.+1.)+.012*sin(a*7.+.4)+.005*sin(a*19.), near=.022+.012*sin(a*4.+2.6)+.006*sin(a*11.);
      float w=fwidth(e)+1e-4;
      c=mix(c,mix(vec3(.115,.17,.27),c,.35),1.-smoothstep(far-w,far+w,e));
      return mix(c,vec3(.075,.118,.195)+vec3(.09,.05,.01)*pow(s,3.),1.-smoothstep(near-w,near+w,e));
    }`;
  const VERT=`varying vec3 p; void main(){ vec4 w=modelMatrix*vec4(position,1.); p=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
  const flat=(frag,extra)=>new THREE.ShaderMaterial({vertexShader:VERT,fragmentShader:'varying vec3 p;'+SKY+frag,depthWrite:false,toneMapped:false,...extra});
  const dome=new THREE.Mesh(new THREE.SphereGeometry(600,48,24),flat(`void main(){ gl_FragColor=vec4(sky(normalize(p-cameraPosition)),1.); }`,{side:THREE.BackSide,depthTest:false}));
  dome.renderOrder=-3; dome.frustumCulled=false; scene.add(dome);

  // Fields, survey grid, runway, pole rings and the two drop targets, all painted by one shader
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(1600,1600),flat(`
    float box(vec2 q,vec2 h){ vec2 d=abs(q)-h; return max(d.x,d.y); }
    float fill(float d){ float w=fwidth(d)+1e-4; return 1.-smoothstep(-w,w,d); }
    float hash(vec2 q){ return fract(sin(dot(q,vec2(41.3,289.1)))*4375.5); }
    void main(){
      vec2 q=p.xz; float dist=length(p-cameraPosition);
      vec2 f=mat2(.96,.28,-.28,.96)*q/vec2(46.,27.); vec2 id=floor(f), e=min(fract(f),1.-fract(f))*vec2(46.,27.);
      vec3 c=mix(vec3(.066,.108,.172),vec3(.095,.140,.205),hash(id));
      c+=vec3(.045,.032,.008)*step(.72,hash(id+7.));
      c*=1.+.05*sin(dot(f,vec2(0.,1.))*150.)*(1.-smoothstep(40.,130.,dist));
      c=mix(vec3(.05,.085,.14),c,smoothstep(.2,.7+dist*.01,min(e.x,e.y)));
      vec2 g=abs(fract(q/7.5-.5)-.5)*7.5/(fwidth(q)+1e-4);
      c+=vec3(.83,.66,.28)*(1.-min(min(g.x,g.y),1.))*.13*(1.-smoothstep(30.,150.,dist));
      vec2 r=q-vec2(0.,38.);
      c=mix(c,vec3(.135,.19,.275),fill(box(r,vec2(75.,5.))));
      c=mix(c,vec3(.50,.56,.65),fill(abs(abs(r.y)-4.5)-.09)*fill(abs(r.x)-74.)*.8);
      c=mix(c,vec3(.62,.68,.76),fill(box(vec2(mod(r.x,9.)-4.5,r.y),vec2(2.2,.17)))*fill(abs(r.x)-66.));
      c=mix(c,vec3(.62,.68,.76),fill(box(vec2(abs(r.x)-70.,mod(r.y,1.4)-.7),vec2(2.4,.32)))*fill(abs(r.y)-4.));
      vec2 o=vec2(abs(q.x)-${POLE.toFixed(1)},q.y);
      c=mix(c,vec3(.83,.66,.28),fill(abs(length(o)-3.)-.12)*.8+fill(abs(length(o)-5.)-.06)*.4);
      c=mix(c,vec3(.18,.43,.85),fill(box(q-vec2(-20.,-34.),vec2(4.))));
      c=mix(c,vec3(.75,.22,.17),fill(box(q-vec2(24.,-31.),vec2(2.))));
      vec3 h=normalize(vec3(p.x-cameraPosition.x,0.,p.z-cameraPosition.z));
      gl_FragColor=vec4(mix(c,sky(h),1.-exp(-pow(dist/170.,1.7))),1.);
    }`));
  ground.rotation.x=-Math.PI/2; ground.renderOrder=-2; scene.add(ground);
  const shade=new THREE.Mesh(new THREE.PlaneGeometry(60,60),new THREE.ShadowMaterial({opacity:.5,depthWrite:false}));
  shade.rotation.x=-Math.PI/2; shade.receiveShadow=true; shade.renderOrder=-1; scene.add(shade);

  // Poles, banded like range markers
  const white=new THREE.MeshStandardMaterial({color:0xE8EDF5,roughness:.5}), gold=new THREE.MeshStandardMaterial({color:GOLD,roughness:.5});
  const band=new THREE.CylinderGeometry(.24,.24,2,20), ball=new THREE.SphereGeometry(.55,24,16), lamp=new THREE.MeshBasicMaterial({color:GOLD_HI});
  for(const x of [-POLE,POLE]){
    for(let i=0;i<7;i++){ const b=new THREE.Mesh(band,i%2?gold:white); b.position.set(x,1+i*2,0); scene.add(b); }
    const top=new THREE.Mesh(ball,lamp); top.position.set(x,14.4,0); scene.add(top);
  }

  // Stars, high in the sky only
  const sp=[];
  for(let i=0;i<420;i++){ const y=.2+Math.random()*.75, a=Math.random()*Math.PI*2, r=Math.sqrt(1-y*y); sp.push(520*r*Math.cos(a),520*y,520*r*Math.sin(a)); }
  const stars=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(sp,3)),
    new THREE.PointsMaterial({color:0xF7E6B8,size:1.6,sizeAttenuation:false,transparent:true,opacity:.6,depthWrite:false}));
  scene.add(stars);

  // Figure-8 (lemniscate of Bernoulli, the poles are its foci)
  const A=POLE*Math.SQRT2, SPEED=13;
  const pathAt=(t,out)=>{ const s=Math.sin(t),c=Math.cos(t),d=1+s*s; return out.set(A*c/d,12.5+Math.sin(t*2)*1.6,A*s*c/d); };
  const guidePts=[]; for(let i=0;i<=500;i++) guidePts.push(pathAt(i/500*Math.PI*2,new THREE.Vector3()));
  const guide=new THREE.Line(new THREE.BufferGeometry().setFromPoints(guidePts),new THREE.LineDashedMaterial({color:GOLD_HI,dashSize:1.1,gapSize:1.3,transparent:true,opacity:.45}));
  guide.computeLineDistances(); scene.add(guide);

  const plane=buildAircraft(renderer,()=>{ canvas.classList.add('ready'); });
  plane.rotation.order='YXZ'; scene.add(plane);

  // Fading ribbons from both wing tips
  const N=64, tips=[1,-1].map(side=>{
    const geo=new THREE.BufferGeometry(), pos=new Float32Array(N*6), col=new Float32Array(N*8), idx=[];
    for(let i=0;i<N;i++){ const a=Math.pow(1-i/(N-1),1.6)*.55; for(let k=0;k<2;k++) col.set([.95,.83,.54,a],(i*2+k)*4); if(i<N-1){ const b=i*2; idx.push(b,b+1,b+2,b+1,b+3,b+2); } }
    geo.setAttribute('position',new THREE.BufferAttribute(pos,3)); geo.setAttribute('color',new THREE.BufferAttribute(col,4)); geo.setIndex(idx);
    const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,side:THREE.DoubleSide,depthWrite:false}));
    mesh.frustumCulled=false; scene.add(mesh);
    return {side,geo,pos,line:Array.from({length:N},()=>new THREE.Vector3()),fresh:true};
  });
  const v=new THREE.Vector3(), w=new THREE.Vector3();
  function ribbon(r){
    v.set(r.side*2.78,.42,-.62).applyEuler(plane.rotation).add(plane.position);
    if(r.fresh){ r.line.forEach(q=>q.copy(v)); r.fresh=false; }
    if(r.line[1].distanceTo(v)>.4){ const q=r.line.pop(); r.line.unshift(q); }
    r.line[0].copy(v);
    for(let i=0;i<N;i++){
      const a=r.line[Math.max(0,i-1)], b=r.line[Math.min(N-1,i+1)], q=r.line[i];
      w.subVectors(a,b).cross(v.subVectors(camera.position,q)).normalize().multiplyScalar(.016);
      r.pos.set([q.x+w.x,q.y+w.y,q.z+w.z,q.x-w.x,q.y-w.y,q.z-w.z],i*6);
    }
    r.geo.attributes.position.needsUpdate=true;
  }

  let t=3.3, roll=null, clock=0, mx=0, my=0, sx=0, sy=0, dist=15;
  const a=new THREE.Vector3(), b=new THREE.Vector3(), look=new THREE.Vector3();
  function fly(dt){
    const s=Math.sin(t); t+=dt*SPEED*Math.sqrt(1+s*s)/A; clock+=dt; // constant ground speed
    pathAt(t,plane.position); pathAt(t+.01,a).sub(plane.position); pathAt(t+.02,b).sub(plane.position).sub(a);
    const yaw=Math.atan2(a.x,a.z); let turn=Math.atan2(b.x,b.z)-yaw; if(turn>Math.PI) turn-=2*Math.PI; if(turn<-Math.PI) turn+=2*Math.PI;
    const want=-Math.atan(turn/a.length()*SPEED*SPEED/9.81*.75); // banks the way a coordinated turn needs
    roll=roll===null?want:roll+(want-roll)*Math.min(1,dt*3);
    plane.rotation.set(-Math.asin(a.y/a.length())-.03,yaw,roll);
    if(plane.userData.prop) plane.userData.prop.rotation.z+=dt*55;
  }
  addEventListener('pointermove',e=>{ if(e.pointerType==='mouse'){ mx=e.clientX/innerWidth-.5; my=e.clientY/innerHeight-.5; } },{passive:true});

  function draw(dt,now){
    if(!reduceMotion||roll===null) fly(dt);
    const k=Math.min(1,dt*2.5); sx+=(mx-sx)*k; sy+=(my-sy)*k;
    // The camera flies along and slowly circles the aircraft
    const az=1.1+clock*.045+sx*.5, up=.1+.035*Math.sin(clock*.21)-sy*.1;
    look.copy(plane.position);
    camera.position.set(Math.sin(az)*Math.cos(up),Math.sin(up),Math.cos(az)*Math.cos(up)).multiplyScalar(dist).add(look);
    camera.lookAt(look);
    sun.target.position.copy(look); sun.position.copy(SUN).multiplyScalar(40).add(look);
    dome.position.copy(camera.position); stars.position.copy(camera.position); ground.position.set(0,0,0);
    const drop=look.y/SUN.y; shade.position.set(look.x-SUN.x*drop,.02,look.z-SUN.z*drop);
    tips.forEach(ribbon);
    renderer.render(scene,camera);
  }
  run(canvas,renderer,(wd,ht)=>{
    camera.aspect=wd/ht;
    // Keeps the aircraft clear of the text: right of it on wide screens, above it on phones
    const share=phone.matches?.74:.385;
    dist=THREE.MathUtils.clamp(5.6/(share*2*Math.tan(camera.fov*Math.PI/360)*camera.aspect),12.5,34);
    if(phone.matches) camera.setViewOffset(wd,ht,0,ht*.22,wd,ht); else camera.setViewOffset(wd,ht,-wd*.225,ht*.05,wd,ht);
  },draw);
})();

/* ---------- Aircraft viewer ---------- */
(function viewer(){
  const canvas=document.getElementById('model'), box=canvas.parentElement, button=document.getElementById('explode');
  const renderer=makeRenderer(canvas), scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(32,4/3,.1,100);
  camera.position.set(5.6,2.9,7.2);
  scene.add(new THREE.HemisphereLight(0xcfe0ff,0x1a2230,.9));
  const sun=sunLight(scene,2.2,5,2048); sun.position.set(-5,12,6); sun.shadow.radius=5;
  const rim=new THREE.DirectionalLight(0x8fb2ff,.9); rim.position.set(8,4,-12); scene.add(rim);
  const plane=buildAircraft(renderer,()=>{ canvas.classList.add('ready'); if(plane.userData.prop) button.hidden=false; }); scene.add(plane);

  // Turntable: the aircraft stands on its wheels, with a real shadow
  const floor=new THREE.Group(); floor.position.y=WHEELS; scene.add(floor);
  const lay=(geo,mat,y)=>{ const m=new THREE.Mesh(geo,mat); m.rotation.x=-Math.PI/2; m.position.y=y; floor.add(m); return m; };
  lay(new THREE.CircleGeometry(3.3,96),new THREE.MeshBasicMaterial({color:0x223a60,transparent:true,opacity:.55,depthWrite:false}),-.012);
  lay(new THREE.PlaneGeometry(14,14),new THREE.ShadowMaterial({opacity:.5,depthWrite:false}),-.004).receiveShadow=true;
  lay(new THREE.RingGeometry(3.3,3.335,128),new THREE.MeshBasicMaterial({color:GOLD,transparent:true,opacity:.8,side:THREE.DoubleSide}),-.008);
  const ticks=[]; for(let i=0;i<72;i++){ const g=i/36*Math.PI, r=i%6?3.16:3.02; ticks.push(Math.cos(g)*r,Math.sin(g)*r,0,Math.cos(g)*3.24,Math.sin(g)*3.24,0); }
  const tick=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(ticks,3)),new THREE.LineBasicMaterial({color:GOLD,transparent:true,opacity:.5}));
  tick.rotation.x=-Math.PI/2; tick.position.y=-.008; floor.add(tick);

  // Taken apart: how far each module moves (metres), and where its label sits
  const MOVE={F1:[0,.2,.16],TM:[0,.2,-.2],prop:[0,.2,-.36],WL:[.2,.34,0],WR:[-.2,.34,0],HT:[0,-.02,-.2],GEAR:[0,0,-.08],NOSE:[0,0,.26],PL:[0,-.02,.1]};
  const NAMES=turkish
    ?{F1:'Gövde',TM:'Kuyruk modülü',WL:'Sol kanat',WR:'Sağ kanat',HT:'Yatay kuyruk',GEAR:'Ana iniş takımı',NOSE:'Burun tekerleği',PL:'Yükler'}
    :{F1:'Body',TM:'Tail module',WL:'Left wing',WR:'Right wing',HT:'Tailplane',GEAR:'Main gear',NOSE:'Nose wheel',PL:'Payloads'};
  const SPOT={F1:[0,.03,.42],TM:[0,.27,-.64],WL:[.7,.05,0],WR:[-.7,.05,0],HT:[.25,0,-.56],GEAR:[.2,-.22,-.14],NOSE:[0,-.2,.48],PL:[0,-.04,0]};
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.setAttribute('class','leads'); svg.setAttribute('aria-hidden','true'); box.append(svg);
  const labels=Object.entries(NAMES).map(([key,text])=>{
    const el=document.createElement('span'); el.className='part'; el.textContent=text; box.append(el);
    const lead=svg.appendChild(document.createElementNS(svg.namespaceURI,'path'));
    return {key,el,lead,x:0,y:0,at:null};
  });
  // Labels stand in two columns at the edges, in the order of their parts, joined to them by thin lines
  function label(dt){
    const wd=canvas.clientWidth, ht=canvas.clientHeight, show=Math.max(0,apart*2-1);
    svg.style.opacity=show; for(const l of labels) l.el.style.opacity=show;
    if(!show) return;
    for(const l of labels){
      const m=MOVE[l.key], q=SPOT[l.key]; v.set(q[0]+m[0],q[1]+m[1],q[2]+m[2]).multiplyScalar(SCALE).project(camera);
      l.x=(v.x+1)/2*wd; l.y=(1-v.y)/2*ht;
    }
    const byX=[...labels].sort((a,b)=>a.x-b.x), top=58, step=Math.min(64,(ht-top-44)/3), k=reduceMotion?1:Math.min(1,dt*8);
    [byX.slice(0,4),byX.slice(4)].forEach((col,right)=>col.sort((a,b)=>a.y-b.y).forEach((l,i)=>{
      const x=right?wd-12-l.el.offsetWidth:12, y=top+i*step+(ht-top-44-step*3)/2;
      if(!l.at) l.at=[x,y]; l.at[0]+=(x-l.at[0])*k; l.at[1]+=(y-l.at[1])*k;
      l.el.style.transform=`translate(${l.at[0].toFixed(1)}px,${l.at[1].toFixed(1)}px) translateY(-50%)`;
      const from=right?l.at[0]:l.at[0]+l.el.offsetWidth;
      l.lead.setAttribute('d',`M${from.toFixed(1)} ${l.at[1].toFixed(1)}L${l.x.toFixed(1)} ${l.y.toFixed(1)}m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0`);
    }));
  }

  const controls=new OrbitControls(camera,canvas);
  controls.enableDamping=true; controls.enablePan=controls.enableZoom=false;
  controls.autoRotateSpeed=1.1; controls.minPolarAngle=.35; controls.maxPolarAngle=1.52; controls.target.set(0,-.12,0);
  let idle=0, apart=0, want=0, shown=-1, turning=false;
  controls.addEventListener('start',()=>{idle=-Infinity; turning=false;}); controls.addEventListener('end',()=>{idle=-3;}); // turns again 3 s after a drag
  canvas.addEventListener('keydown',e=>{
    const step={ArrowLeft:-.15,ArrowRight:.15}[e.key]; if(!step) return;
    e.preventDefault(); idle=-3; camera.position.sub(controls.target).applyAxisAngle(THREE.Object3D.DEFAULT_UP,step).add(controls.target);
  });
  button.addEventListener('click',()=>{ want=want?0:1; turning=want===1&&apart===0; from.setFromVector3(v.subVectors(camera.position,controls.target)); button.setAttribute('aria-pressed',!!want); button.textContent=want?button.dataset.close:button.dataset.open; });

  const v=new THREE.Vector3(), orbit=new THREE.Spherical(), from=new THREE.Spherical();
  function draw(dt){
    idle+=dt; controls.autoRotate=!reduceMotion&&idle>0&&!want;
    apart=reduceMotion?want:THREE.MathUtils.clamp(apart+Math.sign(want-apart)*dt/1.1,Math.min(apart,want),Math.max(apart,want));
    const e=apart*apart*(3-2*apart);
    if(turning){ // swings round to the angle where the parts are easiest to tell apart
      let gap=1.0-from.theta; gap-=Math.round(gap/(2*Math.PI))*2*Math.PI;
      orbit.set(from.radius,from.phi+(1.08-from.phi)*e,from.theta+gap*e); camera.position.setFromSpherical(orbit).add(controls.target);
      if(apart===1) turning=false;
    }
    const {parts,prop,disc}=plane.userData;
    if(prop){
      if(e!==shown){
        shown=e;
        for(const key in MOVE){
          const o=parts[key], home=o.userData.home||(o.userData.home=o.position.clone());
          o.position.fromArray(MOVE[key]).multiplyScalar(e).add(home);
        }
        disc.position.copy(prop.position); disc.visible=e<.02&&!reduceMotion;
        camera.fov=32+8*e; camera.updateProjectionMatrix();
      }
      if(!reduceMotion) prop.rotation.z+=dt*26*(1-e);
    }
    controls.update(dt);
    renderer.render(scene,camera);
    label(dt);
  }
  run(canvas,renderer,(wd,ht)=>{ camera.aspect=wd/ht; camera.updateProjectionMatrix(); },draw);
})();
