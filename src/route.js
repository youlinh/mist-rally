export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
export const mix = (a, b, t) => a + (b-a) * t
export const KM = 6000
export const WIDTH = 4.1 // metres either side of the centreline
export const sectors = [
  {name: '冷杉林道', start: 0},
  {name: '云溪上坡', start: 780},
  {name: '峡谷长桥', start: 1660},
  {name: '断崖发卡', start: 2510},
  {name: '苔石溪岸', start: 3420},
  {name: '风口连弯', start: 4260},
  {name: '山巅冲刺', start: 5170},
]
export const bridges = [[1902, 2010], [3620, 3688], [5440, 5514]]
export const onBridge = s => bridges.some(([lo, hi]) => s >= lo && s < hi)
export const levelInfo = [
  {name:'休闲', seconds:335, obstacles:12, aid:0.94, grip:15, caption:'弯前自动减速，转向辅助'},
  {name:'标准', seconds:276, obstacles:22, aid:0.63, grip:14, caption:'手动刹车，标准抓地力'},
  {name:'挑战', seconds:243, obstacles:34, aid:0.38, grip:13.2, caption:'湿滑路面，减弱转向辅助'}
]
export function randomSeries(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// Each entry is [distance, arc length, signed heading change in degrees].
// Short clothoid-like ramps at both ends soften the steering transition.
const plans = [
  [[104,80,46],[259,96,-72],[415,70,46],[534,54,-48],[645,72,33]],
  [[78,92,76],[220,55,-49],[329,90,-91],[464,72,68],[608,52,49],[730,92,-62]],
  [[81,85,-60],[173,51,27],[390,99,88],[549,85,-54],[674,84,-41]],
  [[60,86,-131],[238,67,62],[348,80,118],[518,92,-122],[698,118,90]],
  [[68,82,55],[310,71,-64],[441,64,-38],[540,72,79],[693,81,-43]],
  [[64,68,52],[163,67,-82],[263,68,79],[367,72,-74],[473,64,65],[577,70,-52],[708,108,66]],
  [[54,82,-67],[174,68,41],[393,83,-78],[534,70,62],[643,62,-23]]
]
export const turns = plans.flatMap((arcs,i) => arcs.map(([d,len,deg]) => {
  const start = sectors[i].start + d
  const k = deg*Math.PI/180 / (len * 0.82)
  const speed = Math.sqrt(11.7 / Math.abs(k))
  return {start, end:start+len, len, k, speed, hairpin:Math.abs(deg)>105,
    grade:clamp(Math.round((speed*3.6-54)/10),1,6)}
}))
function elevation(s) {
  return 10*Math.sin(s/218)+4.7*Math.sin(s/97+3)+1.2*Math.sin(s/42+1)+0.21*Math.cos(s/15)
}
const samples = []
let x=0, z=0, angle=0
for (let s=-100;s<=KM+500;s++) {
  const t = turns.find(t => s >= t.start && s < t.end)
  const k = t ? t.k * Math.min(1,(s+0.5-t.start)/(0.18*t.len),(t.end-s-0.5)/(0.18*t.len)) : 0
  samples.push({s, x, y:elevation(s), z, angle, k})
  x+=Math.sin(angle+k/2)
  z-=Math.cos(angle+k/2)
  angle+=k
}
export function point(s, offset=0, h=0) {
  const i=clamp(s+100,0,samples.length-1.001)
  const a=samples[Math.floor(i)], b=samples[Math.floor(i)+1]
  const f=i%1, heading=mix(a.angle,b.angle,f)
  return {x:mix(a.x,b.x,f)+Math.cos(heading)*offset, y:mix(a.y,b.y,f)+h,
    z:mix(a.z,b.z,f)+Math.sin(heading)*offset, heading, k:mix(a.k,b.k,f)}
}
export function sectorAt(s) {
  let i=sectors.length-1
  while (i>0 && sectors[i].start>s) i--
  return i
}
export function stage(level, practice=-1) {
  const start=sectors[practice]?.start ?? 0
  const end=practice<0 ? KM : sectors[practice+1]?.start ?? KM
  const target=levelInfo[level].seconds
  return {level, practice, start, end, key:level+'-'+(practice+1),
    name:practice<0?'全程拉力':sectors[practice].name,
    target:practice<0?target:Math.round(target*(end-start)/KM+3),
    obstacles:hazards[level].filter(o => o.s>start && o.s<end)}
}

// Keep every start lane and finish gantry clear, including in practice mode.
const rng = randomSeries(842)
const all = []
for (let i=0;i<sectors.length;i++) {
  const first=sectors[i].start+126
  const last=(sectors[i+1]?.start??KM)-76
  const count=i===6?4:5
  for(let j=0;j<count;j++) {
    const s=Math.round(mix(first,last,(j+0.28+rng()*0.45)/count))
    const side=(rng()>0.5?1:-1)
    const kind=onBridge(s)?2:(i+2*j)%3
    const minLevel = j===1 || (j===3 && i<5) ? 0 : j===2 || j===3 || (j===0 && i===6) ? 1 : 2
    const half=[1.28,1.83,1.15][kind]
    all.push({s,x:side*(1.01+rng()*1.45),kind,half,minLevel})
  }
}
const hazards = levelInfo.map((_,level)=>all.filter(o=>o.minLevel<=level))
export const nextTurn = (s,end) => turns.find(t => t.end>s+5 && t.start<end)
export const timeText = seconds => {
  const ms=Math.floor(seconds*1000+1e-6)
  return String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')
}
