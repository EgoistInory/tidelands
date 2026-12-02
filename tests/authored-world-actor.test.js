import test from 'node:test';import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import {createAuthoredCharacter,animateAuthoredCharacter,authorSolePoints} from '../src/authored-character.js';
import {loadAuthorFixture} from './helpers/author-fixture.js';
import {LANDMARKS,terrain} from '../src/world.js';
import {WorldView} from '../src/scene.js';

test('actual author rig follows game location, carries selected tools and stays finite across movement and water',()=>{
 const {body,library}=loadAuthorFixture('male'),actor=createAuthoredCharacter(body,library,'traveler');
 const s={x:0,z:0,yaw:0,time:0,selected:'axe',attackAt:-100,gatherAt:-100};
 for(let i=0;i<180;i++){s.time=i/60;s.z=i*7/60;animateAuthoredCharacter(actor,s,1/60,()=>0);actor.updateMatrixWorld(true);assert.equal(actor.position.z,s.z);assert.ok(actor.userData.worldFeet.every(p=>p.toArray().every(Number.isFinite)));}
 assert.equal(actor.userData.axe.visible,true);assert.equal(actor.userData.sword.visible,false);assert.ok(actor.userData.footfallCount>0);
 s.selected='sword';s.swimming=true;s.time+=1;animateAuthoredCharacter(actor,s,1/60,()=>-3);actor.updateMatrixWorld(true);assert.deepEqual(actor.userData.worldFeet,[]);assert.equal(actor.userData.sword.visible,true);
 const chest=actor.getObjectByName('spine_03').getWorldPosition(new THREE.Vector3());assert.ok(Math.abs(chest.y-.12)<.05);
 assert.equal(actor.userData.authored,true);
});
test('actual source rest proportions survive, and planted world supports stay fixed during complete tool actions',()=>{
 for(const fps of [30,60,144]){
  const {body,library}=loadAuthorFixture('female'),actor=createAuthoredCharacter(body,library,'botanist'),ground=(x,z)=>.04*x+.08*z;
  const s={x:2,z:3,yaw:0,time:10,selected:'sword',attackAt:-100,gatherAt:-100};animateAuthoredCharacter(actor,s,1/fps,ground);const initial=actor.userData.worldFeet.map(p=>p.clone());
  for(let frame=0;frame<=fps;frame++){s.time=10+frame/fps;s.attackAt=10;animateAuthoredCharacter(actor,s,1/fps,ground);actor.updateMatrixWorld(true);for(let j=0;j<2;j++){assert.ok(actor.userData.worldFeet[j].distanceTo(initial[j])<1e-6);assert.ok(authorSolePoints(actor)[j].distanceTo(actor.userData.worldFeet[j])<.003, `actual sole error ${authorSolePoints(actor)[j].distanceTo(actor.userData.worldFeet[j])}`);}}
  assert.equal(actor.userData.axe.visible,false);assert.equal(actor.userData.sword.visible,true);
 }
});
test('moving actual sole anchors track support targets through production speeds, slopes and turns',()=>{
 for(const fps of [30,60,144])for(const speed of [7,12]){
  const {body,library}=loadAuthorFixture(),actor=createAuthoredCharacter(body,library),ground=(x,z)=>.06*x+.12*z,s={x:0,z:0,yaw:0,time:0,selected:'hand',attackAt:-100};animateAuthoredCharacter(actor,s,1/fps,ground);let contacts=0;
  for(let i=1;i<=fps*2;i++){s.time=i/fps;s.yaw=Math.min(Math.PI/2,i/fps);s.x+=Math.sin(s.yaw)*speed/fps;s.z+=Math.cos(s.yaw)*speed/fps;animateAuthoredCharacter(actor,s,1/fps,ground);const soles=authorSolePoints(actor);for(let j=0;j<2;j++)if(actor.userData.legs[j].contact){contacts++;const error=soles[j].distanceTo(actor.userData.worldFeet[j]);assert.ok(error<.03,`${fps}/${speed} actual planted sole error ${error}`);}}
  assert.ok(contacts>fps*.1);
 }
});
test('cloned actual rig owns its bones while sharing immutable template buffers',async()=>{
 const {cloneAuthoredRig}=await import('../src/authored-assets.js'),{body}=loadAuthorFixture(),copy=cloneAuthoredRig(body);const source=body.getObjectByName('Head'),head=copy.getObjectByName('Head');assert.notEqual(head,source);head.rotation.y=.7;assert.notEqual(source.rotation.y,head.rotation.y);
 let a,b;body.traverse(o=>{if(o.isSkinnedMesh)a=o;});copy.traverse(o=>{if(o.isSkinnedMesh)b=o;});assert.equal(a.geometry,b.geometry);assert.notEqual(a.skeleton,b.skeleton);assert.equal(b.skeleton.bones.find(o=>o.name==='Head'),head);
});
test('paused actual skeleton and support contacts do not snap into an idle gait',()=>{
 const {body,library}=loadAuthorFixture(),actor=createAuthoredCharacter(body,library),s={x:0,z:0,yaw:0,time:0,selected:'hand',attackAt:-100};animateAuthoredCharacter(actor,s,1/60,()=>0);
 for(let i=1;i<=20;i++){s.z=i*7/60;s.time=i/60;animateAuthoredCharacter(actor,s,1/60,()=>0);}const before=authorSolePoints(actor).map(p=>p.toArray()),plan=structuredClone(actor.userData.plan);
 for(let i=0;i<10;i++)animateAuthoredCharacter(actor,s,0,()=>0);assert.deepEqual(authorSolePoints(actor).map(p=>p.toArray()),before);assert.deepEqual(actor.userData.plan,plan);
});
test('shallow-water visuals wade on the actual floor while deep water uses the real waterline',()=>{
 const {body,library}=loadAuthorFixture(),actor=createAuthoredCharacter(body,library),s={x:0,z:0,yaw:0,time:0,selected:'hand',attackAt:-100,swimming:true};animateAuthoredCharacter(actor,s,1/60,()=>-.4);assert.equal(actor.userData.worldFeet.length,2);assert.equal(actor.userData.plan.baseClip,'Idle_Loop');for(const p of authorSolePoints(actor))assert.ok(Math.abs(p.y+.4)<.003);assert.equal(s.swimming,true);
});
test('existing world-sized tools do not get enlarged a second time by author body normalization',()=>{
 const {body,library}=loadAuthorFixture(),actor=createAuthoredCharacter(body,library);actor.updateMatrixWorld(true);const scale=actor.userData.sword.getWorldScale(new THREE.Vector3());for(const value of scale.toArray())assert.ok(Math.abs(value-1)<.00001);
});
test('restored facing initializes before planting and stationary turns recover each foot',()=>{
 const {body,library}=loadAuthorFixture(),actor=createAuthoredCharacter(body,library),s={x:0,z:0,yaw:Math.PI,time:0,selected:'hand',attackAt:-100};animateAuthoredCharacter(actor,s,1/60,()=>0);assert.ok(Math.abs(actor.rotation.y-Math.PI)<1e-8);
 for(let i=1;i<=120;i++){s.time=i/60;s.yaw=Math.PI+i/120*Math.PI;animateAuthoredCharacter(actor,s,1/60,()=>0);for(const [j,p]of authorSolePoints(actor).entries())if(actor.userData.legs[j].contact)assert.ok(p.distanceTo(actor.userData.worldFeet[j])<.003);}
 assert.ok(actor.userData.footfallCount>0);assert.ok(actor.userData.worldFeet.every(p=>Math.abs(p.y)<.13));
});

