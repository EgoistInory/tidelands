import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import {cottageSurfaces,cottageRoof,createCottage} from '../src/cottage-surfaces.js';
import {LANDMARKS,terrain} from '../src/world.js';

test('roof slope faces have upward finite normals and UVs with physical tile scale',()=>{
  const roof=cottageRoof(),geometry=roof.geometry;
  for(const name of ['position','normal','uv'])assert.ok([...geometry.attributes[name].array].every(Number.isFinite));
  for(let i=0;i<geometry.attributes.normal.count;i++)assert.ok(geometry.attributes.normal.getY(i)>0);
  geometry.computeBoundingBox();assert.ok(geometry.boundingBox.min.x<=-4);assert.ok(geometry.boundingBox.max.z>=3);
  assert.equal(roof.castShadow,true);geometry.dispose();
});

test('architectural materials reuse bounded mipmapped surface textures',()=>{
  const first=cottageSurfaces();assert.equal(cottageSurfaces(),first);
  for(const material of Object.values(first)){
    assert.equal(material.map,material.bumpMap);assert.equal(material.map.image.data.length,256*256*4);
    assert.equal(material.map.generateMipmaps,true);assert.ok(material.roughness>=.85);
    assert.ok(new Set(material.map.image.data).size>20);
  }
});

test('the cottage has a recessed entrance and stone support on the downhill corner',()=>{
  const anchor=LANDMARKS.find(o=>o.type==='cottage'),base=terrain(anchor.x,anchor.z);
  const cottage=createCottage(anchor);cottage.position.set(anchor.x,base,anchor.z);cottage.updateMatrixWorld(true);
  const sample=(x,y)=>new THREE.Raycaster(new THREE.Vector3(anchor.x+x,base+y,anchor.z+4),new THREE.Vector3(0,0,-1))
    .intersectObject(cottage,true)[0]?.point.z-anchor.z;
  assert.ok(sample(0,2)<sample(1.35,2)-.12);
  const ground=terrain(anchor.x+4,anchor.z+3.14)-base;
  assert.ok(ground<-.9);
  assert.ok(sample(4,ground+.05)>3.10);
  assert.ok(new THREE.Box3().setFromObject(cottage).max.z<=anchor.z+3.72);
  assert.ok(cottage.children.length<=10);
});
