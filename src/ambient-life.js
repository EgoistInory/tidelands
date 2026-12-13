import * as THREE from '../vendor/three.module.min.js';
import {ISLANDS,LANDMARKS,randomGenerator,terrain} from './world.js';

// Pure procedural world life: circling coastal seabirds, day motes / night fireflies,
// and keeper cottage chimney smoke. Zero external assets, three small draw calls.
function createGullGeometry(){
  const positions=[
    // Central sleek body wedge
    0,0,.42,  -.11,.02,-.06,  .11,.02,-.06,
    -.11,.02,-.06,  0,-.02,-.42,  .11,.02,-.06,
    // Left inner & outer wing
    -.09,.02,.10,  -.68,.10,-.04,  -.09,.02,-.14,
    -.68,.10,-.04,  -1.22,.02,-.24,  -.58,.08,-.16,
    // Right inner & outer wing
    .09,.02,.10,  .09,.02,-.14,  .68,.10,-.04,
    .68,.10,-.04,  .58,.08,-.16,  1.22,.02,-.24
  ];
  const colors=[];
  for(let i=0;i<positions.length;i+=3){
    const x=Math.abs(positions[i]),tip=x>.95?.42:x>.5?.94:.98;
    colors.push(tip,tip*.99,tip*.96);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createAmbientLife(heightAt=terrain,landmarks=LANDMARKS){
  const root=new THREE.Group();
  root.name='tidelands-ambient-life';
  const random=randomGenerator(202612);
  const disposables=[];

  // 1. Coastal seabirds circling the four islands & lighthouse.
  const gullCount=16;
  const gullGeo=createGullGeometry();
  const birdUniforms={uTime:{value:0},uWind:{value:1}};
  const gullMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82,side:THREE.DoubleSide});
  gullMat.onBeforeCompile=shader=>{
    shader.uniforms.uTime=birdUniforms.uTime;
    shader.uniforms.uWind=birdUniforms.uWind;
    shader.vertexShader=`uniform float uTime,uWind;\n${shader.vertexShader}`.replace('#include <begin_vertex>',`#include <begin_vertex>
      float wing=abs(position.x);
      if(wing>.08){
        float phase=uTime*(4.2+uWind*1.2)+instanceMatrix[3].x*.09+instanceMatrix[3].z*.07;
        float glide=smoothstep(-.2,.6,sin(phase*.23));
        float flap=sin(phase)*(.26*glide+.05)*pow(wing,1.15);
        transformed.y+=flap;
      }`);
  };
  gullMat.customProgramCacheKey=()=>'tidelands-gull-v1';
  const gulls=new THREE.InstancedMesh(gullGeo,gullMat,gullCount);
  gulls.name='coastal-seabirds';
  gulls.castShadow=false;gulls.receiveShadow=false;gulls.frustumCulled=false;
  const lighthouse=landmarks.find(o=>o.type==='lighthouse');
  const anchors=[
    {x:-72,z:42,r:48,y:26},
    ...(lighthouse?[{x:lighthouse.x,z:lighthouse.z,r:34,y:38}]:[]),
    ...ISLANDS.map(o=>({x:o.x,z:o.z,r:Math.max(32,o.r*.46),y:o.h+16}))
  ];
  const orbits=Array.from({length:gullCount},(_,i)=>{
    const anchor=anchors[i%anchors.length];
    return {
      cx:anchor.x+(random()-.5)*22,
      cz:anchor.z+(random()-.5)*22,
      radius:anchor.r*(.65+random()*.6),
      altitude:anchor.y+random()*14,
      speed:(.085+random()*.07)*(i%2?1:-1),
      phase:random()*Math.PI*2,
      bob:.8+random()*1.4,
      scale:.72+random()*.38
    };
  });
  root.add(gulls);
  disposables.push(gullGeo,gullMat);

  // 2. Day sunlit motes / night glowing fireflies wrapped around the player in GPU space.
  const moteCount=160;
  const moteSeeds=new Float32Array(moteCount*3),motePhase=new Float32Array(moteCount);
  for(let i=0;i<moteCount;i++){
    moteSeeds[i*3]=random()*38;
    moteSeeds[i*3+1]=random()*10;
    moteSeeds[i*3+2]=random()*38;
    motePhase[i]=random()*Math.PI*2;
  }
  const moteGeo=new THREE.BufferGeometry();
  moteGeo.setAttribute('position',new THREE.BufferAttribute(moteSeeds,3));
  moteGeo.setAttribute('aPhase',new THREE.BufferAttribute(motePhase,1));
  const moteUniforms={
    uTime:{value:0},
    uOrigin:{value:new THREE.Vector3()},
    uNight:{value:0},
    uWind:{value:1},
    uPixelRatio:{value:1}
  };
  const moteMat=new THREE.ShaderMaterial({
    uniforms:moteUniforms,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`attribute float aPhase;varying float vAlpha;varying float vNight;
      uniform float uTime,uNight,uWind,uPixelRatio;uniform vec3 uOrigin;
      void main(){
        vec3 drift=vec3(uTime*(.55+.45*uWind)+sin(uTime*.7+aPhase)*1.4,sin(uTime*.9+aPhase*1.7)*.9,cos(uTime*.6+aPhase)*1.2);
        vec3 span=vec3(38.0,mix(10.0,5.2,uNight),38.0);
        vec3 rel=mod(position+drift-uOrigin+span*.5,span)-span*.5;
        vec3 world=uOrigin+rel;
        world.y+=mix(.8,1.1,uNight);
        vec4 mv=modelViewMatrix*vec4(world,1.0);
        gl_Position=projectionMatrix*mv;
        float pulse=.45+.55*sin(uTime*mix(1.3,3.1,uNight)+aPhase*3.7);
        float edge=1.0-smoothstep(11.0,19.0,length(rel.xz));
        vAlpha=pulse*edge*mix(.34,.82,uNight);
        vNight=uNight;
        float size=mix(2.6,4.8,uNight)*uPixelRatio*(12.0/max(-mv.z,3.0));
        gl_PointSize=clamp(size,1.5,14.0);
      }`,
    fragmentShader:`varying float vAlpha;varying float vNight;
      void main(){
        float d=length(gl_PointCoord-.5)*2.0;
        float soft=exp(-d*d*3.4)*step(d,1.0);
        vec3 dayCol=vec3(1.0,.96,.82);
        vec3 nightCol=vec3(1.0,.86,.42);
        vec3 col=mix(dayCol,nightCol,vNight);
        gl_FragColor=vec4(col,soft*vAlpha);
      }`
  });
  const motes=new THREE.Points(moteGeo,moteMat);
  motes.name='ambient-motes';
  motes.frustumCulled=false;
  root.add(motes);
  disposables.push(moteGeo,moteMat);

  // 3. Soft procedural chimney smoke curling from the keeper's cottage.
  const cottage=landmarks.find(o=>o.type==='cottage');
  let smoke=null,smokeOrigin=null;
  const smokeCount=14;
  if(cottage){
    smokeOrigin=new THREE.Vector3(cottage.x+2.3,heightAt(cottage.x,cottage.z)+8.65,cottage.z-.9);
    const smokeGeo=new THREE.IcosahedronGeometry(.45,1);
    const smokeMat=new THREE.MeshBasicMaterial({color:0xe8ece8,transparent:true,opacity:.26,depthWrite:false});
    smoke=new THREE.InstancedMesh(smokeGeo,smokeMat,smokeCount);
    smoke.name='cottage-smoke';
    smoke.frustumCulled=false;
    root.add(smoke);
    disposables.push(smokeGeo,smokeMat);
  }

  const dummy=new THREE.Object3D();
  let disposed=false;

  function update(time,player,daylight=1,windStrength=1,pixelRatio=1){
    if(disposed)return;
    const t=Number.isFinite(time)?time:0;
    const wind=Number.isFinite(windStrength)?THREE.MathUtils.clamp(windStrength,0,1):1;
    const day=Number.isFinite(daylight)?THREE.MathUtils.clamp(daylight,0,1):1;
    const night=1-THREE.MathUtils.smoothstep(day,.08,.45);

    birdUniforms.uTime.value=t;
    birdUniforms.uWind.value=wind;
    gulls.visible=day>.10;
    if(gulls.visible){
      for(let i=0;i<gullCount;i++){
        const o=orbits[i],theta=o.phase+t*o.speed;
        const x=o.cx+Math.cos(theta)*o.radius,z=o.cz+Math.sin(theta)*o.radius;
        const y=o.altitude+Math.sin(t*.45+o.phase)*o.bob;
        const vx=-Math.sin(theta)*o.speed,vz=Math.cos(theta)*o.speed;
        dummy.position.set(x,y,z);
        dummy.rotation.set(0,Math.atan2(vx,vz),o.speed>0?-.22:.22);
        dummy.scale.setScalar(o.scale);
        dummy.updateMatrix();
        gulls.setMatrixAt(i,dummy.matrix);
      }
      gulls.instanceMatrix.needsUpdate=true;
    }

    moteUniforms.uTime.value=t;
    moteUniforms.uNight.value=night;
    moteUniforms.uWind.value=wind;
    moteUniforms.uPixelRatio.value=Math.max(1,Math.min(2,pixelRatio||1));
    if(player){
      const py=Math.max(heightAt(player.x,player.z),0);
      moteUniforms.uOrigin.value.set(player.x,py+2.2,player.z);
    }

    if(smoke&&smokeOrigin){
      const driftX=1.2+wind*2.8,driftZ=.6+wind*1.4;
      for(let i=0;i<smokeCount;i++){
        const life=((t*.17+i/smokeCount)%1+1)%1;
        const rise=life*8.5;
        const sway=Math.sin(t*1.1+i*1.7)*.35*life;
        const scale=(.38+life*1.55)*Math.sin(Math.min(1,life*4)*Math.PI*.5)*(1-Math.max(0,(life-.62)/.38));
        dummy.position.set(smokeOrigin.x+driftX*life+sway,smokeOrigin.y+rise,smokeOrigin.z+driftZ*life);
        dummy.rotation.set(life*1.2,i+life,0);
        dummy.scale.setScalar(Math.max(.001,scale));
        dummy.updateMatrix();
        smoke.setMatrixAt(i,dummy.matrix);
      }
      smoke.instanceMatrix.needsUpdate=true;
      smoke.material.color.setHex(night>.5?0x5e6c78:0xe6ebe8);
      smoke.material.opacity=.18+.12*(1-night);
    }
  }

  function dispose(){
    if(disposed)return;
    disposed=true;
    for(const item of disposables)item.dispose();
  }

  return {root,gulls,motes,smoke,update,dispose};
}
