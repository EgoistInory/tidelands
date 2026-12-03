import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../vendor/three.module.min.js';
import {WorldView} from '../src/scene.js';
import {TERRAIN_SEGMENTS,TERRAIN_SIZE} from '../src/terrain-grid.js';
import {terrain,WATER_LEVEL} from '../src/world.js';

test('water depth samples the terrain vertices with enough precision to distinguish shallow shore',()=>{
  const scene=new THREE.Scene();
  scene.fog=new THREE.Fog(0,100,400);
  const view={scene};
  WorldView.prototype.createWater.call(view);
  const {terrainMap,heightMapUv}=view.waterUniforms;
  const {data,width,height}=terrainMap.value.image;
  assert.equal(width,TERRAIN_SEGMENTS+1);
  assert.equal(height,width);
  const step=TERRAIN_SIZE/TERRAIN_SEGMENTS;
  const half=TERRAIN_SIZE/2;
  let shoreVertices=0;
  for(let z=0;z<height;z+=2){
    for(let x=0;x<width;x+=2){
      const ground=terrain(x*step-half,z*step-half);
      if(Math.abs(ground-WATER_LEVEL)>1.25)continue;
      shoreVertices++;
      const offset=(z*width+x)*4;
      const depth=(data[offset]*256+data[offset+1])*80/65535-20;
      assert(Math.abs(depth-ground)<.001);
    }
  }
  assert(shoreVertices>200);
  assert.equal(heightMapUv.value.x,(width-1)/width);
  assert.equal(heightMapUv.value.y,.5/width);
});