test('a discontinuous move discards old foot targets before planning an idle step',()=>{
 const {body,library}=loadAuthorFixture(),actor=createAuthoredCharacter(body,library);
 const old={x:-70,z:102,yaw:0,time:120,selected:'hand'};
 const restored={x:-46,z:86,yaw:-1.42,time:1910.735,selected:'hand'};
 animateAuthoredCharacter(actor,old,1/60);
 animateAuthoredCharacter(actor,restored,0);
 assert.equal(actor.userData.plan.resetContacts,true);
 assert.equal(actor.userData.idleStep,null);
 for(const sole of authorSolePoints(actor)){
  assert.ok(Math.hypot(sole.x-restored.x,sole.z-restored.z)<1);
  assert.ok(Math.abs(sole.y)<.13);
 }
});

test('replacing the save reinitializes player facing even with the same position and time',()=>{
 const {body,library}=loadAuthorFixture(),actor=createAuthoredCharacter(body,library);
 const view={player:actor,batches:[],buildings:new Map(),creatures:new Map()};
 const old={player:{x:0,z:0,yaw:0},time:10,buildings:[],enemies:[]};
 const animate=state=>animateAuthoredCharacter(actor,{...state.player,time:state.time},0);
 WorldView.prototype.sync.call(view,old);
 animate(old);
 const lastPosition=actor.userData.lastPosition;
 WorldView.prototype.sync.call(view,old);
 assert.equal(actor.userData.lastPosition,lastPosition);
 const restored={...old,player:{...old.player,yaw:Math.PI}};
 WorldView.prototype.sync.call(view,restored);
 animate(restored);
 assert.ok(Math.abs(actor.rotation.y-Math.PI)<1e-8);
 assert.equal(actor.userData.idleStep,null);
});

