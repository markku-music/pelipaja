'use strict';

// Each sample belongs to one mix group. The last number is its solo preview level.
const lahjarekiSoundGroups = {
  steps: {label:'Askeleet', samples:[
    ['askel_01','Askel 1',.92], ['askel_02','Askel 2',.92],
    ['askel_03','Askel 3',.92], ['askel_04','Askel 4',.92]
  ]},
  parcels: {label:'Lahjapaketit', samples:[
    ['paketti_puuhun','Ensimmäinen paketti rekeen',.95],
    ['paperi_01','Paperin kahina 1',.96], ['paperi_02','Paperin kahina 2',.96],
    ['paketti_pinoon_01','Paketti pinoon 1',.95], ['paketti_pinoon_02','Paketti pinoon 2',.95]
  ]},
  bells: {label:'Kulkuset', samples:[['aisakello','Kulkuset',.9]]},
  departure: {label:'Reen lähtö', samples:[['pororeen_lahto','Pororeen lähtö',1]]},
  wind: {label:'Tuuli', samples:[['talvituuli_loop','Talvituuli',1]]}
};

// Only the six revised mix controls start fresh; keep existing per-sample trims.
const mixStoragePrefix = 'lahjareki-miksaus-v2-';

function readMixPercent(key, standard) {
  const clamp=value=>Math.min(200,Math.max(0,value));
  try {
    const saved=localStorage.getItem(key);
    if (saved!==null && saved.trim()!=='' && Number.isFinite(Number(saved))) return clamp(Number(saved));
  } catch {}
  return Number.isFinite(standard) ? clamp(standard) : 100;
}

class PeliAani {
  constructor() {
    this.ctx=null;
    this.buffers=new Map();
    this.decoding=new Map();
    this.sampleGains=new Map();
    this.sampleLevels={};
    this.groupGains=new Map();
    this.groupLevels={};
    const defaults=window.LAHJAREKI_AANITASOT || {};
    for (const id of Object.keys(lahjarekiSoundGroups)) {
      if (id!=='wind') this.groupLevels[id]=readMixPercent(mixStoragePrefix+id,defaults.groups?.[id]);
    }
    for (const name of Object.keys(typeof LAHJAREKI_WAV==='undefined'?{}:LAHJAREKI_WAV)) {
      this.sampleLevels[name]=readMixPercent('lahjareki-tehoste-'+name,defaults[name]);
    }
    this.voices=new Set();
    this.wind=null;
    this.windWanted=false;
    this.volume={effects:.85,wind:.72};
    for (const bus of Object.keys(this.volume)) {
      const standard = defaults.masters?.[bus];
      if (Number.isFinite(standard)) this.volume[bus] = Math.min(1,Math.max(0,standard));
      try {
        const saved=localStorage.getItem(mixStoragePrefix+bus);
        if (saved!==null && saved!=='' && Number.isFinite(Number(saved))) this.volume[bus]=Math.min(1,Math.max(0,Number(saved)));
      } catch {}
    }
    this.resetRound();
  }

  resetRound() {
    this.contacts=[0,0,0];
    this.carried=[false,false,false];
    this.lastStep=-1;
    this.paperIndex=0;
    this.departed=false;
  }

  unlock(withMic) {
    // Unlock output in the initiating click, before awaiting microphone permission.
    const Audio=window.AudioContext||window.webkitAudioContext;
    if (!Audio || typeof LAHJAREKI_WAV==='undefined') return;
    if (!this.ctx) {
      try { this.ctx=new Audio(); } catch { return; }
      this.effects=this.ctx.createGain();
      this.weather=this.ctx.createGain();
      this.mix=this.ctx.createGain();
      this.effects.connect(this.mix);this.weather.connect(this.mix);
      this.effects.gain.value=this.volume.effects;this.weather.gain.value=this.volume.wind;
      // These filters affect only speaker output. The Piccolo microphone stays independent.
      let from=this.mix;
      this.filters=[784,880,988].map(hz=>{
        const f=this.ctx.createBiquadFilter();f.type='peaking';
        f.frequency.value=hz;f.Q.value=1.6;
        from.connect(f);from=f;
        return f;
      });
      const limiter=this.ctx.createDynamicsCompressor();
      limiter.threshold.value=-5;limiter.knee.value=3;limiter.ratio.value=8;
      from.connect(limiter);limiter.connect(this.ctx.destination);
      // A script carries the samples so the ZIP also works when opened from local storage.
      const context = this.ctx;
      const routes=new Map();
      for (const [id,group] of Object.entries(lahjarekiSoundGroups)) {
        let bus=this.weather;
        if (id!=='wind') {
          bus=context.createGain();
          bus.gain.value=this.groupLevels[id]/100;
          bus.connect(this.effects);
          this.groupGains.set(id,bus);
        }
        for (const [name] of group.samples) routes.set(name,bus);
      }
      for (const [name,base64] of Object.entries(LAHJAREKI_WAV)) {
        const gain=context.createGain();
        gain.gain.value=this.sampleLevels[name]/100;
        gain.connect(routes.get(name) || this.effects);
        this.sampleGains.set(name,gain);
        const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
        const ready=context.decodeAudioData(bytes.buffer).then(buffer=>{
          if (this.ctx !== context) return;
          this.buffers.set(name,buffer);
          if (name==='talvituuli_loop' && this.windWanted) this.setWind(true);
          return buffer;
        }).catch(()=>null);
        this.decoding.set(name,ready);
      }
    }
    this.micMix(withMic);
    return this.ctx.resume().then(()=>true,()=>false);
  }

