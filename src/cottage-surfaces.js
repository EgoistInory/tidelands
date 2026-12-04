import * as THREE from '../vendor/three.module.min.js';
import {randomGenerator,terrain} from './world.js';
import {mergeStaticParts} from './merge-parts.js';

let surfaces;
export function cottageSurfaces(){
  if(surfaces)return surfaces;
  const texture=kind=>{
    const size=256,pixels=new Uint8Array(size*size*4),random=randomGenerator(kind==='roof'?891:kind==='wood'?893:892);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const grain=(random()-.5)*12,i=(y*size+x)*4;
      let rgb;
      if(kind==='roof'){
        const row=Math.floor(y/size*12),v=y/size*12-row;
        const tileX=x/size*8+(row%2)*.5,col=Math.floor(tileX),u=tileX-col;
        const tone=Math.sin(col*37+row*19)*9;
        const seam=u<.035||v<.065;
        const ridge=Math.sin(u*Math.PI)*15;
        const moss=Math.max(0,Math.sin(x*.033)*Math.cos(y*.047)-.52)*38;
        rgb=seam?[70,51,39]:[161+tone+ridge-moss,98+tone*.6+ridge*.4+moss*.3,65+tone*.35+ridge*.25];
      }else if(kind==='wood'){
        const rings=Math.sin(x*.19+Math.sin(y*.018+x*.026)*1.8)*6;
        const grainLines=Math.pow(Math.max(0,Math.sin(x*.57+Math.sin(y*.036)*.7)),8)*13;
        rgb=[136+rings-grainLines,108+rings*.8-grainLines,77+rings*.5-grainLines];
      }else if(kind==='masonry'){
        const row=Math.floor(y/64),course=y%64;
        const shifted=(x+(row%2)*32)%256,block=Math.floor(shifted/64),joint=shifted%64;
        const tone=Math.sin(block*39+row*47)*17;
        const face=Math.sin(x*.12+y*.17)*4+Math.cos(x*.21-y*.13)*5;
        const value=joint<3||course<4?67:131+tone+face;
        rgb=[value*1.04,value,value*.90];
      }else{
        const cloud=Math.sin(x*.044+Math.cos(y*.039))*Math.cos(y*.026)*7;
        rgb=[220+cloud,210+cloud,185+cloud];
      }
      for(let c=0;c<3;c++)pixels[i+c]=Math.max(0,Math.min(255,Math.round(rgb[c]+grain)));
      pixels[i+3]=255;
    }
    const map=new THREE.DataTexture(pixels,size,size);
    map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;
    map.generateMipmaps=true;map.needsUpdate=true;
    return map;
  };
  const roofMap=texture('roof'),plasterMap=texture('plaster'),woodMap=texture('wood'),stoneMap=texture('masonry');
  surfaces={
    roof:new THREE.MeshStandardMaterial({map:roofMap,bumpMap:roofMap,bumpScale:.07,roughness:.87}),
    plaster:new THREE.MeshStandardMaterial({map:plasterMap,bumpMap:plasterMap,bumpScale:.035,roughness:.98}),
    wood:new THREE.MeshStandardMaterial({map:woodMap,bumpMap:woodMap,bumpScale:.025,roughness:.9}),
    masonry:new THREE.MeshStandardMaterial({map:stoneMap,bumpMap:stoneMap,bumpScale:.035,roughness:.96})
  };
  return surfaces;
}

export function cottageRoof(){
  const corners=[[-4.5,4.9,-3.6],[4.5,4.9,-3.6],[4.5,4.9,3.6],[-4.5,4.9,3.6]],top=[0,8.3,0],positions=[],uv=[];
  for(let i=0;i<4;i++){
    const a=corners[i],b=corners[(i+1)%4],width=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const slope=Math.hypot(top[1]-a[1],(a[0]+b[0])*.5,(a[2]+b[2])*.5);
    positions.push(...a,...top,...b);uv.push(0,0,width/8,slope/4,width/4,0);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.computeVertexNormals();
  const roof=new THREE.Mesh(geometry,cottageSurfaces().roof);roof.castShadow=roof.receiveShadow=true;
  return roof;
}

// The lamps are attached to existing structures and never participate in collisions.
export function addSettlementLantern(parent,x,y,z,color=0xffbc78){
  const lantern=new THREE.Group();lantern.position.set(x,y,z);
  const frame=new THREE.MeshStandardMaterial({color:0x312e29,metalness:.3,roughness:.63});
  const glass=new THREE.MeshStandardMaterial({color:0xd8ad6e,roughness:.52,emissive:color,emissiveIntensity:0});
  function part(width,height,depth,dx,dy,dz,material){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(width,height,depth),material);
    mesh.position.set(dx,dy,dz);lantern.add(mesh);
  }
  part(.32,.39,.32,0,0,0,glass);
  part(.41,.08,.41,0,.235,0,frame);part(.37,.07,.37,0,-.235,0,frame);
  for(const dx of [-.15,.15])for(const dz of [-.15,.15])part(.025,.42,.025,dx,0,dz,frame);
  part(.05,.24,.05,0,.38,0,frame);
  mergeStaticParts(lantern);parent.add(lantern);
  return {root:lantern,glass,release(){
    for(const mesh of lantern.children)mesh.geometry.dispose();
    glass.dispose();frame.dispose();
  }};
}

