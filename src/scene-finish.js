import * as THREE from '../vendor/three.module.min.js';

// Shared HDR finish: small contact shadows and restrained light spill, with no downloaded assets.
export function createSceneFinish(renderer){
  if(!renderer.extensions.has('EXT_color_buffer_float'))return null;
  const color=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
  // Foliage alpha-to-coverage requires a multisampled target, matching the original canvas AA.
  color.samples=Math.min(4,renderer.capabilities.maxSamples);
  color.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
  const glow=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false}),blur=glow.clone();
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,2,0,0,2],2));
  const scene=new THREE.Scene(),camera=new THREE.Camera(),quad=new THREE.Mesh(geometry);quad.frustumCulled=false;scene.add(quad);
  const vertexShader='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position,1.0);}';
  const make=(fragmentShader,uniforms)=>new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false});
  const bright=make(`varying vec2 vUv;uniform sampler2D source;uniform vec2 texel;
    vec3 highlight(vec2 uv){vec3 c=texture2D(source,uv).rgb;float l=max(max(c.r,c.g),c.b);float soft=smoothstep(.88,1.55,l);return c*soft*max(0.0,l-.85)/max(l,.0001);}
    void main(){vec3 c=highlight(vUv+texel*vec2(-1,-1))+highlight(vUv+texel*vec2(1,-1))+highlight(vUv+texel*vec2(-1,1))+highlight(vUv+texel*vec2(1,1));gl_FragColor=vec4(c*.25,1.0);}`,
    {source:{value:color.texture},texel:{value:new THREE.Vector2()}});
  const soften=make(`varying vec2 vUv;uniform sampler2D source;uniform vec2 stepSize;
    void main(){vec3 c=texture2D(source,vUv).rgb*.4;c+=(texture2D(source,vUv+stepSize).rgb+texture2D(source,vUv-stepSize).rgb)*.24;c+=(texture2D(source,vUv+stepSize*2.0).rgb+texture2D(source,vUv-stepSize*2.0).rgb)*.06;gl_FragColor=vec4(c,1.0);}`,
    {source:{value:glow.texture},stepSize:{value:new THREE.Vector2()}});
  const composite=make(`varying vec2 vUv;uniform sampler2D source,depth,glow;uniform mat4 inverseProjection;uniform vec2 resolution,glowTexel;uniform float focal,nightAmount,daylight,sunlight,trauma;uniform vec3 nightFocus,horizonColor,sunViewDir;
    vec3 positionAt(vec2 uv,float d){vec4 p=inverseProjection*vec4(uv*2.0-1.0,d*2.0-1.0,1.0);return p.xyz/p.w;}
    void main(){
      vec3 col=texture2D(source,vUv).rgb;float d=texture2D(depth,vUv).r;
      vec3 p=positionAt(vUv,d),normal=normalize(cross(dFdx(p),dFdy(p)));
      if(dot(normal,-p)<0.0)normal=-normal;
      float shade=0.0;
      float viewDist=length(p);
      if(d<.99999){
        vec2 radius=vec2(clamp(.85*focal/max(-p.z,.2),2.0,34.0))/resolution;
        for(int i=0;i<8;i++){
          float angle=float(i)*2.39996323;vec2 uv=vUv+vec2(cos(angle),sin(angle))*radius*(.4+.6*float(i+1)/8.0);
          float sd=texture2D(depth,uv).r;vec3 delta=positionAt(uv,sd)-p;float lengthTo=length(delta);
          float above=dot(normal,delta)-.04;
          shade+=smoothstep(.0,.17,above)*(1.0-smoothstep(.12,1.1,lengthTo))*step(sd,.99999);
        }
      }
      // Subtle cool ambient-occlusion shading adds grounded 3D volume to grass, rocks, and characters.
      float ao=min(.30,shade*.065);
      col*=mix(vec3(1.0),vec3(.78,.86,.94),ao);
      if(d<.99999){
        // Aerial perspective & sun-facing atmospheric in-scattering unite mid/far islands.
        vec3 viewDir=normalize(p);
        float sunAlign=pow(max(dot(viewDir,sunViewDir),0.0),5.0);
        float aerial=smoothstep(48.0,340.0,viewDist)*(.24+.14*(1.0-nightAmount));
        vec3 scatterTint=mix(horizonColor,vec3(1.0,.86,.62),sunAlign*sunlight*.55);
        col=mix(col,scatterTint,aerial*.45);
        col+=vec3(1.0,.84,.58)*sunAlign*smoothstep(32.0,220.0,viewDist)*sunlight*daylight*.065;
      }
      if(nightAmount>0.0&&d<.99999){
        vec3 delta=p-nightFocus;
        float nearGround=1.0-smoothstep(36.0,676.0,dot(delta,delta));
        float shadows=1.0-smoothstep(.02,.22,dot(col,vec3(.2126,.7152,.0722)));
        col*=1.0+.68*nightAmount*nearGround*shadows;
      }
      vec3 bloom=texture2D(glow,vUv).rgb*.4;
      bloom+=(texture2D(glow,vUv+vec2(0,glowTexel.y)).rgb+texture2D(glow,vUv-vec2(0,glowTexel.y)).rgb)*.24;
      bloom+=(texture2D(glow,vUv+vec2(0,glowTexel.y*2.0)).rgb+texture2D(glow,vUv-vec2(0,glowTexel.y*2.0)).rgb)*.06;
      col+=bloom*(.24+.10*nightAmount);
      // Filmic coastal color grading: warm sunlit highlights, crisp cool-teal shadows, subtle vibrance.
      float lum=dot(col,vec3(.2126,.7152,.0722));
      float satBoost=1.0+.14*(1.0-nightAmount*.55);
      col=mix(vec3(lum),col,satBoost);
      float shadowMask=1.0-smoothstep(.04,.38,lum);
      float highlightMask=smoothstep(.32,1.15,lum);
      col*=mix(vec3(1.0),vec3(.95,.99,1.04),shadowMask*.55);
      col*=mix(vec3(1.0),vec3(1.04,1.01,.96),highlightMask*daylight*.55);
      // Restrained cinema vignette & micro-impact edge warmth.
      vec2 centered=vUv*2.0-1.0;
      float vig=1.0-dot(centered,centered)*(.09+.05*nightAmount);
      col*=clamp(vig,.82,1.0);
      if(trauma>0.001){
        float edge=smoothstep(.45,1.25,length(centered));
        col=mix(col,col*vec3(1.16,.88,.84),edge*trauma*.45);
      }
      gl_FragColor=vec4(max(col,vec3(0.0)),1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,{source:{value:color.texture},depth:{value:color.depthTexture},glow:{value:blur.texture},inverseProjection:{value:new THREE.Matrix4()},resolution:{value:new THREE.Vector2()},glowTexel:{value:new THREE.Vector2()},focal:{value:1},nightAmount:{value:0},nightFocus:{value:new THREE.Vector3()},horizonColor:{value:new THREE.Color(0xa6dbe2)},sunViewDir:{value:new THREE.Vector3(-.5,.7,.3).normalize()},daylight:{value:1},sunlight:{value:1},trauma:{value:0}});
  bright.toneMapped=soften.toneMapped=false;
  const size=new THREE.Vector2(),nightFocus=new THREE.Vector3(),sunWorldDir=new THREE.Vector3(-70,100,40).normalize();let enabled=true,released=false;
  return {
    get enabled(){return enabled;},set enabled(value){enabled=!!value;},
    get canCompileWorld(){return enabled&&!released&&renderer.extensions.has('KHR_parallel_shader_compile');},
    setNightFocus(position,amount){nightFocus.copy(position);composite.uniforms.nightAmount.value=amount;},
    setAtmosphere(horizon,daylight=1,sunlight=1){if(horizon)composite.uniforms.horizonColor.value.copy(horizon);composite.uniforms.daylight.value=daylight;composite.uniforms.sunlight.value=sunlight;},
    setTrauma(amount){composite.uniforms.trauma.value=Math.max(0,Math.min(1,amount||0));},
    async compileWorld(world,view,signal){
      const previous=renderer.getRenderTarget(),cached=new Set(renderer.info.programs);
      try{
        renderer.setRenderTarget(color);
        renderer.compile(world,view);
      }finally{renderer.setRenderTarget(previous);}
      // Poll the actual queued programs so context loss or a page transition can stop the wait.
      const pending=renderer.info.programs.filter(program=>!cached.has(program));
      const gl=renderer.getContext(),deadline=performance.now()+1500;
      while(!signal.aborted&&!gl.isContextLost()&&performance.now()<deadline&&pending.some(program=>!program.isReady())){
        await new Promise(resolve=>setTimeout(resolve,10));
      }
    },
    warmScene(world,view){
      if(!enabled||released)return;
      const previous=renderer.getRenderTarget();
      try{renderer.setRenderTarget(color);renderer.render(world,view);}
      finally{renderer.setRenderTarget(previous);}
    },
    resize(width,height){if(released)return;color.setSize(width,height);const w=Math.max(1,Math.ceil(width/4)),h=Math.max(1,Math.ceil(height/4));glow.setSize(w,h);blur.setSize(w,h);bright.uniforms.texel.value.set(1/width,1/height);soften.uniforms.stepSize.value.set(1/w,0);composite.uniforms.resolution.value.set(width,height);composite.uniforms.glowTexel.value.set(1/w,1/h);},
    render(world,view){
      if(!enabled||released){renderer.render(world,view);return;}
      const previous=renderer.getRenderTarget();
      try{
        renderer.getDrawingBufferSize(size);if(color.width!==size.x||color.height!==size.y)this.resize(size.x,size.y);
        renderer.setRenderTarget(color);renderer.render(world,view);
        quad.material=bright;renderer.setRenderTarget(glow);renderer.render(scene,camera);
        quad.material=soften;renderer.setRenderTarget(blur);renderer.render(scene,camera);
        composite.uniforms.inverseProjection.value.copy(view.projectionMatrixInverse);composite.uniforms.focal.value=.5*color.height*view.projectionMatrix.elements[5];
        composite.uniforms.sunViewDir.value.copy(sunWorldDir).transformDirection(view.matrixWorldInverse);
        if(composite.uniforms.nightAmount.value>0)composite.uniforms.nightFocus.value.copy(nightFocus).applyMatrix4(view.matrixWorldInverse);
        quad.material=composite;renderer.setRenderTarget(previous);renderer.render(scene,camera);
      }finally{renderer.setRenderTarget(previous);}
    },
    dispose(){if(released)return;released=true;for(const item of [color,glow,blur,geometry,bright,soften,composite])item.dispose();}
  };
}
