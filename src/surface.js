import * as T from 'three'
import {point, clamp, bridges, randomSeries, WIDTH} from './route.js'

export const haze=0xa4bfc3
const common = `
  const vec3 mist=vec3(.643,.749,.765);
  float fogAt(float d) { return 1.-exp(-d*d*.000144); }
  vec4 outputColor(vec3 c) { return vec4(pow(max(c,vec3(0)),vec3(2.2)),1.); }
`
export function skyDome(map) {
  map.wrapS=T.MirroredRepeatWrapping
  const sky=new T.Mesh(new T.SphereGeometry(340,48,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{sky:{value:map}},
    vertexShader:`
      varying vec3 dir;
      void main() {
        dir=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:common+`
      varying vec3 dir;
      uniform sampler2D sky;
      void main(){
        vec3 d=normalize(dir);
        vec2 st=vec2(atan(d.x,-d.z)/3.141593+.5,.37+asin(d.y)*.8);
        vec3 c=texture2D(sky,st).rgb;
        gl_FragColor=outputColor(mix(c,mist,.06+.23*(1.-smoothstep(-.22,.15,d.y))));
        #include <colorspace_fragment>
      }`
  }))
  sky.renderOrder=-100
  return sky
}

function noiseMap() {
  const data = new Uint8Array(256*256*4)
  const rng=randomSeries(91)
  for(let i=0;i<data.length;i++) data[i]=rng()*256
  const map=new T.DataTexture(data,256,256)
  map.minFilter=map.magFilter=T.LinearFilter
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.needsUpdate=true
  return map
}

// Reflect the view in the sloping road tangent under the rider. The road
// belongs to layer 1, so only sky, scenery and vehicles enter the reflection.
export function roadMaterial(maps) {
  const target=new T.WebGLRenderTarget(496,280)
  const view=new T.PerspectiveCamera()
  const matrix=new T.Matrix4()
  const u={
    gravel:{value:maps.gravel},moss:{value:maps.moss},noiseTex:{value:noiseMap()},
    reflection:{value:target.texture},reflectMatrix:{value:matrix},
    travel:{value:new T.Vector4()}, gates:{value:new T.Vector2()}, clock:{value:0}
  }
  for (const map of [maps.gravel,maps.moss]) {
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.anisotropy=4
  }
  const material=new T.ShaderMaterial({
    uniforms:u,side:T.DoubleSide,
    vertexShader:`
      varying vec2 st;
      varying vec3 pos;
      void main() {
        st=uv; pos=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:common+`
      uniform sampler2D gravel, moss, noiseTex, reflection;
      uniform mat4 reflectMatrix;
      uniform vec4 travel;
      uniform vec2 gates;
      uniform float clock;
      varying vec2 st;
      varying vec3 pos;
      float noise(vec2 p) {return texture2D(noiseTex,p/256.).r;}
      float bridge(float start,float end) {return step(start,st.y)-step(end,st.y);}
      void main() {
        float d=distance(pos,cameraPosition);
        float x=abs(st.x);
        float across=st.x-travel.y;
        float delta=st.y-travel.x;
        float span=bridge(1902.,2010.)+bridge(3620.,3688.)+bridge(5440.,5514.);
        if(span>.5 && x>4.12) discard;
        float coarse=noise(st*vec2(.76,.42));
        float shadow=noise(st*.143);
        vec3 stones=texture2D(gravel,st*.26).rgb;
        vec3 rock=texture2D(moss,st*.19).rgb;
        vec3 speck=texture2D(gravel,st.yx*.77).rgb;
        float edge=x+coarse*.55+speck.r*.32-.36;
        float bank=smoothstep(3.84,4.98,edge);
        float sun=.70+.36*shadow+.16*noise(st*.31);
        vec3 base=(stones*.81+speck*.24)*vec3(.76,.89,.98)*sun;
        vec3 green=rock*vec3(.47,.68,.57)*(.51+shadow*.63+.36*coarse);
        float headlight=exp(-.105*across*across-.03*(delta-6.)*(delta-6.));
        float track=abs(x-1.46+sin(st.y*.47)*.085+noise(st*vec2(4.,.7))*.12-.06);
        float rut=1.-smoothstep(.08,.56,track);
        base*=1.-.24*rut;
        base*=.55+.45*smoothstep(0.,2.1,4.5-edge);
        float pool=coarse*.5+noise(st*vec2(2.8,1.5))*.14+noise(st*vec2(6.,3.))*.09+
                  .19*rut+shadow*.19-stones.r*.25+speck.g*.15;
        float wet=smoothstep(.56,.655,pool);
        if (span>.5) {
          float row=fract(st.y*3.);
          float seam=smoothstep(.0,.06,min(row,1.-row));
          float wood=noise(st*vec2(1.3,57.));
          base=vec3(.31,.26,.217)*(.42+.3*wood+stones.r+.2*noise(vec2(1.,floor(st.y*3.))))*seam;
          if(x>3.87) base*=.28;
          wet*=.59;
          bank=0.;
        }
        vec4 ref=reflectMatrix*vec4(pos,1.);
        vec2 ruv=ref.xy/ref.w*.5+.5;
        vec2 rip=(stones.rg-.39)*.14+(speck.rb-.39)*.115;
        rip+=.006*sin(st.y*72.+st.x*23.-clock*5.);
        vec3 mirror=pow(max(texture2D(reflection,clamp(ruv+rip*(1.28-wet),.002,.998)).rgb,vec3(.0)),vec3(.4545));
        float slick=.16+.53*wet+.075*rut+.09*stones.g;
        vec3 road=mix(base,mirror*vec3(.87,.96,.99),slick);
        road+=vec3(.28,.205,.118)*headlight*(.47+.71*stones.r);
        if(min(abs(st.y-gates.x),abs(st.y-gates.y))<.41 && x<4.02) {
          float box=mod(floor(st.x*2.5)+floor((st.y+.4)*2.5),2.);
          road=mix(road,vec3(.085+box*.82),.61);
        }
        vec3 c=mix(road,green,bank);
        gl_FragColor=outputColor(mix(c,mist,fogAt(d)));
        #include <colorspace_fragment>
      }`
  })
  const direction=new T.Vector3(), normal=new T.Vector3(), up=new T.Vector3()
  return {
    material,
    reflect(renderer,scene,cam,r,t,high) {
      target.setSize(high?600:340,high?340:192)
      const p=point(r.s)
      normal.set(0,1,point(r.s+.5).y-point(r.s-.5).y).applyAxisAngle(up.set(0,1,0),-p.heading).normalize()
      view.projectionMatrix.copy(cam.projectionMatrix)
      view.position.copy(cam.position).addScaledVector(normal,-2*(cam.position.y-p.y)*normal.y)
      view.up.set(0,1,0).applyQuaternion(cam.quaternion).reflect(normal)
      cam.getWorldDirection(direction).reflect(normal)
      view.lookAt(direction.add(view.position))
      renderer.setRenderTarget(target)
      renderer.render(scene,view)
      renderer.setRenderTarget(null)
      matrix.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse)
      u.travel.value.set(r.s,r.x,r.speed,0)
      u.gates.value.set(r.track.start+16,r.track.end)
      u.clock.value=t
    }
  }
}
export function groundHeight(s,x) {
  const a=Math.abs(x)
  if(a<=WIDTH) return 0
  const dx=a-WIDTH
  const side=Math.sign(x)
  const hill=Math.sin(s*.007+.65)*side
  const rise=clamp(.23+.62*hill+.16*Math.sin(.036*s+side),-.61,.94)
  const rough=.16*Math.sin(x*3+s*.81)+.45*Math.sin(s*.25+x*.66)+.56*Math.cos(s*.128-x)
  const gorge=bridges.reduce((drop,[a,b])=>Math.max(drop,Math.min(1,(s-a+12)/12,(b+12-s)/12)),0)
  return dx*rise+rough*Math.min(1,dx*.45)-Math.min(1,dx)*.12-gorge*(dx*.86+Math.min(dx,1)*5)
}
export function ground(start,len,material) {
  const g=new T.BufferGeometry(), pos=[], tex=[], indices=[]
  const rows=[-31,-22,-15,-11,-8,-6.2,-5.4,-4.82,-4.08,-2,0,2,4.08,4.82,5.4,6.2,8,11,15,22,31]
  for(let s=start;s<=start+len;s++) {
    for(let i=0;i<rows.length;i++) {
      const x=rows[i]
      const p=point(s,x,groundHeight(s,x))
      if(s>start && i>0) {
        const k=pos.length/3, n=k-rows.length
        indices.push(n-1,k-1,k,n-1,k,n)
      }
      pos.push(p.x,p.y,p.z)
      tex.push(x,s)
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
  g.setIndex(indices)
  const obj=new T.Mesh(g,material)
  obj.layers.set(1)
  return obj
}

export function plantMaterial(map) {
  return new T.ShaderMaterial({
    side:T.DoubleSide, uniforms:{atlas:{value:map}},
    vertexShader:`
      varying vec2 st;
      varying float shade,dist;
      attribute vec3 extent;
      void main() {
        st=uv;
        vec3 p=position;
        vec2 v=normalize(cameraPosition.xz-position.xz);
        p.xz+=vec2(v.y,-v.x)*extent.x;
        p.y+=extent.y;
        shade=extent.z;
        dist=distance(p,cameraPosition);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:common+`
      uniform sampler2D atlas;
      varying vec2 st;
      varying float shade,dist;
      void main(){
        vec4 leaf=texture2D(atlas,st);
        if(leaf.a<.47) discard;
        vec3 light=leaf.rgb*shade*vec3(.65,.85,.82)+vec3(.002,.039,.054);
        gl_FragColor=outputColor(mix(light,mist,fogAt(dist)));
        #include <colorspace_fragment>
      }`
  })
}
export class Grove {
  constructor(material,trees) {
    this.material=material
    this.trees=trees
    this.vertices=[]
    this.uv=[]
    this.extent=[]
    this.indices=[]
  }
  add(p,i,w,h,light) {
    const cols=this.trees?4:2, rows=this.trees?1:2
    const l=i%cols/cols+.006, b=1-(Math.floor(i/cols)+1)/rows+.017
    const r=l+1/cols-.012, t=b+1/rows-.034
    const n=this.vertices.length/3
    for(let j=0;j<4;j++) this.vertices.push(p.x,p.y,p.z)
    this.uv.push(l,b,r,b,l,t,r,t)
    this.extent.push(-w/2,0,light*.45,w/2,0,light*.45,-w/2,h,light,w/2,h,light)
    this.indices.push(n,n+1,n+2,n+1,n+2,n+3)
  }
  mesh() {
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.vertices,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setAttribute('extent',new T.Float32BufferAttribute(this.extent,3))
    g.setIndex(this.indices)
    const mesh=new T.Mesh(g,this.material)
    g.computeBoundingSphere()
    g.boundingSphere.radius+=20
    return mesh
  }
}
