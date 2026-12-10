'use strict';
const $=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s));
const names=['H','A','G'];
let level=LEVELS[0];
const raceTitle=()=>level.name+' · '+metres(level.distance);
const defaults={hold:.4,volume:75,motor:55,effects:75,ambient:45,finish:75,muted:false};
let settings={...defaults},chosen=[true,true,true],phase='home',method='manual',lanes=[],mic=null,ticket=0,clock=0,count=0,previous=0;
const modal=$('#modal'),panel=$('#panel'),tracks=$('#tracks');
try{
  const v=JSON.parse(localStorage.getItem('pikkuralli1'));
  if(v?.hold>=.25&&v.hold<=.8)settings.hold=+v.hold;
  for(const k of ['volume','motor','effects','ambient','finish'])if(Number.isFinite(v?.[k]))settings[k]=clamp(v[k],0,100);
  settings.muted=!!v?.muted
}catch{}
function saveSettings(){
  try{localStorage.setItem('pikkuralli1',JSON.stringify(settings))}catch{}
  updateSound()
}
function updateSound(){
  const button=$('#sound'),audible=!settings.muted&&settings.volume>0;
  button.setAttribute('aria-pressed',String(audible));button.title=audible?'Mykistä peliäänet':'Laita peliäänet päälle';
  button.innerHTML=icon(audible?'speaker':'silent');RallySound.apply(settings)
}
const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
function dialog(html){panel.innerHTML=html;if(!modal.open)modal.showModal()}
function closePanel(){if(modal.open)modal.close()}
function configure(){
  dialog($('#config').innerHTML);
  const a=$('#threshold'),b=$('#volume'),c=$('#motor'),d=$('#ambient'),e=$('#finishVolume'),f=$('#effects');
  const show=()=>{
    $('#out').value=(a.value/1000).toFixed(2).replace('.',',')+' s';
    $('#volOut').value=b.value+' %';$('#motorOut').value=c.value+' %';
    $('#effectsOut').value=f.value+' %';
    $('#ambientOut').value=d.value+' %';$('#finishOut').value=e.value+' %'
  };
  function load(v){a.value=v.hold*1000;b.value=v.volume;c.value=v.motor;d.value=v.ambient;e.value=v.finish;f.value=v.effects;show()}
  load(settings);a.oninput=b.oninput=c.oninput=d.oninput=e.oninput=f.oninput=show;
  let changed=false;b.addEventListener('input',()=>changed=true);
  $('#defaults').onclick=()=>{load(defaults);changed=true};
  $('#ok').onclick=()=>{
    settings={hold:a.value/1000,volume:+b.value,motor:+c.value,ambient:+d.value,finish:+e.value,effects:+f.value,muted:changed?false:settings.muted};
    saveSettings();closePanel();build()
  }
}
const boostMeter='<div class="boostMeter"><small>Turbot</small><div><svg viewBox="0 0 24 30" aria-hidden="true"><path d="M13 1h9l-7 11h7L5 29l4-13H2Z"/></svg><span class="stock">0/6</span></div></div>';
const models=['Sportti','Formula','Maasturi'];
const choosing=()=>phase==='garage'||phase==='quiet';
let garageResume=false,readyFor=0;
// A separate input clock keeps time spent browsing out of the race.
// Duration is used only for choosing a car, never for driving.
class GarageInput {
  constructor(id){
    this.t=0;this.settings=settings;this.model=id;this.locked=false;
    this.cancel();
  }
  cancel(){this.start=null;this.action='';this.blocked=false;this.micLast=null;this.quiet=null}
  down(){
    if(this.locked||this.blocked||this.start!==null)return;
    this.start=this.t;this.action='pending';
  }
  sound(on,now,since,last){
    if(this.blocked){
      if(on)this.quiet=null;
      else if(this.quiet==null)this.quiet=now;
      else if(now-this.quiet>=100)this.blocked=false;
      return;
    }
    if(!on){
      if(this.start!==null)this.up(Math.max(0,this.micLast-this.micStart)/1000);
      return;
    }
    if(this.start===null){
      this.down();if(this.start===null)return;
      this.micStart=since??now;
    }
    this.micLast=last??now;
    this.held((this.micLast-this.micStart)/1000);
  }
  held(age){
    if(this.action==='pending'&&age>=this.settings.hold){
      this.action='selected';this.locked=true
    }
  }
  up(age=this.t-this.start){
    if(this.start===null)return;
    this.held(age);
    if(this.action==='pending'&&!this.locked)this.model=(this.model+1)%models.length;
    this.cancel()
  }
}
function createGarage(l){
  const g=document.createElement('section');
  g.className='garage';
  g.innerHTML='<div class="garageTitle"><span class="key">'+names[l.id]+'</span><h2></h2></div>'+
    '<div class="showroom"><canvas aria-hidden="true"></canvas></div>'+
    '<div class="lineup"></div><button class="lock"></button>';
  l.el.append(g);
  l.picker=new GarageInput(l.id);
  const a=l.picker;
  l.car.model=a.model;
  l.garage=g;l.title=g.querySelector('h2');l.preview=g.querySelector('canvas');l.lock=g.querySelector('.lock');
  l.choices=models.map((name,i)=>{
    const b=document.createElement('button');b.title=name;b.setAttribute('aria-label',names[l.id]+' – '+name);
    const canvas=document.createElement('canvas');TrackArt.portrait(canvas,l.id,i);b.append(canvas);
    b.onclick=()=>{
      if(phase!=='garage')return;
      a.model=i;a.locked=false;readyFor=0;updateChoice(l)
    };
    g.querySelector('.lineup').append(b);return b
  });
  l.lock.onclick=()=>{
    if(phase!=='garage')return;
    a.locked=!a.locked;readyFor=0;
    if(a.start!==null)a.action='selected';
    updateChoice(l)
  };
  updateChoice(l)
}
function updateChoice(l){
  const p=l.picker;
  if(l.shown!==p.model){
    l.shown=p.model;l.car.model=p.model;
    set(l.title,models[p.model]);TrackArt.portrait(l.preview,l.id,p.model);
    l.choices.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===p.model)));
  }
  const elapsed=p.micLast!==null?(p.micLast-p.micStart)/1000:p.t-p.start;
  const filling=p.start!==null&&!p.locked;
  const fill=filling?clamp(elapsed/settings.hold,0,1)*100:0;
  if(l.holdFill!==fill){l.garage.style.setProperty('--hold',fill+'%');l.holdFill=fill}
  l.garage.classList.toggle('listening',filling);
  l.garage.classList.toggle('locked',p.locked);
  set(l.lock,phase==='quiet'?'Odota…':p.locked?'✓ Valmis':'Valitse');
  l.lock.disabled=phase==='quiet';
  l.lock.setAttribute('aria-pressed',String(p.locked));
}
function garageLayout(){
  layout(false);
  tracks.classList.add('selecting');
  $('#event').textContent='Valitse auto';
  $('#pauseBtn').hidden=true;
  $('#grid').hidden=false;$('#grid').disabled=phase==='quiet';
  $('#control').innerHTML=phase==='quiet'?icon('mic')+'Ollaan hetki hiljaa. Kuunnellaan huonetta.':
    method==='mic'?icon('mic')+'Soita oma sävel. Lyhyt ääni vaihtaa autoa, pitkä vahvistaa valinnan.':
    icon('keys')+lanes.map(l=>names[l.id]).join(' · ')+' tai kosketus. Lyhyt painallus vaihtaa autoa, pitkä vahvistaa valinnan.';
  drawGarage(0)
}
function drawGarage(dt){
  for(const l of lanes){
    const p=l.picker;
    p.t+=dt;
    if(phase==='garage'&&p.start!==null&&p.micLast===null)p.held(p.t-p.start);
    updateChoice(l)
  }
  const selected=lanes.filter(l=>l.picker.locked).length;
  set($('#timer'),phase==='quiet'?'Hetkinen…':selected+' / '+lanes.length);
  readyFor=selected===lanes.length?readyFor+dt:0;
  if(phase==='garage'&&readyFor>=.65)startCountdown()
}
function startCountdown(){
  for(const l of lanes){
    l.keys.clear();
    if(l.picker){l.car.model=l.picker.model;l.picker.cancel()}
  }
  garageResume=false;phase='count';count=3;previous=performance.now();layout(false);measure();RallySound.start(lanes.map(l=>l.car),method==='mic')
}

