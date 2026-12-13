import {createFishingYard} from './fishing-yard.js';
import {FISHING_YARD,fishingYardActive} from './fishing-yard-layout.js';
import {COASTAL_NEAR_DISTANCE,COASTAL_MID_DISTANCE} from './coastal-level-budget.js';
import * as THREE from '../vendor/three.module.min.js';
import {terrain,WATER_LEVEL,LANDMARKS,randomGenerator,dayCycle,weatherAt} from './world.js';
import {isDepleted,enemyAttackPose,closestEnemyWindup} from './game.js';
import {followCamera} from './camera-controller.js';
import {prepareCameraOccluder,createForegroundFade,cameraOccluderRoots} from './camera-occlusion.js';
import {resourceHalfSize} from './resource-contact.js';
import {createCharacter,animateCharacter} from './character.js';
import {animateAuthoredCharacter} from './authored-character.js';
import {createImpactFeedback} from './impact-feedback.js';
const animateActor=(model,...args)=>model.userData.authored?animateAuthoredCharacter(model,...args):animateCharacter(model,...args);
import {createTextileMaterial} from './textile.js';
import {createCreature,animateCreature,resetCreature} from './creature.js';
import {mergeStaticParts} from './merge-parts.js';
import {createCottage} from './cottage-surfaces.js';
import {updateFoliage} from './foliage.js';
import {createBerryBush} from './berry.js';
import {createTree,TREE_FORMS} from './tree.js';
import {createRuin} from './ruin.js';
import {createLighthouse} from './lighthouse.js';
import {createGroundSurface} from './ground-surface.js';
import {visibleGroundSampler} from './ground-support.js';
import {TERRAIN_SIZE,TERRAIN_SEGMENTS} from './terrain-grid.js';
import {createWeatheredRock,initializeRockSurface} from './rock.js';
import {createMeadow,createFiberClump,updateMeadow,updateGroundCover,updateCampClearance} from './meadow.js';
import {createSky,updateSky,skyPalette,atmosphereGLSL} from './sky.js';
import {createSceneFinish} from './scene-finish.js';
import {createAmbientLife} from './ambient-life.js';
import {createGrassCarpet} from './grass-carpet.js';
import {createCoastalReefs} from './coastal-reefs.js';
import {createCampBuilding} from './camp-architecture.js';
import {createFlame,updateCampfire} from './campfire.js';
import {createCrystalDeposit} from './crystal.js';
import {landscapeSample,createHighlandWaymarks,createShoreStones,islandTreeAppearance} from './landscape.js';
import {highlandWaymarkHidden} from './highland-ascent.js';
import {createContactShade} from './contact-shade.js';
import {createWindupCue} from './windup-cue.js';

const palette={bark:0x65513d,leaf:0x365a42,lightLeaf:0x68815b,rock:0x858d86,sand:0xd5c8a7,cloth:0xb86636,cream:0xeee1bd};
const nightSkyBounce=new THREE.Color(0xd4e1f5),daySkyBounce=new THREE.Color(0xe2f1df),nightGroundBounce=new THREE.Color(0x8796af),dayGroundBounce=new THREE.Color(0x697346);
const materials=new Map();
function material(color){if(!materials.has(color))materials.set(color,new THREE.MeshStandardMaterial({color,roughness:1,flatShading:true}));return materials.get(color);}
function mesh(geometry,color,x=0,y=0,z=0){const o=new THREE.Mesh(geometry,material(color));o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;return o;}
function cone(r,h,color,x=0,y=0,z=0,n=7){return mesh(new THREE.ConeGeometry(r,h,n),color,x,y,z);}
function sphere(r,color,x=0,y=0,z=0){return mesh(new THREE.IcosahedronGeometry(r,0),color,x,y,z);}

function resourceTransform(dummy,o,depleted=false){
  const scale=depleted?0:o.scale,height=o.type==='tree'?islandTreeAppearance(o).height:1;
  const vertical=scale===0?0:o.type==='tree'?Math.max(.95,scale*height):scale;
  dummy.position.set(o.x,o.y,o.z);dummy.scale.set(scale,vertical,scale);dummy.rotation.set(0,o.rotation,0);dummy.updateMatrix();
}

function person(color=palette.cloth){
  return createCharacter(color);
}
function resourceModel(type,treeForm='coast'){
  const g=new THREE.Group();
  if(type==='tree'){
    return createTree(treeForm);
  }else if(type==='stone'){
    const rock=createWeatheredRock(1.8),small=createWeatheredRock(.8);
    rock.position.y=1;rock.scale.set(1.4,.9,1);rock.rotation.z=.3;small.position.set(1.6,.4,1);g.add(rock,small);
  }else if(type==='crystal'){
    return createCrystalDeposit();
  }else if(type==='berry'){
    return createBerryBush();
  }else if(type==='fiber'){
    g.add(createFiberClump());
  }else{const shell=sphere(.6,palette.cream,0,.2,0);shell.scale.y=.35;g.add(shell);}
  return g;
}
export function buildingModel(type,cache=null,options={}){
  if(type==='tent'&&!materials.has('tent-cloth'))materials.set('tent-cloth',createTextileMaterial(0xb9a77c,{side:THREE.DoubleSide,roughness:1}));
  return createCampBuilding(type,cache,{...options,clothMaterial:materials.get('tent-cloth'),ashMaterial:type==='campfire'?material(0x302e28):null});
}
function landmarkModel(o,stoneSurface){
  const g=new THREE.Group();
  if(o.type==='npc')return person(o.color);
  if(o.type==='lighthouse'){
    return createLighthouse();
  }else if(o.type==='cottage'){return createCottage(o);}
  else if(o.type==='ruin'){return createRuin(o,terrain,stoneSurface);}
  return g;
}

