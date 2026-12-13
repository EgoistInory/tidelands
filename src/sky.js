import * as THREE from '../vendor/three.module.min.js';
import {dayCycle,weatherAt} from './world.js';

export function skyPalette(time,cloudiness=0){
  const {daylight}=dayCycle(time),light=(daylight-.04)/.96;
  const twilight=4*light*(1-light);
  const horizon=new THREE.Color(0x0c1726).lerp(new THREE.Color(0xa6dbe2),Math.sqrt(light));
  horizon.lerp(new THREE.Color(0xe69862),twilight*.54);
  const zenith=new THREE.Color(0x040b1c).lerp(new THREE.Color(0x327ec4),light);
  zenith.lerp(new THREE.Color(0x465e8a),twilight*.28);
  const cloud=new THREE.Color(0x142132).lerp(new THREE.Color(0xfaf6eb),light);
  cloud.lerp(new THREE.Color(0xf2b580),twilight*.48);
  const weatherLight=.04+light*.96;
  horizon.lerp(new THREE.Color(0x8899a4).multiplyScalar(weatherLight),cloudiness*.86);
  zenith.lerp(new THREE.Color(0x6e8292).multiplyScalar(weatherLight),cloudiness*.86);
  cloud.lerp(new THREE.Color(0xbcc4ca).multiplyScalar(weatherLight),cloudiness*.86);
  return {horizon,zenith,cloud,light};
}

// One atmospheric field drives the visible sky and the sea reflection.
export const atmosphereGLSL=`
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      float layers(vec2 p){float n=0.0,a=.55;for(int i=0;i<4;i++){n+=noise(p)*a;p=p*2.07+vec2(13.1,7.7);a*=.5;}return n;}
      vec3 sampleAtmosphere(vec3 direction,vec2 origin,float time,vec3 horizon,vec3 zenith,vec3 cloud,float light,float cloudiness,float sunlight){
        vec3 d=normalize(direction);float elevation=max(d.y,0.0);
        float twilight=4.0*light*(1.0-light);
        vec3 color=mix(horizon,zenith,pow(elevation,.48));
        // Subtle Mie scattering glow toward the sun and warm coastal horizon band.
        vec3 sunDirection=normalize(vec3(-70.0,100.0,40.0));
        float sunDot=max(dot(d,sunDirection),0.0);
        float horizonGlow=pow(1.0-elevation,5.0)*(.18+.28*twilight)*(1.0-cloudiness*.7)*light;
        color+=mix(vec3(.88,.96,1.0),vec3(1.0,.68,.42),twilight)*horizonGlow*.22;
        float mie=pow(sunDot,10.0)*.18+pow(sunDot,64.0)*.42;
        float sunDisc=smoothstep(.9986,.9996,sunDot)*1.8;
        // Subtle starfield in clear night sky.
        float nightMask=(1.0-smoothstep(.02,.22,light))*(1.0-cloudiness*.85)*smoothstep(.08,.35,elevation);
        if(nightMask>0.001){
          vec2 starCell=floor(d.xz/max(d.y,.15)*42.0);
          float s=hash(starCell);
          float twinkle=.65+.35*sin(time*2.2+s*47.0);
          color+=vec3(.78,.86,1.0)*step(.992,s)*twinkle*nightMask*.55;
        }
        // Layered coastal cumulus sheet with sun-facing silver/gold rim lighting.
        vec2 p=d.xz/max(d.y,.032)*1.45+origin*.016+vec2(time*.0032,time*.0012);
        float density=layers(p);
        float litDensity=layers(p-sunDirection.xz*.16);
        float coverage=smoothstep(mix(.44,.15,cloudiness),mix(.71,.42,cloudiness),density)*smoothstep(.012,.11,d.y);
        float silver=clamp((density-litDensity)*2.4+.55,0.0,1.0);
        vec3 cloudBase=mix(horizon*.72,cloud*.80,smoothstep(.45,.76,density));
        vec3 cloudLit=mix(cloudBase,cloud*(1.08+.22*silver),smoothstep(.28,.85,silver));
        cloudLit+=mix(vec3(1.0,.92,.76),vec3(1.0,.66,.38),twilight)*pow(sunDot,6.0)*silver*light*sunlight*.28;
        color+=mix(vec3(1.0,.89,.68),vec3(1.0,.66,.36),twilight)*(mie+sunDisc)*light*sunlight*(1.0-coverage*.85);
        color=mix(color,cloudLit,coverage*.94);
        return color;
      }
`;

export function createSky(){
  const palette=skyPalette(240);
  const material=new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,depthTest:false,fog:false,
    uniforms:{time:{value:0},origin:{value:new THREE.Vector2()},horizon:{value:palette.horizon},zenith:{value:palette.zenith},cloud:{value:palette.cloud},light:{value:palette.light},cloudiness:{value:0},sunlight:{value:1}},
    vertexShader:`varying vec3 direction;
      void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying vec3 direction;
      uniform float time,light,cloudiness,sunlight;uniform vec2 origin;uniform vec3 horizon,zenith,cloud;
      ${atmosphereGLSL}
      void main(){
        vec3 color=sampleAtmosphere(direction,origin,time,horizon,zenith,cloud,light,cloudiness,sunlight);
        gl_FragColor=vec4(color,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sky=new THREE.Mesh(new THREE.SphereGeometry(850,32,16),material);
  sky.name='tidelands-sky';sky.renderOrder=-100;sky.frustumCulled=false;
  return sky;
}

export function updateSky(sky,time,camera,fog,weather=weatherAt(time)){
  const palette=skyPalette(time,weather.cloudiness),uniforms=sky.material.uniforms;
  sky.position.copy(camera.position);uniforms.origin.value.set(camera.position.x,camera.position.z);
  uniforms.time.value=time;uniforms.light.value=palette.light;
  uniforms.cloudiness.value=weather.cloudiness;uniforms.sunlight.value=weather.sunlight;
  for(const key of ['horizon','zenith','cloud'])uniforms[key].value.copy(palette[key]);
  fog.color.copy(palette.horizon);
}