export function createCottage(anchor){
  const group=new THREE.Group(),{wood,plaster,masonry}=cottageSurfaces();
  const timber=wood.clone();timber.color.set(0xc6c2ae);
  const glass=new THREE.MeshStandardMaterial({color:0x31474a,roughness:.38,emissive:0xffb96f,emissiveIntensity:0});
  const brass=new THREE.MeshStandardMaterial({color:0xb9a46c,roughness:.55});
  function box(width,height,depth,x,y,z,material){
    const geometry=new THREE.BoxGeometry(width,height,depth);
    if(material===plaster||material===masonry){
      const {position,normal,uv}=geometry.attributes;
      const scale=material===masonry?2.3:4;
      for(let i=0;i<position.count;i++){
        const u=normal.getX(i)?position.getZ(i)+z:position.getX(i)+x;
        const v=normal.getY(i)?position.getZ(i)+z:position.getY(i)+y;
        uv.setXY(i,u/scale,v/scale);
      }
    }
    const part=new THREE.Mesh(geometry,material);
    part.position.set(x,y,z);part.castShadow=part.receiveShadow=true;group.add(part);
  }
  const base=terrain(anchor.x,anchor.z),sill=.52;
  const localGround=(x,z)=>terrain(anchor.x+x,anchor.z+z)-base;
  let bottom=0;
  for(const x of [-4.15,0,4.15])for(const z of [-3.15,0,3.15])bottom=Math.min(bottom,localGround(x,z)-.15);
  box(8.3,sill-bottom,6.3,0,(sill+bottom)/2,0,masonry);
  for(const [front,top] of [[3.33,.27],[3.52,.02],[3.71,-.23]]){
    const foot=Math.min(localGround(-.95,front),localGround(.95,front),localGround(0,front),top)-.12;
    box(1.9,top-foot,front-3.1,0,(top+foot)/2,(3.1+front)/2,masonry);
  }

  // Keep the original silhouette. The outer wall bridges real door and window recesses.
  box(8,5-sill,5.6,0,(5+sill)/2,-.2,plaster);
  for(const [left,right] of [[-4,-3.16],[-1.64,-.83],[.83,1.64],[3.16,4]]){
    box(right-left,5-sill,.4,(left+right)/2,(5+sill)/2,2.8,plaster);
  }
  box(1.66,1.66,.4,0,4.17,2.8,plaster);
  for(const x of [-2.4,2.4]){
    box(1.52,1.85-sill,.4,x,(1.85+sill)/2,2.8,plaster);
    box(1.52,1.43,.4,x,4.285,2.8,plaster);
    box(1.45,1.60,.06,x,2.71,2.65,glass);
    for(const dx of [-.70,0,.70])box(.10,1.66,.17,x+dx,2.71,2.86,timber);
    for(const y of [1.89,2.71,3.53])box(1.5,.10,.17,x,y,2.86,timber);
    box(1.75,.15,.5,x,1.83,2.99,masonry);
  }
  for(let i=0;i<6;i++)box(.24,2.7,.08,(i-2.5)*.245,1.90,2.73,wood);
  for(const x of [-.79,.79])box(.15,2.86,.26,x,1.94,2.89,timber);
  box(1.73,.18,.26,0,3.34,2.89,timber);
  box(.08,.09,.07,.48,1.78,2.80,brass);
  for(const x of [-3.93,3.93])for(const z of [-2.94,2.94])box(.22,4.4,.22,x,2.72,z,timber);
  for(const z of [-3.08,3.08])box(8.45,.25,.24,0,4.88,z,timber);
  for(const x of [-4.04,4.04])box(.22,.25,6.28,x,4.88,0,timber);
  box(.85,2.7,.85,2.3,7.1,-.9,masonry);
  box(1.05,.18,1.05,2.3,8.48,-.9,masonry);
  group.add(cottageRoof());
  group.userData.lantern=addSettlementLantern(group,1.22,3.32,3.23);
  group.userData.windowGlass=glass;
  mergeStaticParts(group);
  return group;
}
