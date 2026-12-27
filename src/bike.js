import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {clamp,point,randomSeries} from './route.js'
import {gear,rpm} from './ride.js'
import {paint} from './scenery.js'

const pi=Math.PI
const vec=a=>new T.Vector3(...a)
const orange=0xff5408, ash=0x222931, leather=0x10151b, steel=0x7c8a95, gold=0xde8829
function combine(parent) {
  const store=new Map()
  parent.updateMatrixWorld()
  parent.traverse(child=>{
    if(!child.isMesh)return
    let geo=child.geometry
    if(geo.index)geo=geo.toNonIndexed()
    geo.applyMatrix4(child.matrixWorld)
    if(!store.has(child.material)) store.set(child.material,[])
    store.get(child.material).push(geo)
  })
  parent.clear()
  for(const [mat,list] of store)parent.add(new T.Mesh(mergeGeometries(list),mat))
}
function tools(group) {
  const mats=new Map()
  function add(g,color,p,rot=[0,0,0]) {
    if(!mats.has(color)) mats.set(color, color.isMaterial?color:new T.MeshPhongMaterial({
      color,shininess:color===leather?12:42,specular:color===leather?0x191d1f:color===steel?0xbbcccd:0x55595a
    }))
    const m=new T.Mesh(g,mats.get(color))
    m.position.set(...p);m.rotation.set(...rot)
    group.add(m)
    return m
  }
  function block(c,p,size,r,round=.003) {
    return add(new RoundedBoxGeometry(...size,1,round),c,p,r)
  }
  function oval(c,p,size,r) {
    const object=add(new T.SphereGeometry(1,14,10),c,p,r)
    object.scale.set(...size)
    return object
  }
  function tube(c,r,ps,n=16) {
    const arc=new T.CatmullRomCurve3(ps.map(vec))
    return add(new T.TubeGeometry(arc,n,r,9,false),c,[0,0,0])
  }
  function cyl(c,p,r,h,rot,n=16,base=r) {
    return add(new T.CylinderGeometry(r,base,h,n),c,p,rot)
  }
  return {block,oval,tube,cyl,add}
}

