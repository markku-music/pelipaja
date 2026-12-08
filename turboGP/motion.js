'use strict';
const LEVELS=Object.freeze([
  {name:'Helppo',base:80,distance:2700},
  {name:'Keskitaso',base:100,distance:3350},
  {name:'Vaikea',base:120,distance:4000}
].map(v=>Object.freeze({...v,turbo:v.base+50,slow:v.base*.4,accel:v.base*.4})));
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
function fmt(t){
  const cs=Math.round(t*100),sec=Math.floor(cs/100);
  return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')+','+String(cs%100).padStart(2,'0')
}
const metres=m=>String(m).replace(/(\d)(?=\d{3}$)/,'$1\u202f')+' m';
// The same frozen road is shared. Each car tracks its own pickups and crossings.
const TURBO_SECONDS=2,LANE_HALF=51,RACE_PPM=7.5;
const AXLE=32/RACE_PPM,SWITCH_TIME=.34,FLIGHT=36;
const paceAt=(x,level)=>level.base+6*clamp(x/level.distance,0,1)**2;
function raceCourse(level=LEVELS[0],random=Math.random){
  const road=[],span=level.distance/3;
  const shift=()=>Math.floor(random()*15)-7;
  const sign=()=>random()<.5?1:-1;
  let previous='';
  for(let section=0;section<3;section++){
    const start=span*section,finish=start+span;
    const luckySide=sign(),rampSide=-luckySide;
    let early=random()<.5;
    if(previous===luckySide+':'+early)early=!early;
    previous=luckySide+':'+early;
    const openingSide=section===0?-1:sign();
    const first=Math.round(start+span*.206)+shift();
    const second=Math.round(start+span*.583)+shift();
    const lucky=early?first:second,ramp=early?second:first;
    const last=Math.round(finish-(section===2?108:span*.135))+shift();
    function put(at,type,side,role){road.push(Object.freeze({at,type,side,role,section}))}
    // Spread groups over the course, keeping the interactions inside each group.
    put(Math.round(start+span*.08)+shift(),'bump',openingSide,'opening');
    put(lucky,'oil',luckySide,'lucky');
    put(lucky+32,'turbo',-luckySide,'chase');
    put(lucky+80,'bump',-luckySide,'chase');
    put(Math.round(start+span*.435)+shift(),'bump',-openingSide,'middle');
    put(ramp,'bump',rampSide,'ramp');
    put(ramp+20,'oil',rampSide,'trap');
    put(ramp+70,'bump',-rampSide,'trap');
    const role=section===2?'final':'chase';
    put(last,'turbo',luckySide,role);
    put(last+48,'bump',luckySide,role)
  }
  return Object.freeze(road.sort((a,b)=>a.at-b.at))
}
class Car {
  constructor(id,settings,course=[],level=LEVELS[0]){
    this.level=level;
    Object.assign(this,{id,settings,x:0,speed:0,t:0,done:false,stopped:false,runout:0,notice:'',until:0,course});
    this.jumps=0;this.oilJumps=0;this.luckySlides=0;
    this.secondsLeft=11;this.nextEstimate=0;this.changedAt=-Infinity;
    this.cursor=0;this.collected=new Set();this.skids=0;this.bounce=null;this.crossing=null;this.hits=0;
    this.side=-1;this.lateral=-1;this.turn=null;this.tilt=0;
    this.charges=2;this.boostUntil=0;this.slowUntil=0;
    this.cancel();
  }
  cancel(){
    this.start=null;this.action='';this.blocked=false;this.micLast=null;
  }
  get dist(){return Math.max(0,this.level.distance-this.x)}
  get nextItem(){return this.course[this.cursor]}
  get itemDistance(){return (this.nextItem?.at??Infinity)-this.x-AXLE}
  get warning(){return !this.done&&this.itemDistance<=(this.nextItem?.role==='ramp'?53:47)}
  get danger(){return this.warning&&this.nextItem.type!=='turbo'&&this.side===this.nextItem.side}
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
  // Estimate the remaining seconds by integrating the current state forward.
  // Never predict a future player action or an obstacle that can still be avoided.
  estimate(){
    let x=this.x,v=this.speed,seconds=0;
    for(let i=0;i<200&&x<this.level.distance;i++){
      const boost=seconds<this.turboLeft,slow=seconds<this.slowUntil-this.t;
      const goal=slow?this.level.slow:boost?this.level.turbo:paceAt(x,this.level);
      const rate=slow?110:boost?135:v>goal?105:this.level.accel;
      const next=v+clamp(goal-v,-.08*rate,.08*rate);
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
  say(s,d=1.1){this.notice=s;this.until=this.t+d}
  changeLane(){
    if(this.turn?.skid)return;
    const to=-this.side;
    this.turn={from:this.lateral,to,at:this.t,duration:Math.max(.09,Math.abs(to-this.lateral)*SWITCH_TIME/2)};
    this.side=to;
  }
  useTurbo(){
    // Consume on the long-note threshold, never again on release.
    this.action='turbo';
    if(this.boost){this.say('Turbo on jo päällä',.65);return}
    if(!this.charges){this.say('Turbot käytetty',.95);return}
    this.charges--;this.boostUntil=this.t+TURBO_SECONDS;this.until=0;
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
    this.until=0;
    if(type==='turbo'){
      this.collected.add(item);
      this.charges++;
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
    let goal=this.boost?this.level.turbo:this.cruise;
    if(this.t<this.slowUntil)goal=this.level.slow;
    const rate=goal===this.level.slow?110:this.boost?135:v>goal?105:this.level.accel;
    this.speed=v+clamp(goal-v,-dt*rate,dt*rate);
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
    if(this.start!==null || this.done || this.blocked)return;
    this.start=this.t;this.action='pending';
  }
  held(age){
    if(this.action==='pending'&&age>=this.settings.hold)this.useTurbo()
  }
  up(age=this.t-this.start){
    if(this.blocked){this.blocked=false;return}
    if(this.start===null||this.done)return;
    this.held(age);
    if(this.action==='pending')this.changeLane();
    this.action='';this.start=null;
  }
  // Piccolo already bridges very short dropouts. Measure from first to last
  // confirmed sample so that its release tail does not lengthen a short note.
  sound(on,now,since,last){
    if(this.blocked){if(on)this.quiet=null;else if(this.quiet==null)this.quiet=now;else if(now-this.quiet>=100)this.blocked=false;return}
    if(on){
      if(this.start===null){this.down();this.micStart=since??now;this.micLast=last??now}
      this.micLast=last??now;this.held((this.micLast-this.micStart)/1000);
    }else if(this.start!==null){
      this.up((this.micLast-this.micStart)/1000);this.micLast=null;
    }
  }
  advance(dt,manual=true){
    if(this.done){this.brake(dt);return}
    this.t+=dt;
    if(manual&&this.start!==null)this.held(this.t-this.start);
    this.raceStep(dt);this.updateCount()
  }
  // Freeze race time on the stripe. The car keeps rolling on a separate clock.
  finish(){
    this.done=true;this.cancel();this.boostUntil=0;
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
    if(this.flying)return c?.overOil?'Öljyn yli!':'Turbohyppy!';
    if(c?.hit&&age<.62){
      if(c.type==='oil')return this.side===1?'Luisto →':'← Luisto';
      if(c.type==='turbo')return 'Lisäturbo saatu!';
      return 'Töyssy! Vauhti hidastui'
    }
    if(this.t<this.until)return this.notice;
    if(this.warning){
      const o=this.nextItem;
      if(o.type==='oil'&&o.role==='lucky')return 'Luistolla turbolle';
      if(o.type==='oil'&&o.role==='trap')return 'Varo öljyä!';
      if(o.type==='turbo')return o.role==='final'?'Viimeinen turbo!':'Turbon takana töyssy';
      if(this.side===o.side&&this.charges&&!this.boost&&this.itemDistance>15)return 'Pitkä ääni = hyppy';
      return 'Töyssy '+Math.ceil(this.itemDistance)+' m'
    }
    if(this.boost)return 'Turbo · '+this.turboLeft.toFixed(1).replace('.',',')+' s';
    if(this.action==='pending')return 'Ääni soi';
    if(this.turn)return this.side===1?'Oikealle →':'← Vasemmalle';
    if(c&&!c.hit&&c.type!=='turbo'&&age<.55)return 'Hieno väistö!';
    return metres(Math.ceil(this.dist))+' maaliin';
  }
  guidance(){
    if(this.done)return ['Maalissa','go'];
    const c=this.crossing,age=c?this.t-c.at:Infinity;
    if(this.flying)return [c?.overOil?'Öljyn yli!':'HYPPY!','boostTag'];
    if(c?.hit&&age<.52){
      if(c.type==='oil')return [c.role==='lucky'?'Onnenluisto!':'Öljyä!','oilTag'];
      if(c.type==='turbo')return ['+1 TURBO','boostTag'];
    }
    if(this.warning){
      const item=this.nextItem;
      if(item.type==='turbo'){
        if(this.side===item.side)return ['Kerää turbo','boostTag'];
        return [item.side<0?'← Turbo':'Turbo →','boostTag']
      }
      if(item.type==='oil'&&item.role==='lucky'){
        return this.side===item.side?['Anna luistaa!','oilTag']:['Pidä kaista','go']
      }
      if(this.danger){
        if(item.type==='bump'&&this.boost&&this.itemDistance<=this.turboLeft*Math.max(this.speed,this.level.base)/3.6)return ['Hyppyri!','boostTag'];
        return [item.side<0?'Väistä →':'← Väistä','warn']
      }
      return [this.turn?'Vaihtuu…':'Kaista vapaa','go'];
    }
    if(c&&age<.75&&c.type!=='turbo')return c.hit?['Osuma','warn']:['Ohi!','go'];
    return [this.boost?'TURBO':this.t<2.5?'Matkaan!':this.dist<116?'Loppusuora!':'Suora',this.boost?'boostTag':''];
  }
}
