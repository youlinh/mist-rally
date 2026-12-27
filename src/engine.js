import * as T from 'three'
import {Cockpit,ghostBike} from './bike.js'
import {roadMaterial,skyDome,haze} from './surface.js'
import {Landscape} from './scenery.js'
import {clamp,point,randomSeries} from './route.js'
import {sampleGhost,raceTime} from './ride.js'
import mountains from '../assets/mountains.webp'
import trees from '../assets/trees.webp'
import shrubs from '../assets/shrubs.webp'
import moss from '../assets/moss.webp'
import gravel from '../assets/gravel.webp'

export class Engine {
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(64,1,.07,430)
  quality='auto'
  scale=1
  async init(canvas) {
    const source={mountains,trees,shrubs,moss,gravel}, loader=new T.TextureLoader()
    const maps={}
    await Promise.all(Object.entries(source).map(async ([k,v])=>{maps[k]=await loader.loadAsync(v)}))
    this.renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:false,powerPreference:'high-performance'})
    this.renderer.autoClear=false
    this.renderer.setClearColor(haze)
    this.scene.fog=new T.FogExp2(haze,.012)
    const sun=new T.DirectionalLight(0xfff9e6,1.86)
    sun.position.set(-4,9,-6)
    this.sky=skyDome(maps.mountains)
    this.road=roadMaterial(maps)
    this.landscape=new Landscape(this.scene,maps,this.road)
    this.bike=new Cockpit()
    this.ghost=ghostBike()
    this.scene.add(this.ghost,this.sky,sun,new T.HemisphereLight(0xe2f5ff,0x7b786e,1.83))
    this.camera.layers.enable(1)
    this.resize()
  }
  resize() {
    const w=innerWidth,h=innerHeight
    const cap={low:900,auto:1650,high:2400}[this.quality]
    const scale=Math.min(devicePixelRatio,cap/Math.max(w,h))*this.scale
    this.renderer.setSize(Math.round(w*scale),Math.round(h*scale),false)
    this.camera.aspect=w/h
    this.bike.resize(w/h)
  }
  draw(r,time,tape) {
    const {scene,renderer,camera:cam}=this
    this.landscape.update(r)
    const p=point(r.s,r.x)
    const tilt=(point(r.s+7).y-point(r.s-2).y)/9
    const v=Math.abs(r.speed),motion=clamp(v/12,0,1), shake=r.bump*Math.sin(time*54)
    const viewYaw=p.heading+(point(r.s+10).heading-p.heading)*.32
    const shoulder=.26*r.lean
    cam.position.set(p.x+shoulder*Math.cos(p.heading),p.y+1.58-.105*r.lean*r.lean+
      .004*Math.sin(r.s*4)*motion+.018*Math.sin(r.s*1.5)*motion+.05*shake,p.z+shoulder*Math.sin(p.heading))
    cam.rotation.set(tilt-.089+r.accel*.00135+shake*.027,
      -viewYaw-r.steer*.018-r.vx*.012-r.slide*.127,
      -r.lean*.235+shake*.04,'YXZ')
    cam.fov=(cam.aspect<1?79:cam.aspect>2.15?55:62)+v*.19
    cam.updateProjectionMatrix()
    this.sky.position.copy(cam.position)
    const other=sampleGhost(tape,raceTime(r))
    this.ghost.visible=!!other && other.s-r.s>.95 && other.s-r.s<140 && other.s<r.track.end
    if(this.ghost.visible)this.ghost.setAt(other)
    renderer.autoClear=true
    this.road.reflect(renderer,scene,cam,r,time,this.quality!=='low'&&this.scale>.76)
    renderer.render(scene,cam)
    renderer.autoClear=false
    this.bike.draw(renderer,r,time)
    return other
  }
}

// Rain on the visor. Near streaks move radially outward with velocity.
export class Rain {
  constructor(canvas) {
    this.canvas=canvas;this.ctx=canvas.getContext('2d')
    const rand=randomSeries(77)
    this.drops=Array.from({length:490},()=>({x:rand(),y:rand(),z:rand(),v:rand()}))
    this.resize()
  }
  resize() {
    const d=Math.min(1.28,devicePixelRatio)
    this.canvas.width=innerWidth*d;this.canvas.height=innerHeight*d
    this.ctx.setTransform(d,0,0,d,0,0)
  }
  draw(dt,r) {
    const {ctx:c,drops}=this,w=innerWidth,h=innerHeight
    const v=r?Math.abs(r.speed)/32:0
    c.clearRect(0,0,w,h)
    c.lineWidth=.92
    c.strokeStyle=r?'rgba(216,241,249,.31)':'rgba(191,227,242,.16)'
    c.beginPath()
    for(let i=0;i<Math.min(440,Math.round(w*h/2600)+70);i++) {
      const d=drops[i], f=.25+d.z*d.z*1.17
      const dx=(-.28+(d.x-.5)*v*2-(r?.lean||0)*.51)*f
      const dy=(1.37+(d.y-.42)*v*1.7)*f
      d.x+=dx*dt*h/w; d.y+=dy*dt
      if(d.y>1.08 || d.x<-.08 || d.x>1.08) {
        d.x=Math.random()*1.14-.07; d.y=Math.random()*.37-.36
      }
      const len=(r?15:21)*(.44+.9*d.v)
      c.moveTo(d.x*w,d.y*h)
      c.lineTo(d.x*w+dx*len,d.y*h+dy*len)
    }
    c.stroke()
    if(!r)return
    for(let i=0;i<49;i++) {
      const d=drops[440+i]
      if(Math.abs(d.x-.5)<.18&&d.y<.68)continue
      const x=w*d.x,y=h*d.y,rad=1+3*d.v
      const opacity=(.4+Math.sin(r.elapsed*1.16+214*d.x)*.22)*d.z
      c.globalAlpha=opacity
      c.fillStyle='rgba(37,62,64,.42)'
      c.beginPath();c.ellipse(x,y,rad,rad*1.17,0,0,2*Math.PI);c.fill()
      c.strokeStyle='rgba(238,250,255,.88)'
      c.beginPath();c.arc(x,y,rad,.14,2.16);c.stroke()
      c.fillStyle='#fff';c.fillRect(x-rad*.54,y-rad*.57,rad*.46,rad*.37)
      d.y+=dt*d.v**6*.037
      if(d.y>1.02)d.y=-.02
    }
    c.globalAlpha=1
  }
}
