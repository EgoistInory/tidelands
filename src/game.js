import {fishingYardActive,fishingYardBlocksMove,fishingYardIntersectsBuilding} from './fishing-yard-layout.js';
import {footprintBlocksMove,footprintIntersectsBuilding,copyFootprint} from './resource-footprint.js';
import {SPAWN,LANDMARKS,terrain,regionAt,createWorld} from './world.js';
import {terrainStepAllowed} from './terrain-grid.js';
import {ATTACK_DURATION,ATTACK_IMPACT,GATHER_DURATION,GATHER_IMPACT,GATHER_RANGE,ENEMY_ATTACK_DURATION,ENEMY_ATTACK_IMPACT} from './action-timing.js';
import {resourceReachDistance,resourceBlocksMove,resourceHalfSize} from './resource-contact.js';
import {ruinBlocksMove} from './ruin-layout.js';
import {HIGHLAND_WAYMARKS,highlandWaymarkNearCamp,highlandWaymarksBlockMove} from './highland-ascent.js';
import {actorRadius,actorBlocksMove,actorBlocksMove3D,targetReachPadding} from './actor-contact.js';
export const ITEMS={wood:'木材',stone:'石料',fiber:'纤维',berry:'浆果',shell:'贝壳',crystal:'晶石',axe:'石斧',sword:'晶石剑',meal:'烤浆果'};
const RESOURCE_ITEMS={tree:'wood',stone:'stone',fiber:'fiber',berry:'berry',shell:'shell',crystal:'crystal'};
const MAX_BUILDINGS=500;
// Windups belong to the current simulation, never to serialized save data.
const enemyAttacks=new WeakMap();
export function cancelEnemyAttacks(state){enemyAttacks.delete(state);}
export function enemyAttackPose(state,enemy){return enemyAttacks.get(state)?.get(enemy.id)??null;}
export function closestEnemyWindup(state){
  const plans=enemyAttacks.get(state);
  if(!plans?.size)return null;
  let closest=null,distance=7;
  for(const enemy of state.enemies){
    const pose=plans.get(enemy.id);
    if(enemy.hp<=0||!pose||pose.resolved||state.time<pose.at||state.time-pose.at>=ENEMY_ATTACK_IMPACT)continue;
    const separation=Math.hypot(enemy.x-state.player.x,enemy.z-state.player.z);
    if(separation<distance){distance=separation;closest={enemy,pose};}
  }
  return closest;
}
export const RECIPES={axe:{name:'石斧',cost:{wood:4,stone:3},description:'提高采集数量和攻击伤害'},meal:{name:'烤浆果',cost:{berry:3},description:'恢复 45 点生命'},sword:{name:'晶石剑',cost:{wood:4,stone:4,crystal:3},description:'伤害提升至 38'},campfire:{name:'营火',cost:{wood:5,stone:3},description:'靠近后选择休息，恢复生命'},tent:{name:'帐篷',cost:{wood:8,fiber:5},description:'设置重生点，恢复体力'},workbench:{name:'工作台',cost:{wood:8,stone:5},description:'解锁晶石剑制作'}};
export const QUESTS=[
  {title:'归航的灯火',text:'与海边的守灯人交谈',hint:'靠近人物后选择交谈'},
  {title:'荒野的第一把工具',text:'采集 4 木材和 3 石料，制作石斧',hint:'靠近资源采集 · 打开制作'},
  {title:'在岛上安一个家',text:'建造一堆营火',hint:'采集 5 木材和 3 石料，再打开制作'},
  {title:'林间的来信',text:'前往苍翠林地，寻找药草师林栖',hint:'打开地图查看林地，可游泳穿越海峡'},
  {title:'雾岬的回声',text:'击败 2 只野兽，再与雾岬的航海家交谈',hint:'面向野兽攻击 · 浆果能恢复生命'},
  {title:'让灯塔重新发光',text:'携带 12 木材、8 石料和 3 晶石修复灯塔',hint:'晶石出现在高地；回到潮汐海岸的灯塔'},
  {title:'群岛，再次相连',text:'灯火已经点亮。整个群岛等待你的探索。',hint:'可以继续建造、制作与自由探索'}
];
export function freshGame(){const world=createWorld();return {version:1,player:{...SPAWN,hp:100,stamina:100,yaw:0},inventory:{wood:0,stone:0,fiber:0,berry:3,shell:0,crystal:0,axe:0,sword:0,meal:0},buildings:[],depleted:{},enemies:world.enemies,quest:0,kills:0,time:120,respawn:{...SPAWN},discovered:['潮汐海岸'],selected:'hand',attackAt:-100,interactAt:-100};}
export function affordable(state,cost){return Object.entries(cost).every(([k,n])=>(state.inventory[k]||0)>=n);}
function spend(state,cost){for(const [k,n]of Object.entries(cost))state.inventory[k]-=n;}
export function craft(state,key){const recipe=RECIPES[key];if(!recipe)return '没有这个配方。';if(!affordable(state,recipe.cost))return '材料不足，去附近探索一下吧。';
  if(key==='sword'&&!state.buildings.some(b=>b.type==='workbench'))return '需要先建造工作台。';
  if(['axe','sword'].includes(key)&&state.inventory[key])return '你已经拥有这件工具。';
  if(['campfire','tent','workbench'].includes(key))return 'place';
  spend(state,recipe.cost);state.inventory[key]=(state.inventory[key]||0)+1;if(['axe','sword'].includes(key))state.selected=key;if(key==='axe'&&state.quest===1)state.quest=2;
  return `制作完成：${recipe.name}`;
}
function resourceIntersectsBuilding(object,building){
  const contact=footprintIntersectsBuilding(object,building);if(contact!==null)return contact;
  if(object.type!=='tree'&&object.type!=='stone'&&object.type!=='crystal')return false;
  const radius=building.type==='tent'?2.15:building.type==='campfire'?1.45:1.5;
  const dx=Math.abs(object.x-building.x),dz=Math.abs(object.z-building.z),half=resourceHalfSize(object);
  if(object.type==='tree'||!half){const reach=object.type==='tree'?Math.max(3,radius+1.15):3;return dx*dx+dz*dz<reach*reach;}
  const x=Math.max(0,dx-half),z=Math.max(0,dz-half);return x*x+z*z<radius*radius;
}
export function canBuild(state,objects,key,x,z){
  if(!['campfire','tent','workbench'].includes(key))return '未知建筑。';
  if(state.buildings.length>=MAX_BUILDINGS)return `建筑已达 ${MAX_BUILDINGS} 座上限，无法继续建造。`;
  if(!affordable(state,RECIPES[key].cost))return '建筑材料不足。';
  if(Math.hypot(x-state.player.x,z-state.player.z)>9)return '请靠近建造位置。';
  const h=terrain(x,z);if(h<1)return '不能建在水里或潮间带。';
  if(Math.abs(terrain(x+2,z)-terrain(x-2,z))+Math.abs(terrain(x,z+2)-terrain(x,z-2))>3)return '这里太陡，换一块平地吧。';
  if(fishingYardActive(state)&&fishingYardIntersectsBuilding({type:key,x,z}))return '这里是修船院，请换一块空地。';
  if(HIGHLAND_WAYMARKS.some(mark=>highlandWaymarkNearCamp(mark,{x,z})))return '与高地路标太近。';
  if(state.buildings.some(b=>Math.hypot(x-b.x,z-b.z)<6)||LANDMARKS.some(b=>Math.hypot(x-b.x,z-b.z)<(b.type==='ruin'?9:7)))return '与现有建筑或人物太近。';
  if(state.enemies.some(e=>e.hp>0&&Math.hypot(x-e.x,z-e.z)<actorRadius(e)+2))return '附近有野兽，请先清理建造位置。';
  // A depleted node still owns its future regrowth footprint.
  const placement={type:key,x,z},occupied=objects.find(o=>resourceIntersectsBuilding(o,placement));
  if(occupied)return (state.depleted[occupied.id]||0)>state.time?'这里的树木或岩石会恢复，请换一块空地。':'这里被树木或岩石占据。';
  return '';
}
export function build(state,objects,key,x,z){const error=canBuild(state,objects,key,x,z);if(error)return error;spend(state,RECIPES[key].cost);state.buildings.push({id:`built-${state.buildings.length}-${Math.floor(state.time*100)}`,type:key,x,z});if(key==='campfire'&&state.quest===2)state.quest=3;if(key==='tent')state.respawn={x,z:z+4};return `建造完成：${RECIPES[key].name}`;}
// Legacy camps take priority over overlapping scenery without relocating or rewriting saved objects.
export function isDepleted(state,object){return (state.depleted[object.id]||0)>state.time||((object.type==='tree'||object.type==='stone'||object.type==='crystal')&&(state.buildings??[]).some(b=>resourceIntersectsBuilding(object,b)));}
export function interact(state,object,{defer=false}={}){if(!object)return '靠近树木、石头、植物或人物后，交互按钮会出现。';if(state.time-state.interactAt<.45)return '';state.interactAt=state.time;
  if(object.type==='npc'){
    if(object.id==='keeper'){if(state.quest===6)return '阿岚：归航灯塔又亮起来了。谢谢你，旅人。海上的人有了回家的方向。';if(state.quest===0)state.quest=1;return '阿岚：风暴熄灭了归航灯塔。先采些木材和石料，做一把石斧，我们会需要它。';}
    if(object.id==='botanist'){
      if(state.quest<3)return '林栖：先完成海岸上阿岚的委托，做一把石斧，再建起营火。安顿好营地后，我们再谈雾岬的事。';
      if(state.quest===3){state.quest=4;state.inventory.berry+=5;return '林栖：雾岬高地上有能点亮灯塔的晶石。野兽守着山路，击退两只，再去找航海家远舟。送你一些浆果。';}
      if(state.quest===6)return '林栖：我看见灯塔的光了。归航的船有了方向，多谢你，旅人。';
      return state.quest===4?'林栖：去雾岬击退两只野兽，再找远舟。他知道怎样修复归航灯塔。':'林栖：带齐 12 木材、8 石料和 3 晶石，回海岸修复灯塔吧。';
    }
    if(object.id==='explorer'){if(state.quest===6)return '远舟：灯塔已经点亮，船队可以安心归航了。旅人，群岛还有许多地方等着你探索。';if(state.quest===4&&state.kills>=2){state.quest=5;state.inventory.crystal+=1;return '远舟：你已经能独自穿过荒野了。这块晶石送给你；带齐材料，回去修复灯塔吧。';}return state.quest<4?'远舟：先去苍翠林地找林栖，她知道雾岬的秘密。':state.kills<2?'远舟：先击退两只野兽，证明山路已经安全。':'远舟：灯塔需要 12 木材、8 石料和 3 晶石。';}
  }
  if(object.type==='lighthouse'){if(state.quest===5&&affordable(state,{wood:12,stone:8,crystal:3})){spend(state,{wood:12,stone:8,crystal:3});state.quest=6;return '灯塔亮了！远处传来船鸣，群岛再次相连。主线已完成，可以继续自由探索。';}return state.quest===6?'归航的灯火长明。谢谢你，旅人。':'修复灯塔需要先完成岛民的委托，并准备 12 木材、8 石料、3 晶石。';}
  if(['campfire','tent'].includes(object.type)){state.player.hp=100;state.player.stamina=100;if(object.type==='tent')state.respawn={x:object.x,z:object.z+4};return object.type==='tent'?'你休息片刻，已将这里设为重生点。':'火光驱散疲惫，生命和体力已恢复。';}
  if(object.type==='workbench')return '工作台已就绪。按 C 可以制作晶石剑。';
  if(object.type==='cottage')return '门口挂着一盏小灯。守灯人正在海边等你。';
  if(object.type==='ruin')return '石碑上刻着：群岛不因海峡而分离，只因灯火而相连。';
  if(isDepleted(state,object))return '这里的资源还在恢复。';
  const item=RESOURCE_ITEMS[object.type];if(!item)return '';
  const count=['wood','stone'].includes(item)?(state.inventory.axe?3:2):item==='crystal'?1:2;
  if(defer){if(terrain(state.player.x,state.player.z)<.15)return '请先靠岸，再采集附近资源。';if(resourceReachDistance(state.player,object)>=GATHER_RANGE)return '靠近资源后再采集。';return {message:'',pending:{state,at:state.time,object:copyFootprint(object,{id:object.id,x:object.x,z:object.z,type:object.type,scale:object.scale}),item,count,resolved:false}};}
  return applyGather(state,object,item,count);
}
export function resolveGather(state,pending){
  if(!pending||pending.state!==state||pending.resolved||pending.at!==state.interactAt||state.time<pending.at+GATHER_IMPACT||state.time>=pending.at+GATHER_DURATION)return null;
  pending.resolved=true;
  if(terrain(state.player.x,state.player.z)<.15)return '请先靠岸，再采集附近资源。';
  if(resourceReachDistance(state.player,pending.object)>=GATHER_RANGE)return '离资源太远，靠近后再采集。';
  if(isDepleted(state,pending.object))return '这里的资源还在恢复。';
  return applyGather(state,pending.object,pending.item,pending.count);
}
function applyGather(state,object,item,count){
  state.inventory[item]+=count;state.depleted[object.id]=state.time+150;
  return `${ITEMS[item]} +${count}`;
}
export function eat(state){const key=state.inventory.meal?'meal':state.inventory.berry?'berry':null;if(!key)return '没有食物，去采些浆果吧。';if(state.player.hp>=100)return '现在生命是满的，先留着食物吧。';state.inventory[key]--;state.player.hp=Math.min(100,state.player.hp+(key==='meal'?45:18));return `吃掉${ITEMS[key]}，恢复生命。`;}
export function attackRange(state,target){return (state.selected==='sword'&&state.inventory.sword?3.2:state.selected==='axe'&&state.inventory.axe?2.6:2.4)+targetReachPadding(target);}
export function attack(state,{defer=false}={}){
  if(state.time-state.attackAt<.6)return {message:'',hits:[]};
  state.attackAt=state.time;
  const weapon=state.selected==='sword'&&state.inventory.sword?'sword':state.selected==='axe'&&state.inventory.axe?'axe':'hand';
  const damage={hand:12,axe:23,sword:38}[weapon],range=attackRange(state);
  if(defer)return {message:'',hits:[],pending:{state,at:state.time,damage,range,resolved:false}};
  return applyAttackDamage(state,damage,range);
}
export function resolveAttack(state,pending){
  if(!pending||pending.state!==state||pending.resolved||pending.at!==state.attackAt||state.time<pending.at+ATTACK_IMPACT||state.time>=pending.at+ATTACK_DURATION)return null;
  pending.resolved=true;return applyAttackDamage(state,pending.damage,pending.range);
}
function applyAttackDamage(state,damage,range){const hits=[],p=state.player,forwardX=Math.sin(p.yaw),forwardZ=Math.cos(p.yaw);
  for(const e of state.enemies){
    const dx=e.x-p.x,dz=e.z-p.z,distance=Math.hypot(dx,dz);
    // Centres include the creature body radius; this is a frontal gameplay arc, not mesh collision.
    if(e.hp<=0||distance>range+targetReachPadding(e)||Math.hypot(distance,terrain(e.x,e.z)-terrain(p.x,p.z))>range+targetReachPadding(e)||(distance>.01&&(dx*forwardX+dz*forwardZ)/distance<.35))continue;
    e.hp-=damage;hits.push(e.id);if(e.hp<=0){state.kills++;state.inventory.fiber+=2;state.inventory.berry++;}
  }
  return {message:hits.length?`命中 ${hits.length} 个目标${state.kills?' · 累计击败 '+state.kills:''}`:'',hits};
}
function canActorMove(state,objects,from,to,mover){
  const {x,z}=to,radius=actorRadius(mover);
  if(Math.abs(x)>390||Math.abs(z)>390||!terrainStepAllowed(from,to,terrain))return false;
  if(fishingYardBlocksMove(state,from,to,radius))return false;
  if(highlandWaymarksBlockMove(state,from,to,radius))return false;
  if(objects.some(o=>!isDepleted(state,o)&&(footprintBlocksMove(from,to,o,radius)??(o.type==='tree'?actorBlocksMove(from,to,o,radius,1.15):resourceBlocksMove(from,to,o,radius)))))return false;
  if(state.buildings.some(o=>o.type!=='campfire'&&actorBlocksMove(from,to,o,radius,1.65)))return false;
  if(LANDMARKS.some(o=>o.type==='ruin'?ruinBlocksMove(from,to,o,radius):o.type==='npc'?actorBlocksMove(from,to,o,radius):['cottage','lighthouse'].includes(o.type)&&actorBlocksMove(from,to,o,radius,o.type==='cottage'?3.65:2.65)))return false;
  if(mover!==state.player&&actorBlocksMove3D(from,to,state.player,terrain,radius))return false;
  return !state.enemies.some(o=>o!==mover&&o.hp>0&&actorBlocksMove3D(from,to,o,terrain,radius));
}
export function movePlayer(state,objects,dx,dz,dt,running=false){
  const p=state.player,length=Math.hypot(dx,dz);if(length<.01)return;
  const swimming=terrain(p.x,p.z)<.15,sprint=running&&!swimming&&p.stamina>2,speed=swimming?5:sprint?12:7;
  if(sprint)p.stamina=Math.max(0,p.stamina-dt*17);
  dx=dx/length*speed*dt;dz=dz/length*speed*dt;p.yaw=Math.atan2(dx,dz);
  const allowed=(x,z)=>canActorMove(state,objects,p,{x,z},p);
  if(allowed(p.x+dx,p.z))p.x+=dx;if(allowed(p.x,p.z+dz))p.z+=dz;
  const region=regionAt(p.x,p.z);if(!state.discovered.includes(region))state.discovered.push(region);
}
function stepEnemy(state,objects,enemy,dx,dz){
  for(const axis of ['x','z']){const next={x:enemy.x,z:enemy.z};next[axis]+=axis==='x'?dx:dz;if(terrain(next.x,next.z)>.3&&canActorMove(state,objects,enemy,next,enemy)){enemy.x=next.x;enemy.z=next.z;}}
}
export function tick(state,dt,running=false,feedback=null,objects=[]){if(feedback){feedback.damage=0;feedback.respawned=false;delete feedback.enemyWindups;}state.time+=dt;if(!running)state.player.stamina=Math.min(100,state.player.stamina+dt*11);let message='';
  let plans=enemyAttacks.get(state);if(!plans){plans=new Map();enemyAttacks.set(state,plans);}
  for(const e of state.enemies){if(e.hp<=0){plans.delete(e.id);continue;}
    let plan=plans.get(e.id);
    if(plan){
      const age=state.time-plan.at,dx=state.player.x-e.x,dz=state.player.z-e.z,distance=Math.hypot(dx,dz);
      if(!plan.resolved&&age>=ENEMY_ATTACK_IMPACT){plan.resolved=true;
        if(distance<2.9&&Math.hypot(distance,terrain(e.x,e.z)-terrain(state.player.x,state.player.z))<2.9&&(distance<.01||(dx*Math.sin(plan.yaw)+dz*Math.cos(plan.yaw))/distance>=.35)&&state.time>=(state.protectedUntil||0)){
          const damage=Math.min(state.player.hp,e.type==='boar'?12:7);state.player.hp-=damage;if(feedback)feedback.damage+=damage;message='受到攻击！空格反击，或拉开距离。';
        }
      }
      if(age>=ENEMY_ATTACK_DURATION){plans.delete(e.id);plan=null;}
    }
    if(plan)continue;
    const speed=e.type==='boar'?4.2:2.5;let travel=speed*dt;
    if(Math.hypot(e.x-state.player.x,e.z-state.player.z)<25){
      let crowded=null,depth=0;
      for(const other of [...LANDMARKS.filter(o=>o.type==='npc'),...state.enemies]){if(other===e||other.hp<=0)continue;const d=Math.hypot(e.x-other.x,e.z-other.z,other.type==='npc'?0:terrain(e.x,e.z)-terrain(other.x,other.z)),overlap=actorRadius(e)+actorRadius(other)-d;if(overlap>depth){depth=overlap;crowded=other;}}
      if(crowded){const before={x:e.x,z:e.z},d=Math.hypot(e.x-crowded.x,e.z-crowded.z),angle=d>1e-8?Math.atan2(e.x-crowded.x,e.z-crowded.z):[...e.id].reduce((n,c)=>n+c.charCodeAt(0),0),step=Math.min(depth+.001,travel);stepEnemy(state,objects,e,Math.sin(angle)*step,Math.cos(angle)*step);travel=Math.max(0,travel-Math.hypot(e.x-before.x,e.z-before.z));}
    }
    const distance=Math.hypot(e.x-state.player.x,e.z-state.player.z),contact=actorRadius(e)+actorRadius(state.player);if(distance<15&&Math.abs(distance-contact)>1e-8){
    const step=Math.min(Math.abs(distance-contact),travel)*(distance>contact?-1:1);
    const angle=distance>1e-8?Math.atan2(e.x-state.player.x,e.z-state.player.z):[...e.id].reduce((n,c)=>n+c.charCodeAt(0),0);
    const dx=Math.sin(angle)*step,dz=Math.cos(angle)*step;
    stepEnemy(state,objects,e,dx,dz);
  }
    if(distance<2.9&&Math.hypot(distance,terrain(e.x,e.z)-terrain(state.player.x,state.player.z))<2.9&&state.time>=(state.protectedUntil||0)&&state.time-(e.attackAt||0)>1.3){e.attackAt=state.time;plans.set(e.id,{at:state.time,yaw:Math.atan2(state.player.x-e.x,state.player.z-e.z),resolved:false});if(feedback)(feedback.enemyWindups??=[]).push({id:e.id,type:e.type});}}
  if(state.player.hp<=0){if(feedback)feedback.respawned=true;Object.assign(state.player,state.respawn,{hp:100,stamina:100});state.protectedUntil=state.time+8;cancelEnemyAttacks(state);message='你在营地醒来。背包已保留，获得 8 秒保护，趁现在重新出发吧。';}
  return message;
}
export function nearest(state,objects){const options=[...LANDMARKS,...state.buildings,...objects.filter(o=>!isDepleted(state,o))];let best=null,d=7;for(const o of options){const dist=RESOURCE_ITEMS[o.type]?resourceReachDistance(state.player,o):Math.hypot(o.x-state.player.x,o.z-state.player.z);if(RESOURCE_ITEMS[o.type]&&dist>=GATHER_RANGE)continue;if(dist<d){d=dist;best=o;}}return best;}
export function nearestEnemy(state){let best=null,d=15;for(const e of state.enemies){if(e.hp<=0)continue;const distance=Math.hypot(e.x-state.player.x,e.z-state.player.z);if(distance<d){d=distance;best=e;}}return best;}
export function serialize(state){return JSON.stringify(state);}
export function restore(raw){const v=JSON.parse(raw);const fresh=freshGame();
  if(v?.version!==1||!v.player||!['x','z','hp','stamina','yaw'].every(k=>Number.isFinite(v.player[k]))||Math.abs(v.player.x)>390||Math.abs(v.player.z)>390||v.player.hp<0||v.player.hp>100||v.player.stamina<0||v.player.stamina>100)throw new Error('存档角色数据无效');
  if(!Number.isInteger(v.quest)||v.quest<0||v.quest>6||!Number.isFinite(v.time)||v.time<0||!Number.isSafeInteger(v.kills)||v.kills<0)throw new Error('存档进度无效');
  if(!v.inventory||Object.keys(ITEMS).some(k=>!Number.isSafeInteger(v.inventory[k])||v.inventory[k]<0))throw new Error('存档背包数据无效');
  if(!Array.isArray(v.buildings)||v.buildings.length>MAX_BUILDINGS||v.buildings.some(b=>!b||!['campfire','tent','workbench'].includes(b.type)||!Number.isFinite(b.x)||!Number.isFinite(b.z)||Math.abs(b.x)>390||Math.abs(b.z)>390||typeof b.id!=='string'||b.id.length===0||b.id.length>128)||new Set(v.buildings.map(b=>b.id)).size!==v.buildings.length)throw new Error('存档建筑数据无效');
  if(!v.depleted||Array.isArray(v.depleted)||typeof v.depleted!=='object'||Object.entries(v.depleted).some(([k,n])=>!/^resource-\d+$|^starter-\d+$/.test(k)||!Number.isFinite(n)||n<0))throw new Error('存档资源数据无效');
  if(!Array.isArray(v.enemies)||v.enemies.length!==fresh.enemies.length||v.enemies.some((e,i)=>!e||e.id!==fresh.enemies[i].id||!['crab','boar'].includes(e.type)||!['x','z','hp'].every(k=>Number.isFinite(e[k]))||Math.abs(e.x)>390||Math.abs(e.z)>390||e.hp>100))throw new Error('存档生物数据无效');
  if(!v.respawn||!Number.isFinite(v.respawn.x)||!Number.isFinite(v.respawn.z)||Math.abs(v.respawn.x)>390||Math.abs(v.respawn.z)>390)throw new Error('存档营地数据无效');
  return {...fresh,...v,enemies:v.enemies.map(e=>({...e,attackAt:Number.isFinite(e.attackAt)?Math.max(0,Math.min(v.time,e.attackAt)):0})),selected:['axe','sword'].includes(v.selected)&&v.inventory[v.selected]>0?v.selected:'hand',protectedUntil:Number.isFinite(v.protectedUntil)?Math.max(0,Math.min(v.time+8,v.protectedUntil)):0,attackAt:-100,interactAt:-100,discovered:Array.isArray(v.discovered)?v.discovered.filter(x=>typeof x==='string').slice(0,10):fresh.discovered};
}
