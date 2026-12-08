'use strict';
const LEVELS=Object.freeze([
  {name:'Helppo',base:80,distance:2940},
  {name:'Keskitaso',base:100,distance:3560},
  {name:'Vaikea',base:120,distance:4200}
].map(v=>Object.freeze({...v,turbo:v.base+65,jump:v.base+90,slow:v.base*.4,accel:v.base*.4})));
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
function fmt(t){
  const cs=Math.round(t*100),sec=Math.floor(cs/100);
  return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')+','+String(cs%100).padStart(2,'0')
}
const metres=m=>String(m).replace(/(\d)(?=\d{3}$)/,'$1\u202f')+' m';
// The same frozen road is shared. Each car tracks its own pickups and crossings.
const TURBO_SECONDS=2,LANE_HALF=51,RACE_PPM=7.5;
const AXLE=32/RACE_PPM,SWITCH_TIME=.18,FLIGHT=36;
// Piccolo can release a note while a weak or wavering tone is still playing.
// Use its original timestamps, not the end of the detector's release tail.
const NOTE_GAP_MS=180;
const paceAt=(x,level)=>level.base+6*clamp(x/level.distance,0,1)**2;
function raceCourse(level=LEVELS[0],random=Math.random){
  const road=[],span=level.distance/3,pace=level.base/3.6;
  let lane=-1;
  for(let section=0;section<3;section++){
    const final=section===2;
    const [a,b]=random()<.5?['lucky','ramp']:['ramp','lucky'];
    // Spread the driving decisions across the whole section. Keep each jump,
    // slick and turbo sequence together, with room to react after landing.
    const groups=['opening',a,'middle',b,final?'final':'exit'];
    const lengths={lucky:80,ramp:final?70:118,final:48};
    const counts=final?[2,2,2,2,0]:random()<.5?[2,1,2,2,1]:[2,2,1,2,1];
    const start=span*section+pace*(section===0?2.36:1.42);
    const end=span*(section+1)-(final?Math.max(60,pace*2.1):pace*1.42);
    const space=(end-start-groups.reduce((sum,g)=>sum+(lengths[g]||0),0))/12;
    let pos=start,k=0;
    function put(at,type,side,role){road.push(Object.freeze({at:Math.round(at),type,side,role,section}))}
    function next(){
      const jitter=k>0&&k<12?(random()-.5)*space*.14:0;
      const at=pos+jitter;
      pos+=space;k++;return at
    }
    for(const [i,group] of groups.entries()){
      const at=next();
      if(group==='lucky'){
        // Both approaches work, with or without the slide.
        if(random()<.5)lane=-lane;
        put(at,'oil',-lane,'lucky');
        put(at+32,'turbo',lane,'chase');
        put(at+80,'bump',lane,'chase');
      }else if(group==='ramp'){
        lane=-lane;
        const ramp=at+(final?0:48);
        if(!final)put(at,'turbo',lane,'rampBoost');
        else lane=-lane;
        put(ramp,'bump',lane,'ramp');
        put(ramp+20,'oil',lane,'trap');
        put(ramp+70,'bump',-lane,'trap');
      }else if(group==='final'){
        lane=-lane;
        put(at,'turbo',lane,'final');
        put(at+48,'bump',lane,'final');
      }else{
        if(i===0||random()<.68)lane=-lane;
        put(at,'bump',-lane,group);
      }
      pos+=lengths[group]||0;
      for(let j=0;j<counts[i];j++){
        // Adjacent notes always make a slalom. A single note or the start
        // of a pair sometimes stays on the safe line to give a breathing gap.
        if(j||group==='lucky'||group==='ramp'||random()<.64)lane=-lane;
        put(next(),'note',lane,'melody');
      }
    }
  }
  return Object.freeze(road)
}
class Car {
  constructor(id,settings,course=[],level=LEVELS[0]){
    this.level=level;
    Object.assign(this,{id,settings,x:0,speed:0,t:0,done:false,stopped:false,runout:0,course});
    this.jumps=0;this.oilJumps=0;this.luckySlides=0;
    this.secondsLeft=11;this.nextEstimate=0;this.changedAt=-Infinity;
    this.notes=0;this.noteTotal=course.filter(o=>o.type==='note').length;this.takenNotes=new Set();
    this.cursor=0;this.collected=new Set();this.skids=0;this.bounce=null;this.crossing=null;this.hits=0;
    this.side=-1;this.lateral=-1;this.turn=null;this.tilt=0;
    this.boostUntil=0;this.slowUntil=0;
    this.cancel();
  }
  cancel(){
    this.start=null;this.blocked=false;this.quiet=null;this.micLast=null;
  }
  get dist(){return Math.max(0,this.level.distance-this.x)}
  get nextItem(){return this.course[this.cursor]}
  get itemDistance(){return (this.nextItem?.at??Infinity)-this.x-AXLE}
  get warning(){return !this.done&&this.itemDistance<=(this.nextItem?.role==='ramp'?53:47)}
  get danger(){return this.warning&&this.nextItem.type!=='turbo'&&this.nextItem.type!=='note'&&this.side===this.nextItem.side}
  get turboLeft(){return Math.max(0,this.boostUntil-this.t)}
  get boost(){return this.turboLeft>0&&!this.done}
  get cruise(){return paceAt(this.x,this.level)}
  get flying(){return !!this.bounce?.flight}
  get bounceProgress(){
    if(!this.bounce)return 1;
    return clamp(this.flying?(this.x-this.bounce.x)/FLIGHT:(this.t-this.bounce.start)/this.bounce.duration,0,1)
  }
  get bounceHeight(){
    if(!this.bounce)return 0;
    const u=this.bounceProgress;
    return 4*u*(1-u)*this.bounce.height
  }
  get powered(){return this.boost||this.flying}
  get gain(){return Math.max(0,Math.round(this.speed-this.cruise))}
  // Keep the finish clock and the car on exactly the same acceleration curve.
  nextSpeed(x,v,elapsed,dt){
    const flight=this.flying && x-this.bounce.x<FLIGHT;
    const boost=elapsed<this.turboLeft;
    const slow=!flight&&!boost&&this.t+elapsed<this.slowUntil;
    const target=flight?this.level.jump:boost?this.level.turbo:slow?this.level.slow:paceAt(x,this.level);
    const rate=flight?320:boost?220:slow?110:v>target?105:this.level.accel;
    return v+clamp(target-v,-dt*rate,dt*rate)
  }
  // Estimate the remaining seconds by integrating the current state forward.
  // Never predict a future player action or an obstacle that can still be avoided.
  estimate(){
    let x=this.x,v=this.speed,seconds=0;
    for(let i=0;i<200&&x<this.level.distance;i++){
      const next=this.nextSpeed(x,v,seconds,.08);
      const dx=(next+v)*.08/7.2;
      if(x+dx>=this.level.distance)return seconds+.08*(this.level.distance-x)/dx;
      x+=dx;seconds+=.08;v=next
    }
    return seconds
  }
  updateCount(){
    if(this.done){this.secondsLeft=0;return}
    if(this.dist>(this.level.base+25)*3||this.t<this.nextEstimate)return;
    this.nextEstimate=this.t+.045;
    const estimate=this.estimate();
    if(estimate>10)return;
    const digit=Math.max(1,Math.ceil(estimate));
    // Hold a number briefly on impact. Do not count up or skip numbers on boost.
    if(digit<this.secondsLeft&&this.t-this.changedAt>=.43){
      this.secondsLeft--;this.changedAt=this.t
    }
  }
  get total(){return this.t}
  changeLane(){
    if(this.turn||this.done)return;
    const to=-this.side;
    this.turn={from:this.lateral,to,at:this.t,duration:Math.max(.09,Math.abs(to-this.lateral)*SWITCH_TIME/2)};
    this.side=to;
  }
  steer(now=this.t){
    if(!this.turn)return;
    const {at,duration,from,to}=this.turn;
    const u=clamp((now-at)/duration,0,1);
    this.lateral=from+(to-from)*u*u*(3-2*u);
    this.tilt=this.turn.skid
      ? to*Math.sin(Math.PI*u)*(.16+.51*Math.sin(2*Math.PI*u))
      : (to-from)*.10*Math.sin(Math.PI*u);
    if(u>=1){this.lateral=to;this.tilt=0;this.turn=null}
  }
  cross(item,sideAtAxle){
    const {side,type}=item;
    // Judge the interpolated position of the front axle at the centre of the item.
    const overlap=Math.abs(sideAtAxle-side)*LANE_HALF;
    const hit=overlap<(type==='bump'?67:type==='oil'?55:46);
    this.cursor++;
    if(type==='oil'&&this.flying){
      if(hit)this.oilJumps++;
      this.crossing={at:this.t,type,hit:false,overOil:hit};return
    }
    this.crossing={at:this.t,hit,type,role:item.role};
    if(!hit)return;
    if(type==='note'){
      this.takenNotes.add(item);this.notes=this.takenNotes.size;
      return
    }
    if(type==='turbo'){
      this.collected.add(item);
      this.slowUntil=0;this.boostUntil=this.t+TURBO_SECONDS;
      return
    }
    if(type==='oil'){
      this.skids++;if(item.role==='lucky')this.luckySlides++;
      this.side=-side;
      this.turn={from:this.lateral,to:-side,at:this.t,duration:.56,skid:true};
      return
    }
    if(this.boost){
      this.jumps++;
      this.crossing.jump=true;
      // The jump adds real forward speed even if the boost ends in mid-air.
      this.speed=Math.min(this.level.jump,this.speed+25);
      this.bounce={flight:true,x:this.x,start:this.t,height:1.75};
      return
    }
    this.hits++;
    const fast=this.speed>this.level.base+20;
    this.bounce={start:this.t,duration:fast?.65:.52,height:fast?1:.7};
    this.boostUntil=0;this.slowUntil=this.t+.48;
    this.speed=Math.min(this.level.slow,this.speed);
  }
  raceStep(dt){
    const from=this.lateral,old=this.x,v=this.speed;
    this.steer();
    // Recover automatically after a hit. Turbo has a short ramp in and out.
    this.speed=this.nextSpeed(old,v,0,dt);
    this.x+=dt*(v+this.speed)/7.2;
    const next=this.nextItem;
    if(next&&this.x>=next.at-AXLE){
      const frac=clamp((next.at-AXLE-old)/Math.max(1e-8,this.x-old),0,1);
      this.cross(next,from+(this.lateral-from)*frac);
    }
    if(this.bounce&&this.bounceProgress>=1)this.bounce=null;
    if(this.x>=this.level.distance){
      const remaining=dt*(this.x-this.level.distance)/Math.max(1e-8,this.x-old);
      this.t-=remaining;
      this.x=this.level.distance;this.finish();this.brake(remaining);
    }
  }
  down(){
    if(this.start!==null||this.done||this.blocked)return;
    // Lock this press even if it began during a skid. Release never steers.
    this.start=this.t;
    this.changeLane();
  }
  up(){this.start=null;this.micLast=null}
  sound(on,now,since,last){
    if(this.done)return;
    if(this.blocked){
      if(on||since!=null)this.quiet=null;
      else if(this.quiet==null)this.quiet=now;
      else if(now-this.quiet>=100)this.blocked=false;
      return;
    }
    // Only re-arming needs silence. The very first confirmed frame steers.
    if(this.start!==null && this.micLast!=null){
      const quiet=now-this.micLast;
      const resuming=since!=null && since-this.micLast<NOTE_GAP_MS && quiet<NOTE_GAP_MS+65;
      if(!on && (quiet<NOTE_GAP_MS || resuming))return;
      if(!on || (since!=null && since-this.micLast>=NOTE_GAP_MS))this.up();
    }
    if(!on)return;
    if(this.start===null)this.down();
    this.micLast=last??now;
  }
  advance(dt){
    if(this.done){this.brake(dt);return}
    this.t+=dt;
    this.raceStep(dt);this.updateCount()
  }
  // Freeze race time on the stripe. The car keeps rolling on a separate clock.
  finish(){
    this.done=true;this.cancel();this.boostUntil=0;this.bounce=null;
    this.entrySpeed=this.speed;
    this.brakeTime=1.35+this.entrySpeed*.01;
  }
  brake(dt){
    if(this.stopped)return;
    this.runout=Math.min(this.brakeTime,this.runout+dt);
    const u=this.runout/this.brakeTime;
    // Smooth deceleration with zero acceleration at both ends.
    this.speed=this.entrySpeed*(1-u)*(1-u)*(1+2*u);
    this.x=this.level.distance+this.entrySpeed/3.6*this.brakeTime*(u-u*u*u+.5*u*u*u*u);
    this.steer(this.t+this.runout);
    if(u>=1){this.stopped=true;this.speed=0}
  }
  message(){
    if(this.done)return this.stopped?'Maalissa!':'Jarruttaa…';
    const c=this.crossing,age=c?this.t-c.at:Infinity;
    if(this.flying)return 'Hyppy! +'+(this.level.jump-this.level.turbo)+' km/h';
    if(c?.hit&&age<.62){
      if(c.type==='oil')return this.side===1?'Öljy! Luisto →':'← Luisto öljyllä!';
      if(c.type==='note')return 'Kultanuotit '+this.notes+'/'+this.noteTotal;
      if(c.type==='turbo')return 'Turbo käynnistyi!';
      return 'Töyssy! Vauhti hidastui'
    }
    if(this.boost && this.warning && this.nextItem.type==='bump' && this.side===this.nextItem.side){
      return 'Turbo · '+Math.ceil(this.itemDistance)+' m töyssyyn'
    }
    if(this.warning){
      const o=this.nextItem;
      if(o.type==='note')return 'Kultanuotit '+this.notes+'/'+this.noteTotal;
      if(o.type==='oil'&&o.role==='lucky')return 'Luistolla turbolle';
      if(o.type==='oil'&&o.role==='trap')return 'Varo öljyä!';
      if(o.type==='turbo')return o.role==='final'?'Viimeinen turbo!':'Turbon takana töyssy';
      return 'Töyssy '+Math.ceil(this.itemDistance)+' m'
    }
    if(this.boost)return this.gain?'Turbo +'+this.gain+' km/h':'Turbo kiihtyy!';
    if(this.turn)return this.side===1?'Oikealle →':'← Vasemmalle';
    if(c&&!c.hit&&c.type!=='turbo'&&c.type!=='note'&&age<.55)return 'Hieno väistö!';
    return metres(Math.ceil(this.dist))+' maaliin';
  }
  guidance(){
    if(this.done)return ['Maalissa','go'];
    const c=this.crossing,age=c?this.t-c.at:Infinity;
    if(this.flying)return [c?.overOil?'Öljyn yli!':'HYPPY!','jumpTag'];
    if(c?.hit&&age<.52){
      if(c.type==='oil')return [c.role==='lucky'?'Onnenluisto!':'Öljyä!','oilTag'];
      if(c.type==='note')return ['+1 nuotti','noteTag'];
      if(c.type==='turbo')return ['TURBO!','boostTag'];
    }
    if(this.warning){
      const item=this.nextItem;
      if(item.type==='note'){
        if(this.side===item.side)return ['Kerää nuotti','noteTag'];
        return [item.side<0?'← Nuotti':'Nuotti →','noteTag']
      }
      if(item.type==='turbo'){
        if(this.side===item.side)return ['Kerää turbo','boostTag'];
        return [item.side<0?'← Turbo':'Turbo →','boostTag']
      }
      if(item.type==='oil'&&item.role==='lucky'){
        return this.side===item.side?['Anna luistaa!','oilTag']:['Pidä kaista','go']
      }
      if(this.danger){
        if(item.type==='bump'&&this.boost&&this.itemDistance<=this.turboLeft*this.level.turbo)return ['Hyppyri!','boostTag'];
        return [item.side<0?'Väistä →':'← Väistä','warn']
      }
      return [this.turn?'Vaihtuu…':'Kaista vapaa','go'];
    }
    if(c&&age<.75&&!c.jump&&!c.overOil&&c.type!=='turbo'&&c.type!=='note')return c.hit?['Osuma','warn']:['Ohi!','go'];
    return [this.boost?'TURBO':this.t<2.5?'Matkaan!':this.dist<116?'Loppusuora!':'Suora',this.boost?'boostTag':''];
  }
}
