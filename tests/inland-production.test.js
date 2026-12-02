import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import {createWorld,terrain} from '../src/world.js';
import {freshGame} from '../src/game.js';
import {footprintBoxes} from '../src/resource-footprint.js';
import {bindInlandVisual} from '../src/inland.js';
import {WorldView} from '../src/scene.js';
function fixture(){
 const world=createWorld(),nodes=world.objects.filter(o=>o.type==='tree').slice(0,2),scene=new THREE.Scene(),geometry=new THREE.BoxGeometry(1,3,1),material=new THREE.MeshStandardMaterial(),model=new THREE.Group();model.add(new THREE.Mesh(geometry,material));let disposed=0;geometry.addEventListener('dispose',()=>disposed++);
 const batch=new THREE.InstancedMesh(geometry,material,2),record={batch,entries:nodes,part:new THREE.Matrix4(),hidden:new Set()};nodes.forEach((node,i)=>batch.setMatrixAt(i,new THREE.Matrix4().makeTranslation(node.x,node.y,node.z)));scene.add(batch);
 const obstacles=[{object:nodes[0],boxes:[new THREE.Box3()]},{object:{id:'keep',type:'stone',x:50,z:50},box:new THREE.Box3()}],view={world,scene,batches:[record],cameraObstacles:obstacles,camera:new THREE.PerspectiveCamera()},poses=nodes.map(node=>({id:node.id,pose:[node.x,node.y,node.z,node.scale,node.rotation],frame:{x:node.x,y:node.y,z:node.z,rotation:0,scale:1}})),plane=new THREE.PlaneGeometry(1,3),materials=Array.from({length:4},()=>new THREE.MeshStandardMaterial()),prepared={data:{unit:1,bodyBoxes:[[[0,0,0],[1,3,1]]],cameraBoxes:[[[0,0,0],[1,3,1]]],placements:poses},layout:{frames:[{center:[0,1.5,0]}]},model,plane,materials,release(){geometry.dispose();material.dispose();plane.dispose();materials.forEach(m=>m.dispose());}};
 return {view,nodes,prepared,record,obstacles,get disposed(){return disposed;}};
}
test('inland release removes wood physics and owned visuals while restoring original live instances',()=>{
 const f=fixture(),state=freshGame(),before=JSON.stringify(f.view.world.objects),matrix=new THREE.Matrix4(),original=f.record.batch.instanceMatrix.array.slice(),bound=bindInlandVisual(f.view,f.prepared);bound.update(state);bound.afterSync();assert(footprintBoxes(f.nodes[0]));assert.equal(f.record.batch.instanceMatrix.array[0],0);assert.equal(typeof bound.release,'function');bound.release();bound.release();assert.equal(footprintBoxes(f.nodes[0]),null);assert.equal(footprintBoxes(f.nodes[1]),null);assert.deepEqual(f.record.batch.instanceMatrix.array,original);assert.equal(f.view.cameraObstacles,f.obstacles);assert.equal(f.view.scene.children.length,1);assert.equal(f.disposed,1);assert.equal(JSON.stringify(f.view.world.objects),before);f.record.batch.getMatrixAt(0,matrix);assert.equal(matrix.elements[0],1);
});
test('released depleted instances remain hidden and current hidden indices stay coherent',()=>{
 const f=fixture(),state=freshGame(),bound=bindInlandVisual(f.view,f.prepared);state.depleted[f.nodes[0].id]=state.time+150;bound.update(state);bound.afterSync();assert.equal(typeof bound.release,'function');bound.release();assert.equal(f.record.batch.instanceMatrix.array[0],0);assert.equal(f.record.batch.instanceMatrix.array[16],1);assert(f.record.hidden.has(0));assert(!f.record.hidden.has(1));
});
test('a duplicate inland install fails without disturbing its existing owner',()=>{
 const f=fixture(),first=bindInlandVisual(f.view,f.prepared),obstacles=f.view.cameraObstacles,count=f.view.scene.children.length;assert.throws(()=>bindInlandVisual(f.view,f.prepared),/already|bound/i);assert.equal(f.view.cameraObstacles,obstacles);assert.equal(f.view.scene.children.length,count);assert(footprintBoxes(f.nodes[0]));first.release();
});
test('night shade attenuates only inland canopy indirect diffuse and restores full daytime light',()=>{
 const {view,prepared}=fixture(),state=freshGame();
 const leaves=new THREE.MeshStandardMaterial({name:'jacaranda_tree_leaves'});
 prepared.model.add(new THREE.Mesh(prepared.plane,leaves));
 const bound=bindInlandVisual(view,prepared);
 const compile=material=>{const shader={uniforms:{},fragmentShader:'#include <aomap_fragment>'};material.onBeforeCompile(shader);return shader;};
 try{
  const near=compile(leaves),far=compile(bound.trees[0].far.material),bark=compile(prepared.model.children[0].material);
  const skylight=near.uniforms.inlandCanopySkylight;
  assert.ok(skylight);assert.equal(far.uniforms.inlandCanopySkylight,skylight);
  assert.match(near.fragmentShader,/reflectedLight\.indirectDiffuse \*= inlandCanopySkylight/);
  assert.equal(bark.fragmentShader,'#include <aomap_fragment>');
  state.time=0;bound.update(state);assert.equal(skylight.value,.55);
  state.time=240;bound.update(state);assert.equal(skylight.value,1);
 }finally{bound.release();leaves.dispose();}
});
test('invalid later placement fails before changing any original resource contacts',()=>{
 const f=fixture();f.prepared.data.placements[1].pose[0]+=1;assert.throws(()=>bindInlandVisual(f.view,f.prepared),/pose/i);assert.equal(footprintBoxes(f.nodes[0]),null);assert.equal(f.view.scene.children.length,1);assert.equal(f.view.cameraObstacles,f.obstacles);f.prepared.release();
});
test('offscreen tree warmup restores visibility, culling and the active camera even if rendering fails',()=>{
 const f=fixture(),view=f.view,bound=bindInlandVisual(view,f.prepared);
 view.inland=bound;
 const tree=bound.trees[0],mesh=tree.near.children[0],cameraPosition=view.camera.position.clone();
 const sun=new THREE.DirectionalLight(),previouslyHidden=new THREE.Group();
 previouslyHidden.visible=false;tree.root.visible=false;tree.near.visible=false;
 view.scene.add(sun,previouslyHidden);
 let draws=0;
 view.finish={enabled:true,warmScene(scene,camera){
  draws++;assert.equal(scene,view.scene);assert.notEqual(camera,view.camera);
  assert(tree.root.visible&&tree.near.visible&&sun.visible);
  assert(!tree.far.visible&&!mesh.frustumCulled&&!f.record.batch.visible&&!bound.trees[1].root.visible);
  throw Error('warm draw failed');
 }};
 try{
  assert.throws(()=>WorldView.prototype.warmInlandTree.call(view),/warm draw failed/);
  assert.equal(draws,1);
  assert.deepEqual(view.camera.position,cameraPosition);
  assert(!tree.root.visible&&!tree.near.visible&&!previouslyHidden.visible);
  assert(tree.far.visible&&mesh.frustumCulled&&f.record.batch.visible&&bound.trees[1].root.visible&&sun.visible);
  view.finish.enabled=false;
  WorldView.prototype.warmInlandTree.call(view);assert.equal(draws,1);
 }finally{bound.release();}
});
test('the checked-in inland placements follow current terrain with visual and contact height offsets intact',()=>{
 const f=fixture(),data=JSON.parse(fs.readFileSync(new URL('../assets/inland/inland-contact-shapes.json',import.meta.url))),frozen=JSON.stringify(data);f.prepared.data=data;
 assert(data.placements.some(p=>terrain(p.pose[0],p.pose[2])!==p.pose[1]),'exercise the actual old-height asset contract');
 const bound=bindInlandVisual(f.view,f.prepared);
 try{for(const tree of bound.trees){
  const p=data.placements.find(p=>p.id===tree.node.id),expected=tree.node.y+p.frame.y-p.pose[1];
  assert.equal(tree.root.position.y,expected);assert.equal(tree.frame.y,expected);
  const bodyBottom=Math.min(...data.bodyBoxes.map(([min])=>min[1]))*p.frame.scale+expected;
  const cameraBottom=Math.min(...data.cameraBoxes.map(([min])=>min[1]))*p.frame.scale+expected;
  assert.ok(Math.abs(Math.min(...footprintBoxes(tree.node).map(([min])=>min[1]))-bodyBottom)<1e-9);
  assert.ok(Math.abs(Math.min(...tree.records.flatMap(r=>r.boxes).map(b=>b.min.y))-cameraBottom)<1e-9);
 }assert.equal(JSON.stringify(data),frozen);}finally{bound.release();}
 for(const p of data.placements)assert.equal(footprintBoxes(f.view.world.objects.find(o=>o.id===p.id)),null);
});
test('an inland node with a non-authoritative height is rejected before any binding',()=>{
 const f=fixture();f.nodes[1].y+=1;f.prepared.data.placements[1].pose[1]+=1;
 assert.throws(()=>bindInlandVisual(f.view,f.prepared),/pose/i);assert.equal(footprintBoxes(f.nodes[0]),null);assert.equal(f.view.scene.children.length,1);f.prepared.release();
});