  micMix(enabled) {
    if (this.filters) for (const f of this.filters) f.gain.value=enabled?-24:0;
  }

  setLevel(bus,value) {
    this.volume[bus]=Math.min(1,Math.max(0,value));
    const node=bus==='wind'?this.weather:this.effects;
    if (node) node.gain.setTargetAtTime(this.volume[bus],this.ctx.currentTime,.015);
    try { localStorage.setItem(mixStoragePrefix+bus,String(this.volume[bus])); } catch {}
  }

  setSampleLevel(name,percent) {
    if (!Object.prototype.hasOwnProperty.call(this.sampleLevels,name) || !Number.isFinite(percent)) return;
    const level=Math.min(200,Math.max(0,Math.round(percent)));
    this.sampleLevels[name]=level;
    const node=this.sampleGains.get(name);
    if (node) {
      const gain=node.gain, now=this.ctx.currentTime;
      const currentLevel=gain.value;
      gain.cancelScheduledValues(now);
      if (Array.from(this.voices).some(voice=>voice.name===name)) {
        gain.setValueAtTime(currentLevel,now);
        gain.linearRampToValueAtTime(level/100,now+.015);
      } else {
        gain.setValueAtTime(level/100,now);
      }
    }
    try {
      localStorage.setItem('lahjareki-tehoste-'+name,String(level));
      return true;
    } catch { return false; }
  }

  setGroupLevel(id,percent) {
    if (!Object.prototype.hasOwnProperty.call(this.groupLevels,id) || !Number.isFinite(percent)) return false;
    const level=Math.min(200,Math.max(0,Math.round(percent)));
    this.groupLevels[id]=level;
    const node=this.groupGains.get(id);
    if (node) {
      const now=this.ctx.currentTime;
      const gain=node.gain, current=gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(current,now);
      gain.linearRampToValueAtTime(level/100,now+.015);
    }
    try {
      localStorage.setItem(mixStoragePrefix+id,String(level));
      return true;
    } catch { return false; }
  }

  async preparePreview(name) {
    const resumed=this.unlock(false);
    const [running,buffer]=await Promise.all([resumed,this.decoding.get(name)]);
    return Boolean(running && buffer);
  }

  play(name,level,pan=0,{loop=false,delay=0,offset=0,fadeIn=0}={}) {
    const buffer=this.buffers.get(name);
    if (!buffer || document.hidden || !this.ctx || offset>=buffer.duration) return null;
    const source=this.ctx.createBufferSource(), gain=this.ctx.createGain();
    source.buffer=buffer;source.loop=loop;
    const bus=this.sampleGains.get(name);
    source.connect(gain);
    let output=gain;
    if (pan && this.ctx.createStereoPanner) {
      output=this.ctx.createStereoPanner();output.pan.value=pan;gain.connect(output);
    }
    output.connect(bus);
    const start=this.ctx.currentTime+delay;
    gain.gain.setValueAtTime(fadeIn?0:level,start);
    if (fadeIn) gain.gain.linearRampToValueAtTime(level,start+fadeIn);
    const voice={source,gain,name};
    this.voices.add(voice);
    source.onended=()=>{
      this.voices.delete(voice);source.disconnect();gain.disconnect();
      if (output!==gain) output.disconnect();
    };
    source.start(start,offset);
    return voice;
  }

  setWind(on) {
    this.windWanted=on;
    if (on && !this.wind) this.wind=this.play('talvituuli_loop',1,0,{loop:true,fadeIn:.65});
    if (!on && this.wind) {
      const t=this.ctx.currentTime,voice=this.wind;this.wind=null;
      voice.gain.gain.cancelScheduledValues(t);
      voice.gain.gain.setTargetAtTime(0,t,.11);
      voice.source.stop(t+.6);
    }
  }

  silence() {
    this.windWanted=false;this.wind=null;
    for (const {source} of this.voices) source.stop();
  }

  close() {
    const context = this.ctx;
    if (!context) return;
    this.ctx = null;
    this.effects = this.weather = this.mix = this.filters = null;
    this.buffers.clear();
    this.decoding.clear();
    this.sampleGains.clear();
    this.groupGains.clear();
    this.voices.clear();
    if (context.state !== 'closed') context.close().catch(()=>{});
  }

  footstep(id,walk,moving,carrying,pan,crowd) {
    const contact=Math.floor((walk+id*.43)/4.5);
    const previous=this.contacts[id];this.contacts[id]=contact;
    if (!moving || contact===previous) return;
    this.lastStep=(this.lastStep+1+Math.floor(Math.random()*3))%4;
    const level=carrying ? .92 : .76;
    this.play('askel_0'+(this.lastStep+1),level/Math.sqrt(crowd),pan);
  }

  pickup(elf,carrying,pan) {
    if (carrying && !this.carried[elf.id]) {
      this.play('paperi_0'+(1+this.paperIndex),.96,pan);
      this.paperIndex=1-this.paperIndex;
    }
    this.carried[elf.id]=carrying;
  }

  landed(slot,simultaneous) {
    const name=slot===0?'paketti_puuhun':'paketti_pinoon_0'+(1+(slot-1)%2);
    this.play(name,.95/Math.sqrt(simultaneous),.28);
  }

  departure(elapsed,delay) {
    if (this.departed || elapsed<delay) return;
    this.departed=true;
    this.play('pororeen_lahto',1,.21,{offset:Math.max(0,elapsed-delay)});
  }
}
