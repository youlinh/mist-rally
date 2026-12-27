import test from 'node:test'
import assert from 'node:assert/strict'
import {stage,sectors,levelInfo,nextTurn,turns,point,timeText,KM} from '../src/route.js'
import {initRide,DT,rideTick,raceTime,sampleGhost,saveBest,readBest} from '../src/ride.js'

function hold(r,keys,seconds) {
  for(let i=0;i<Math.round(seconds/DT);i++)rideTick(r,keys)
}
function drive(track) {
  // A keyboard rider reacts at 10 Hz. It sees only the route and bike state.
  const r=initRide(track), info=levelInfo[track.level]
  let limit=6000
  while(!r.done && limit-->0) {
    const t=nextTurn(r.s,track.end)
    const maxSpeed=t?Math.sqrt((t.speed*.91)**2+16*Math.max(0,t.start-r.s-5)):42
    const hazard=track.obstacles.find(o=>o.s>r.s&&o.s-r.s<r.speed*1.8)
    const goal=hazard?-2.03*Math.sign(hazard.x):0
    const curve=point(r.s+r.speed*.1).k*r.speed**2*(1-info.aid)/info.grip
    const dir=curve+(goal-r.x)*.73-r.vx*.34
    hold(r,{gas:r.speed<maxSpeed,brake:r.speed>maxSpeed+1.4,axis:Math.abs(dir)>.24?Math.sign(dir):0},.1)
  }
  assert.equal(r.done,true)
  return r
}

test('practice stages cover the exact rally, without inaccessible obstacles',()=>{
  assert.equal(KM,6000)
  assert.equal(sectors.length,7)
  for(const [i,count] of [12,22,34].entries()) {
    const tr=stage(i), parts=sectors.map((s,k)=>stage(i,k))
    assert.equal(tr.obstacles.length,count)
    assert.deepEqual(parts.flatMap(p=>p.obstacles),tr.obstacles)
    assert.equal(parts.reduce((d,p)=>d+p.end-p.start,0),KM)
    for(const p of parts)assert.ok(p.obstacles.every(o=>o.s>p.start+50&&o.s<p.end-50))
  }
  assert.equal(new Set(turns.map(t=>t.grade)).size,6)
  assert.ok(turns.filter(t=>t.hairpin).every(t=>t.grade<3))
})
test('no rolling clock on the grid, no reverse without releasing the brake',()=>{
  const r=initRide(stage(1,2))
  hold(r,{brake:true},1)
  assert.equal(raceTime(r),0)
  hold(r,{gas:true},1.5)
  hold(r,{brake:true},4)
  assert.equal(r.speed,0)
  const stop=r.s
  hold(r,{},.1)
  hold(r,{brake:true},1)
  assert.ok(r.speed<0 && r.s<stop)
  hold(r,{brake:true},10)
  assert.equal(r.s,r.track.start)
  assert.equal(r.speed,0)
  hold(r,{gas:true},.5)
  assert.ok(r.speed>0)
})
test('steering, rear brake slide and braking affect the motion',()=>{
  const a=initRide(stage(1)), b=initRide(stage(1))
  for(const r of [a,b])hold(r,{gas:true},2)
  hold(a,{axis:-1,rear:true},.55)
  hold(b,{axis:1},.55)
  assert.ok(a.x<0 && a.lean<0 && a.slide<-.5 && b.x>0 && b.lean>0)
  assert.ok(a.speed<b.speed)
  assert.ok(Math.abs(a.x)>b.x)
})
test('impacts count once, slow the bike and add to the final time',()=>{
  const r=initRide(stage(1)),o=r.track.obstacles[0]
  Object.assign(r,{s:o.s-1,x:o.x,speed:16})
  hold(r,{gas:true},.07)
  assert.equal(r.penalty,3)
  assert.ok(r.speed<6)
  hold(r,{gas:true},.2)
  assert.equal(r.penalty,3)
  assert.equal(r.hits.size,1)
  assert.equal(raceTime(r),r.elapsed+3)
  const verge=initRide(stage(1))
  hold(verge,{gas:true},2.5)
  hold(verge,{gas:true,axis:-1},1.5)
  assert.ok(verge.penalty>=2)
})
test('all three difficulties can beat the target without collisions',()=>{
  for(const level of [0,1,2]) {
    const r=drive(stage(level))
    assert.equal(r.s,6000)
    assert.equal(r.penalty,0)
    assert.equal(r.splits.length,7)
    assert.ok(raceTime(r)<r.track.target)
    const elapsed=r.elapsed
    hold(r,{gas:true},.5)
    assert.equal(r.elapsed,elapsed)
    assert.equal(sampleGhost(r.tape,elapsed+.01).s,6000)
  }
})
test('each sector is independently playable and ends at its own gate',()=>{
  for(const [i] of sectors.entries()) {
    const r=drive(stage(1,i))
    assert.equal(r.s,r.track.end)
    assert.equal(r.splits.length,1)
    assert.equal(r.penalty,0)
    assert.equal(r.sector,i)
    assert.ok(r.elapsed<r.track.target)
  }
})
test('a slower ride does not overwrite the ghost, and storage is per stage and difficulty',()=>{
  const data=new Map()
  const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}
  const r=drive(stage(1,0))
  assert.equal(saveBest(storage,r),'saved')
  const best=readBest(storage,r.track)
  assert.equal(best.time,raceTime(r))
  assert.ok(best.tape.length>20)
  assert.equal(readBest(storage,stage(1)),null)
  assert.equal(readBest(storage,stage(0,0)),null)
  r.penalty+=3
  assert.equal(saveBest(storage,r),'unchanged')
  assert.equal(readBest(storage,r.track).time,best.time)
  assert.equal(saveBest(null,r),'unavailable')
  assert.equal(readBest({getItem:()=>'{corrupt'},r.track),null)
})
test('ghost interpolation supports stopping, reversing and time gaps',()=>{
  const tape=[[0,0,0,0,0],[500,200,120,20,360],[3000,200,120,20,0],[3500,0,0,0,-400]]
  assert.equal(sampleGhost(tape,.25).s,1)
  assert.equal(sampleGhost(tape,2).s,2)
  assert.equal(sampleGhost(tape,3.25).speed,-2)
  assert.equal(sampleGhost(tape,7).s,0)
  assert.equal(sampleGhost(null,12),null)
  assert.equal(timeText(123.047),'02:03.047')
})