test('an idle turn on the explorer slope can reach each planned step',()=>{
 const {body,library}=loadAuthorFixture(),actor=createAuthoredCharacter(body,library,'explorer');
 const {x,z}=LANDMARKS.find(site=>site.id==='explorer');
 let maxGap=0,maxTargetError=0,steps=0;
 for(let i=0;i<480;i++){
  const time=2150+i/60,yaw=Math.PI*Math.min(1,Math.max(0,(i-180)/120));
  animateAuthoredCharacter(actor,{x,z,time,yaw,attackAt:-100,selected:'hand'},1/60,terrain);
  const rig=actor.userData;
  if(!rig.idleStep||time===rig.idleStep.at)continue;
  const {side}=rig.idleStep,p=authorSolePoints(actor)[side];
  maxGap=Math.max(maxGap,p.y-terrain(p.x,p.z));
  maxTargetError=Math.max(maxTargetError,p.distanceTo(rig.worldFeet[side]));
  steps++;
 }
 assert(steps>0);
 assert(maxGap<=.17,`actual sole gap ${maxGap.toFixed(3)} m`);
 assert(maxTargetError<=.035,`planned step missed by ${maxTargetError.toFixed(3)} m`);
 assert(actor.userData.legs.every(leg=>leg.contact));
});

test('all authored roles retain whole-body acceleration, braking and turn response after the rig replacement',()=>{
 for(const [role,sex] of [['traveler','male'],['keeper','male'],['botanist','female'],['explorer','male']])for(const side of [-1,1]){
  const {body,library}=loadAuthorFixture(sex),actor=createAuthoredCharacter(body,library,role),s={x:0,z:0,yaw:0,time:0,selected:'axe',attackAt:-100};
  animateAuthoredCharacter(actor,s,1/60,()=>0);let bank=0,drive=0,brake=0;
  for(let i=1;i<=120;i++){
   s.time=i/60;s.yaw=side*Math.min(Math.PI/2,i/60);s.x+=Math.sin(s.yaw)*7/60;s.z+=Math.cos(s.yaw)*7/60;animateAuthoredCharacter(actor,s,1/60,()=>0);
   bank=Math.max(bank,-side*actor.userData.body.rotation.z);drive=Math.max(drive,actor.userData.body.rotation.x);
   for(const [j,p]of authorSolePoints(actor).entries())if(actor.userData.legs[j].contact)assert.ok(p.distanceTo(actor.userData.worldFeet[j])<.03);
  }
  assert.ok(bank>.005&&bank<.12,`${role} actual moving turn bank ${bank}`);assert.ok(drive>.002&&drive<.08,`${role} start response ${drive}`);
  for(let i=0;i<180;i++){s.time+=1/60;animateAuthoredCharacter(actor,s,1/60,()=>0);brake=Math.min(brake,actor.userData.body.rotation.x);}
  assert.ok(brake<-.002,`${role} braking response ${brake}`);assert.ok(Math.abs(actor.userData.body.rotation.x)<1e-8&&Math.abs(actor.userData.body.rotation.z)<1e-8);
  const settled=actor.userData.body.rotation.toArray();animateAuthoredCharacter(actor,s,0,()=>0);assert.deepEqual(actor.userData.body.rotation.toArray(),settled);
  s.x+=100;s.time+=1/60;animateAuthoredCharacter(actor,s,1/60,()=>0);assert.equal(actor.userData.body.rotation.x,0);assert.equal(actor.userData.body.rotation.z,0);
  s.swimming=true;s.time+=1/60;animateAuthoredCharacter(actor,s,1/60,()=>-3);assert.equal(actor.userData.body.rotation.x,0);assert.equal(actor.userData.body.rotation.z,0);
 }
});