function warmTreeRepresentation(view,tree,level){
  const camera=view.camera.clone(),{x,y,z}=tree.frame,model=tree[level];
  camera.position.set(x+6,y+5,z+12);camera.lookAt(x,y+5,z);
  const hidden=view.scene.children.filter(o=>o.visible&&!o.isLight&&o!==tree.root);
  const variants=[tree.near,tree.mid,tree.far].filter(Boolean);
  const visibility=variants.map(o=>o.visible),rootVisible=tree.root.visible,culled=[];
  model.traverse(mesh=>{if(mesh.isMesh&&mesh.frustumCulled)culled.push(mesh);});
  try{
    for(const object of hidden)object.visible=false;
    for(const mesh of culled)mesh.frustumCulled=false;
    tree.root.visible=true;
    for(const variant of variants)variant.visible=variant===model;
    view.finish.warmScene(view.scene,camera);
  }finally{
    for(const object of hidden)object.visible=true;
    for(const mesh of culled)mesh.frustumCulled=true;
    tree.root.visible=rootVisible;
    variants.forEach((variant,i)=>{variant.visible=visibility[i];});
  }
}

export class WorldView{
  constructor(canvas,world){
    this.world=world;this.canvas=canvas;this.yaw=.15;this.pitch=.29;this.distance=14;this.titleMode=false;this.trauma=0;this.sprintFov=0;this.resources=new Map();this.creatures=new Map();this.buildings=new Map();this.architectureSurfaceCache=new Map();
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.25;
    this.scene=new THREE.Scene();this.scene.background=new THREE.Color(0xb8d4d5);this.scene.fog=new THREE.Fog(0xb8d4d5,120,470);
    this.camera=new THREE.PerspectiveCamera(55,1,.2,1000);
    this.ambient=new THREE.HemisphereLight(0xe2f1df,0x697346,2.2);this.scene.add(this.ambient);
    this.nightLight=new THREE.DirectionalLight(0x9aadd4,0);this.scene.add(this.nightLight,this.nightLight.target);
    this.sun=new THREE.DirectionalLight(0xffe3ad,3);this.sun.castShadow=true;this.sun.shadow.mapSize.set(2048,2048);Object.assign(this.sun.shadow.camera,{left:-70,right:70,top:70,bottom:-70,near:1,far:240});this.sun.shadow.bias=-.0005;this.scene.add(this.sun,this.sun.target);
    this.rockSurface=initializeRockSurface({anisotropy:this.renderer.capabilities.getMaxAnisotropy()});
    this.createTerrain();this.createWater();this.createScenery();
    this.player=person();this.scene.add(this.player);
    this.contactShade=createContactShade(world);this.scene.add(this.contactShade.group);
    this.impacts=createImpactFeedback();this.scene.add(this.impacts.mesh);
    // One nearby fire light keeps the lighting cost bounded as camps grow.
    this.fireLight=new THREE.PointLight(0xffac52,0,18,1.5);this.scene.add(this.fireLight);
    this.marker=new THREE.Mesh(new THREE.RingGeometry(1.8,2,40),new THREE.MeshBasicMaterial({color:0xf2d58f,side:THREE.DoubleSide,transparent:true,opacity:.85}));this.marker.rotation.x=-Math.PI/2;this.scene.add(this.marker);
    this.windupCue=createWindupCue(terrain);this.scene.add(this.windupCue.mesh);
    this.preview=new THREE.Group();this.scene.add(this.preview);this.finish=createSceneFinish(this.renderer);this.resize();
  }
  installAuthoredCast(cast){
    if(this.authoredCast)throw Error('Authored cast already installed');
    const replacements=[[this.player,cast.actors.traveler],...this.islanders.map(entry=>[entry.model,cast.actors[entry.object.id]])];
    if(replacements.some(([,model])=>!model))throw Error('Incomplete authored cast');
    for(const [old,model]of replacements){model.position.copy(old.position);model.rotation.copy(old.rotation);this.scene.remove(old);this.disposeGroup(old);this.scene.add(model);}
    this.player=cast.actors.traveler;for(const entry of this.islanders)entry.model=cast.actors[entry.object.id];this.authoredCast=cast;
  }
  installWoodlandDressing(dressing){this.woodlandDressing?.release();this.woodlandDressing=dressing;this.scene.add(dressing.root);}
  warmInlandTree(){
    const tree=this.inland?.trees[0];
    if(!tree||!this.finish?.enabled)return;
    // Upload the one shared near model using its real lights and HDR format.
    warmTreeRepresentation(this,tree,'near');
  }
  async warmCoastalTrees(state,signal,nextFrame=()=>new Promise(requestAnimationFrame)){
    if(!this.finish?.enabled||!this.coastal||signal.aborted)return;
    const nearby=this.coastal.trees.filter(t=>!isDepleted(state,t.node)).map(tree=>({tree,
      distance:Math.hypot(tree.node.x-state.player.x,tree.node.z-state.player.z)
    })).sort((a,b)=>a.distance-b.distance||a.tree.node.id.localeCompare(b.tree.node.id));
    // Limit each load to one shared geometry per level. The current mid range is drawn normally.
    const near=nearby.find(({distance})=>distance<COASTAL_NEAR_DISTANCE+12)?.tree;
    const mid=nearby.find(({distance})=>distance>=COASTAL_MID_DISTANCE&&distance<COASTAL_MID_DISTANCE+6)?.tree;
    const warmed=this.warmedCoastalTrees??={near:new WeakSet(),mid:new WeakSet()};
    for(const [tree,level] of [[near,'near'],[mid,'mid']]){
      if(!tree||warmed[level].has(tree.model))continue;
      await nextFrame();
      if(signal.aborted)return;
      warmTreeRepresentation(this,tree,level);
      warmed[level].add(tree.model);
    }
  }
  createTerrain(){
    const geometry=new THREE.PlaneGeometry(TERRAIN_SIZE,TERRAIN_SIZE,TERRAIN_SEGMENTS,TERRAIN_SEGMENTS);geometry.rotateX(-Math.PI/2);const positions=geometry.attributes.position;
    const colors=[],layers=[];
    for(let i=0;i<positions.count;i++){
      const x=positions.getX(i),z=positions.getZ(i),y=terrain(x,z);positions.setY(i,y);
      const sample=landscapeSample(x,z);colors.push(...sample.color.toArray());layers.push(sample.rock,sample.litter,sample.exposure);
    }
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
    geometry.setAttribute('groundLayers',new THREE.Float32BufferAttribute(layers,3));
    this.groundHeight=visibleGroundSampler(geometry);
    const random=randomGenerator(835),pixels=new Uint8Array(256*256*4);
    for(let i=0;i<pixels.length;i+=4){const grain=185+Math.floor(random()*70);pixels[i]=pixels[i+1]=pixels[i+2]=grain;pixels[i+3]=255;}
    const detail=new THREE.DataTexture(pixels,256,256);detail.wrapS=detail.wrapT=THREE.RepeatWrapping;detail.repeat.set(80,80);detail.magFilter=THREE.LinearFilter;detail.minFilter=THREE.LinearMipmapLinearFilter;detail.generateMipmaps=true;detail.needsUpdate=true;
    this.groundSurface=createGroundSurface(detail,{anisotropy:this.renderer.capabilities.getMaxAnisotropy(),landscape:true,rockSurface:this.rockSurface});
    const ground=new THREE.Mesh(geometry,this.groundSurface);ground.castShadow=ground.receiveShadow=true;this.scene.add(ground);
  }
  createWater(){
    // Use the visible terrain grid so shallows and foam meet the beach mesh.
    const size=TERRAIN_SEGMENTS+1,step=TERRAIN_SIZE/TERRAIN_SEGMENTS,half=TERRAIN_SIZE/2;
    const heights=new Uint8Array(size*size*4);
    for(let z=0;z<size;z++)for(let x=0;x<size;x++){
      const h=terrain(x*step-half,z*step-half),i=(z*size+x)*4;
      const encoded=Math.round(THREE.MathUtils.clamp((h+20)/80,0,1)*65535);
      heights[i]=encoded>>8;heights[i+1]=encoded&255;heights[i+3]=255;
    }
    const depthMap=new THREE.DataTexture(heights,size,size);depthMap.magFilter=depthMap.minFilter=THREE.LinearFilter;depthMap.needsUpdate=true;
    const heightMapUv={value:new THREE.Vector2((size-1)/size,.5/size)};
    const palette=skyPalette(240);
    this.waterUniforms={skyZenith:{value:palette.zenith},skyCloud:{value:palette.cloud},skyLight:{value:palette.light},cloudiness:{value:0},skyOrigin:{value:new THREE.Vector2()},time:{value:0},light:{value:1},sunlight:{value:1},windStrength:{value:1},terrainMap:{value:depthMap},heightMapUv,skyColor:{value:this.scene.fog.color},fogRange:{value:new THREE.Vector2(this.scene.fog.near,this.scene.fog.far)}};
    const waterMaterial=new THREE.ShaderMaterial({uniforms:this.waterUniforms,transparent:true,depthWrite:false,
      vertexShader:`varying vec3 world;uniform float time,windStrength;
        void main(){vec3 p=position;p.y+=(sin(p.x*.13+time*.6)*.10+cos(p.z*.17+time*.8)*.10)*windStrength;
        world=(modelMatrix*vec4(p,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
      fragmentShader:`varying vec3 world;uniform float time;uniform float light;uniform float sunlight;uniform float windStrength;uniform sampler2D terrainMap;uniform vec3 skyColor,skyZenith,skyCloud;uniform float skyLight,cloudiness;uniform vec2 fogRange,skyOrigin,heightMapUv;
        ${atmosphereGLSL}
        void main(){
          vec2 uv=world.xz/${TERRAIN_SIZE.toFixed(1)}+.5;
          float inside=step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);
          // Linear decoding preserves interpolation across both height bytes.
          vec2 heightBytes=texture2D(terrainMap,uv*heightMapUv.x+heightMapUv.y).rg;
          float floorHeight=mix(-20.,dot(heightBytes,vec2(256.,1.)/257.)*80.-20.,inside);
          float depth=max(0.,world.y-floorHeight);
          // Luminous turquoise coastal shallows transitioning to deep coastal sapphire.
          vec3 shallow=vec3(.12,.55,.52),midSea=vec3(.045,.26,.36),deep=vec3(.018,.095,.19);
          vec3 body=mix(shallow,midSea,1.-exp(-depth*.28));
          vec3 col=mix(body,deep,1.-exp(-depth*.085))*light;
          // Crossing wave trains replace the old single-direction striped normal field.
          vec2 q=world.xz;
          vec2 slope=vec2(.75,.66)*cos(dot(q,vec2(.75,.66))*.17-time*.7)*.048;
          slope+=vec2(-.5,.866)*cos(dot(q,vec2(-.5,.866))*.29+time*.91)*.034;
          slope+=vec2(.96,-.28)*cos(dot(q,vec2(.96,-.28))*.63-time*1.23)*.024;
          float detail=1.-smoothstep(.1,.8,length(fwidth(q)));
          slope+=vec2(-.24,-.97)*cos(dot(q,vec2(-.24,-.97))*1.19+time*1.47)*.02*detail;
          vec3 normal=normalize(vec3(-slope.x*windStrength,1.,-slope.y*windStrength));
          vec3 eye=normalize(cameraPosition-world),reflected=reflect(-eye,normal);
          reflected.y=max(reflected.y,.015);
          vec3 environment=sampleAtmosphere(reflected,skyOrigin,time,skyColor,skyZenith,skyCloud,skyLight,cloudiness,sunlight);
          float fresnel=.03+.97*pow(1.-max(dot(normal,eye),0.),5.);
          col=mix(col,environment,fresnel*.92);
          // Subsurface turquoise wave-crest glow when sunlight backlights shallow crests.
          vec3 sunDir=normalize(vec3(-.7,1.,.4));
          float sss=pow(max(dot(eye,-sunDir+normal*.45),0.),3.)*(1.-smoothstep(.2,9.,depth))*.22*sunlight;
          col+=vec3(.16,.78,.72)*sss;
          vec3 halfVector=normalize(eye+sunDir);
          float glint=pow(max(dot(normal,halfVector),0.),280.)*2.2+pow(max(dot(normal,halfVector),0.),48.)*.16;
          float wash=sin(depth*7.5-time*1.8+sin(world.x*.55+world.z*.65)*1.2)*.5+.5;
          float shoreLine=(1.-smoothstep(.04,.55,depth))*.75;
          float foam=max(shoreLine,(1.-smoothstep(.1,1.55,depth))*smoothstep(.45,.82,wash)*.78);
          col=mix(col,vec3(.88,.95,.92)*light,foam*.72);
          col+=vec3(1.,.88,.66)*glint*sunlight;
          col=mix(col,skyColor,smoothstep(fogRange.x,fogRange.y,length(cameraPosition-world)));
          gl_FragColor=vec4(col,mix(.42,.95,1.-exp(-depth*.42)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`});
    const geometry=new THREE.PlaneGeometry(1800,1800,140,140);geometry.rotateX(-Math.PI/2);this.water=new THREE.Mesh(geometry,waterMaterial);this.water.position.y=WATER_LEVEL;this.scene.add(this.water);
  }
  createScenery(){
    // Shared geometries/materials through instancing keep hundreds of resource nodes inexpensive.
    this.cameraObstacles=this.world.objects.filter(o=>['stone','crystal'].includes(o.type)).map(o=>{
      const radius=resourceHalfSize(o),height=3.5*o.scale;
      return {object:o,box:new THREE.Box3(new THREE.Vector3(o.x-radius,o.y-.3,o.z-radius),new THREE.Vector3(o.x+radius,o.y+height,o.z+radius))};
    });
    const types=['tree','stone','crystal','berry','fiber','shell'];this.batches=[];
    const dummy=new THREE.Object3D();
    for(const type of types){
      for(const form of type==='tree'?TREE_FORMS:[null]){
      const entries=this.world.objects.filter(o=>o.type===type&&(type!=='tree'||islandTreeAppearance(o).form===form)),model=resourceModel(type,form);model.updateMatrixWorld(true);
      if(type==='tree'){
        // Separate tree parts leave the open space below the crown available to the camera.
        const bounds=model.children.map(part=>new THREE.Box3().setFromObject(part));
        for(const o of entries){
          resourceTransform(dummy,o);
          this.cameraObstacles.push({object:o,boxes:bounds.map(box=>box.clone().applyMatrix4(dummy.matrix))});
        }
      }
      mergeStaticParts(model);model.updateMatrixWorld(true);
      for(const part of model.children){
        const batch=new THREE.InstancedMesh(part.geometry,part.material,entries.length);batch.customDepthMaterial=part.customDepthMaterial;batch.castShadow=true;batch.receiveShadow=true;
        if(type==='tree')batch.userData.treeForm=form;
        for(let i=0;i<entries.length;i++){const o=entries[i];resourceTransform(dummy,o);batch.setMatrixAt(i,dummy.matrix.clone().multiply(part.matrix));if(type==='tree'&&part.material.alphaTest>0)batch.setColorAt(i,islandTreeAppearance(o).tint);}
        batch.computeBoundingSphere(); // Include all nodes before depletion hides any instance.
        batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.scene.add(batch);this.batches.push({batch,entries,part:part.matrix.clone(),hidden:new Set()});
      }
      }
    }
    this.islanders=[];
    for(const o of LANDMARKS){const g=landmarkModel(o,this.rockSurface);if(o.type!=='npc'){this.cameraForegroundRoots??=[];this.cameraForegroundRoots.push(g);}g.position.set(o.x,terrain(o.x,o.z),o.z);if(o.type==='ruin')this.cameraObstacles.push({object:o,boxes:g.userData.cameraBoxes.map(box=>box.clone().translate(g.position))});if(o.type==='npc'){animateCharacter(g,{x:o.x,z:o.z,yaw:0,time:0,attackAt:-100,selected:'hand'},0,terrain);this.islanders.push({object:o,model:g});}this.scene.add(g);if(o.type==='lighthouse')this.lighthouse=g;if(o.type==='cottage')this.cottage=g;}
    const random=randomGenerator(4321);
    this.meadow=[...createMeadow(random,this.world.objects,this.groundHeight,{settlement:true,highland:true,shoal:true}),...createShoreStones({highland:true,rockSurface:this.rockSurface})];this.scene.add(...this.meadow);
    this.highlandWaymarks=createHighlandWaymarks(this.groundHeight,this.rockSurface);
    this.scene.add(...this.highlandWaymarks);this.cameraForegroundRoots.push(...this.highlandWaymarks);
    this.fishingYard=createFishingYard();this.scene.add(this.fishingYard.root);
    this.yardCameraBoxes=FISHING_YARD.boxes.map(([a,b])=>new THREE.Box3(new THREE.Vector3(...a),new THREE.Vector3(...b)));
    this.sky=createSky();this.scene.add(this.sky);
    this.ambientLife=createAmbientLife(terrain,LANDMARKS);this.scene.add(this.ambientLife.root);
    this.grassCarpet=createGrassCarpet(this.groundHeight??terrain);this.scene.add(this.grassCarpet.mesh);
    this.coastalReefs=createCoastalReefs(this.groundHeight??terrain,this.rockSurface);this.scene.add(this.coastalReefs.mesh);
  }
  updateIslanders(state,near,dt){
    for(const [i,{object:o,model:g}]of this.islanders.entries()){
      const distance=Math.hypot(state.player.x-o.x,state.player.z-o.z);
      const yaw=near?.id===o.id&&distance>.25&&distance<7?Math.atan2(state.player.x-o.x,state.player.z-o.z):g.rotation.y;
      const time=state.time+i*1.7;
      animateActor(g,{x:o.x,z:o.z,yaw,time,attackAt:-100,selected:'hand'},dt,terrain);
      // Subtle arm motion leaves the torso and planted feet on their existing ground pose.
      if(g.userData.authored)continue;
      for(let side=0;side<2;side++){
        g.userData.shoulders[side].rotation.z=(side?1:-1)*(.04+Math.sin(time*1.6)*.015);
        g.userData.elbows[side].rotation.x-=Math.sin(time*1.6+side)*.025;
      }
    }
  }
  sync(state){
    const switched=this.syncedState!==state;
    if(switched){
      this.cameraRoute={reset:true};
      this.cameraFade?.reset();
      this.gatherAt=this.hurtAt=-100;
      this.gatherKind=this.gatherTool=this.gatherTarget=null;
      this.impacts?.clear();
      if(this.player)this.player.userData.lastPosition=null;
    }
    const dummy=new THREE.Object3D();
    for(const {batch,entries,part,hidden}of this.batches){let changed=false;entries.forEach((o,i)=>{const depleted=isDepleted(state,o);if(depleted===hidden.has(i))return;depleted?hidden.add(i):hidden.delete(i);resourceTransform(dummy,o,depleted);batch.setMatrixAt(i,dummy.matrix.clone().multiply(part));changed=true;});if(changed)batch.instanceMatrix.needsUpdate=true;}
    const definitions=new Map(state.buildings.map(b=>[b.id,b]));
    for(const [id,g]of this.buildings){const b=definitions.get(id);if(!b||g.userData.buildingType!==b.type){this.scene.remove(g);this.disposeGroup(g);this.buildings.delete(id);}}
    for(const b of state.buildings){if(!this.buildings.has(b.id)){const g=buildingModel(b.type,this.architectureSurfaceCache);g.updateMatrixWorld(true);mergeStaticParts(g);g.userData.buildingType=b.type;this.scene.add(g);this.buildings.set(b.id,g);}this.buildings.get(b.id).position.set(b.x,terrain(b.x,b.z),b.z);}
    if(this.fishingYard)this.fishingYard.root.visible=fishingYardActive(state);
    for(const mark of this.highlandWaymarks??[])mark.visible=!highlandWaymarkHidden(state,mark.userData.mark);
    updateCampClearance(this.meadow??[],state.buildings,this.fishingYard?.root.visible?[FISHING_YARD.clearance]:[]);
    const enemies=new Map(state.enemies.map(e=>[e.id,e]));
    for(const [id,g]of this.creatures){if(!enemies.has(id)||g.userData.type!==enemies.get(id).type){this.scene.remove(g);this.disposeGroup(g);this.creatures.delete(id);}}
    this.creatureGeometryCache??=new Map();
    for(const e of state.enemies){if(!this.creatures.has(e.id)){const g=createCreature(e.type,this.creatureGeometryCache);this.scene.add(g);this.creatures.set(e.id,g);}else if(switched)resetCreature(this.creatures.get(e.id));}
    this.syncedState=state;
    this.contactShade?.sync(state);
    this.inland?.afterSync(state);
  }
  disposeGroup(group){const shared=new Set(materials.values()),released=new Set(),sharedGeometry=group.userData.releaseDistant?.()??new Set();group.userData.releaseSurface?.();group.traverse(o=>{if(o.isMesh){if(!sharedGeometry.has(o.geometry))o.geometry.dispose();for(const m of [o.material].flat())if(!shared.has(m)&&!released.has(m)){m.dispose();released.add(m);}}});}
  setPreview(type){
    this.disposeGroup(this.preview);this.preview.clear();
    if(!type)return;
    const model=buildingModel(type,null,{surfaces:false}),shared=new Set(materials.values()),replacements=new Map();
    model.traverse(o=>{if(o.isMesh){
      const original=o.material;
      if(!replacements.has(original)){
        replacements.set(original,new THREE.MeshBasicMaterial({color:0xa6dd9b,transparent:true,opacity:.5,depthWrite:false,side:original.side}));
        if(!shared.has(original))original.dispose();
      }
      o.material=replacements.get(original);
    }});
    this.preview.add(model);
  }
  resize(){
    const w=Math.max(1,this.canvas.clientWidth),h=Math.max(1,this.canvas.clientHeight);
    // Bound fragment work at1080p while retaining the existing mobile detail ceiling.
    this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio||1,1.5,Math.sqrt(1920*1080/(w*h))));
    this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
  }
  updateAtmosphere(time,weather=weatherAt(time)){
    const {daylight}=dayCycle(time);
    const bounceDay=THREE.MathUtils.smoothstep(daylight,.04,.65);
    this.ambient.color.copy(daySkyBounce).lerp(nightSkyBounce,1-bounceDay);
    if(this.ambient.groundColor)this.ambient.groundColor.copy(dayGroundBounce).lerp(nightGroundBounce,1-bounceDay);
    this.ambient.intensity=(.6+Math.sqrt((daylight-.04)/.96)*1.5+.3*(1-bounceDay))*weather.skylight;
    const directSun=daylight*weather.sunlight*THREE.MathUtils.smoothstep(daylight,.04,.12);
    this.sun.intensity=directSun*2.6;
    // Keep the same shadow resources and shaders; refresh the sun map only while it can affect the scene.
    this.sun.shadow.autoUpdate=directSun>0;
    if(this.nightLight)this.nightLight.intensity=.7*(1-THREE.MathUtils.smoothstep(daylight,.12,.65))*weather.skylight;
    this.scene.fog.near=weather.fogNear;this.scene.fog.far=weather.fogFar;
    updateSky(this.sky,time,this.camera,this.scene.fog,weather);
    this.scene.background.copy(this.scene.fog.color);
    const skyUniforms=this.sky.material.uniforms;
    this.waterUniforms.skyZenith.value.copy(skyUniforms.zenith.value);this.waterUniforms.skyCloud.value.copy(skyUniforms.cloud.value);
    this.waterUniforms.skyLight.value=skyUniforms.light.value;this.waterUniforms.cloudiness.value=weather.cloudiness;
    this.waterUniforms.skyOrigin.value.copy(skyUniforms.origin.value);
    this.waterUniforms.time.value=time;this.waterUniforms.light.value=(.15+daylight*.85)*weather.skylight;
    this.waterUniforms.sunlight.value=directSun;
    this.waterUniforms.windStrength.value=weather.windStrength;
    this.waterUniforms.fogRange.value.set(weather.fogNear,weather.fogFar);
    this.finish?.setAtmosphere?.(this.scene.fog.color,daylight,directSun);
  }
  triggerTrauma(amount=.45){
    if(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
    this.trauma=Math.min(1,Math.max(this.trauma||0,amount));
  }
  async prepareImport(state,near,signal){
    if(!this.finish?.enabled||signal.aborted)return;
    this.prepareFrame(state,near,null,false,0,closestEnemyWindup(state));
    if(this.finish.canCompileWorld)await this.finish.compileWorld(this.scene,this.camera,signal);
    await this.warmCoastalTrees(state,signal);
  }
  prepareFrame(state,near,placement,moving,dt,windup,running=false){
    this.coastal?.update(state);
    this.inland?.update(state);
    const p=state.player,h=Math.max(terrain(p.x,p.z),-.45),weather=weatherAt(state.time);
    updateFoliage(state.time,weather.windStrength);
    updateMeadow(state.time,weather.windStrength);
    this.woodlandDressing?.update(state,weather.windStrength);
    const cycle=dayCycle(state.time);
    this.ambientLife?.update(state.time,p,cycle.daylight,weather.windStrength,this.renderer?.getPixelRatio?.()??1);
    this.grassCarpet?.update(state.time,p,weather.windStrength,state.buildings,this.fishingYard?.root.visible??true);
    let fire=null,fireDistance=36;
    for(const b of state.buildings)if(b.type==='campfire'){const model=this.buildings.get(b.id);if(model)updateCampfire(model,state.time);const distance=Math.hypot(b.x-p.x,b.z-p.z);if(distance<fireDistance){fire=b;fireDistance=distance;}}
    const night=1-THREE.MathUtils.smoothstep(dayCycle(state.time).daylight,.04,.28);
    if(this.cottage){
      const {lantern,windowGlass}=this.cottage.userData;
      windowGlass.emissiveIntensity=.38*night;
      lantern.glass.emissiveIntensity=2.2*night;
    }
    if(this.fishingYard?.lantern)this.fishingYard.lantern.glass.emissiveIntensity=1.65*night;

    // Landscape lighting keeps one point-light slot. A nearby player camp has priority.
    if(fire&&fireDistance<30){
      this.fireLight.color.setHex(0xffac52);
      this.fireLight.distance=18+5*night;
      this.fireLight.intensity=(20+7*night+Math.sin(state.time*9)*2+Math.sin(state.time*17))*(1-Math.min(1,Math.max(0,fireDistance-18)/12));
      this.fireLight.position.set(fire.x,terrain(fire.x,fire.z)+1.8,fire.z);
    }else{
      this.fireLight.intensity=0;
      if(this.cottage&&night>0){
        const home=this.cottage.position;
        const distance=Math.hypot(p.x-home.x,p.z-home.z);
        const clearance=THREE.MathUtils.smoothstep(fireDistance,30,36);
        const contribution=night*clearance*(1-THREE.MathUtils.smoothstep(distance,25,48));
        if(contribution>0){
          const {lantern}=this.cottage.userData;
          this.fireLight.color.copy(lantern.glass.emissive);
          this.fireLight.position.copy(home).add(lantern.root.position);
          this.fireLight.position.y-=.1;this.fireLight.position.z+=.31;
          this.fireLight.distance=17;
          this.fireLight.intensity=24*contribution;
        }
      }
    }
    if(this.lighthouse){const {lantern,beacon}=this.lighthouse.userData;const lit=state.quest===6;beacon.visible=lit;beacon.rotation.y=state.time*.3;lantern.material.emissive.set(lit?0xffce72:0x000000);lantern.material.emissiveIntensity=lit?2:0;}
    this.updateIslanders(state,near,dt);
    for(const e of state.enemies){
      const g=this.creatures.get(e.id);
      if(!g)continue;
      const pose=enemyAttackPose(state,e);
      animateCreature(g,e,state.time,dt,terrain(e.x,e.z),p,pose,terrain);
    }
    this.windupCue.update(windup,state.time);
    this.player.position.set(p.x,h,p.z);
    animateActor(this.player,{...p,time:state.time,attackAt:state.attackAt,gatherAt:this.gatherAt,gatherKind:this.gatherKind,gatherTarget:this.gatherTarget,gatherTool:this.gatherTool??state.selected,hurtAt:this.hurtAt,selected:state.selected,swimming:terrain(p.x,p.z)<0},dt,terrain);
    this.contactShade?.updateActors(this.player,this.islanders,this.creatures);
    this.impacts?.update(state.time);
    const target=new THREE.Vector3(p.x+Math.sin(this.yaw)*this.distance,h+2.4+Math.tan(this.pitch)*this.distance,p.z+Math.cos(this.yaw)*this.distance);
    target.y=Math.max(target.y,terrain(target.x,target.z)+1.5);
    const focus=new THREE.Vector3(p.x,h+2.4,p.z),boxes=this.cameraObstacles.filter(({object:o})=>Math.hypot(o.x-p.x,o.z-p.z)<this.distance+12&&!isDepleted(state,o)).flatMap(o=>o.boxes??[o.box]);
    // Let nearby shadow detail read against the dark horizon; fire stays a real local light.
    this.finish?.setNightFocus(focus,night);
    if(fishingYardActive(state))boxes.push(...(this.yardCameraBoxes??[]));
    for(const mark of this.highlandWaymarks??[])if(mark.visible&&mark.position.distanceTo(focus)<this.distance+12)boxes.push(...mark.userData.cameraBoxes);
    for(const g of this.buildings.values())if(g.position.distanceTo(focus)<this.distance+12)boxes.push(new THREE.Box3().setFromObject(g));
    for(const o of LANDMARKS)if(['lighthouse','cottage'].includes(o.type)&&Math.hypot(o.x-p.x,o.z-p.z)<this.distance+12){const r=o.type==='lighthouse'?3.2:5,y=terrain(o.x,o.z);boxes.push(new THREE.Box3(new THREE.Vector3(o.x-r,y,o.z-r),new THREE.Vector3(o.x+r,y+(o.type==='lighthouse'?25:9),o.z+r)));}
    // Requested yaw/pitch remain under the player's control while the lens follows a connected path.
    this.cameraRoute??={};const cameraResult=followCamera(focus,this.camera.position,target,boxes,terrain,dt,this.cameraRoute);
    this.camera.position.copy(cameraResult.position);
    this.cameraFade??=createForegroundFade();for(const root of cameraOccluderRoots(this))prepareCameraOccluder(root);
    const bodyFocus=focus.clone();bodyFocus.y-=1;this.cameraFade.update(bodyFocus,this.camera.position,cameraResult.occluded,dt,boxes);
    // A retracted camera frames the body centre; the ordinary distant view keeps its look-ahead.
    const framing=THREE.MathUtils.smoothstep(this.camera.position.distanceTo(focus),3,6),framedFocus=focus.clone();framedFocus.y-=1.4*(1-framing);
    const reducedMotion=Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    this.trauma=Math.max(0,(this.trauma||0)-dt*3.4);
    this.finish?.setTrauma?.(this.trauma);
    if(this.titleMode){
      const orbitTime=reducedMotion?.4:(performance.now()*.00018);
      const angle=-.42+Math.sin(orbitTime)*.32;
      const dist=24;
      const ox=p.x+Math.sin(angle)*dist,oz=p.z+Math.cos(angle)*dist;
      const oy=Math.max(terrain(ox,oz)+4.2,h+8.5);
      this.camera.position.set(ox,oy,oz);
      // Frame the coastal settlement, player, and distant lighthouse into the open right-hand vista.
      this.camera.lookAt(p.x+6,h+3.2,p.z-24);
    }else{
      if(this.trauma>0&&!reducedMotion){
        const amp=this.trauma*this.trauma*.085,t=state.time*47;
        this.camera.position.x+=Math.sin(t)*amp;
        this.camera.position.y+=Math.cos(t*1.3)*amp*.7;
      }
      this.camera.lookAt(framedFocus);
    }
    const targetSprintFov=running&&moving&&!this.titleMode&&!reducedMotion?3.2:0;
    this.sprintFov=(this.sprintFov||0)+(targetSprintFov-(this.sprintFov||0))*Math.min(1,dt*6);
    const fov=(this.titleMode?52:70-15*framing)+this.sprintFov;if(Math.abs(this.camera.fov-fov)>1e-4){this.camera.fov=fov;this.camera.updateProjectionMatrix();}
    updateGroundCover(this.meadow,this.camera.position);
    this.updateAtmosphere(state.time,weather);
    this.sun.position.set(p.x-70,h+100,p.z+40);this.sun.target.position.set(p.x,h,p.z);
    if(this.nightLight){this.nightLight.position.set(p.x+70,h+90,p.z-40);this.nightLight.target.position.set(p.x,h,p.z);}
    this.marker.visible=Boolean(near)&&!placement&&!this.windupCue.mesh.visible;if(near)this.marker.position.set(near.x,Math.max(.3,terrain(near.x,near.z))+.08,near.z);
    if(placement){this.preview.visible=true;this.preview.position.set(placement.x,terrain(placement.x,placement.z),placement.z);this.preview.traverse(o=>{if(o.isMesh)o.material.color.set(placement.error?0xe08568:0xa6dd9b);});}else this.preview.visible=false;
  }
  draw(state,near,placement,moving,dt,windup=closestEnemyWindup(state),running=false){
    this.prepareFrame(state,near,placement,moving,dt,windup,running);
    if(this.finish)this.finish.render(this.scene,this.camera);else this.renderer.render(this.scene,this.camera);
  }
}
