import {file,closest,clamp,dist} from './geo.js';

/** Coordinate-based environmental mix. No audio context is opened until a gesture. */
export class Outdoors {
  constructor(world,enabled){
    this.world=world;this.enabled=enabled;
    this.buffers={};this.tracks={};this.prev=-1;this.bankDist=0;
    this.px=Infinity;this.pz=Infinity;this.zone='title';
  }
  async init(){
    if(!this.enabled||!window.AudioContext)return;
    if(this.ctx){
      if(this.ctx.state==='suspended')await this.ctx.resume().catch(()=>{});
      this.fade();return;
    }
    const a=this.ctx=new AudioContext();
    this.mix=a.createGain();this.mix.gain.value=.0001;this.mix.connect(a.destination);
    await a.resume().catch(()=>{});
    this.fade();
    await Promise.allSettled(['steps','bell','bike','lake','grove'].map(async key=>{
      const r=await fetch(await file('sound/'+key+'.mp3'));
      const buf=this.buffers[key]=await a.decodeAudioData(await r.arrayBuffer());
      if(key!=='steps'&&key!=='bell'){
        const source=a.createBufferSource();source.buffer=buf;source.loop=true;
        const gain=a.createGain();gain.gain.value=0;
        source.connect(gain);gain.connect(this.mix);source.start();
        this.tracks[key]={source,gain:gain.gain};
      }
    }));
    this.fade()
  }
  fade(){
    if(!this.mix)return;
    const t=this.ctx.currentTime;
    this.mix.gain.setTargetAtTime(!this.enabled||document.hidden?0:this.zone==='game'?.87:this.zone==='title'?.47:.22,t,.11);
    this.tracks.grove?.gain.setTargetAtTime(.61,t,.55);
    if(this.zone!=='game'){
      this.tracks.bike?.gain.setTargetAtTime(0,t,.094);
      this.tracks.lake?.gain.setTargetAtTime(.25,t,.51);
    }
  }
  mode(zone){this.zone=zone;this.fade()}
  toggle(){
    this.enabled=!this.enabled;if(this.enabled)this.init();
    this.fade();return this.enabled
  }
  play(name,gain,rate,start=0,len=undefined){
    const a=this.ctx,buf=this.buffers[name];
    if(!buf||!a||!this.enabled)return;
    const s=a.createBufferSource();s.buffer=buf;s.playbackRate.value=rate;
    const amp=a.createGain();amp.gain.value=gain;
    s.connect(amp);amp.connect(this.mix);s.start(0,start,len);
    s.onended=()=>{s.disconnect();amp.disconnect()}
  }
  step(fast){
    let index=Math.floor(Math.random()*6);
    if(index===this.prev)index=(index+1)%6;
    this.prev=index;
    this.play('steps',fast?.258:.167,(.892+Math.random()*.18)*(fast?1.118:1),index*.48,.48)
  }
  ring(){this.play('bell',.248,1)}
  update(s){
    if(!this.ctx||this.zone!=='game'||!this.enabled)return;
    if(dist(this.px,this.pz,s.x,s.z)>3){
      this.bankDist=closest(this.world.water[0][0],s.x,s.z,true).dist;
      this.px=s.x;this.pz=s.z;
    }
    let water=clamp(1-this.bankDist/89)**2;
    if(this.world.deck(s.x,s.z)||s.mode==='kayak')water=1;
    const t=this.ctx.currentTime;
    this.tracks.lake?.gain.setTargetAtTime(water*(s.mode==='kayak'?.85:.673),t,.63);
    if(this.tracks.bike){
      const wheeled=s.mode==='bike'||s.mode==='recumbent';
      const maxSpeed=s.mode==='recumbent'?26.82:9;
      this.tracks.bike.gain.setTargetAtTime(wheeled?.094*clamp(s.speed/4):0,t,.15);
      this.tracks.bike.source.playbackRate.setTargetAtTime(.66+(s.mode==='recumbent'?.78:.51)*clamp(s.speed/maxSpeed),t,.21)
    }
  }
}
