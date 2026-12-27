import {clamp,levelInfo,mix,nextTurn,point,sectorAt,sectors,WIDTH} from './route.js'

export const DT=1/120
const smooth=(from,to,rate,dt)=>mix(from,to,1-Math.exp(-rate*dt))
const sign=Math.sign
export function initRide(track) {
  return {track,s:track.start, x:0, speed:0, vx:0, lean:0, steer:0, accel:0, slide:0,
    begun:false, done:false, elapsed:0, penalty:0, reverseReady:false, reverse:false,
    sector:sectorAt(track.start), splits:[], hits:new Set(), bump:0, nextHit:0,
    eventId:0, notice:null, tape:[[0,track.start*100,0,0,0]], nextSample:0.1}
}
function alert(r, kind, message) {
  r.notice={kind,message,until:r.elapsed+(kind==='split'?3:1.7)}
  r.eventId++
}
export const raceTime=r=>r.elapsed+r.penalty
export const gear=r=>r.speed<-.05?'R':clamp(Math.floor(r.speed/6.9)+1,1,6)
export const rpm=r=>r.speed<0 ? 0.3 : clamp((r.speed%6.9)/11+0.23+r.speed*0.004,0,1)
function record(r) {
  r.tape.push([Math.round(raceTime(r)*1000),Math.round(r.s*100),Math.round(r.x*100),
    Math.round(r.lean*1000),Math.round(r.speed*100)])
}
export function rideTick(r,keys,dt=DT) {
  if(r.done) return
  if(!r.begun) {
    if(!keys.gas) return
    r.begun=true
  }
  r.elapsed+=dt
  const {track}=r, diff=levelInfo[track.level]
  const surface=point(r.s), ahead=point(r.s+1)
  const off=Math.abs(r.x)>WIDTH-.23
  const brake=keys.brake, back=keys.rear
  const v=r.speed, speed=Math.abs(v)
  if(!brake) {
    r.reverseReady= v<=.01 && r.s>track.start+.05
    r.reverse=false
  }
  if(brake && r.reverseReady && v<=0 && !keys.gas) r.reverse=true
  if(keys.gas || back) r.reverse=false
  let power=keys.gas&&!brake&&!back ? 7.9*(1-.36*speed/41) : 0
  let drag=.57+.00305*v*v+Math.max(0,(ahead.y-surface.y)*Math.sign(v)*5)
  if(off) drag+=1.2+speed*.35
  if(back) drag+=6.9
  if(brake && !r.reverse) drag+=12.6
  if (r.reverse) {
    r.speed=Math.max(-4.6, v-3.8*dt)
  } else if(v<0) {
    r.speed=Math.min(0,v+dt*(drag+1.6+power))
  } else {
    if(track.level===0 && !brake) {
      const turn=nextTurn(r.s,track.end)
      if(turn) {
        const distance=Math.max(0,turn.start-r.s-5)
        const limit=Math.sqrt((turn.speed*.96)**2+16*distance)
        if(v>limit) drag+=power+Math.min(11,1+(v-limit)*6)
      }
    }
    r.speed=clamp(v+dt*(power-drag),0,41)
  }
  r.accel=smooth(r.accel,(r.speed-v)/dt,8,dt)
  const steering=clamp(keys.axis||0,-1,1)
  r.steer=smooth(r.steer,steering,steering===0?12:8,dt)
  r.slide=smooth(r.slide,back?r.steer*clamp(speed/11,0,1):0,back?6:4,dt)
  const force=v*v*surface.k
  const grip=diff.grip*(off?.65:1)*(back?.86:1)
  const compensation=clamp(force*diff.aid,-grip*.84,grip*.84)
  const intended=r.steer*grip*(back?1.33:1)*sign(v)
  const lat=clamp(intended+compensation,-grip*1.25,grip*1.25)-force
  const motion=Math.min(1,speed/6)
  r.vx += ((lat-(track.level===0?r.x*1.5:r.x*.29))*motion-r.vx*(back?1.72:2.74))*dt
  r.vx=clamp(r.vx,-speed*.47,speed*.47)
  r.x+=r.vx*dt
  const lean=clamp((r.steer*.53+force*.022+r.slide*.24)*motion,-.8,.8)
  r.lean=smooth(r.lean,lean,7,dt)
  r.bump=Math.max(0,r.bump-dt*2.35)
  if(Math.abs(r.x)>WIDTH+.48) {
    const side=sign(r.x)
    r.x=side*(WIDTH+.45)
    r.vx=-side*Math.min(4.5,speed*.44)
    if(speed>9 && r.elapsed>r.nextHit) {
      r.speed*=.43
      r.bump=.75
      r.nextHit=r.elapsed+1.35
      r.penalty+=2
      alert(r,'impact','冲出赛道  +2 秒')
    }
  }
  const prev=r.s
  r.s=clamp(r.s+r.speed*dt*Math.sqrt(1-(r.vx/(speed+.01))**2),track.start,track.end)
  if(r.s<=track.start) {
    r.speed=Math.max(0,r.speed)
    r.reverse=r.reverseReady=false
  }
  for(const hazard of track.obstacles) {
    if(r.hits.has(hazard.s) || Math.abs(hazard.s-r.s)>.84 || Math.abs(hazard.x-r.x)>hazard.half+.32) continue
    r.hits.add(hazard.s)
    r.speed*=.23
    r.vx=sign(r.x-hazard.x)*2
    r.bump=1
    r.penalty+=3
    alert(r,'impact','碰到障碍  +3 秒')
  }
  if(r.s>=track.end) {
    r.done=true
    r.splits.push(raceTime(r))
  } else if(r.s>prev && sectorAt(r.s)>r.sector) {
    r.splits.push(raceTime(r))
    r.sector=sectorAt(r.s)
    alert(r,'split','0'+(r.sector+1)+'   '+sectors[r.sector].name)
  }
  if(r.elapsed>=r.nextSample || r.done) {
    record(r)
    r.nextSample+=.1
  }
}

