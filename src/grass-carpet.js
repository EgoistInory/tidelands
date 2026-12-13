import * as THREE from '../vendor/three.module.min.js';
import {LANDMARKS,terrain} from './world.js';
import {landscapeSample} from './landscape.js';
import {settlementWearAt} from './settlement-ground.js';
import {FISHING_YARD} from './fishing-yard-layout.js';

// Breath-of-the-Wild style player-centered dense wind-swept grass carpet.
// World-snapped cells eliminate sliding; 1 InstancedMesh draw call, 0 external textures.
function cellHash(ix,iz,salt=0){
  let h=Math.imul(ix,374761393)^Math.imul(iz,668265263)^Math.imul(salt,2147483647);
  h=Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)/4294967296;
}

function createTuftGeometry(){
  const positions=[],normals=[],colors=[],indices=[];
  const rootCol=new THREE.Color(0x6d844c),tipCol=new THREE.Color(0xd5e38c);
  const blades=7;
  for(let b=0;b<blades;b++){
    const angle=b*2.399963+.31,offsetR=b===0?.02:.09+(b%3)*.065;
    const ox=Math.cos(angle)*offsetR,oz=Math.sin(angle)*offsetR;
    const h=.22+(b%3)*.085,lean=.14+(b%2)*.07,baseW=.028;
    const dirX=Math.cos(angle+.45),dirZ=Math.sin(angle+.45);
    const sideX=-dirZ,sideZ=dirX;
    const baseIndex=positions.length/3;
    const steps=3;
    for(let s=0;s<=steps;s++){
      const t=s/steps,y=h*t,curve=t*t*lean,w=baseW*(1-t*.86);
      const cx=ox+dirX*curve,cz=oz+dirZ*curve;
      const c=rootCol.clone().lerp(tipCol,Math.pow(t,.8));
      if(s===steps){
        positions.push(cx,y,cz);
        normals.push(0,1,0);
        colors.push(c.r,c.g,c.b);
      }else{
        for(const side of [-1,1]){
          positions.push(cx+sideX*w*side,y,cz+sideZ*w*side);
          normals.push(0,1,0);
          colors.push(c.r,c.g,c.b);
        }
      }
    }
    for(let s=0;s<steps-1;s++){
      const r0=baseIndex+s*2,r1=r0+2;
      indices.push(r0,r0+1,r1,r1,r0+1,r1+1);
    }
    const lastRow=baseIndex+(steps-1)*2,tip=lastRow+2;
    indices.push(lastRow,lastRow+1,tip);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

const LANDMARK_CLEAR=LANDMARKS.map(o=>({
  x:o.x,z:o.z,
  r:o.type==='cottage'?6.4:o.type==='lighthouse'?5.2:o.type==='ruin'?7.2:1.6
}));

export function createGrassCarpet(heightAt=terrain){
  const halfCells=30,step=.72,span=halfCells*2+1,capacity=span*span;
  const geometry=createTuftGeometry();
  const uniforms={
    uTime:{value:0},
    uWind:{value:1},
    uOrigin:{value:new THREE.Vector3()},
    uPlayer:{value:new THREE.Vector3()}
  };
  const material=new THREE.MeshStandardMaterial({
    vertexColors:true,
    roughness:.88,
    metalness:0,
    side:THREE.DoubleSide
  });
  material.onBeforeCompile=shader=>{
    shader.uniforms.uGrassTime=uniforms.uTime;
    shader.uniforms.uGrassWind=uniforms.uWind;
    shader.uniforms.uGrassOrigin=uniforms.uOrigin;
    shader.uniforms.uGrassPlayer=uniforms.uPlayer;
    shader.vertexShader=`uniform float uGrassTime,uGrassWind;uniform vec3 uGrassOrigin,uGrassPlayer;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec4 gWorld=vec4(position,1.0);
        #ifdef USE_INSTANCING
          gWorld=instanceMatrix*gWorld;
        #endif
        gWorld=modelMatrix*gWorld;
        float hFrac=clamp(position.y/.52,0.0,1.0);
        float dist=length(gWorld.xz-uGrassOrigin.xz);
        float fade=1.0-smoothstep(15.0,21.5,dist);
        transformed.y*=fade;
        float gust=sin(uGrassTime*1.45+gWorld.x*.13+gWorld.z*.10)+.45*sin(uGrassTime*2.3+gWorld.x*.31-gWorld.z*.22);
        vec3 sway=vec3(gust*.13,0.0,cos(uGrassTime*1.25+gWorld.x*.09-gWorld.z*.12)*.08)*hFrac*hFrac*uGrassWind*fade;
        // Gently part grass blades right around the traveler's boots.
        vec2 away=gWorld.xz-uGrassPlayer.xz;
        float pDist=length(away);
        if(pDist<.95&&pDist>.001){
          float push=(1.0-pDist/.95)*hFrac*.26;
          sway.xz+=normalize(away)*push;
          transformed.y*=1.0-(1.0-pDist/.95)*.32*hFrac;
        }
        #ifdef USE_INSTANCING
          transformed.x+=dot(normalize(instanceMatrix[0].xyz),sway);
          transformed.z+=dot(normalize(instanceMatrix[2].xyz),sway);
        #else
          transformed+=sway;
        #endif
      `);
    // Prevent DoubleSide backfaces from flipping the upward grass normal into the ground.
    shader.fragmentShader=shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'
    );
  };
  material.customProgramCacheKey=()=>'tidelands-grass-carpet-v2';

  const mesh=new THREE.InstancedMesh(geometry,material,capacity);
  mesh.name='dense-grass-carpet';
  mesh.castShadow=false;
  mesh.receiveShadow=true;
  mesh.frustumCulled=false;
  mesh.count=0;

  const dummy=new THREE.Object3D(),color=new THREE.Color(),sunTint=new THREE.Color(0xcbd889);
  let lastCellX=Infinity,lastCellZ=Infinity,lastBuildKey='',disposed=false;

  function rebuild(cx,cz,buildings=[],yardVisible=true){
    const yard=yardVisible?FISHING_YARD.clearance:null;
    let count=0;
    for(let dz=-halfCells;dz<=halfCells;dz++)for(let dx=-halfCells;dx<=halfCells;dx++){
      if(dx*dx+dz*dz>(halfCells+.4)*(halfCells+.4))continue;
      const ix=cx+dx,iz=cz+dz;
      const jx=(cellHash(ix,iz,1)-.5)*.72,jz=(cellHash(ix,iz,2)-.5)*.72;
      const wx=(ix+jx)*step,wz=(iz+jz)*step;
      const y=heightAt(wx,wz);
      if(y<2.65||y>36)continue;
      const slope=Math.hypot(heightAt(wx+.45,wz)-heightAt(wx-.45,wz),heightAt(wx,wz+.45)-heightAt(wx,wz-.45));
      if(slope>.43)continue;
      if(settlementWearAt(wx,wz)>.20)continue;
      if(yard&&Math.abs(wx-yard[0])<=yard[2]+.5&&Math.abs(wz-yard[1])<=yard[3]+.5)continue;
      let blocked=false;
      for(const lm of LANDMARK_CLEAR)if((wx-lm.x)**2+(wz-lm.z)**2<lm.r*lm.r){blocked=true;break;}
      if(blocked)continue;
      for(const b of buildings)if((wx-b.x)**2+(wz-b.z)**2<6.2){blocked=true;break;}
      if(blocked)continue;

      const sample=landscapeSample(wx,wz);
      if(sample.rock>.44)continue;
      // Sparse density falloff near sandy edges and dry uplands for natural transitions.
      const density=THREE.MathUtils.smoothstep(y,2.65,4.8)*(1-THREE.MathUtils.smoothstep(sample.rock,.18,.44));
      if(cellHash(ix,iz,3)>density*.92)continue;

      const rot=cellHash(ix,iz,4)*Math.PI*2;
      const scaleW=.78+cellHash(ix,iz,5)*.62;
      const scaleH=(.74+cellHash(ix,iz,6)*.68)*(.75+.35*density);
      dummy.position.set(wx,y-.03,wz);
      dummy.rotation.set(0,rot,0);
      dummy.scale.set(scaleW,scaleH,scaleW);
      dummy.updateMatrix();
      mesh.setMatrixAt(count,dummy.matrix);

      const shade=.84+cellHash(ix,iz,7)*.32;
      color.copy(sample.color).lerp(sunTint,.24).multiplyScalar(shade);
      mesh.setColorAt(count,color);
      count++;
    }
    mesh.count=count;
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }

  function update(time,player,windStrength=1,buildings=[],yardVisible=true){
    if(disposed||!player)return;
    uniforms.uTime.value=Number.isFinite(time)?time:0;
    uniforms.uWind.value=Number.isFinite(windStrength)?THREE.MathUtils.clamp(windStrength,0,1):1;
    const py=heightAt(player.x,player.z);
    uniforms.uPlayer.value.set(player.x,py,player.z);
    const cx=Math.round(player.x/step),cz=Math.round(player.z/step);
    const buildKey=`${yardVisible?1:0}:${buildings.map(b=>`${b.id}@${Math.round(b.x)},${Math.round(b.z)}`).join('|')}`;
    if(Math.hypot(cx-lastCellX,cz-lastCellZ)>=2||buildKey!==lastBuildKey){
      lastCellX=cx;lastCellZ=cz;lastBuildKey=buildKey;
      uniforms.uOrigin.value.set(cx*step,py,cz*step);
      rebuild(cx,cz,buildings,yardVisible);
    }
  }

  function dispose(){
    if(disposed)return;
    disposed=true;
    geometry.dispose();
    material.dispose();
  }

  return {mesh,update,dispose};
}
