import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import {createGrassCarpet} from '../src/grass-carpet.js';
import {createCoastalReefs} from '../src/coastal-reefs.js';
import {SPAWN,LANDMARKS,terrain} from '../src/world.js';
import {dressAuthoredAvatar,attachAuthorHair,WARDROBE_ROLES} from '../src/authored-wardrobe.js';

test('dense grass carpet populates around the traveler, clears camps, and disposes cleanly',()=>{
  const grass=createGrassCarpet(terrain);
  assert.equal(grass.mesh.name,'dense-grass-carpet');
  assert.equal(grass.mesh.count,0);

  grass.update(240,SPAWN,.6,[],true);
  const initialCount=grass.mesh.count;
  assert.ok(initialCount>200,'meadow around coastal spawn should render lush grass tufts');
  assert.ok(grass.mesh.instanceMatrix.array.slice(0,initialCount*16).every(Number.isFinite));

  // Placing a building nearby must clear overlapping grass tufts.
  grass.update(241,SPAWN,.6,[{id:'b1',type:'campfire',x:SPAWN.x+4,z:SPAWN.z+4}],true);
  assert.ok(grass.mesh.count<=initialCount);

  // Out at deep sea, grass carpet clears completely.
  grass.update(242,{x:360,z:360},.6,[],true);
  assert.equal(grass.mesh.count,0,'deep ocean must not spawn grass');

  let disposed=0;
  grass.mesh.geometry.addEventListener('dispose',()=>disposed++);
  grass.mesh.material.addEventListener('dispose',()=>disposed++);
  grass.dispose();grass.dispose();
  assert.equal(disposed,2);
});

test('coastal reefs frame the shorelines deterministically while respecting spawn and landmarks',()=>{
  const a=createCoastalReefs(terrain),b=createCoastalReefs(terrain);
  assert.equal(a.mesh.name,'coastal-reefs');
  assert.ok(a.count>30&&a.count<250);
  assert.deepEqual(a.mesh.instanceMatrix.array,b.mesh.instanceMatrix.array);
  const m=new THREE.Matrix4();
  for(let i=0;i<a.count;i++){
    a.mesh.getMatrixAt(i,m);
    const x=m.elements[12],z=m.elements[14];
    assert.ok(Math.hypot(x-SPAWN.x,z-SPAWN.z)>18,'reefs keep spawn beach clear');
    for(const lm of LANDMARKS)assert.ok(Math.hypot(x-lm.x,z-lm.z)>16,'reefs keep landmarks clear');
  }
  a.dispose();b.dispose();
});

test('traveler receives shoulder poncho and natural hair tint without mutating shared hair material',()=>{
  const root=new THREE.Group(),pelvis=new THREE.Bone(),head=new THREE.Bone(),hand=new THREE.Bone(),spine=new THREE.Bone();
  pelvis.name='pelvis';head.name='Head';hand.name='hand_r';spine.name='spine_03';
  pelvis.add(head,hand,spine);root.add(pelvis);head.position.y=1.65;hand.position.set(-.75,1.4,0);spine.position.y=1.35;
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute([0,1.7,0,.02,1.72,0,-.02,1.72,0,-.73,1.4,0,-.75,1.42,0,-.77,1.4,0,-.12,.6,0,.12,.6,0,0,1.3,0,-.12,.1,0,.12,.1,0,0,.15,.1],3));
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0,2,0,0,0,2,0,0,0,2,0,0,0,...Array(24).fill(0)],4));
  geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(Array.from({length:12},()=>[1,0,0,0]).flat(),4));
  geo.setIndex([...Array(12).keys()]);geo.computeVertexNormals();
  const body=new THREE.SkinnedMesh(geo,new THREE.MeshStandardMaterial());body.name='SuperHero_Male';root.add(body);root.updateMatrixWorld(true);body.bind(new THREE.Skeleton([pelvis,head,hand,spine]));

  dressAuthoredAvatar(root,'traveler');
  const poncho=root.getObjectByName('traveler-poncho');
  assert.ok(poncho?.isMesh&&poncho.parent.name==='spine_03');

  const hairSrc=new THREE.Group(),srcMat=new THREE.MeshStandardMaterial({color:0xffffff});
  const hGeo=new THREE.BufferGeometry();hGeo.setAttribute('position',new THREE.Float32BufferAttribute([0,1.5997999685933693,-.017399985977202482],3));
  hairSrc.add(new THREE.Mesh(hGeo,srcMat));
  const attached=attachAuthorHair(root,hairSrc,'traveler');
  assert.equal(attached.material.color.getHex(),WARDROBE_ROLES.traveler.hairColor);
  assert.equal(srcMat.color.getHex(),0xffffff,'shared source hair material stays untouched');
});