// Curved strips of the plastic handguards and the fairing.
function strip(rows) {
  const g=new T.BufferGeometry(), a=[],uv=[],ind=[]
  for(let i=0;i<rows.length;i++) {
    const [start,end]=rows[i]
    a.push(...start,...end)
    uv.push(0,i/(rows.length-1),1,i/(rows.length-1))
    const j=2*i
    if(i)ind.push(j-2,j,j-1,j,j+1,j-1)
  }
  g.setAttribute('position',new T.Float32BufferAttribute(a,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(ind);g.computeVertexNormals()
  return g
}
function finishPaint() {
  const wet=paint(512,512,c=>{
    const rnd=randomSeries(18)
    c.fillStyle='#f6f6f6';c.fillRect(0,0,512,512)
    for(let i=0;i<3400;i++) {
      const x=rnd()*512,y=rnd()*512,r=.45+rnd()**4*4
      const g=c.createRadialGradient(x,y+r*.4,0,x,y,r)
      g.addColorStop(0,'#fff');g.addColorStop(.72,rnd()>.25?'#bfbbb6':'#746656');g.addColorStop(1,'#eee')
      c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)
    }
  })
  return color=>new T.MeshPhongMaterial({color,map:wet,side:T.DoubleSide,specular:0xa6998c,shininess:64})
}
function createBars(g) {
  const {block,oval,tube,cyl,add}=tools(g)
  const wet=finishPaint(), flame=wet(orange), black=wet(0x20252b), stripe=wet(0xfffee8)
  const barProfile=[[0,-.032,.016],[.126,-.028,.018],[.178,.013,.033],[.228,.036,.051],[.426,.034,.083]]
  const mudguard=[[-.71,-.077,.067],[-.663,-.07,.084],[-.43,-.075,.082],[-.295,-.11,.073],[-.13,-.103,.105],[-.04,-.14,.092]]
  function fender(lo,hi,col,y) {
    add(strip(mudguard.map(([z,h,w])=>[[w*lo,h+y,z],[w*hi,h+y,z]])),col,[0,0,0])
  }
  fender(-1,1,flame,0)
  fender(-.39,.39,black,.001);fender(-.09,.09,stripe,.002)
  block(ash,[0,-.12,.04],[.296,.056,.19],[0,0,0],.023)
  block(black,[0,-.176,.204],[.285,.21,.35],[-.25,0,0],.076)
  cyl(steel,[0,-.082,.202],.069,.033,[-.24,0,0])
  cyl(leather,[0,-.071,.2],.061,.037,[-.24,0,0],10)
  const barRot=[0,-.16,pi/2]
  for(const side of [-1,1]) {
    const mirror=ps=>ps.map(([x,y,z])=>[side*x,y,z])
    const pin=(x,y,z)=>[side*x,y,z]
    const ax=[0,barRot[1]*side,barRot[2]]
    tube(ash,.017,mirror(barProfile))
    tube(steel,.008,mirror([[.148,-.005,.018],[.163,.03,.019],[.13,.039,.016],[.002,.039,.016]]))
    cyl(steel,pin(.248,.035,.055),.024,.02,ax)
    cyl(leather,pin(.358,.035,.07),.022,.165,ax)
    cyl(orange,pin(.439,.032,.085),.027,.012,ax)
    cyl(ash,pin(.445,.031,.086),.023,.014,ax)
    cyl(gold,pin(.113,-.138,-.008),.039,.24,[-.23,0,0])
    cyl(steel,pin(.113,-.04,-.024),.043,.036,[0,0,0],12)
    cyl(ash,pin(.113,-.018,-.024),.03,.014,[0,0,0],10)
    cyl(gold,pin(.113,-.01,-.024),.013,.018,[0,0,0],6)
    block(steel,pin(.076,-.042,.024),[.039,.077,.081],[-.38,0,0],.009)
    for(const z of [0,.047])cyl(leather,pin(.076,-.003,z),.009,.012,[-.38,0,0],6)
    block(ash,pin(.277,.033,.064),[.046,.068,.065],[0,-side*.18,0],.009)
    block(side===1?0xe82e0b:steel,pin(.277,.055,.094),[.028,.021,.019],[-.5,0,0])
    block(ash,pin(.229,.062,.016),[.082,.058,.07],[0,-side*.12,0],.009)
    block(steel,pin(.229,.091,.016),[.079,.007,.069],[0,-side*.12,0])
    block(leather,pin(.229,.095,.016),[.072,.006,.063],[0,-side*.12,0])
    for(const d of [-.024,.024])cyl(steel,pin(.229+d,.1,.018),.004,.005,[0,0,0],6)
    tube(steel,.008,mirror([[.257,.032,.048],[.278,.048,-.005],[.373,.049,-.004],[.426,.04,.015]]))
    tube(ash,.01,mirror([[.162,0,.012],[.234,.015,-.075],[.425,.027,-.046],[.46,.03,.065]]))
    const guard=[[.167,.046,.005,-.075],[.231,.109,-.004,-.115],[.366,.152,-.017,-.084],[.463,.142,-.002,-.016],[.482,.092,.013,.061],[.449,.048,.023,.079]]
    const guardBand=(lower,upper,col,dz=0)=>{
      add(strip(guard.map(([x,h,l,z])=>[pin(x,l+(h-l)*lower,z+dz),pin(x,l+(h-l)*upper,z+dz)])),col,[0,0,0])
    }
    guardBand(0,1,flame);guardBand(.13,.59,black,.002);guardBand(.56,.62,stripe,.003)
    tube(black,.004,guard.map(([x,h,l,z])=>pin(x,h,z)))
    // Armoured gauntlet, wrist cuff, thumb and four separate jointed fingers.
    tube(leather,.063,mirror([[.361,.037,.104],[.38,.009,.171],[.454,-.046,.292],[.54,-.082,.40]]))
    for(const [z,w,c] of [[.294,.073,flame],[.249,.036,ash],[.227,.012,stripe],[.209,.018,orange],[.174,.047,black],[.151,.012,steel]]) {
      const f=(z-.147)
      cyl(c,pin(.374+f*.6,.023-f*.45,z),.067,w,[-1.174,-side*.51,0],20)
    }
    oval(leather,pin(.359,.052,.091),[.066,.047,.082],[-.11,.14*side,.07*side])
    block(black,pin(.358,.089,.105),[.094,.026,.072],[-.05,-side*.17,.046],.012)
    for(let j=0;j<3;j++)block(j===2?stripe:flame,pin(.36,.104,.088+j*.013),[.061-j*.004,.005,.007],[0,-side*.22,0])
    tube(leather,.019,mirror([[.322,.055,.109],[.302,.025,.099],[.314,.006,.067]]))
    for(let j=0;j<4;j++) {
      const x=.312+j*.029
      const dz=j*.004
      tube(leather,.016,mirror([[x,.08,.091+dz],[x,.075,.05+dz],[x,.052,.026+dz],[x,.016,.038+dz],[x,.012,.055+dz]]),10)
      block(ash,pin(x,.088,.061+dz),[.026,.023,.037],[.18,-.05,0],.009)
      block(j===0?flame:steel,pin(x,.078,.034+dz),[.021,.009,.015],[.62,0,0])
    }
    for(let i=0;i<3;i++) {
      const height=.07+i*.023
      tube(i===0?ash:leather,i===1?.004:.003,mirror([[.285,.017,.067],[.259,height-.039,-.009],
        [.18,height-.016*i,-.063],[.102,height-.006,-.052],[.077,-.106,-.014]]))
    }
  }
  tube(leather,.005,[[-.205,.039,.018],[-.169,.13,-.109],[-.086,.156,-.171],[.086,.127,-.181],[.17,.026,-.08]],34)
  const dash=[-.54,0,0]
  block(ash,[0,.06,.003],[.236,.115,.067],dash,.023)
  block(leather,[0,.069,.02],[.216,.098,.063],dash,.02)
  const badge=paint(512,128,(c,w,h)=>{
    c.fillStyle='#141c22';c.fillRect(0,0,w,h)
    c.transform(1,0,-.28,1,24,0)
    for(let side of [-1,1]) {
      for(let j=0;j<3;j++){
        c.fillStyle=j===1?'#e4e8e7':'#ff5408'
        c.fillRect(244+side*(118+j*34),0,25,h)
      }
    }
    c.fillStyle='#fdf6e5';c.textAlign='center';c.font='1000 118px Arial Black, sans-serif'
    c.fillText('27',251,107)
  })
  block(black,[0,-.014,.076],[.209,.066,.058],dash,.015)
  add(new T.PlaneGeometry(.188,.047),new T.MeshBasicMaterial({map:badge}),[0,.003,.104],dash)
  for(const side of [-1,1]) {
    block(orange,[.102*side,-.014,.076],[.008,.067,.059],dash,.003)
  }
  combine(g)
  const screen=paint(448,158,()=>{})
  screen.generateMipmaps=false
  screen.minFilter=T.LinearFilter
  add(new T.PlaneGeometry(.184,.065),new T.MeshBasicMaterial({map:screen}),[0,.086,.048],dash)
  return screen
}
export class Cockpit {
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(58,1,.05,4)
  bars=new T.Group()
  constructor() {
    this.screen=createBars(this.bars)
    this.scene.add(this.bars,new T.HemisphereLight(0xe6f6ff,0x5a4e49,1.64))
    const key=new T.DirectionalLight(0xe4f3ff,2.23), rim=new T.DirectionalLight(0xa0d7ff,1.6)
    key.position.set(2,4,1);rim.position.set(-3,2,-4)
    this.scene.add(key,rim)
    this.camera.position.set(0,.46,.73)
    this.camera.lookAt(0,0,0)
  }
  resize(aspect) {
    const c=this.camera
    c.aspect=aspect
    c.fov=2*Math.atan(.84/clamp(aspect,1.16,2.09))*180/pi
    c.updateProjectionMatrix()
    c.projectionMatrix.elements[9]=aspect<1?.62:.694
  }
  draw(renderer,r,t) {
    const rev=rpm(r), speed=Math.round(Math.abs(r.speed)*3.6), bars=Math.round(rev*18)
    const code=speed+','+gear(r)+','+bars
    if(this.last!==code) {
      this.last=code
      const c=this.screen.image.getContext('2d')
      c.fillStyle='#071217'; c.fillRect(0,0,448,158)
      c.textAlign='center';c.fillStyle='#ff681b';c.fillRect(6,6,102,146)
      c.fillStyle='#10181e';c.font='italic 1000 105px Arial';c.fillText(gear(r),54,120)
      for(let j=0;j<18;j++) {
        c.fillStyle=j<bars?j>13?'#ff5417':'#c0fff6':'#31434c'
        c.fillRect(131+j*17,10,13,17)
      }
      c.fillStyle='#ecfffd';c.font='italic 900 122px Arial'
      c.fillText(String(speed).padStart(2,'0'),247,135)
      c.fillStyle='#cedadd';c.font='bold italic 26px Arial';c.fillText('km/h',397,131)
      this.screen.needsUpdate=true
    }
    const v=Math.abs(r.speed), shock=r.bump*Math.sin(t*47)
    this.bars.rotation.set(-.0044*r.accel+.075*shock,-r.steer*.155+r.slide*.1,-r.lean*.22-r.steer*.043,'YXZ')
    this.bars.position.set(r.steer*.012+shock*.02,Math.sin(t*61)*.0014+Math.sin(r.s*1.67)*.00014*v+.024*shock,0)
    renderer.clearDepth()
    renderer.render(this.scene,this.camera)
  }
}

export function ghostBike() {
  const g=new T.Group()
  const {oval,block,tube,cyl,add}=tools(g)
  const blue=new T.MeshBasicMaterial({color:0x43ecff,transparent:true,opacity:.43,depthWrite:false})
  const white=new T.MeshBasicMaterial({color:0xedfffd,transparent:true,opacity:.71,depthWrite:false})
  for(const side of [-1,1]) {
    add(new T.TorusGeometry(.295,.082,8,24),blue,[0,.37,.69*side],[0,pi/2,0])
    cyl(white,[0,.37,.69*side],.1,.22,[0,0,pi/2])
    tube(blue,.045,[[side*.12,.37,.69],[side*.11,.61,0],[side*.11,.94,-.45],[side*.11,.37,-.69]])
    tube(blue,.085,[[side*.14,1,.15],[side*.24,.72,-.13],[side*.23,.39,.08]])
    tube(blue,.065,[[side*.17,1.39,-.16],[side*.33,1.19,-.19],[side*.32,1.09,-.47]])
    oval(white,[side*.23,.38,.02],[.088,.072,.158])
  }
  block(blue,[0,.739,0],[.33,.31,1.06],[-.06,0,0],.08)
  block(white,[0,.94,.49],[.23,.073,.6],[.13,0,0])
  oval(blue,[0,1.21,0],[.225,.354,.185],[-.42,0,0])
  oval(white,[0,1.65,-.21],[.164,.17,.202])
  block(blue,[0,1.67,-.28],[.345,.068,.32])
  combine(g)
  g.setAt=ghost=>{
    const p=point(ghost.s,ghost.x)
    g.position.set(p.x,p.y,p.z)
    g.rotation.set(0,-p.heading,-ghost.lean,'YXZ')
  }
  return g
}
