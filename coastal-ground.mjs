import * as T from 'three';

const smooth=T.MathUtils.smoothstep,mix=T.MathUtils.lerp;
function edge(d,side){
  const crossing=smooth(d,1795,1950)*(1-smooth(d,2190,2320));
  if(side<0)return mix(236,8.25,crossing);
  const open=smooth(d,1630,1880),cape=smooth(d,2920,3170);
  const inlet=16+3.8*Math.sin(d/88)+1.4*Math.sin(d/24);
  const shore=mix(86+12*Math.sin(d/146),mix(inlet,13.6+3.9*Math.sin(d/64),cape),open);
  return mix(shore,8.25,crossing);
}

function groundShadows(length,footprints){
  const cols=256,rows=1024,step=(length+320)/rows,pixels=new Uint8Array(cols*rows).fill(255);
  for(const {x,d,bounds} of footprints){
    const rx=(bounds.max.x-bounds.min.x)*.54+1.8,rz=(bounds.max.z-bounds.min.z)*.54+2.8;
    const cx=x+(bounds.max.x+bounds.min.x)*.5+1.1,cz=d+(bounds.max.z+bounds.min.z)*.5+1.7;
    if(rx>85||rz>100)continue;
    for(let j=Math.max(0,Math.floor((cz-rz+120)/step));j<Math.min(rows,(cz+rz+120)/step);j++){
      for(let i=Math.max(0,Math.floor(cx-rx+128));i<Math.min(cols,cx+rx+128);i++){
        const edge=Math.max(Math.abs((i+.5-128-cx)/rx),Math.abs(((j+.5)*step-120-cz)/rz));
        const level=Math.round(255*(.49+.51*smooth(edge,.58,1)));
        pixels[j*cols+i]=Math.min(pixels[j*cols+i],level);
      }
    }
  }
  const atlas=new T.DataTexture(pixels,cols,rows,T.RedFormat);
  atlas.minFilter=atlas.magFilter=T.LinearFilter;atlas.needsUpdate=true;return atlas;
}

