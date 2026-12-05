(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const scene = $('scene'), ctx = scene.getContext('2d');
  const pads = [...document.querySelectorAll('.pad')];
  const padLabels = pads.map(pad => pad.querySelector('span').textContent);
  const colors = ['#ffaca4', '#ffe58c', '#a8d9ff'];
  const names = ['G', 'A', 'H'];
  const homeX = [161, 213, 265], sledX = [626, 683, 737], groundY = [436, 454, 417];
  const pickupDistance = .11, liftDistance = .06;
  let giftStack = new Parcel3D.Stack(Parcel3D.read());
  let editor;
  const sound = new PeliAani();
  let still = new GiftRound(60,12);
  let round = null, mode = 'home', input = 'manual', resumeMode = 'play';
  let ticket = 0, microphone = null, remainingCount = 0, previousTime = null, fxTime = 0;
  let loaded = false, fault = '', sparkles = [], frameId = 0;
  const manualPuffs = [false,false,false];
  const assets = {};
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const departureDelay = .75, departureTravel = reduceMotion ? 1.15 : 3.25;
  let roundEndedAt = 0;
  const settings = () => ({seconds:Number($('duration').value), target:Number($('target').value)});
  const clock = n => Math.floor(n / 60) + ':' + String(n % 60).padStart(2,'0');
  function resetInput() {
    manualPuffs.fill(false);
    pads.forEach((pad,i) => {
      pad.classList.remove('on','waiting','throw-ready');
      pad.querySelector('span').textContent = padLabels[i];
      pad.setAttribute('aria-label',names[i]+', '+padLabels[i].toLowerCase()+' tonttu');
    });
  }
  function show(next) {
    mode = next;
    if (next==='play') sound.setWind(true);
    else if (next==='departure' || next==='done') sound.setWind(false);
    else sound.silence();
    $('home').hidden = !['home','opening'].includes(next);
    $('break').hidden = next !== 'paused';
    $('finish').hidden = next !== 'done';
    $('pads').hidden = !['count','play'].includes(next);
    $('pause').hidden = $('pads').hidden;
    $('countdown').hidden = next !== 'count';
    $('mic').disabled = !loaded || next === 'opening';
    $('manual').disabled = !loaded;
    $('settings').disabled = next === 'opening';
    $('openLayout').disabled = !loaded;
    $('notice').textContent = next === 'opening' ? 'Odotetaan mikrofonilupaa…' : fault;
    updateHud();
  }
  function updateHud() {
    const config = settings();
    const inRound = round && !['home','opening'].includes(mode);
    const seconds = Math.ceil(inRound ? round.remaining : config.seconds);
    const time = clock(seconds), score = inRound ? round.cargo.length : 0;
    const goal = inRound ? round.target : config.target;
    if ($('time').textContent !== time) $('time').textContent = time;
    const count = score + ' / ' + goal;
    if ($('score').textContent !== count) $('score').textContent = count;
    if (mode === 'count') {
      const n = String(Math.max(1,Math.ceil(remainingCount)));
      if ($('countNumber').textContent !== n) $('countNumber').textContent = n;
    }
  }
  function configure() {
    const {seconds,target} = settings();
    still = new GiftRound(seconds,target);
    const duration = {45:'45 sekunnissa',60:'minuutissa',90:'90 sekunnissa',120:'kahdessa minuutissa'}[seconds];
    $('mission').textContent = 'Kuljettakaa yhdessä ' + target + ' lahjaa rekeen ' + duration + '.';
    updateHud();
  }
  function disposeMic() {
    const mic = microphone;
    microphone = null;
    if (!mic) return;
    if (mic.stream) mic.stream.getTracks().forEach(track => { track.onended = null; track.stop(); });
    mic.source?.disconnect();
    if (mic.audio.state !== 'closed') mic.audio.close().catch(()=>{});
  }
  async function openMic(id) {
    if (!navigator.mediaDevices?.getUserMedia) throw Error('Mikrofoni tarvitsee HTTPS-osoitteen tai localhostin.');
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw Error('Selain ei tue äänentunnistusta.');
    const audio = new Audio();
    const mic = microphone = {audio};
    await audio.resume();
    if (id !== ticket) return false;
    const stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
    if (id !== ticket) { stream.getTracks().forEach(t=>t.stop()); return false; }
    mic.stream = stream;
    mic.detector = new Piccolo(audio.sampleRate);
    mic.detector.beginNoiseMeasurement();
    mic.analyser = audio.createAnalyser();
    mic.analyser.fftSize = 2 ** Math.ceil(Math.log2(mic.detector.size));
    mic.samples = new Float32Array(mic.analyser.fftSize);
    mic.source = audio.createMediaStreamSource(stream);
    mic.source.connect(mic.analyser);
    mic.last = -Infinity;
    mic.puffs = new PuffDetector();
    stream.getAudioTracks()[0].onended = () => {
      if (mic !== microphone) return;
      disposeMic();
      pause('Mikrofoniyhteys katkesi. Jatka peliä yhdistää mikrofonin uudelleen.');
    };
    return true;
  }
  function micPuffs() {
    const m = microphone;
    if (!m?.samples || m.audio.state !== 'running') return [];
    const now = m.audio.currentTime * 1000;
    if (now - m.last >= 16) {
      m.last = now;
      m.analyser.getFloatTimeDomainData(m.samples);
      const notes = m.detector.process(m.samples,now);
      if (mode === 'play') return m.puffs.read(notes.map(n => n.level > 0),now);
    }
    return [];
  }
  function micError(error) {
    if (error.name === 'NotAllowedError') return 'Mikrofonilupa puuttuu. Salli mikrofoni selaimessa tai pelaa painikkeilla.';
    if (error.name === 'NotFoundError') return 'Mikrofonia ei löytynyt. Voit pelata painikkeilla.';
    return error.message || 'Mikrofoni ei käynnistynyt. Voit pelata painikkeilla.';
  }
  async function start(kind) {
    const id = ++ticket;
    sound.silence(); sound.resetRound(); sound.unlock(kind==='mic');
    disposeMic(); resetInput(); fault = ''; input = kind;
    if (kind === 'mic') {
      show('opening');
      try { if (!await openMic(id)) return; }
      catch (err) {
        if (id === ticket) { disposeMic(); fault = micError(err); show('home'); }
        return;
      }
    }
    if (id !== ticket) return;
    const config = settings();
    round = new GiftRound(config.seconds,config.target);
    remainingCount = 3; sparkles = []; previousTime = null;
    $('countHint').textContent = kind === 'mic' ? 'Kuunnellaan huoneen pohjakohinaa. Soita vasta laskennan jälkeen.' : 'Napauta kerran. Rusetin kimaltaessa napauta uudelleen.';
    show('count');
    if (document.hidden) pause();
  }
  function home() {
    ++ticket; disposeMic(); resetInput(); round = null; fault = ''; sparkles = [];
    $('resume').disabled = false;
    show('home');
  }
  function leaveGame() {
    home(); // Invalidate pending microphone requests and stop all current tracks.
    sound.close();
    cancelAnimationFrame(frameId);
    frameId = 0;
  }
  function pause(message = 'Tontut odottavat teitä.') {
    if (mode !== 'count' && mode !== 'play') return;
    resumeMode = mode; resetInput();
    if (microphone?.detector) microphone.detector.reset();
    disposeMic(); ++ticket;
    $('pauseInfo').textContent = message;
    $('resume').disabled = false; show('paused');
  }
  async function resume() {
    const id = ++ticket; $('resume').disabled = true;
    sound.unlock(input==='mic');
    if (input === 'mic') {
      try { if (!await openMic(id)) return; }
      catch (err) {
        if (id === ticket) { disposeMic(); $('pauseInfo').textContent = micError(err); $('resume').disabled = false; }
        return;
      }
    }
    if (id !== ticket) return;
    $('resume').disabled = false; previousTime = null;
    if (input === 'mic') remainingCount = 3;
    show(input === 'mic' ? 'count' : resumeMode);
    if (document.hidden) pause();
  }
  function finish() {
    resetInput(); disposeMic();
    const won = round.result === 'won';
    $('resultTitle').textContent = won ? 'Lahjat lähtivät matkaan!' : 'Kierros päättyi';
    $('resultText').textContent = 'Kuljetitte yhdessä ' + round.cargo.length + ' lahjaa rekeen. ' +
      (won ? 'Hyvää matkaa, poro!' : 'Tavoite oli ' + round.target + ' lahjaa.');
    if (won) {
      sound.micMix(false);
      sound.play('aisakello',.9,.26,{delay:.23});
    }
    roundEndedAt = fxTime;
    show(won ? 'departure' : 'done');
  }
  function loadImage(file) {
    return new Promise((ok,no) => {
      const img = new Image(); img.onload = ()=>ok(img); img.onerror = ()=>no(Error(file)); img.src = file==='gifts.png' && location.protocol==='file:' ? $('localGiftAtlas').content : 'assets/'+file;
    });
  }
  const sources = {red:'red.png',yellow:'yellow.png',blue:'blue.png',gifts:'gifts.png',yard:'joulupiha.webp',glass:'hourglass.png',clearing:'clear-patch.webp',team:'sleigh-team.png'};
  function fit() {
    const b = scene.getBoundingClientRect(), dpr = Math.min(2,window.devicePixelRatio || 1);
    scene.width = Math.max(1,Math.round(b.width*dpr)); scene.height = Math.max(1,Math.round(b.height*dpr));
    ctx.setTransform(scene.width/960,0,0,scene.height/540,0,0);
    ctx.imageSmoothingEnabled = false;
  }
  function position(elf, stack=giftStack) {
    const id = elf.id, d = elf.distance, back = elf.state === 'back';
    const stride = sledX[id] - homeX[id];
    let x = homeX[id] + stride*d;
    let y = groundY[id] - 12*d;
    if (elf.state === 'out' && d < .60) {
      // Reach the reserved parcel at the door, then rejoin the regular path by the throw cue.
      const slot = stack.center(elf.stackSlot);
      const reach = d < pickupDistance ? d/pickupDistance : (.60-d)/(.60-pickupDistance);
      x += (slot.x + 24 - (homeX[id] + stride*pickupDistance)) * reach;
      y += (stack.foot(elf.stackSlot) + 12 + 6*id - (groundY[id] - 12*pickupDistance)) * reach;
    }
    if (back) y -= 38*Math.sin(Math.PI*d/elf.returnFrom);
    return {x,y,size:back ? 97 : 103};
  }
  function lineupPosition(elf, progress) {
    const start = position(elf);
    const targetX = 350 + 110 * elf.id;
    const ease = progress * progress * (3 - 2 * progress);
    return {
      x:start.x + (targetX - start.x) * ease,
      y:start.y + (418 - start.y) * ease,
      size:start.size + (103 - start.size) * ease,
      walkRow:targetX >= start.x ? 2 : 6
    };
  }
  function approachingStack(elf) {
    return elf.state === 'out' && elf.distance < pickupDistance;
  }
  function parcel(context,index,x,y,size) {
    context.drawImage(assets.gifts,index*32,0,32,32,Math.round(x-size/2),Math.round(y-size),size,size);
  }
  function drawDoorStack(context,model,stack) {
    const count = model.freeSlots + model.elves.filter(approachingStack).length;
    stack.arrange(model.target);
    stack.draw(context,count);
  }
  function cargoSlot(slot) {
    const row = Math.floor(slot/4);
    const order = [1,2,0,3];
    return {x:700+order[slot%4]*23+(row%2?-3:1),y:350-row*22-(slot%2)*2,size:32};
  }
  function drawCargo(cargo) {
    ctx.save();
    // The sleigh's carved front board overlaps the bottoms of the parcels.
    ctx.beginPath();ctx.moveTo(661,180);ctx.lineTo(795,180);ctx.lineTo(794,306);
    ctx.bezierCurveTo(780,313,787,347,761,347);ctx.bezierCurveTo(738,349,709,348,701,345);
    ctx.bezierCurveTo(685,341,681,326,672,316);ctx.closePath();ctx.clip();
    cargo.forEach((gift,i)=>{
      const p=cargoSlot(i); parcel(ctx,gift,p.x,p.y,p.size);
    });
    ctx.restore();
  }
  function drawDeparture(cargo, elapsed) {
    const u = Math.max(0, Math.min(1, (elapsed - departureDelay) / departureTravel));
    if (u === 0) { drawCargo(cargo); return; }
    // Both layers use exactly the same crop of the 1671 × 941 background.
    const sx = 960/1671, sy = 540/941, left = 1070*sx, top = 380*sy;
    const team = assets.team, w = team.width, h = team.height;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(assets.clearing,left,top,w*sx,h*sy);
    if (u < 1) {
      const shift = reduceMotion ? 14*u : (963-left)*(.24*u + .76*u*u);
      const stride = Math.sin((5*u+3*u*u)*Math.PI*2) * Math.min(1,u*7);
      if (reduceMotion) ctx.globalAlpha = 1-u;
      ctx.translate(shift,reduceMotion ? 0 : -.7*Math.abs(stride));
      ctx.save();
      ctx.translate(left,top);ctx.scale(sx,sy);
      // Flex the two leg pairs below the belly; the runners and harness stay rigid.
      const knee = 249, hind = 368, fore = 460;
      ctx.drawImage(team,0,0,w,knee,0,0,w,knee);
      ctx.drawImage(team,0,knee,hind,h-knee,0,knee,hind,h-knee);
      for (const [x,end,sign] of [[hind,fore,1],[fore,w,-1]]) {
        ctx.save();ctx.translate(0,knee);
        ctx.transform(1,0,reduceMotion ? 0 : sign*stride*.22,1,0,0);
        ctx.drawImage(team,x,knee,end-x,h-knee,x,0,end-x,h-knee);
        ctx.restore();
      }
      ctx.restore();
      ctx.imageSmoothingEnabled = false;
      drawCargo(cargo);
    }
    ctx.restore();
  }
  function wave(ctx,img, x, y, size, phase) {
    ctx.save();ctx.translate(x,y);ctx.scale(size/64,size/64);
    const row = 4*64;
    // Reuse the elf's front-facing frame. Rotate its own sleeve and mitten
    // at the shoulder after drawing the rest of the sprite.
    ctx.drawImage(img,0,row,64,40,0,0,64,40);
    ctx.drawImage(img,0,row+40,40,12,0,40,40,12);
    ctx.drawImage(img,0,row+52,64,12,0,52,64,12);
    ctx.translate(40,41);ctx.rotate(-2.2+(reduceMotion ? 0 : .58*Math.sin(phase)));
    ctx.drawImage(img,40,row+40,6,12,-1,-1,7,14);
    ctx.restore();
  }
  function drawElf(ctx, elf, model, p, ending, linedUp, stack=giftStack) {
    const {id} = elf;
    const approaching = approachingStack(elf);
    const carrying = ending < 0 && elf.state === 'out' && !approaching;
    let row = elf.state === 'back' ? 6 : carrying ? 2 : 3;
    if (approaching) row = stack.center(elf.stackSlot).x+24 < homeX[id] ? 6 : 2;
    let moving = elf.moving, walk = elf.walk;
    if (ending >= 0) {
      row = linedUp ? 4 : p.walkRow;
      moving = !linedUp;
      walk += ending * 14;
    }
    const col = moving ? Math.floor(walk)%9 : 0;
    const bob = moving && !reduceMotion ? Math.sin(walk*Math.PI/4)*1.3 : 0;
    const size=p.size;
    ctx.fillStyle='rgba(40,42,90,.23)';ctx.beginPath();ctx.ellipse(p.x,p.y-2,24,4,0,0,Math.PI*2);ctx.fill();
    const img=[assets.red,assets.yellow,assets.blue][id];
    const x = Math.round(p.x-size/2), y = Math.round(p.y-size+4+bob);
    if (linedUp && model.result === 'won') wave(ctx,img,x,y,size,Math.min(ending,departureDelay+departureTravel)*7+id*1.6);
    else {
      ctx.drawImage(img,col*64,row*64,64,64,x,y,size,size);
      if(carrying) {
        const gx=p.x+size*.22, gy=p.y-size*.2+bob;
        const lift = reduceMotion ? 1 : Math.min(1,(elf.distance-pickupDistance)/liftDistance);
        if(lift<1) {
          const from=stack.center(elf.stackSlot);
          const size=29+2*lift;
          const x=from.x+(gx-from.x)*lift;
          const y=from.y+(gy-15.5-from.y)*lift-8*Math.sin(Math.PI*lift);
          if(stack.turned) {
            ctx.save();ctx.globalAlpha=1-lift;stack.parcel(ctx,elf.gift,x,y,size);ctx.restore();
            ctx.save();ctx.globalAlpha=lift;stack.parcel(ctx,elf.gift,x,y,size,false);ctx.restore();
          } else stack.parcel(ctx,elf.gift,x,y,size,false);
        } else parcel(ctx,elf.gift,gx,gy,31);
        if (model === round && !model.result && model.canThrow(elf)) ribbonGleam(ctx,gx,gy-26,id);
      }
    }
    // A small cap label ties each elf to the child's note throughout the game.
    const bx=Math.round(p.x),by=Math.round(p.y-size+5+bob);
    ctx.fillStyle='#252034';ctx.strokeStyle=colors[id];ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(bx,by,8,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle=colors[id];ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 11px sans-serif';ctx.fillText(names[id],bx,by+.4);
  }
  function ribbonGleam(ctx,x,y,id) {
    ctx.save();ctx.translate(x,y);
    for (let i=0;i<3;i++) {
      const amplitude = reduceMotion ? .8 : .72+.28*Math.sin(fxTime*5+id+i*2.1);
      const r = (i===0?8:5)*amplitude;
      const px=[0,-14,13][i], py=[-7,1,-1][i];
      ctx.beginPath();ctx.moveTo(px,py-r);ctx.lineTo(px+1.6,py-1.6);
      ctx.lineTo(px+r,py);ctx.lineTo(px+1.6,py+1.6);ctx.lineTo(px,py+r);
      ctx.lineTo(px-1.6,py+1.6);ctx.lineTo(px-r,py);ctx.lineTo(px-1.6,py-1.6);ctx.closePath();
      ctx.fillStyle='#ffefa1';ctx.strokeStyle='#8c612a';ctx.lineWidth=1;ctx.stroke();ctx.fill();
      ctx.fillStyle='#fff';ctx.fillRect(px-1,py-1,2,2);
    }
    ctx.restore();
  }
  function burst(x,y,n) {
    if(reduceMotion) return;
    for(let i=0;i<n;i++)sparkles.push({x,y,vx:(Math.random()-.5)*53,vy:-15-Math.random()*48,born:fxTime,life:.45+Math.random()*.55});
  }
  function draw(dt) {
    if (!loaded) return;
    const presentation=!round || mode==='home' || mode==='opening';
    const model=presentation?still:round;
    if (mode!=='paused') fxTime+=dt;
    ctx.clearRect(0,0,960,540);
    const ending = model.result ? fxTime-roundEndedAt : -1;
    if (model.result === 'won') drawDeparture(model.cargo,ending);
    else drawCargo(model.cargo);
    drawDoorStack(ctx,model,giftStack);
    const progress = reduceMotion ? 1 : Math.min(1,ending/departureDelay);
    const ordered=model.elves.map(elf => ({
      elf, p:ending < 0 ? position(elf) : lineupPosition(elf,progress)
    })).sort((a,b)=>a.p.y-b.p.y);
    const liningUp=mode==='departure' && progress<1;
    const walkers=liningUp?3:Math.max(1,model.elves.filter(elf=>elf.moving).length);
    for(const {elf,p} of ordered) {
      drawElf(ctx,elf,model,p,ending,ending >= 0 && progress === 1);
      const pan=Math.max(-.55,Math.min(.55,(p.x-480)/700));
      if (mode==='play') {
        const carrying=elf.state==='out' && !approachingStack(elf);
        sound.footstep(elf.id,elf.walk,elf.moving,carrying,pan,walkers);
        sound.pickup(elf,carrying,pan);
      } else if (liningUp) sound.footstep(elf.id,elf.walk+ending*14,true,false,pan,walkers);
    }
    if (mode==='departure') sound.departure(ending,departureDelay);
    for(const f of model.result ? [] : model.flights){
      const from=position(f), to=cargoSlot(f.slot), t=Math.min(1,f.age/GiftRound.flightTime);
      const x=from.x+from.size*.22, y=from.y-from.size*.2;
      const height=reduceMotion ? 10 : 24+135*(1-f.distance);
      parcel(ctx,f.gift,x+(to.x-x)*t,y+(to.y-y)*t-height*4*t*(1-t),to.size);
    }
    sparkles=sparkles.filter(s=>fxTime-s.born<s.life);
    for(const s of sparkles){
      const t=fxTime-s.born;
      ctx.globalAlpha=Math.max(0,1-t/s.life);ctx.fillStyle='#ffe797';
      const x=s.x+s.vx*t,y=s.y+s.vy*t+24*t*t;ctx.fillRect(x-2,y,5,1.5);ctx.fillRect(x,y-2,1.5,5);
    }
    ctx.globalAlpha=1;
  }
  function frame(now) {
    if(document.hidden){ frameId=0; return; }
    const dt=previousTime===null?0:Math.max(0,(now-previousTime)/1000);
    previousTime=now;
    if ((mode==='count' || mode==='play') && input==='mic' && microphone?.audio.state !== 'running') {
      pause('Ääni keskeytyi. Jatka peliä, kun olette valmiita.');
    }else if(mode==='count'){
      if (input==='mic') micPuffs();
      remainingCount-=dt;
      if(remainingCount<=0) {
        if (input==='mic') {
          const held = microphone.detector.finishNoiseMeasurement();
          microphone.puffs.read(held,microphone.audio.currentTime*1000);
        }
        show('play');
      }else updateHud();
    }else if(mode==='play' && dt>0){
      const detected=input==='mic'?micPuffs():[];
      const puffs=manualPuffs.map((tap,i)=>tap || !!detected[i]);
      manualPuffs.fill(false);
      const landed=round.advance(dt,puffs);
      for (const elf of round.elves) {
        const pad = pads[elf.id], waiting = round.waitingAtWorkshop(elf);
        const ready=round.canThrow(elf);
        pad.classList.toggle('on',elf.state === 'out' && !ready);
        pad.classList.toggle('throw-ready',ready);
        pad.classList.toggle('waiting',waiting);
        let label=padLabels[elf.id];
        if (ready) label='Heitä!';
        else if (waiting) label='Odottaa';
        else if (elf.state==='out') label='Matkalla';
        else if (elf.state!=='home') label='Palaa';
        const span=pad.querySelector('span');
        if (span.textContent !== label) {
          span.textContent = label;
          pad.setAttribute('aria-label',names[elf.id]+', '+label);
        }
      }
      landed.forEach(slot=>{
        sound.landed(slot,landed.length);
        const p=cargoSlot(slot);burst(p.x,p.y-15,7);
      });
      if(round.result)finish();else updateHud();
    } else if (mode === 'departure' && fxTime-roundEndedAt >= departureDelay+departureTravel+.25) show('done');
    if (editor.active) editor.frame(dt);
    else draw(Math.min(dt,.12));
    frameId=requestAnimationFrame(frame);
  }
  function queuePuff(id){if(mode==='play') manualPuffs[id]=true;}
  pads.forEach((button,id)=>{
    button.addEventListener('pointerdown',e=>{
      if(e.button!==0)return;
      e.preventDefault();queuePuff(id);
    });
    button.addEventListener('click',e=>{if(e.detail===0)queuePuff(id);});
    button.addEventListener('contextmenu',e=>e.preventDefault());
  });
  document.addEventListener('keydown',e=>{
    if((e.metaKey||e.ctrlKey||e.altKey) || (mode!=='play'&&mode!=='count'))return;
    if(e.code==='Escape'){pause();return;}
    const i=names.indexOf(e.key.toUpperCase());
    if(i>=0){e.preventDefault();if(!e.repeat)queuePuff(i);}
    else if(e.repeat && (e.key==='Enter'||e.key===' ') && pads.includes(e.target)) e.preventDefault();
  });
  window.addEventListener('blur',()=>manualPuffs.fill(false));
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      sound.silence();
      manualPuffs.fill(false);if(mode==='opening')home();else pause();
      cancelAnimationFrame(frameId);frameId=0;
    }else if(loaded && !frameId){previousTime=null;frameId=requestAnimationFrame(frame);}
  });
  $('exitGame').addEventListener('click', event => {
    if (!event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) leaveGame();
  });
  window.addEventListener('pagehide', leaveGame);
  window.addEventListener('pageshow',()=>{
    if(loaded&&!document.hidden&&!frameId){previousTime=null;frameId=requestAnimationFrame(frame);}
  });
  for (const bus of ['effects','wind']) {
    const slider=$(bus+'Volume'), out=slider.parentElement.querySelector('output');
    slider.value=Math.round(sound.volume[bus]*100);
    const display=()=>{out.value=slider.value+' %';};
    display();
    slider.oninput=()=>{sound.setLevel(bus,Number(slider.value)/100);display();};
  }
  $('manual').onclick=()=>start('manual');
  $('mic').onclick=()=>start('mic');
  $('again').onclick=()=>start(input);
  $('pause').onclick=()=>pause();$('resume').onclick=resume;
  document.querySelectorAll('.back').forEach(b=>b.onclick=home);
  editor = new ParcelEditor({
    yard:()=>assets.yard,
    preview(ctx,model,stack) {
      drawDoorStack(ctx,model,stack);
      const elf=model.elves[0];
      drawElf(ctx,elf,model,position(elf,stack),-1,false,stack);
    },
    save(stack,persistent) {
      giftStack=stack;
      fault=persistent?'':'Asettelu on käytössä tämän istunnon ajan. Selain esti pysyvän tallennuksen.';
      $('notice').textContent=fault;
    },
    close() {$('settings').focus();}
  });
  $('openLayout').onclick=()=>{
    if (!loaded) return;
    $('options').close();
    editor.open(giftStack,settings().target);
  };
  $('settings').onclick=()=>$('options').showModal();
  setupSoundMixer(sound);
  $('duration').onchange=configure;$('target').onchange=configure;
  new ResizeObserver(fit).observe(scene);
  Promise.all(Object.entries(sources).map(async([key,file])=>{assets[key]=await loadImage(file);}))
    .then(()=>{giftStack.art=new Parcel3D.GiftArt(assets.gifts);loaded=true;fit();configure();show('home');if(!document.hidden)frameId=requestAnimationFrame(frame);})
    .catch(e=>{fault='Pelin kuva ei latautunut ('+e.message+'). Tarkista, että assets-kansio on index.html:n vieressä.';show('home');});
})();