// Interpolate by elapsed time, since a rider can stop or reverse mid-sector.
export function sampleGhost(tape, seconds) {
  if(!tape || tape.length<2) return null
  let lo=0, hi=tape.length-1
  const ms=seconds*1000
  while(hi-lo>1) {
    const mid=(lo+hi)>>1
    if(tape[mid][0]<=ms) lo=mid
    else hi=mid
  }
  const a=tape[lo], b=tape[hi]
  const t=clamp((ms-a[0])/Math.max(1,b[0]-a[0]),0,1)
  return {s:mix(a[1],b[1],t)/100, x:mix(a[2],b[2],t)/100, lean:mix(a[3],b[3],t)/1000,
    speed:mix(a[4],b[4],t)/100}
}
export function readBest(storage,track) {
  try {
    const data=JSON.parse(storage.getItem('mist.v1.'+track.key))
    if(!data || !Number.isFinite(data.time) || data.time<=0) return null
    if(!Array.isArray(data.tape) || data.tape.length<2 ||
       !data.tape.every((a,i)=>Array.isArray(a) && a.length===5 && a.every(Number.isFinite)
       && (!i || a[0]>=data.tape[i-1][0]) && a[1]>=track.start*100 && a[1]<=track.end*100)) data.tape=null
    return data
  } catch { return null }
}
export function saveBest(storage,r) {
  const time=raceTime(r)
  if(!r.done || time>=(readBest(storage,r.track)?.time??Infinity)) return 'unchanged'
  const key='mist.v1.'+r.track.key
  try {
    storage.setItem(key,JSON.stringify({time,tape:r.tape}))
    return 'saved'
  } catch {
    try {storage.setItem(key,JSON.stringify({time}));return 'timeOnly'}
    catch {return 'unavailable'}
  }
}
