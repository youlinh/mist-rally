// Continuous engine, tyre and rain effects. No music or remote audio files.
import {rpm} from './ride.js'
export class Sounds {
  start() {
    if(this.ctx) {
      if(this.ctx.state==='suspended') this.ctx.resume().catch(()=>{})
      return
    }
    if(!globalThis.AudioContext)return
    const ctx=this.ctx=new AudioContext()
    const master=this.master=ctx.createGain()
    master.gain.value=0
    master.connect(ctx.destination)
    const buffer=this.noise=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate)
    const samples=buffer.getChannelData(0)
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1
    const band=(frequency,Q,gain)=>{
      const node=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), vol=ctx.createGain()
      filter.type='bandpass';filter.frequency.value=frequency;filter.Q.value=Q
      node.buffer=buffer; node.loop=true
      vol.gain.value=gain
      node.connect(filter).connect(vol).connect(master)
      node.start(0,Math.random())
      return vol
    }
    band(4700,.62,.035)
    this.tyres=band(1230,.45,.05)
    this.wind=band(158,.6,.04)
    this.engine=ctx.createGain()
    this.engine.gain.value=.1
    this.filter=ctx.createBiquadFilter()
    this.filter.type='lowpass'
    this.filter.frequency.value=550
    this.engine.connect(this.filter).connect(master)
    this.pistons=[1,1.997,3.015,.5].map((ratio,i)=>{
      const o=ctx.createOscillator(),vol=ctx.createGain()
      o.type=i===0?'sawtooth':i===3?'sine':'triangle'
      vol.gain.value=[.76,.44,.38,.75][i]
      o.connect(vol).connect(this.engine);o.start()
      return {o,ratio}
    })
  }
  set(playing) {
    if(!this.ctx)return
    this.master.gain.setTargetAtTime(playing?.59:0,this.ctx.currentTime,.034)
  }
  tick(r,input,hit) {
    if(!this.ctx)return
    const ctx=this.ctx,t=ctx.currentTime
    const rev=r.begun?rpm(r):.09
    const pitch=29+rev*70+Math.sin(t*26)*1.3+(input.gas?8:0)
    for(const {o,ratio} of this.pistons)o.frequency.setTargetAtTime(pitch*ratio,t,.048)
    this.engine.gain.setTargetAtTime(input.gas?.184:.086,t,.068)
    this.filter.frequency.setTargetAtTime(input.gas?480+rev*620:269,t,.069)
    this.tyres.gain.setTargetAtTime(.014+Math.abs(r.speed)*.002+(input.rear&&r.speed>2?.114:0),t,.09)
    this.wind.gain.setTargetAtTime(.028+Math.abs(r.speed)*.009,t,.09)
    if(hit) {
      const n=ctx.createBufferSource(), v=ctx.createGain(), f=ctx.createBiquadFilter()
      f.frequency.value=550;n.buffer=this.noise
      v.gain.setValueAtTime(1.35,t); v.gain.exponentialRampToValueAtTime(.001,t+.38)
      n.connect(f).connect(v).connect(this.master)
      n.start();n.stop(t+.4)
    }
  }
}
