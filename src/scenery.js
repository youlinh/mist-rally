import * as T from 'three'
import {point,turns,onBridge,randomSeries,sectors} from './route.js'
import {ground,groundHeight,Grove,plantMaterial} from './surface.js'

export function paint(width,height,draw) {
  const c=document.createElement('canvas')
  c.width=width; c.height=height
  draw(c.getContext('2d'),width,height)
  const tex=new T.CanvasTexture(c)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  return tex
}
const dark='#101e24', white='#fff9e6', orange='#ff5d17'
function printSign(label,flag=false) {
  return paint(1024,144,(c,w,h)=>{
    c.fillStyle=flag?orange:dark; c.fillRect(0,0,w,h)
    c.fillStyle=flag?dark:orange
    c.fillRect(0,0,w,8); c.fillRect(0,h-8,w,8)
    for(let i=0;i<2;i++) {
      c.save()
      c.translate(i?w:0,0)
      if(i) c.scale(-1,1)
      c.transform(1,0,-.32,1,58,0)
      for(let j=0;j<5;j++) for(let k=0;k<4;k++) {
        if ((j+k)%2===0) {
          c.fillStyle=flag?white:orange
          c.fillRect(j*32,8+k*32,32,32)
        }
      }
      c.restore()
    }
    c.textAlign='center'; c.fillStyle=flag?dark:white
    c.font='italic 1000 114px "Arial Black",sans-serif'
    c.fillText(label,w/2,113,590)
  })
}
function arrow(dir) {
  return paint(200,220,(c,w,h)=>{
    c.fillStyle=dark; c.fillRect(0,0,w,h)
    c.strokeStyle=white; c.lineWidth=6; c.strokeRect(5,5,w-10,h-10)
    c.translate(w/2,h/2);c.scale(dir,1)
    c.beginPath()
    for(const [x,y] of [[-64,-86],[7,-86],[75,0],[7,86],[-64,86],[2,0]]) c.lineTo(x,y)
    c.fillStyle='#ffb126'; c.fill()
  })
}
function stripes() {
  return paint(256,64,(c,w,h)=>{
    c.fillStyle='#ff4b0c';c.fillRect(0,0,w,h)
    c.transform(1,0,-.45,1,0,0)
    c.fillStyle=white
    for(let x=0;x<w+60;x+=64)c.fillRect(x,0,32,64)
  })
}
const box=new T.BoxGeometry()
const plane=new T.PlaneGeometry()
const ball=new T.IcosahedronGeometry(1,1)
const cylinder=new T.CylinderGeometry(1,1,1,12)
const cone=new T.CylinderGeometry(.15,1,1,14)
const stump=new T.CircleGeometry(1,12)
const wood=paint(256,256,c=>{
  c.fillStyle='#614431'; c.fillRect(0,0,256,256)
  const rnd=randomSeries(742)
  for(let i=0;i<800;i++) {
    c.fillStyle=rnd()<.5?'#2b231850':'#a483532e'
    c.fillRect(rnd()*256,rnd()*256,1+rnd()*8,rnd()*120)
  }
})
const basic=color=>new T.MeshBasicMaterial({color,side:T.DoubleSide})
const ink=map=>new T.MeshBasicMaterial({map,side:T.DoubleSide})
const lit=color=>new T.MeshLambertMaterial({color})
const iron=lit(0x39444b),pole=lit(0x534433), rubber=lit(0x171a1c)
const ember=basic(0xff5a12), reflector=basic(0xfff2ce)
const materials={lt:ink(arrow(-1)),rt:ink(arrow(1)),tape:ink(stripes()),
  timber:new T.MeshLambertMaterial({map:wood}),cut:lit(0xd2a36a),
  start:ink(printSign('START')),end:ink(printSign('FINISH',true)),
  pennant:ink(printSign('MIST  /  27',true)),
  split:ink(paint(160,160,(c,w,h)=>{
    c.fillStyle=orange;c.fillRect(0,0,w,h)
    for(let i=0;i<5;i++)for(let j=0;j<5;j++)if((i+j)%2===0) {
      c.fillStyle=white;c.fillRect(32*i,32*j,32,32)
    }
  }))
}
const v=new T.Vector3(),up=new T.Vector3(0,1,0)
const tmp=new T.Object3D()
// Batch the hundreds of roadside posts, rocks and signs into a few draw calls.
class Batch {
  items=new Map()
  place(geo,mat,p,w,h,d,ry=0,rz=0,rx=0) {
    tmp.position.set(p.x,p.y,p.z)
    tmp.scale.set(w,h,d)
    tmp.rotation.set(rx,ry,rz,'YXZ')
    this.add(geo,mat)
  }
  line(mat,a,b,w,h=w) {
    v.set(b.x-a.x,b.y-a.y,b.z-a.z)
    tmp.scale.set(w,v.length()+.01,h)
    tmp.position.set((a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5)
    tmp.quaternion.setFromUnitVectors(up,v.normalize())
    this.add(box,mat)
  }
  add(geo,mat) {
    const key=geo.id+'-'+mat.id
    if(!this.items.has(key)) this.items.set(key,{geo,mat,matrix:[]})
    tmp.updateMatrix()
    this.items.get(key).matrix.push(tmp.matrix.clone())
  }
  build() {
    const group=new T.Group()
    for(const {geo,mat,matrix} of this.items.values()) {
      const mesh=new T.InstancedMesh(geo,mat,matrix.length)
      matrix.forEach((m,i)=>mesh.setMatrixAt(i,m))
      group.add(mesh)
    }
    return group
  }
}

function arch(s,end) {
  const pieces=new Batch(), p=point(s), a=-p.heading
  const mat=end?materials.end:materials.start
  for(const sign of [-1,1]) {
    const x=4.66*sign
    for(const dx of [-.22,.22])pieces.place(box,iron,point(s,x+dx,2.38),.085,5.4,.16,a)
    for(let i=0;i<9;i++) {
      pieces.line(iron,point(s,x-.21,i*.56),point(s,x+.21,i*.56+.56),.05)
    }
    pieces.place(box,rubber,point(s,x,1.26),.77,2.85,.8,a)
    pieces.place(plane,materials.pennant,point(s-.42,x,1.39),2.86,.71,1,a,sign*Math.PI/2)
    for(let i=0;i<3;i++)pieces.place(box,end?ember:reflector,point(s-.17,x,3+i*.24),.34,.12,.16,a)
    pieces.place(box,iron,point(s,0,4.51+sign*.67),9.9,.08,.28,a)
    for(let j=0;j<3;j++) {
      const dist=s-10+6*j
      const fx=sign*(5.32+j*.26)
      pieces.place(box,rubber,point(dist+.154,fx-sign*.047,1.59),.045,4.75,.045,a)
      pieces.place(plane,materials.pennant,point(dist,fx-sign*.29,2.27),3.45,.57,1,a+sign*.56,sign*Math.PI/2)
    }
  }
  pieces.place(plane,mat,point(s-.04,0,4.51),9.7,1.34,1,a)
  for(let i=0;i<16;i++) pieces.line(iron,point(s+.02,-4.8+i*.6,3.85),point(s+.02,-4.2+i*.6,5.15),.035)
  return pieces.build()
}
function obstacle(o,stone) {
  const b=new Batch()
  const {s,x,half}=o, a=-point(s).heading
  if(o.kind===0) {
    b.place(ball,stone,point(s,x,.33),half,.94,.83,a,.09,.2)
    b.place(ball,stone,point(s-.26,x+.39,.59),half*.56,.64,.57,a+.18,.5)
  } else if(o.kind===1) {
    for(let i=0;i<3;i++) {
      const y=i===2?.61:.23, z=s+(i===0?.21:i===1?-.21:0)
      b.place(cylinder,materials.timber,point(z,x,y),.237,2*half,.237,a,Math.PI/2)
      for(const side of [-1,1]) b.place(stump,materials.cut,point(z,x+side*(half+.005),y),.216,.216,1,a+Math.PI/2)
    }
    for(const sign of [-1,1]) b.place(box,ember,point(s,x+.99*sign,.43),.116,.85,.91,a)
  } else {
    for(const sign of [-1,1]) {
      b.place(box,rubber,point(s,x+.81*sign,.11),.55,.21,.65,a)
      b.place(box,iron,point(s,x+.81*sign,.6),.1,1.15,.11,a)
    }
    b.place(box,ember,point(s,x,.74),half*2,.52,.13,a)
    b.place(plane,materials.tape,point(s-.07,x,.74),half*2,.51,1,a)
  }
  for(const dir of [-1,1]) {
    const cx=x+dir*(half-.21)
    b.place(box,rubber,point(s-1,cx,.044),.38,.09,.38,a)
    b.place(cone,ember,point(s-1,cx,.38),.158,.66,.158,a)
    b.place(cylinder,reflector,point(s-1,cx,.44),.088,.116,.088,a)
  }
  return b.build()
}
function dispose(group) {
  group.removeFromParent()
  group.traverse(m=>{
    if(m.isInstancedMesh)m.dispose()
    else if(m.isMesh)m.geometry.dispose()
  })
}
const CHUNK=48
export class Landscape {
  chunks=new Map()
  markers=[]
  constructor(scene,maps,road) {
    this.scene=scene; this.road=road
    this.trees=plantMaterial(maps.trees)
    this.shrubs=plantMaterial(maps.shrubs)
    const stone=maps.moss.clone()
    stone.colorSpace=T.SRGBColorSpace; stone.needsUpdate=true
    this.cliff=new T.MeshLambertMaterial({map:stone,color:0xa6bdbf,flatShading:true})
    const rock=maps.gravel.clone()
    rock.colorSpace=T.SRGBColorSpace; rock.needsUpdate=true
    this.stone=new T.MeshLambertMaterial({map:rock,color:0xb5bbbf,flatShading:true})
  }
  load(track) {
    for(const item of this.markers) dispose(item.group)
    this.markers=[]
    const add=(s,group,hazard=false)=>{
      this.markers.push({group,s,hazard})
      this.scene.add(group)
    }
    add(track.start+16,arch(track.start+16,false))
    add(track.end,arch(track.end,true))
    for(const o of track.obstacles)add(o.s,obstacle(o,this.stone),true)
  }
  update(r) {
    const index=Math.floor(r.s/CHUNK)
    for(const [i,ch] of this.chunks) if(i<index-1 || i>index+4) {
      dispose(ch); this.chunks.delete(i)
    }
    for(let i=index-1;i<=index+4;i++) if(!this.chunks.has(i)) {
      const ch=this.build(i)
      this.scene.add(ch);this.chunks.set(i,ch)
    }
    for(const item of this.markers) {
      item.group.visible=item.s>r.s-9 && item.s<r.s+167 && !(item.hazard && r.hits.has(item.s))
    }
  }
  build(index) {
    const start=index*CHUNK
    const b=new Batch(),trees=new Grove(this.trees,true),shrubs=new Grove(this.shrubs,false)
    const rand=randomSeries(33159+index*1127)
    for(let s=start;s<start+CHUNK;s++) {
      const a=-point(s).heading
      const bridge=onBridge(s)
      const turn=turns.find(t=>s>=t.start-5 && s<t.end)
      for(const side of [-1,1]) {
        if(!bridge) {
          // Three bands of forest, with clearings on the downhill side.
          for(let j=0;j<3;j++) {
            const t=s+rand(), x=(j===0?6.5+rand()*4:j===1?10.6+rand()*8:18+rand()*12)*side
            const y=groundHeight(t,x)
            if(rand()<(j===0?.4:.20) || (y<-.95 && rand()<.86))continue
            const i=Math.floor(rand()*4)
            const h=(i===2?5:10)+rand()*(j===2?19:12)
            trees.add(point(t,x,y-1.21),i,(.33+rand()*.13)*h,h,.78+rand()*.56)
          }
          for(let j=0;j<6;j++) {
            const t=s+rand(), x=(j<3?4.66+rand()*1.8:6.2+rand()*5.1)*side
            const h=(j<3?.3:.56)+rand()*(j<3?.63:1.6)
            const type=j===0?2:rand()<.82?(rand()>.6?1:0):3
            shrubs.add(point(t,x,groundHeight(t,x)-h*.19),type,h*(1.4+rand()),h,.9+rand()*.61)
          }
          if(rand()<.58) {
            const t=s+rand(), x=side*(5.53+rand()*7.1), h=(.31+rand()**2*2.94)*Math.min(1,(Math.abs(x)-4.7)*.31)
            b.place(ball,this.cliff,point(t,x,groundHeight(t,x)-.16),h*1.2,h,h*1.43,a+rand()*2,rand()*.6)
          }
        }
        if(bridge) {
          const x=side*4.04
          if(!(s%2)) b.place(box,iron,point(s,x,.38),.16,1.58,.16,a)
          for(const y of [.26,.99]) b.line(y>.5?iron:pole,point(s,x,y),point(s+1,x,y),.14)
          if(!(s%4)) b.place(box,ember,point(s,x,1.1),.19,.16,.19,a)
        } else if(!(s%6)) {
          const x=4.39*side
          const outer=turn && turn.k*side<0
          const tape=outer || s<64 || Math.sin(s*.045+.72*side)>.38
          b.place(box,tape?pole:reflector,point(s,x,.32),.084,1.24,.084,a)
          b.place(box,rubber,point(s,x,.74),.096,.27,.096,a)
          b.place(box,ember,point(s,x,.77),.10,.12,.10,a)
          if(tape && !onBridge(s+5)) {
            const p=point(s,x,.69),q=point(s+6,x,.69)
            const yaw=Math.atan2(p.z-q.z,q.x-p.x)
            const len=Math.hypot(q.x-p.x,q.z-p.z)
            b.place(plane,materials.tape,{x:(p.x+q.x)/2,y:(p.y+q.y)/2,z:(p.z+q.z)/2},
              len+.03,.113,1,yaw,Math.atan2(q.y-p.y,len))
          }
          if(outer && !(s%18)) {
            b.place(box,iron,point(s,x,.71),.08,1.68,.08,a)
            b.place(plane,turn.k>0?materials.rt:materials.lt,point(s-.08,x,1.47),.87,.96,1,a+side*.46)
          }
        }
        if(sectors.some(sec=>sec.start>0&&s===sec.start)) {
          b.place(box,iron,point(s,side*4.55,1.32),.067,3.4,.067,a)
          b.place(plane,materials.split,point(s,side*4.55,2.63),.92,.92,1,a)
        }
      }
    }
    const group=b.build()
    group.add(ground(start,CHUNK,this.road.material),trees.mesh(),shrubs.mesh())
    return group
  }
}
