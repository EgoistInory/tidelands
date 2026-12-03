import {actorBlocksMove} from './actor-contact.js';

// The worn ascent follows the existing safe grade from the shore to the lookout.
export const HIGHLAND_ASCENT = [
  [-79,-151],[-82,-158],[-82,-166],[-79,-173],[-76,-180],[-72,-185],[-70,-190]
];

export const HIGHLAND_WAYMARKS=Object.freeze([
  {x:-77,z:-157.8,radius:.65,stoneHeight:.75,height:2.45},
  {x:-88.7,z:-169.3,radius:.73,stoneHeight:.95,height:2.70},
  {x:-79.7,z:-181.8,radius:.66,stoneHeight:.80,height:2.35},
  {x:-73.1,z:-195.4,radius:.96,stoneHeight:1.25,height:3.65},
  {x:-64.7,z:-193.3,radius:.73,stoneHeight:.95,height:2.63}
].map(Object.freeze));

export function highlandWaymarkNearCamp(mark,point){return Math.hypot(mark.x-point.x,mark.z-point.z)<mark.radius+3;}

export function highlandWaymarkHidden(state,mark){
  return state.buildings.some(building=>highlandWaymarkNearCamp(mark,building));
}

export function highlandWaymarksBlockMove(state,from,to,radius){
  return HIGHLAND_WAYMARKS.some(mark=>actorBlocksMove(from,to,mark,radius,mark.radius)&&!highlandWaymarkHidden(state,mark));
}

const smooth=(a,b,value)=>{
  const t=Math.max(0,Math.min(1,(value-a)/(b-a)));
  return t*t*(3-2*t);
};

export function highlandAscent(x,z,height,slope=0){
  if(x< -104||x> -48||z< -205||z> -143||height<1.2)return null;
  let distance=Infinity;
  for(let i=1;i<HIGHLAND_ASCENT.length;i++){
    const [ax,az]=HIGHLAND_ASCENT[i-1],[bx,bz]=HIGHLAND_ASCENT[i],dx=bx-ax,dz=bz-az;
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
    distance=Math.min(distance,Math.hypot(x-ax-t*dx,z-az-t*dz));
  }
  const hill=smooth(1.2,3,height)*smooth(-205,-197,z)*(1-smooth(-151,-143,z));
  const verge=hill*(1-smooth(12,18,distance));
  const shoulders=hill*(1-smooth(15,24,distance));
  if(shoulders===0)return null;
  const rockBands=.5+.5*Math.sin(height*.94+x*.19+1.4*Math.sin(z*.17));
  const shelter=.5+.27*Math.sin(x*.30+z*.16)+.23*Math.cos(z*.34-x*.11);
  const scatteredEdge=.42*Math.sin(x*1.2+z*.75)+.26*Math.cos(x*.75-z*1.1);
  const wear=verge*(1-smooth(1.1,3.8,distance+scatteredEdge));
  const [lookoutX,lookoutZ]=HIGHLAND_ASCENT.at(-1);
  const flanks=shoulders*smooth(2.3,4.8,distance)*smooth(4,9,Math.hypot(x-lookoutX,z-lookoutZ));
  const stone=flanks*smooth(.30,.78,slope*.42+rockBands*.65)*(1-.72*smooth(.42,.78,shelter));
  const plants=flanks*(1-smooth(.67,1.03,slope))*smooth(.32,.69,shelter)*(1-.55*smooth(.35,.80,rockBands));
  // Expose broad seams along the existing relief on either side of the trail.
  // The layers use terrain material weights, leaving the walking surface intact.
  const bed=height*.19+(x+76)*.021+.18*Math.sin((z+170)*.14);
  const layer=bed-Math.floor(bed);
  const outcrop=shoulders*smooth(3.8,7,distance)*smooth(.08,.26,layer)*(1-smooth(.66,.91,layer))*
    (.8+.2*smooth(.2,.65,slope));
  return {wear,stone,plants,outcrop};
}
