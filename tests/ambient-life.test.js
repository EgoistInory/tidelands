import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAmbientLife} from '../src/ambient-life.js';
import {LANDMARKS,SPAWN,terrain} from '../src/world.js';

test('procedural ambient life animates seabirds, motes/fireflies and cottage smoke deterministically and disposes cleanly',()=>{
  const life=createAmbientLife(terrain,LANDMARKS);
  assert.equal(life.root.name,'tidelands-ambient-life');
  assert.equal(life.gulls.count,16);
  assert.ok(life.motes.geometry.attributes.position.count===160);
  assert.ok(life.smoke&&life.smoke.count===14);

  life.update(240,SPAWN,1,.5,1.5);
  assert.equal(life.gulls.visible,true);
  assert.ok(life.motes.material.uniforms.uNight.value<.05,'daytime keeps sunlit motes');
  assert.equal(life.motes.material.uniforms.uPixelRatio.value,1.5);
  assert.ok([...life.gulls.instanceMatrix.array].every(Number.isFinite));
  assert.ok([...life.smoke.instanceMatrix.array].every(Number.isFinite));

  const daySmoke=new Float32Array(life.smoke.instanceMatrix.array);
  life.update(242,SPAWN,1,.8,1.5);
  assert.notDeepEqual(life.smoke.instanceMatrix.array,daySmoke,'chimney plume rises and drifts over time');

  life.update(0,SPAWN,.04,.4,1);
  assert.equal(life.gulls.visible,false,'seabirds perch/hide at deep night');
  assert.ok(life.motes.material.uniforms.uNight.value>.95,'night shifts motes into fireflies');

  let disposed=0;
  life.gulls.geometry.addEventListener('dispose',()=>disposed++);
  life.motes.geometry.addEventListener('dispose',()=>disposed++);
  life.smoke.geometry.addEventListener('dispose',()=>disposed++);
  life.dispose();
  life.dispose();
  assert.equal(disposed,3,'disposal releases all procedural geometries once');
  assert.doesNotThrow(()=>life.update(300,SPAWN,1,1,1));
});