let launch,stoppedFor=0;
function build(){
  tracks.replaceChildren();lanes=[];readyFor=0;garageResume=false;
  tracks.classList.add('laneRace');
  all('#numbers button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.n===chosen.filter(Boolean).length)));
  all('#players button').forEach(b=>b.setAttribute('aria-pressed',String(chosen[+b.dataset.car])));
  all('[data-level]').forEach(b=>b.setAttribute('aria-pressed',String(LEVELS[+b.dataset.level]===level)));
  $('.distance').textContent=metres(level.distance);
  stoppedFor=0;launch={splitAt:null,front:0,digit:11};
  const course=phase==='opening'?raceCourse(level):[];
  chosen.forEach((on,id)=>{
    if(!on)return;
    const el=document.createElement('article');
    el.dataset.car=id;el.setAttribute('aria-label',names[id]+' • '+['punainen','sininen','keltainen'][id]+' auto');
    el.innerHTML='<div class="scene"><canvas></canvas><span class="rank" hidden></span><div class="lastTen" hidden><small>Maaliin</small><b><span></span><i>s</i></b></div><div class="tag" hidden></div><div class="signal" hidden><i></i><i></i><i></i></div><div class="finish" hidden></div></div>'+
      '<div class="hud"><span class="key">'+names[id]+'</span><div class="speed"><b>0</b><small>km/h</small></div>'+boostMeter+'<div class="rev">'+('<i></i>'.repeat(18))+'</div><div class="msg"></div></div>';
    tracks.append(el);
    const q=s=>el.querySelector(s);
    const lane={id,el,car:new Car(id,settings,course,level),canvas:q('canvas'),rank:q('.rank'),countFace:q('.lastTen'),countText:q('.lastTen b span'),road:0,tag:q('.tag'),lights:q('.signal'),finish:q('.finish'),msg:q('.msg'),meter:q('.boostMeter'),stock:q('.stock'),speed:q('.speed b'),bars:Array.from(el.querySelectorAll('.rev i')),keys:new Set()};
    createGarage(lane);
    lanes.push(lane);
    el.onpointerdown=e=>{
      if(!['garage','run'].includes(phase)||method!=='manual'||e.button!==0||e.target.closest('button'))return;
      e.preventDefault();el.setPointerCapture(e.pointerId);press(lane,e.pointerId)
    };
    el.onpointerup=e=>release(lane,e.pointerId);
    el.onpointercancel=el.onlostpointercapture=e=>{if(lane.keys.delete(e.pointerId)&&!lane.keys.size)controlFor(lane).cancel()};
    el.oncontextmenu=e=>e.preventDefault();
  });
  measure()
}
const controlFor=l=>phase==='garage'?l.picker:l.car;
function press(l,key){if(!l.keys.size)controlFor(l).down();l.keys.add(key)}
function release(l,key){if(l.keys.delete(key)&&!l.keys.size)controlFor(l).up()}
function keyLane(e){return lanes.find(l=>names[l.id]===e.key.toUpperCase())}
document.addEventListener('keydown',e=>{
  if(choosing()&&e.key==='Escape'){home();return}
  if(phase==='run'&&e.key==='Escape'){pause();return}
  if(!['garage','run'].includes(phase)||method!=='manual'||e.metaKey||e.ctrlKey||e.altKey)return;
  const l=keyLane(e);if(!l)return;e.preventDefault();if(!e.repeat)press(l,'kbd');
});
document.addEventListener('keyup',e=>{const l=keyLane(e);if(l)release(l,'kbd')});
function set(el,v){if(el.textContent!==v)el.textContent=v}
function measure(){
  // Give all lanes the same scale, including when a flex column is a pixel wider.
  if(!lanes.length)return;
  const w=Math.min(...lanes.map(l=>l.canvas.clientWidth)),h=Math.min(...lanes.map(l=>l.canvas.clientHeight));
  const scale=Math.max(w/728,Math.min(w/420,h/520));
  for(const l of lanes){
    l.canvas._size={w:l.canvas.clientWidth,h,scale,dpr:Math.min(2,window.devicePixelRatio||1,Math.sqrt(1500000/Math.max(1,w*h)))};
  }
  draw(true)
}
function compareCars(a,b){
  if(a.done!==b.done)return a.done?1:-1;
  if(a.done)return Math.round(b.total*100)-Math.round(a.total*100);
  return a.x-b.x;
}
// Distances in this camera model are metres. A six-metre sprite and an
// offset of at most 4.5 m either way give a maximum spread of 1.5 cars.
function cameras(){
  const n=lanes.length;
  const front=Math.max(...lanes.map(l=>l.car.x));
  const {h,scale}=lanes[0].canvas._size;
  if(!h||!scale)return;
  const base=.655,ppm=RACE_PPM;
  const finished=lanes.filter(l=>l.car.done).length;
  const allEqual=lanes.every(l=>compareCars(l.car,lanes[0].car)===0);
  // Release the common camera only after the stripe and both arrows have
  // cleared the lower edge. The camera keeps its phase when a player waits.
  if(n>1&&launch.splitAt===null&&base*h+(front*ppm-192)*scale>h)launch.splitAt=clock;
  const blend=launch.splitAt===null?0:clamp((clock-launch.splitAt)/.48,0,1);
  const own=blend*blend*(3-2*blend);
  for(const l of lanes){
    const a=l.car;
    let place=1,tied=false,lead=0;
    for(const o of lanes){
      if(o===l)continue;
      const diff=compareCars(a,o.car);
      if(diff<0)place++;else if(diff===0)tied=true;
      lead+=a.done||o.car.done?Math.sign(diff):Math.tanh(diff/24);
    }
    // 2 * 4.5 * 18 / (24 * 7.5) < 1. Even at a dead heat the rising
    // car cannot cancel its own extra road speed by moving up the screen.
    const target=n>1?lead*4.5/(n-1):0;
    // Near the finish a virtual gap replaces the physical one. Ease only
    // this transition, so ordinary overtakes and ties follow the exact order.
    if(finished!==l.finished&&finished>0){
      l.finishFrom=l.lift??target;l.finishAt=clock
    }
    l.finished=finished;
    const u=l.finishAt===undefined?1:clamp((clock-l.finishAt)/.32,0,1);
    const lift=u===1?target:l.finishFrom+(target-l.finishFrom)*u*u*(3-2*u);
    l.lift=lift;
    const local=a.x-lift*TrackArt.ppm/ppm;
    if(n===1)l.road=a.x;
    else if(launch.splitAt===null)l.road=front;
    else l.road+=(front-launch.front)*(1-own)+(local-(l.prevLocal??local))*own;
    l.prevLocal=local;
    l.height=base-lift*TrackArt.ppm*scale/h;
    l.base=base;
    l.showGrid=n===1||launch.splitAt===null;
    const show=n>1&&!allEqual&&(phase==='run'||phase==='results'||phase==='paused'||(phase==='count'&&clock>0));
    if(l.rank.hidden===show)l.rank.hidden=!show;
    if(show){
      set(l.rank,String(place));
      l.rank.classList.toggle('first',place===1&&!tied);
      if(l.place!==place)l.rank.setAttribute('aria-label','Sija '+place);
    }
    l.place=place
  }
  launch.front=front
}
function raceTime(){
  return lanes.length&&lanes.every(l=>l.car.done)?Math.max(...lanes.map(l=>l.car.total)):clock
}
function finishClock(l,run){
  const a=l.car,digit=a.secondsLeft,face=l.countFace;
  const visible=run&&!a.done&&digit>0&&digit<=10;
  if(face.hidden===visible)face.hidden=!visible;
  if(!visible||l.digit===digit)return;
  l.digit=digit;set(l.countText,String(digit));
  face.classList.toggle('closing',digit<=3);
  face.style.setProperty('--left',digit*10+'%');
  face.setAttribute('aria-label','Maaliin arviolta '+digit+(digit===1?' sekunti':' sekuntia'));
  if(face.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    face.animate([{transform:'rotate(-9deg) scale(1.17)'},{transform:'rotate(-3deg) scale(.96)',offset:.65},{transform:'rotate(-5deg) scale(1)'}],{duration:280,easing:'ease-out'})
  }
}
function draw(force=false){
  if(choosing())return;
  const run=phase==='run',counting=phase==='count',playing=run||counting||phase==='paused'||phase==='results';
  const n=lanes.length;
  if(!n)return;
  cameras();
  for(const l of lanes){
    const a=l.car;
    finishClock(l,run);
    if(force||l.wasStopped!==a.stopped||l.lastSide!==a.lateral||l.lastBoost!==a.boost||l.lastBounce!==a.bounceHeight||l.lastX!==a.x||l.lastHeight!==l.height||l.lastRoad!==l.road){
      const xy=TrackArt.paint(l.canvas,a,l.height,l.base,l.road,l.showGrid);
      if(xy)l.rank.style.transform='translate3d('+xy.x+'px,'+xy.y+'px,0) translate(-50%,-50%)';
      l.wasStopped=a.stopped;l.lastSide=a.lateral;l.lastBoost=a.boost;l.lastBounce=a.bounceHeight;l.lastRoad=l.road;l.lastX=a.x;l.lastHeight=l.height
    }
    set(l.speed,String(a.done&&!a.stopped?Math.max(1,Math.round(a.speed)):Math.round(Math.abs(a.speed))));
    if(l.meter){
      if(l.picked!==a.collected.size){
        l.picked=a.collected.size;
        const total=a.course.length?a.course.filter(item=>item.type==='turbo').length:6;
        set(l.stock,l.picked+'/'+total);
        l.meter.setAttribute('aria-label','Kerätyt turbot '+l.picked+' / '+total);
      }
      l.el.classList.toggle('boosting',a.powered);
      l.el.classList.toggle('airborne',a.flying)
    }
    const active=a.start!==null;
    l.el.classList.toggle('slowdown',a.danger&&!a.flying);
    l.el.classList.toggle('active',active);
    const bars=Math.round(clamp(a.boost?a.turboLeft/TURBO_SECONDS:a.speed/a.cruise,0,1)*18);
    if(l.barsOn!==bars){l.bars.forEach((v,i)=>v.classList.toggle('on',i<bars));l.barsOn=bars}
    const green=run&&clock<.55&&!a.done;
    l.lights.hidden=!(counting||green);
    if(!l.lights.hidden)Array.from(l.lights.children).forEach((lamp,i)=>lamp.className=green?'green':i<4-Math.ceil(count)?'red':'');
    l.tag.hidden=!(run||counting)||(a.done&&n===1);
    if(!l.tag.hidden){
      const [msg,style]=a.done?[fmt(a.total),'']:counting?[models[a.model]+' · '+metres(level.distance),'']:a.guidance();
      set(l.tag,msg);if(l.tag.className!=='tag '+style)l.tag.className='tag '+style
    }
    l.finish.hidden=!a.done||n>1;
    if(a.done&&!l.finish.innerHTML)l.finish.innerHTML='Maali!<small>'+fmt(a.total)+'</small>';
    let hint=counting?'Odota vihreää':playing?a.message():'';
    set(l.msg,hint);
  }
  set($('#timer'),fmt(raceTime()));
}
function layout(home){
  tracks.classList.remove('selecting');$('#grid').hidden=true;
  for(const s of ['#roster','#levels','#options','#hints','#actions'])$(s).hidden=!home;
  for(const s of ['#raceInfo','#pauseBtn','#driving'])$(s).hidden=home;
  $('#event').textContent=raceTitle();
  tracks.classList.toggle('multi',lanes.length>1);
  $('#app').classList.toggle('live',!home&&method==='manual');
  $('#pauseBtn').disabled=phase==='opening';
  {
    const buttons=lanes.map(l=>names[l.id]).join(' · ');
    const micText=phase==='count'?'Odota vihreää. Auto lähtee itsestään.':'Soita kerran, niin kaista vaihtuu heti. Salamamerkistä saat turbon.';
    $('#control').innerHTML=method==='mic'?icon('mic')+micText:icon('keys')+buttons+' tai kosketus. Napauta vaihtaaksesi kaistaa. Salamamerkki käynnistää turbon.';
  }
}
function dispose(){
  const m=mic;mic=null;
  if(!m)return;
  m.stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});
  m.source?.disconnect();m.analyser?.disconnect();
}
function home(){
  ticket++;RallySound.stop();dispose();closePanel();phase='home';clock=0;layout(true);build();
}
function failure(err,resume){
  dispose();phase=resume?'paused':'home';
  if(!resume){layout(true);build()}
  const msg=err.name==='NotAllowedError'?'Salli mikrofonin käyttö selaimen sivustoasetuksissa ja yritä uudelleen.':err.name==='NotFoundError'?'Tarkista mikrofonin liitäntä ja selaimen äänitulo.':'Avaa peli selaimessa HTTPS-osoitteesta tai paikallisella palvelimella. Tarkista myös selaimen mikrofonilupa.';
  dialog('<h2>Mikrofoni ei käynnistynyt</h2><p>'+msg+'</p><div class="row"><button id="leave">Valikkoon</button><button id="retry" class="gold">Yritä uudelleen</button></div>');
  $('#leave').onclick=home;$('#retry').onclick=()=>begin('mic',resume)
}
async function openMic(token,ctx){
  if(!navigator.mediaDevices?.getUserMedia)throw Error('mic');
  if(!ctx)throw Error('audio');
  const m=mic={ctx,last:-Infinity};
  const wake=ctx.resume();
  const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
  if(token!==ticket){stream.getTracks().forEach(t=>t.stop());return}
  m.stream=stream;await wake;if(token!==ticket)return;
  m.engine=new Piccolo(ctx.sampleRate);m.engine.beginNoiseMeasurement();
  m.analyser=ctx.createAnalyser();m.analyser.fftSize=2**Math.ceil(Math.log2(m.engine.size));m.samples=new Float32Array(m.analyser.fftSize);
  m.source=ctx.createMediaStreamSource(stream);m.source.connect(m.analyser);
  stream.getAudioTracks()[0].onended=()=>{if(m===mic)pause('Mikrofoniyhteys katkesi.')};
}
function listen(){
  const m=mic,now=m.ctx.currentTime*1000;
  if(now-m.last<16)return;
  m.last=now;m.analyser.getFloatTimeDomainData(m.samples);
  const notes=m.engine.process(m.samples,now);
  if(phase==='run'||phase==='garage')for(const l of lanes){
    const i=2-l.id; // Piccolo G,A,H -> lanes H,A,G
    const input=controlFor(l);
    if(!input.done)input.sound(notes[i].level>0,now,m.engine.since[i],m.engine.lastValid[i])
  }
}
async function begin(kind,resume=false){
  const token=++ticket;
  RallySound.stop();
  let context=null;
  try{context=RallySound.init(settings)}catch{}
  dispose();closePanel();method=kind;phase='opening';
  if(!resume){clock=0;build()}
  layout(false);
  if(kind==='mic'){
    dialog('<h2>Avataan mikrofonia…</h2><p>Salli mikrofonin käyttö ja odota rauhassa, kunnes peli pyytää soittamaan.</p><div class="row"><button id="cancel">Peruuta</button></div>');
    $('#cancel').onclick=home;
    try{await openMic(token,context)}catch(e){if(token===ticket)failure(e,resume);return}
    if(token!==ticket)return;
    closePanel()
  }
  if(!resume||garageResume){
    previous=performance.now();phase=mic?'quiet':'garage';count=1.6;readyFor=0;garageLayout()
  }else startCountdown()
}
function pause(message){
  if(!['run','count','quiet','garage'].includes(phase))return;
  garageResume=choosing();
  ticket++;RallySound.stop();dispose();phase='paused';
  for(const l of lanes){l.keys.clear();l.car.cancel();l.picker?.cancel()}
  dialog('<h2>Tauko</h2><p>'+(typeof message==='string'?message+' ':'')+raceTitle()+' • '+fmt(raceTime())+'</p><div class="row"><button id="quit">Valikkoon</button><button id="resume" class="gold">'+icon('play')+'Jatka</button></div>');
  $('#resume').onclick=()=>begin(method,true);$('#quit').onclick=home
}
function results(){
  phase='results';dispose();RallySound.endRace();draw();
  const cars=lanes.map(l=>l.car).sort((a,b)=>a.total-b.total);
  let html='<h2>'+(cars.length===1?'Maalissa!':'Tulokset')+'</h2><h3>'+raceTitle()+'</h3>';
  cars.forEach((a,i)=>{
    const place=1+cars.findIndex(b=>fmt(b.total)===fmt(a.total));
    const bumps=a.course.filter(x=>x.type==='bump').length,bonuses=a.course.filter(x=>x.type==='turbo').length;
    html+='<div class="result" data-car="'+a.id+'">'+(cars.length>1?place+'.':'')+'<span class="key">'+names[a.id]+'</span>'+'<small>Töyssyt ilman hidastusta '+(bumps-a.hits)+'/'+bumps+'<br>Hypyt '+a.jumps+' · Luistot '+a.skids+'<br><span class="earned">Turbot '+a.collected.size+'/'+bonuses+'</span> · <span class="noteScore">Nuotit '+a.notes+'/'+a.noteTotal+'</span></small>'+'<b>'+fmt(a.total)+'</b></div>'
  });
  dialog(html+'<div class="row"><button id="quit">Valikkoon</button><button class="gold" id="again">'+icon('reset')+'Uusi ajo</button></div>');
  $('#quit').onclick=home;$('#again').onclick=()=>begin(method)
}
function frame(now){
  const dt=clamp((now-previous)/1000,0,.15);previous=now;
  if(phase==='count'||phase==='run'||choosing()){
    if(method==='mic'){
      if(!mic||mic.ctx.state!=='running'){pause('Mikrofoni pysähtyi.');requestAnimationFrame(frame);return}
      listen()
    }
    if(choosing()){
      if(phase==='quiet'){
        count-=dt;
        if(count<=0){
          const held=mic.engine.finishNoiseMeasurement();
          for(const l of lanes){l.picker.blocked=held[2-l.id];l.picker.quiet=null}
          phase='garage';garageLayout()
        }
      }
      drawGarage(dt);
      requestAnimationFrame(frame);return
    }
    if(phase==='count'){
      count-=dt;
      if(count<=0){
        if(mic){
          // Do not recalibrate over a held selection note. Require release
          // when a note is already playing as the green lights come on.
          const held=mic.engine.noiseSamples!==null?mic.engine.finishNoiseMeasurement():mic.engine.since.map(t=>t!==null);
          for(const l of lanes){l.car.blocked=held[2-l.id];l.car.quiet=null}
        }
        phase='run';layout(false);RallySound.light(0)
      }else RallySound.drive(count)
    }else{
      const hadFinisher=lanes.some(l=>l.car.done);
      clock+=dt;
      const steps=Math.max(1,Math.ceil(dt*100));
      for(const [i,l] of lanes.entries()){
        const car=l.car,previousCrossing=car.crossing;
        for(let j=0;j<steps;j++)car.advance(dt/steps);
        if(car.crossing!==previousCrossing&&car.crossing.hit){
          RallySound.cue(car.crossing.type,(i-(lanes.length-1)/2)*.48)
        }
      }
      const allDone=lanes.every(l=>l.car.done);
      // A single pulse for the field, even when all three reach a digit together.
      const digit=Math.min(...lanes.map(l=>l.car.secondsLeft));
      if(digit<launch.digit){
        launch.digit=digit;
        if(digit>0)RallySound.tick(digit)
      }
      // A single transition covers a solo finish, a tie and staggered arrivals.
      if(!hadFinisher&&lanes.some(l=>l.car.done))RallySound.winner(!allDone);
      RallySound.drive();
      if(allDone&&lanes.every(l=>l.car.stopped)){
        // Let the zero speed and the stopped cars appear before the overlay.
        stoppedFor+=dt;
        if(stoppedFor>=.35)results()
      }
    }
    draw()
  }
  requestAnimationFrame(frame)
}
all('[data-level]').forEach(b=>b.onclick=()=>{
  if(phase!=='home')return;
  level=LEVELS[+b.dataset.level];build()
});
all('#numbers button').forEach(b=>b.onclick=()=>{
  const n=+b.dataset.n;
  if(n===chosen.filter(Boolean).length)return;
  // Retain already selected notes when growing or shrinking the group.
  const order=[0,1,2].sort((a,b)=>Number(chosen[b])-Number(chosen[a]));
  chosen=chosen.map((_,i)=>order.indexOf(i)<n);build()
});
all('#players button').forEach(b=>b.onclick=()=>{
  const i=+b.dataset.car;if(chosen[i]&&chosen.filter(Boolean).length===1)return;
  chosen[i]=!chosen[i];build()
});
$('#sound').onclick=()=>{
  if(!settings.volume){settings.volume=defaults.volume;settings.muted=false}
  else settings.muted=!settings.muted;
  saveSettings();
  if(!settings.muted&&phase!=='home')RallySound.init(settings)
};
updateSound();
$('#grid').onclick=()=>{if(phase==='garage')startCountdown()};
$('#hallBtn').onclick=()=>{ticket++;RallySound.stop();dispose();phase='home';location.href='../index.html'};
$('#options').onclick=configure;$('#home').onclick=home;$('#pauseBtn').onclick=pause;
$('#start').onclick=()=>begin('mic');$('#demo').onclick=()=>begin('manual');
modal.addEventListener('cancel',e=>{e.preventDefault();if(phase==='paused')return;if(phase==='opening'||phase==='results')home();else closePanel()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){RallySound.stop();if(phase==='opening')home();else pause()}});
window.addEventListener('blur',()=>{if(method==='manual'&&(phase==='run'||phase==='garage'))pause()});
window.addEventListener('pagehide',()=>{RallySound.stop();if(phase==='opening')home();else pause()});
new ResizeObserver(measure).observe(tracks);
window.addEventListener('resize',measure);
TrackArt.ready.then(measure).catch(()=>dialog('<h2>Ratakuvat puuttuvat</h2><p>Avaa yhden tiedoston HTML-versio tai pura koko ZIP-paketti samaan kansioon.</p>'));
document.fonts.ready.then(measure);
home();requestAnimationFrame(frame);