export function buildCoastalGround(scene,point,length,paving,grain,footprints){
  const terrain=new T.MeshLambertMaterial({map:paving,vertexColors:true});
  // Store the atlas as a material map so track disposal also frees the GPU texture.
  terrain.aoMap=groundShadows(length,footprints);
  terrain.onBeforeCompile=shader=>{
    shader.uniforms.aggregate={value:grain};
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      uniform sampler2D aggregate;
      float bayLine(float x){return 1.-smoothstep(.075,.075+fwidth(x),abs(x));}`)
      .replace('#include <map_fragment>',`
        vec2 yard=vMapUv*8.;
        float grain=texture2D(aggregate,yard*.047).r;
        float patches=texture2D(aggregate,yard*vec2(.022,.007)).g;
        float pasture=smoothstep(10.,19.,-yard.x)*smoothstep(2900.,3200.,yard.y);
        float ridge=smoothstep(125.,173.,-yard.x)*(1.-smoothstep(1550.,1810.,yard.y));
        float shore=smoothstep(10.,16.,yard.x)*smoothstep(2930.,3220.,yard.y);
        float natural=max(max(pasture,ridge),shore);
        vec3 grit=mix(vec3(.47,.48,.43),vec3(.94,.96,.79),patches*.73+grain*.27);
        diffuseColor.rgb*=mix(texture2D(map,vMapUv).rgb,grit,natural);
        float contact=texture2D(aoMap,vec2((yard.x+128.)/256.,(yard.y+120.)/${length+320}.)).r;
        diffuseColor.rgb*=contact*(.74+.28*grain+.34*patches);
        float x=abs(yard.x), s=yard.y;
        bool apron=(s<160.&&yard.x<0.)||(s>205.&&s<440.)||
          (s>615.&&s<870.&&yard.x<0.)||(s>1340.&&s<1500.&&yard.x>0.)||
          (s>2430.&&s<2505.&&yard.x<0.);
        if(apron&&x>9.){
          float bay=max(bayLine(x-11.),bayLine(x-18.));
          if(x<18.&&x>11.)bay=max(bay,bayLine(mod(s+2.,8.)-4.));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.29,.16),bay*(.3+.47*grain));
        }`).replace('#include <aomap_fragment>','');
  };
  for(const side of [-1,1]){
    const pos=[],color=[],uv=[],index=[],c=new T.Color(),concrete=new T.Color(0x777c79);
    for(let d=-120;d<=length+180;d+=4){
      const width=edge(d,side),cape=smooth(d,2850,3200);
      // Inland pasture rises behind the road; the bridge approach exposes the inlet
      // on both sides. The outer two vertices form the quay face down to the water.
      const inland=side<0?cape:0;
      const ridge=14+6*Math.sin(d/93)+4*Math.cos(d/41);
      const tide=side>0?smooth(d,3030,3240):0;
      const stations=[[0,-.085,0x687071],[7.1,-.085,0x687071],
        [Math.min(mix(7.1,width,.18),10.3),-.13,0x86837a],[mix(7.4,width,.38),-.18+inland*ridge*.34,0x67715b],
        [width-.25,-.19+inland*ridge,0x566451],[width,-.33+inland*ridge,0x80847b],
        [width+tide*4,-3.6,0x575c56]];
      if(side<0){
        // Beyond the port buildings the valley rises inland. It drops away
        // before the bridge, opening a clear view of the inlet from the deck.
        const port=1-smooth(d,1550,1810);
        const hills=(27+12*Math.sin(d/138)+8*Math.sin(d/52)+3*Math.cos(d/29))*port;
        const verge=stations[3],back=stations[4];
        stations.splice(4,0,[mix(verge[0],back[0],.4),mix(verge[1],back[1],.4)+hills*.12,0x566956]);
        back[1]+=hills;stations[6][1]+=hills;
        stations.reverse();
      }
      for(const [dist,h,tone] of stations){
        const x=side*dist,p=point(d,x,h);pos.push(p.x,p.y,p.z);uv.push(x/8,d/8);
        c.set(tone);
        if(dist>10&&!inland&&!tide){
          const meadow=side<0?smooth(dist,125,173)*(1-smooth(d,1550,1810)):0;
          c.lerp(concrete,.70*(1-meadow));
        }
        color.push(c.r,c.g,c.b);
      }
      const start=pos.length/3-stations.length,n=stations.length;
      if(start)for(let i=0;i<n-1;i++){
        const a=start-n+i;index.push(a,a+1,a+n,a+1,a+n+1,a+n);
      }
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(color,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(index);g.computeVertexNormals();scene.add(new T.Mesh(g,terrain));
  }
  const water=new T.ShaderMaterial({
    uniforms:{grain:{value:grain},time:{value:0}},
    vertexShader:`varying vec3 world;varying float distanceToEye;
      void main(){vec4 p=modelMatrix*vec4(position,1.);world=p.xyz;
      vec4 mv=viewMatrix*p;distanceToEye=-mv.z;gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform sampler2D grain;uniform float time;varying vec3 world;varying float distanceToEye;
      void main(){
        vec2 p=world.xz;
        float t=time*.12;
        float a=texture2D(grain,p*vec2(.013,.041)+vec2(t*.025,0.)).g;
        float b=texture2D(grain,p*vec2(.021,.12)-vec2(0.,t*.033)).b;
        vec3 view=normalize(cameraPosition-world);
        float horizon=pow(1.-max(view.y,0.),5.);
        float creases=.5+.5*sin(p.y*2.8+a*6.+b*2.+t*3.);
        float crisp=1.-smoothstep(.4,3.,fwidth(p.y)*2.8);
        float crest=smoothstep(.42,.83,a*.47+b*.24+creases*.29)*crisp;
        vec3 color=mix(vec3(.015,.040,.057),vec3(.063,.130,.146),a*.5+horizon*.4);
        color+=crest*vec3(.11,.15,.16)*(.43+.57*pow(max(dot(normalize(view.xz),vec2(.93,.368)),0.),5.));
        float mist=1.-exp(-pow(max(distanceToEye,0.)*.0028,1.7));
        gl_FragColor=vec4(mix(color,vec3(.043,.067,.083),mist),1.);
        #include <colorspace_fragment>
      }`
  });
  const ocean=new T.Mesh(new T.PlaneGeometry(7000,8000),water);
  ocean.rotation.x=-Math.PI/2;ocean.position.set(0,-2,-length/2);scene.add(ocean);
  return water;
}

// Reflect only the landmark meshes in the inlet. Use the eye ray to place each
// reflected fragment at the water surface so the quay and road still occlude it.
export function waterReflections(grain){
  return new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{grain:{value:grain},time:{value:0}},
    vertexShader:`attribute vec3 color;varying vec3 tint;varying vec3 surface;varying float height;
      void main(){
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        height=p.y+2.;tint=color;
        p.y=-4.-p.y;
        float fraction=clamp((cameraPosition.y+2.)/max(.02,cameraPosition.y-p.y),0.,1.);
        surface=mix(cameraPosition,p,fraction);
        surface.y=-1.984;
        gl_Position=projectionMatrix*viewMatrix*vec4(surface,1.);
      }`,
    fragmentShader:`uniform sampler2D grain;uniform float time;varying vec3 surface,tint;varying float height;
      void main(){
        if(height<0.)discard;
        vec2 uv=surface.xz;float scatter=texture2D(grain,uv*vec2(.047,.24)+vec2(0.,time*.013)).g;
        float alpha=(.11+.38*smoothstep(.3,.82,scatter))*exp(-.034*height);
        gl_FragColor=vec4(mix(vec3(.019,.044,.053),tint*.47,.61),alpha);
        #include <colorspace_fragment>
      }`
  });
}
