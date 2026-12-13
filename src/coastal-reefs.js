import * as THREE from '../vendor/three.module.min.js';
import {ISLANDS,LANDMARKS,SPAWN,WATER_LEVEL,randomGenerator,terrain} from './world.js';

// Pure procedural sculpted coastal boulders & tidal reef stacks framing the four islands.
// Reuses existing rockSurface PBR maps when available; 1 InstancedMesh draw call.
function createReefGeometry(){
  const geometry=new THREE.IcosahedronGeometry(1,2);
  const pos=geometry.attributes.position,uv=geometry.attributes.uv,colors=[];
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const angle=Math.atan2(z,x);
    // Angular coastal granite strata with flattened base and sculpted ledges.
    const ridge=1+.18*Math.sin(angle*3+y*2.4)+.12*Math.cos(angle*5-y*1.9)+.08*Math.sin(x*4.1+z*3.7);
    const flatBase=y<0?y*.58:y*.88;
    const ledge=flatBase+.06*Math.sin(flatBase*7.5+angle*2);
    const nx=x*ridge,ny=ledge,nz=z*ridge;
    pos.setXYZ(i,nx,ny,nz);
    if(uv)uv.setXY(i,(angle/(Math.PI*2)+.5)*2,ny*.9+.5);
    // Darker wet tidal skirt near bottom, warm sunlit coastal granite near top.
    const dry=THREE.MathUtils.smoothstep(ny,-.35,.55);
    const shade=.54+.44*dry;
    colors.push(shade*(.96+.06*dry),shade*(.95+.04*dry),shade*(.92-.02*dry));
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createCoastalReefs(heightAt=terrain,rockSurface=null){
  const random=randomGenerator(90421);
  const geometry=createReefGeometry();
  const material=rockSurface??new THREE.MeshStandardMaterial({vertexColors:true,roughness:.92,metalness:.03});
  const entries=[],dummy=new THREE.Object3D(),tint=new THREE.Color();
  const biomeTints=[0x9fa192,0x86948a,0x858d8e,0xb8aa8e];

  for(let bi=0;bi<ISLANDS.length;bi++){
    const island=ISLANDS[bi],clusters=bi===0?15:bi===1?12:11;
    for(let c=0;c<clusters;c++){
      const angle=(c/clusters)*Math.PI*2+(random()-.5)*.28;
      const dx=Math.cos(angle),dz=Math.sin(angle);
      let lo=island.r*.45,hi=island.r*1.38;
      if(heightAt(island.x+dx*hi,island.z+dz*hi)>.4)continue;
      for(let step=0;step<16;step++){
        const mid=(lo+hi)*.5;
        if(heightAt(island.x+dx*mid,island.z+dz*mid)>WATER_LEVEL)lo=mid;else hi=mid;
      }
      const shoreR=lo+(random()-.22)*7.5;
      const cx=island.x+dx*shoreR,cz=island.z+dz*shoreR;
      if(Math.hypot(cx-SPAWN.x,cz-SPAWN.z)<19)continue;
      if(LANDMARKS.some(o=>Math.hypot(cx-o.x,cz-o.z)<18))continue;
      // Keep main inter-island swimming corridors open.
      if(ISLANDS.some((other,oi)=>oi!==bi&&Math.hypot(cx-other.x,cz-other.z)<other.r+18))continue;
      const baseH=heightAt(cx,cz);
      if(baseH<-3.2||baseH>2.4)continue;

      const pieces=2+Math.floor(random()*3);
      for(let p=0;p<pieces;p++){
        const spread=p===0?0:1.6+random()*3.2,pa=random()*Math.PI*2;
        const x=cx+Math.cos(pa)*spread,z=cz+Math.sin(pa)*spread,y=heightAt(x,z);
        if(y<-3.6||y>2.9)continue;
        const mainScale=p===0?1.8+random()*2.1:.85+random()*1.35;
        const sx=mainScale*(.85+random()*.45);
        const sy=mainScale*(.52+random()*.48);
        const sz=mainScale*(.82+random()*.48);
        dummy.position.set(x,y-.28*sy,z);
        dummy.rotation.set((random()-.5)*.25,random()*Math.PI*2,(random()-.5)*.25);
        dummy.scale.set(sx,sy,sz);
        dummy.updateMatrix();
        tint.setHex(biomeTints[bi]).multiplyScalar(.82+random()*.28);
        entries.push({matrix:dummy.matrix.clone(),color:tint.clone()});
      }
    }
  }

  const mesh=new THREE.InstancedMesh(geometry,material,entries.length);
  mesh.name='coastal-reefs';
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  entries.forEach((e,i)=>{mesh.setMatrixAt(i,e.matrix);mesh.setColorAt(i,e.color);});
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();

  let disposed=false;
  return {
    mesh,
    count:entries.length,
    dispose(){
      if(disposed)return;
      disposed=true;
      geometry.dispose();
      if(!rockSurface)material.dispose();
    }
  };
}
