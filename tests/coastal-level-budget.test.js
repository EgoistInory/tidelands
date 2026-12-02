import test from 'node:test';
import assert from 'node:assert/strict';
import {coastalBudgetLevels} from './coastal-level-budget.js';
import * as THREE from '../vendor/three.module.min.js';
import {WorldView} from '../src/scene.js';
test('dense coast has at most one near and three mid nodes with stable ID ties',()=>{
  const rows=Array.from({length:20},(_,i)=>({id:'tree-'+String(i).padStart(2,'0'),x:5,z:0})).reverse();
  const levels=coastalBudgetLevels(rows,{x:0,z:0},new Set());
  assert.equal(levels.filter(r=>r.level==='near').length,1);assert.equal(levels.filter(r=>r.level==='mid').length,3);assert.equal(levels.find(r=>r.level==='near').id,'tree-00');
});
test('depleted trees reserve no expensive slots and distant trees hide',()=>{
  const rows=[{id:'cut',x:1,z:0},{id:'next',x:2,z:0},{id:'distant',x:261,z:0}],levels=coastalBudgetLevels(rows,{x:0,z:0},new Set(['cut']));
  assert.equal(levels.find(r=>r.id==='cut').level,'hidden');assert.equal(levels.find(r=>r.id==='next').level,'near');assert.equal(levels.find(r=>r.id==='distant').level,'hidden');assert.deepEqual(rows.map(r=>r.id),['cut','next','distant']);
});

test('load preparation warms nearby coastal representations once without changing the visible scene',async()=>{
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),geometry=new THREE.BoxGeometry(),material=new THREE.MeshStandardMaterial();
  const first={},second={};
  function tree(id,x,shared){
    const root=new THREE.Group();root.name=id;
    const near=new THREE.Mesh(geometry,material),mid=near.clone(),far=near.clone();
    near.name='near';mid.name='mid';far.name='far';
    near.visible=mid.visible=false;root.add(near,mid,far);scene.add(root);
    return {root,near,mid,far,model:shared,frame:{x,y:0,z:0},node:{id,type:'tree',x,z:0}};
  }
  const mask=()=>scene.children.map(root=>[root.visible,...root.children.map(child=>[child.visible,child.frustumCulled])]);
  const trees=[tree('cut',3,{}),tree('close',19,first),tree('same-model',23,first),tree('next-mid',34,second),tree('distant',41,{})];
  let frames=0;const draws=[];
  const view={scene,camera,coastal:{trees},finish:{enabled:true,warmScene(world,eye){
    const [root]=world.children.filter(o=>o.visible);
    assert.notEqual(eye,camera);
    const [part]=root.children.filter(o=>o.visible);
    assert.equal(part.frustumCulled,false);
    draws.push([frames,root.name,part.name]);
  }}};
  const before=mask(),state={player:{x:0,z:0},time:0,depleted:{cut:1}};
  const warm=signal=>WorldView.prototype.warmCoastalTrees.call(view,state,signal,async()=>{frames++;});
  const abort=new AbortController();abort.abort();await warm(abort.signal);assert.deepEqual(draws,[]);
  await warm(new AbortController().signal);await warm(new AbortController().signal);
  assert.deepEqual(draws,[[1,'close','near'],[2,'next-mid','mid']]);
  assert.deepEqual(mask(),before);
  geometry.dispose();material.dispose();
});
