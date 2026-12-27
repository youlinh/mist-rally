import {Engine,Rain} from './engine.js'
import {Sounds} from './audio.js'
import {initRide,rideTick,raceTime,readBest,saveBest,DT} from './ride.js'
import {stage,sectors,levelInfo,nextTurn,clamp,timeText} from './route.js'
import cover from '../assets/cover.webp'

const $=id=>document.getElementById(id)
const $$=selector=>Array.from(document.querySelectorAll(selector))
const icon=name=>'<svg aria-hidden="true"><use href="#i-'+name+'"></use></svg>'
const button=(id,label,cls='')=>'<button class="'+cls+'" id="'+id+'">'+label+'</button>'
const row=(title,value)=>'<div class="row"><label>'+title+'</label>'+value+'</div>'
const pressed=(el,flag)=>el.setAttribute('aria-pressed',String(flag))
const bind=(id,fn)=>$(id).addEventListener('click',fn)
const two=n=>String(n).padStart(2,'0')
const km=d=>(d/1000).toFixed(2)+' KM'
const body=document.body
body.style.setProperty('--art','url("'+cover+'")')
$$('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon))
let storage
try {storage=window.localStorage} catch {}
const prefs={level:1,sound:true,quality:'auto',mouse:false,ghost:false}
try {
  const last=JSON.parse(storage.getItem('mist.prefs'))
  if(last) {
    for(const k of ['sound','mouse','ghost'])if(typeof last[k]==='boolean')prefs[k]=last[k]
    if([0,1,2].includes(last.level))prefs.level=last.level
    if(['auto','low','high'].includes(last.quality))prefs.quality=last.quality
  }
} catch {}
function remember() {
  try {storage.setItem('mist.prefs',JSON.stringify(prefs))} catch {}
}
const rain=new Rain($('rain')), audio=new Sounds()
let engine,view='menu',panel='',practice=-1,chosen=0,course,best,rider
let last=performance.now(),accumulator=0,age=0,frameCount=0,frameTime=0,toastTimer
let touch=matchMedia('(pointer:coarse)').matches
const keys=new Set(),fingers=new Map(),mouse=new Set()
let axis=0
function toast(message) {
  clearTimeout(toastTimer)
  $('toast').hidden=false
  $('toast').textContent=message
  toastTimer=setTimeout(()=>$('toast').hidden=true,2600)
}
function options() {
  $('sound').innerHTML=icon(prefs.sound?'volume':'mute')
  const label=prefs.sound?'静音':'开启声音'
  $('sound').title=label
  $('sound').setAttribute('aria-label',label)
  $('ghostState').textContent=prefs.ghost?'开':'关'
  pressed($('ghost'),prefs.ghost)
  audio.set(view==='ride' && prefs.sound)
  if(engine?.bike && engine.quality!==prefs.quality) {
    engine.quality=prefs.quality;engine.scale=1;resizeScene()
  }
}
function select() {
  course=stage(prefs.level,practice)
  best=readBest(storage,course)
  $('best').textContent=best?timeText(best.time):'--:--.---'
  pressed($('rally'),practice<0)
  pressed($('practice'),practice>=0)
  body.classList.toggle('practice',practice>=0)
  $('sectorPick').hidden=practice<0
  $('sectorName').textContent=two(chosen+1)+'　'+sectors[chosen].name
  $('obstacles').textContent=course.obstacles.length+' 处障碍'
  $('distance').textContent=km(course.end-course.start)
  $('sectorCount').textContent=practice<0?'7 个赛段':'赛段 '+two(practice+1)
  $('actionText').textContent=practice<0?'开始比赛':'开始练习'
  for(const el of $$('[data-level]')) {
    pressed(el,+el.dataset.level===prefs.level)
    el.title=levelInfo[+el.dataset.level].caption
  }
  options()
}
function pick(i) {chosen=practice=(i+7)%7;select()}
bind('rally',()=>{practice=-1;select()})
bind('practice',()=>practice<0?pick(chosen):sectorDialog())
bind('prev',()=>pick(chosen-1));bind('next',()=>pick(chosen+1))
bind('sectorName',()=>sectorDialog())
$$('[data-level]').forEach(btn=>btn.onclick=()=>{prefs.level=+btn.dataset.level;remember();select()})
bind('sound',()=>{prefs.sound=!prefs.sound;remember();options()})
bind('ghost',()=>{
  prefs.ghost=!prefs.ghost;remember();options()
  if(prefs.ghost)toast(best?.tape?'已启用本项比赛的最佳成绩幽灵车':'完成本项比赛后，下一次可与自己的幽灵车同场骑行')
})
bind('guide',()=>guide())
bind('records',()=>records())
bind('settings',()=>settings())
function updateFullscreen(){
  const full=!!document.fullscreenElement
  $('fullscreen').innerHTML=icon(full?'small':'full')
  $('fullscreen').title=full?'退出全屏':'全屏'
  $('fullscreen').setAttribute('aria-label',$('fullscreen').title)
}
async function fullscreen() {
  try {
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {toast('浏览器未允许全屏，可以继续在窗口中骑行')}
}
$('fullscreen').hidden=!document.fullscreenEnabled
document.addEventListener('fullscreenchange',updateFullscreen)
bind('fullscreen',fullscreen)
function dialog(key,title,html,canClose=true) {
  panel=key
  $('overlay').hidden=false
  $('dialog').dataset.panel=key
  $('home').inert=true
  document.querySelector('.top').inert=true
  document.querySelector('footer').inert=true
  $('dialog').innerHTML='<h2 id="headline">'+title+'</h2>'+(canClose?button('close',icon('close'),'square'):'')+html
  $('dialog').scrollTop=0
  if(canClose){
    $('close').setAttribute('aria-label','关闭')
    bind('close',close)
  }
  $('dialog').querySelector('button')?.focus({preventScroll:true,focusVisible:false})
}
function dismiss() {
  panel=''
  $('overlay').hidden=true
  $('home').inert=false
  document.querySelector('.top').inert=false
  document.querySelector('footer').inert=false
}
function close() {
  if(view==='pause' && panel!=='pause')pauseDialog()
  else if(view==='pause')resume()
  else if(view==='menu')dismiss()
}
$('overlay').onclick=e=>{if(e.target===$('overlay'))close()}
function guide() {
  const control=(action,keys)=>row(action,'<span>'+keys.map(k=>'<kbd>'+k+'</kbd>').join('')+'</span>')
  dialog('guide','操作指南',
    control('加速',['W','↑'])+control('刹车 / 倒车',['S','↓'])+
    control('向左 / 向右',['A','D','←','→'])+control('后刹滑移',['Space'])+
    control('暂停 / 重开',['P','R'])+
    '<p>按住油门起步。完全停下后，松开刹车再按即可倒车。触屏可同时按方向和油门，鼠标转向可在设置中开启。</p>'+
    '<p>右上角数字越小弯越急。1、2 级弯建议先减到 70 km/h 左右。避开路锥之间的障碍，撞障罚 3 秒，高速冲出赛道罚 2 秒。</p>'+
    '<p>休闲模式会自动减速并辅助转向。标准和挑战需要手动刹车，挑战的抓地力更低。</p>')
}
function settings() {
  const setting=(label,id)=>row(label,button('toggle-'+id,prefs[id]?'开启':'关闭','switch'))
  dialog('settings','设置',
    row('画质','<div class="segment">'+['auto','low','high'].map((id,i)=>button('quality-'+id,['自动','流畅','高清'][i])).join('')+'</div>')+
    setting('比赛音效','sound')+setting('鼠标转向','mouse')+setting('幽灵车','ghost')+
    '<p>开启鼠标后，左右移动指针控制转向，左键加速，右键刹车。指针回到画面中心即可直行。</p>'+
    '<p>幽灵车会回放同一难度和赛段下的个人最佳骑行。成绩只保存在当前浏览器。</p>'+
    (document.fullscreenEnabled?button('changeScreen',document.fullscreenElement?'退出全屏':'全屏显示','line'):''))
  for(const id of ['sound','ghost','mouse']) {
    const btn=$('toggle-'+id)
    pressed(btn,prefs[id])
    btn.onclick=()=>{
      prefs[id]=!prefs[id]
      btn.textContent=prefs[id]?'开启':'关闭'
      pressed(btn,prefs[id]);options();remember()
    }
  }
  for(const q of ['auto','low','high']) {
    pressed($('quality-'+q),q===prefs.quality)
    bind('quality-'+q,()=>{
      prefs.quality=q;remember();options()
      $$('#dialog .segment button').forEach(b=>pressed(b,b.id==='quality-'+q))
    })
  }
  if($('changeScreen'))bind('changeScreen',async()=>{
    await fullscreen()
    if($('changeScreen'))$('changeScreen').textContent=document.fullscreenElement?'退出全屏':'全屏显示'
  })
}
function sectorDialog() {
  dialog('sectors','选择练习赛段',sectors.map((s,i)=>
    button('section-'+i,'<span>'+two(i+1)+'　'+s.name+'</span><b>'+km((sectors[i+1]?.start??6000)-s.start)+'</b>',
      'row'+(i===chosen?' highlight':''))).join(''))
  sectors.forEach((s,i)=>bind('section-'+i,()=>{pick(i);dismiss()}))
}
function records() {
  dialog('records','个人最佳',
    '<p>'+levelInfo[prefs.level].name+'难度</p>'+Array.from({length:8},(_,i)=>{
      const t=stage(prefs.level,i-1),p=readBest(storage,t)
      return row(t.name,'<b>'+(p?timeText(p.time):'--:--.---')+'</b>')
    }).join('')+'<p>全程拉力与各段练习分开计时。返回主菜单切换难度可查看其他纪录。</p>')
}
function resetInput() {
  mouse.clear();keys.clear();fingers.clear();axis=0
  $$('#touch .down').forEach(btn=>btn.classList.remove('down'))
}
function change(next) {
  view=body.dataset.view=next
  $('hud').hidden=view!=='ride'
  $('toast').hidden=true
  $('impact').style.opacity=0
  resetInput()
  dismiss()
  options()
}
function home() {
  change('menu');select()
}
function startRide() {
  const held=view==='loading'?[...keys]:[]
  rider=initRide(course)
  best=readBest(storage,course)
  engine.landscape.load(course)
  engine.draw(rider,age)
  accumulator=frameCount=frameTime=0
  change('ride')
  held.forEach(k=>keys.add(k))
  last=performance.now()
  hud(null)
}
async function start() {
  if(view==='loading')return
  if(prefs.sound)audio.start()
  if(!engine) {
    change('loading')
    dialog('loading','准备赛道','<p>正在载入山林、路面与车辆…</p>',false)
    try {
      engine=new Engine()
      engine.quality=prefs.quality
      await engine.init($('trail'))
    } catch (error) {
      console.error(error)
      engine=null;home()
      dialog('error','无法启动 3D 画面','<p>需要支持 WebGL 2 的浏览器。请开启浏览器的硬件加速后重试。</p>')
      return
    }
  }
  startRide()
}
function pauseDialog() {
  dialog('pause','已暂停','<p>'+course.name+'　/　'+levelInfo[course.level].name+'</p>'+
    row('当前用时','<b>'+timeText(raceTime(rider))+'</b>')+
    row('剩余距离','<b>'+km(course.end-rider.s)+'</b>')+
    button('resume','继续骑行','action')+
    '<div class="links">'+button('restart','重新开始')+button('leave','返回菜单')+'</div>'+
    '<div class="links">'+button('pausedGuide','操作指南')+button('pausedSettings','设置')+'</div>',false)
  bind('resume',resume);bind('restart',start);bind('leave',home)
  bind('pausedGuide',guide);bind('pausedSettings',settings)
}
function pause() {
  if(view!=='ride')return
  change('pause');pauseDialog()
}
function resume() {
  if(view!=='pause')return
  if(prefs.sound)audio.start()
  change('ride');last=performance.now()
}
function finish() {
  change('result')
  const status=saveBest(storage,rider),t=raceTime(rider)
  const label=status==='saved'?'刷新个人最佳':status==='timeOnly'?'已保存用时，存储空间不足以保存幽灵车':status==='unavailable'?'浏览器未能保存本次成绩':'已完赛'
  dialog('finish',t<=course.target?'达成目标':'抵达终点',
    '<p>'+course.name+'　/　'+levelInfo[course.level].name+'　/　'+km(course.end-course.start)+'</p>'+
    '<div class="finalTime">'+timeText(t)+'</div><p>'+label+'</p>'+
    row('目标用时','<b>'+timeText(course.target)+'</b>')+
    row('骑行用时','<b>'+timeText(rider.elapsed)+'</b>')+
    row('罚时','<b>+'+rider.penalty+' s</b>')+
    (best?row('此前最佳','<b>'+timeText(best.time)+'</b>'):'')+
    button('again','再来一次','action')+
    '<div class="links">'+(practice>=0&&practice<6?button('continue','下一赛段'):'')+button('leave','返回菜单')+'</div>',false)
  bind('again',start);bind('leave',home)
  if($('continue'))bind('continue',()=>{pick(chosen+1);start()})
}
bind('start',start);bind('pause',pause)
function hud(other) {
  const r=rider,now=raceTime(r)
  $('stageNum').textContent='SS '+two(r.sector+1)
  $('stageName').textContent=sectors[r.sector].name
  $('clock').textContent=timeText(now)
  $('progress').style.width=(r.s-course.start)/(course.end-course.start)*100+'%'
  $('target').textContent=timeText(course.target).slice(0,5)
  $('remaining').textContent=km(course.end-r.s)
  $('ghostGap').hidden=!other
  if(other) $('ghostGap').textContent='幽灵车　'+(other.s>=r.s?'前方 ':'后方 ')+Math.round(Math.abs(other.s-r.s))+' m'
  $('ready').hidden=r.begun
  $('ready').textContent=touch?'按住右侧油门出发':prefs.mouse?'按住鼠标左键加速出发':'按住 W 或 ↑ 加速出发'
  const turn=nextTurn(r.s,course.end)
  const corner=$('corner')
  const delta=turn?turn.start-r.s:course.end-r.s
  $('grade').textContent=turn?turn.grade:''
  $('grade').style.color=turn?.grade<=2?'#ff7645':turn?.grade<=4?'#ffcd58':'#b9ffa0'
  corner.setAttribute('d',!turn?'M34 60V9M16 28 34 9l18 19':turn.hairpin?'M12 57 V30 Q12 9 32 9 Q52 9 52 30 V51 M39 38 L52 53 L65 38':turn.grade<5?'M10 59V37Q10 21 26 21H57M42 6 58 21 42 36':'M10 59V45Q10 34 21 27L53 9M29 6 54 8 49 33')
  corner.setAttribute('transform',turn?.k<0?'translate(68 0) scale(-1 1)':'')
  $('meters').textContent=delta>0?(turn?'':'终点 ')+Math.ceil(delta/5)*5+' m':'弯中'
  const notice=r.notice?.until>r.elapsed?r.notice:null
  const hazard=course.obstacles.find(o=>!r.hits.has(o.s)&&o.s>r.s&&o.s-r.s<Math.max(43,r.speed*3.65))
  const warn=hazard?'前方障碍　靠'+(hazard.x>0?'左':'右')+'避让':Math.abs(r.x)>3.86?'靠近路边':r.reverse?'倒车中':''
  $('notice').hidden=!notice && !warn
  $('notice').classList.toggle('warn',notice?.kind==='impact'||!!hazard)
  $('notice').textContent=notice?.message||warn
  $('impact').style.opacity=r.bump*.75
}
function input() {
  const held=[...fingers.values()]
  const left=keys.has('KeyA')||keys.has('ArrowLeft')||held.includes('left')
  const right=keys.has('KeyD')||keys.has('ArrowRight')||held.includes('right')
  return {axis:left||right?Number(right)-Number(left):prefs.mouse?axis:0,
    gas:keys.has('KeyW')||keys.has('ArrowUp')||held.includes('gas')||mouse.has(0),
    brake:keys.has('KeyS')||keys.has('ArrowDown')||held.includes('brake')||mouse.has(2),
    rear:keys.has('Space')||held.includes('rear')}
}
let tabNavigation=false
addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return
  const k=e.code
  if(k==='Tab')tabNavigation=true
  if(k==='Enter' && e.target instanceof HTMLButtonElement && (tabNavigation||panel) && view!=='ride')return
  if(['Space','Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(k) && (view==='ride'||k==='Enter'))e.preventDefault()
  if(e.repeat)return
  if(k==='KeyF')fullscreen()
  if(k==='Escape' && panel){close();return}
  if((k==='KeyP'||k==='Escape') && view==='ride'){pause();return}
  if(k==='KeyR' && (view==='ride'||view==='pause'||view==='result')){start();return}
  if(view==='pause' && (k==='KeyP'||(k==='Enter'&&panel==='pause'))){resume();return}
  if(view==='result' && k==='Enter'){start();return}
  if(view==='menu'&&!panel && k==='Enter'){start();return}
  if(view==='ride'||view==='loading')keys.add(k)
})
addEventListener('keyup',e=>keys.delete(e.code))
for(const btn of $$('#touch button')) {
  btn.addEventListener('pointerdown',e=>{
    e.preventDefault()
    btn.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId,btn.dataset.bind)
    btn.classList.add('down')
  })
  btn.addEventListener('lostpointercapture',e=>{
    fingers.delete(e.pointerId)
    if(![...fingers.values()].includes(btn.dataset.bind))btn.classList.remove('down')
  })
}
document.addEventListener('pointerdown',e=>{
  tabNavigation=false
  if(e.pointerType==='touch'){touch=true;body.classList.add('touch')}
  if(e.target.closest('button')||e.pointerType!=='mouse'||view!=='ride'||!prefs.mouse)return
  mouse.add(e.button)
})
document.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||!prefs.mouse||view!=='ride')return
  const x=(e.clientX/innerWidth-.5)*3.12
  axis=clamp(Math.sign(x)*Math.max(0,Math.abs(x)-.08),-1,1)
})
addEventListener('pointerup',e=>mouse.delete(e.button))
addEventListener('pointercancel',e=>mouse.delete(e.button))
addEventListener('contextmenu',e=>{if(view==='ride')e.preventDefault()})
addEventListener('blur',()=>{resetInput();pause()})
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
function resizeScene() {
  if(!engine?.bike)return
  engine.resize()
  if(rider && (view==='pause'||view==='result'))engine.draw(rider,age,prefs.ghost?best?.tape:null)
}
addEventListener('resize',()=>{rain.resize();resizeScene()})
function frame(ts) {
  const dt=clamp((ts-last)*.001,0,.25)
  last=ts
  if(view==='ride') {
    const controls=input(),event=rider.eventId
    age+=dt;accumulator+=dt
    while(accumulator>=DT&&!rider.done) {
      rideTick(rider,controls);accumulator-=DT
    }
    audio.tick(rider,controls,event!==rider.eventId&&rider.notice?.kind==='impact')
    if(prefs.quality==='auto' && ++frameCount>=6) {
      frameTime+=dt
      if(frameTime>1.1) {
        const fps=(frameCount-5)/frameTime
        const scale=clamp(engine.scale+(fps<34?-.15:fps>58?.05:0),.55,1)
        if(scale!==engine.scale){engine.scale=scale;engine.resize()}
        frameTime=frameCount=0
      }
    }
    const other=engine.draw(rider,age,prefs.ghost?best?.tape:null)
    rain.draw(dt,rider)
    hud(other)
    if(rider.done)finish()
  } else if(view==='menu')rain.draw(dt,null)
  requestAnimationFrame(frame)
}
body.classList.toggle('touch',touch)
select()
body.dataset.view=view
$('boot').remove()
requestAnimationFrame(frame)
