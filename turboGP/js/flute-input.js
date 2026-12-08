(function (global) {
  "use strict";
  const F = global.PikakirjoitinFluteScore;
  const lang = global.PikakirjoitinI18n;
  const t = (fi, en) => lang.getLanguage() === "en" ? en : fi;
  const el = name => document.getElementById("fl" + name);
  const set = (name, text) => { if (el(name).textContent !== text) el(name).textContent = text; };
  const dialog = document.getElementById("fluteDialog");
  const open = document.getElementById("fluteOpen");

  function setup(host) {
    let state = "idle", session = null, clock = null, take = null, meter, beatMs;
    let startAt, nextClick, clickNumber, frame, timer, timeout, events = [];
    let previewId = 0, player = null, playbackTimer, playerId = 0;
    const info = (msg, error = false) => {
      set("Info", msg);
      el("Info").classList.toggle("error", error);
    };
    function language() {
      open.querySelector("span").textContent = t("Huilu", "Flute");
      open.title = t("Kirjoita soittamalla huilulla", "Write music by playing the flute");
      set("Title",t("Soita huilulla","Play the flute"));
      el("Close").ariaLabel = t("Sulje","Close");
      set("GridLabel", t("Tarkkuus","Grid"));
      set("ClickLabel",t("Metronomin ääni","Metronome sound"));
      set("KeepLabel",t("Säilytä lopputauko","Keep trailing rest"));
      set("ShiftLabel",t("Viivekorjaus","Latency offset"));
      set("Retry",t("Uusi otto","New take"));
      set("Listen",t("Kuuntele","Listen"));
    }
    function mode(next) {
      state = next;
      const idle = next === "idle", review = next === "review", saving = next === "saving";
      const done = review || saving;
      el("Review").hidden = !done;
      el("Live").hidden = el("ClickWrap").hidden = done;
      el("Retry").hidden = !done;
      el("Tempo").disabled = el("Tune").disabled = !idle;
      el("Grid").disabled = !idle && !review;
      el("Keep").disabled = el("Shift").disabled = el("Close").disabled = el("Retry").disabled = saving;
      el("Go").disabled = saving;
      el("Go").classList.toggle("stop", !idle && !done);
      set("Go", idle ? t("Aloita otto","Start take") : review ? t("Lisää nuottiin","Add to score")
        : saving ? t("Lisätään…","Adding…") : next === "record" ? t("Pysäytä","Stop") : t("Keskeytä","Cancel"));
    }
    function reset() {
      stopPlayback();
      release();
      ++previewId;
      events = []; take = null;
      el("Staff").replaceChildren();
      el("Keep").checked = false;
      meter = F.meter(host.score);
      mode("idle");
      set("TempoLabel", "Tempo (" + meter.unit + ")");
      set("Model", "Resonator Huilu 1.24  ·  " + meter.label +
        (host.transpose() ? "  ·  " + t("Kirjoitettu", "Written") + " +" + (-host.transpose()) : ""));
      el("Grid").options[0].disabled = meter.beat % 32 !== 0 || meter.remaining % 32 !== 0;
      if (el("Grid").selectedOptions[0].disabled) el("Grid").value = "16";
      el("Pulse").replaceChildren(...Array.from({length:meter.beats}, () => document.createElement("span")));
      set("Pitch","–");
      set("Phase",t("Mikrofoni pois päältä","Microphone off"));
      set("Beat",t("Yhden tahdin alkulasku","One bar count-in"));
      info(t("Anna mikrofonilupa ja ole hetki hiljaa. Aloita alkulaskun jälkeen. Kuulokkeilla metronomi ei kuulu mikrofoniin.",
        "Allow microphone access and stay quiet briefly. Play after the count-in. Headphones keep the click out of the microphone."));
    }
    function release() {
      clearInterval(timer);
      clearTimeout(timeout);
      cancelAnimationFrame(frame);
      const old = session;
      session = clock = null;
      if (old) old.stop();
    }
    function fail(msg) {
      reset();
      info(msg, true);
    }
    function click(at, accent) {
      if (!el("Click").checked || at < clock.currentTime - .01) return;
      const osc = clock.createOscillator(), gain = clock.createGain();
      osc.frequency.value = accent ? 3100 : 2450;
      gain.gain.setValueAtTime(0,at);
      gain.gain.linearRampToValueAtTime(accent ? .14 : .095, at + .001);
      gain.gain.exponentialRampToValueAtTime(.0001, at + .026);
      osc.connect(gain).connect(clock.destination);
      osc.start(at);
      osc.stop(at + .03);
    }
    // AudioContext time controls both the scheduled click and input timestamps.
    // The first partial bar is aligned with the piece's next downbeat.
    function schedule() {
      if (!clock) return;
      const beat = beatMs / 1000;
      const lead = meter.remaining / meter.beat;
      while (nextClick < clock.currentTime + .13) {
        const count = clickNumber < 0;
        const first = clickNumber === 0;
        const after = clickNumber - Math.ceil(lead);
        click(nextClick, count ? clickNumber === -meter.beats : first || (after >= 0 && after % meter.beats === 0));
        ++clickNumber;
        nextClick = startAt + beat * (clickNumber > 0
          ? lead + clickNumber - Math.ceil(lead) : clickNumber);
      }
    }
    function draw() {
      if (!session || !clock) return;
      const pos = (clock.currentTime - startAt) * 1000 / beatMs;
      const count = pos < 0;
      const partial = meter.remaining / meter.beat;
      const inBar = pos < partial ? Math.floor(pos + meter.beats - partial)
        : Math.floor(pos - partial) % meter.beats;
      const beat = count ? Math.floor(pos) + meter.beats : inBar;
      if (count) {
        set("Beat", beat < 0 ? "–" : String(beat + 1) + " / " + meter.beats);
      } else {
        if (state !== "record") {
          mode("record");
          set("Phase", t("Soita nyt","Play now"));
          info(t("Pysäytä viimeisen äänen jälkeen painikkeella tai välilyönnillä.", "Stop after the last note using the button or space bar."));
        }
        const bar = pos < partial ? 1 : 2 + Math.floor((pos - partial) / meter.beats);
        set("Beat", t("Tahti ","Bar ") + bar + "  ·  " + (beat+1) + " / " + meter.beats);
        const note = session.getState().note;
        set("Pitch", note ? t(note.name, lang.displayPitch(global.PikakirjoitinScoreModel.spellMidiForKey(+note.id,host.score.key))) : "–");
      }
      el("Pulse").classList.toggle("count", count);
      Array.from(el("Pulse").children).forEach((dot,i) => dot.classList.toggle("now", i === beat));
      frame = requestAnimationFrame(draw);
    }
    function countIn(s) {
      clock = s.engine.context;
      clearTimeout(timeout);
      mode("count");
      set("Phase",t("Alkulasku","Count-in"));
      info(t("Soita heti alkulaskun jälkeen.", "Come in on the beat after the count-in."));
      take = new F.Capture();
      clickNumber = -meter.beats;
      nextClick = clock.currentTime + .16;
      startAt = nextClick + meter.beats * beatMs / 1000;
      const time = () => (clock.currentTime - startAt) * 1000;
      s.engine.addEventListener("input", e => {
        if (session === s && time() >= -130) take.input(time(),e.detail,s.displayed);
      });
      s.engine.addEventListener("silence", () => { if (session === s) take.silence(); });
      s.addEventListener("articulation", e => {
        if (session !== s || e.detail.kind !== "reattack") return;
        const age = s.engine._samplesSeen * 1000 / s.engine.sampleRate - e.detail.timeMs;
        take.reattack(time() - age,e.detail.midi);
      });
      for (const track of s.engine.stream.getAudioTracks()) {
        track.addEventListener("ended", () => { if (session === s) stop(true); }, {once:true});
      }
      schedule();
      timer = setInterval(schedule, 25);
      draw();
    }
    function start() {
      if (!el("Tempo").reportValidity() || !el("Tune").reportValidity()) return;
      if (!navigator.mediaDevices?.getUserMedia || !global.isSecureContext) {
        fail(t("Mikrofoni tarvitsee suojatun yhteyden. Avaa Pikakirjoitin HTTPS-osoitteessa tai localhostissa.",
          "Open the app over HTTPS or localhost for microphone access.")); return;
      }
      if (!global.ResonatorSession) {
        fail(t("Resonator puuttuu. Pura koko ZIP samaan kansioon.","Resonator is missing. Extract the entire ZIP together.")); return;
      }
      beatMs = 60000 / Number(el("Tempo").value);
      const s = session = new global.ResonatorSession();
      s.setTuningReference(+el("Tune").value);
      mode("opening");
      set("Phase", t("Avataan mikrofonia","Opening microphone"));
      set("Beat","…");
      info(t("Salli mikrofonin käyttö selaimessa.","Allow microphone access in your browser."));
      s.addEventListener("change", () => {
        if (s !== session) return;
        if (s.status.error) {
          // start() follows the low-level error with the browser permission code.
          if (s.status.code === "error" && state === "opening") return;
          const denied = ["NotAllowedError","SecurityError"].includes(s.status.name);
          fail(denied ? t("Mikrofonilupa puuttuu. Salli mikrofoni sivuston asetuksista ja yritä uudelleen.",
            "Allow the microphone in the site settings and try again.")
            : t("Mikrofonia ei voitu avata. Tarkista laitteen valinta ja käyttöoikeus.","Could not open the microphone. Check your device and permissions."));
        } else if (s.ready && !clock) {
          countIn(s);
        } else if (s.phase === "calibrating" && state === "opening") {
          mode("calibrate");
          set("Phase",t("Mitataan pohjakohinaa","Measuring room noise"));
          set("Beat",t("Vielä hiljaa…","Stay quiet…"));
          info(t("Alkulasku käynnistyy automaattisesti.","The count-in starts automatically."));
          timeout = setTimeout(() => {
            if (s === session && !s.ready) fail(t("Mikrofonista ei saatu ääntä. Yritä uudelleen.","No microphone signal. Try again."));
          }, 7000);
        }
      });
      s.start().catch(() => { if (s === session) fail(t("Mikrofonivirhe.","Microphone error.")); });
    }
    function stop(interrupted = false) {
      if (!clock || clock.currentTime < startAt) { reset(); return; }
      take.end = (clock.currentTime - startAt) * 1000;
      release();
      mode("review");
      review();
      if (interrupted) info(t("Otto keskeytyi. Tarkista tunnistetut nuotit.","Take interrupted. Check the detected notes."),true);
    }
    function stopPlayback() {
      ++playerId;
      clearTimeout(playbackTimer);
      if (player) player.close().catch(() => {});
      player = null;
      set("Listen",t("Kuuntele","Listen"));
    }
    async function listen() {
      if (player) {stopPlayback(); return;}
      const id = ++playerId;
      try {
        const ac = player = new (global.AudioContext || global.webkitAudioContext)();
        set("Listen",t("Pysäytä","Stop"));
        await ac.resume();
        if (playerId !== id) return;
        let at = ac.currentTime + .04;
        for (const event of events) {
          const length = event.units / meter.beat * beatMs / 1000;
          if (event.midi !== null) {
            const osc = ac.createOscillator(), gain = ac.createGain();
            osc.frequency.value = +el("Tune").value * 2 ** ((event.midi - 69) / 12);
            gain.gain.setValueAtTime(.0001, at);
            gain.gain.linearRampToValueAtTime(.135,at + Math.min(.009,length/5));
            gain.gain.setValueAtTime(.12, at + length * .78);
            gain.gain.exponentialRampToValueAtTime(.0001,at + length * .97);
            osc.connect(gain).connect(ac.destination);
            osc.start(at); osc.stop(at + length);
          }
          at += length;
        }
        playbackTimer = setTimeout(stopPlayback, (at - ac.currentTime) * 1000 + 50);
      } catch (_) {
        if (playerId === id) {stopPlayback(); info(t("Kuuntelu ei onnistunut.","Playback failed."),true);}
      }
    }
    async function review() {
      if (state !== "review") return;
      stopPlayback();
      const id = ++previewId;
      const shift = +el("Shift").value;
      el("Go").disabled = el("Listen").disabled = true;
      if (!el("Shift").checkValidity()) {info(t("Viivekorjaus on −200…500 ms, 5 ms välein.","Use −200 to 500 ms in 5 ms steps."),true);return;}
      events = F.quantize(take,{step:+el("Grid").value,beatMs,beat:meter.beat,shift,keepEnd:el("Keep").checked});
      const count = events.filter(x => x.midi !== null).length;
      const staff = el("Staff");
      staff.replaceChildren();
      staff.parentElement.hidden = !count;
      set("Summary",t("Nuotteja","Notes") + "  " + count + "   ·   " + t("Taukoja","Rests") + "  " + (events.length-count));
      if (!count) {
        info(t("Säveliä ei tunnistettu. Kokeile uutta ottoa ja soita vasta alkulaskun jälkeen.",
          "No notes detected. Start a new take and play after the count-in."),true);return;
      }
      el("Listen").disabled = false;
      info(t("Voit vaihtaa tarkkuutta ja kuunnella tuloksen. Hyväksytty otto lisätään kappaleen loppuun.",
        "Adjust the grid and listen to the result. The take will be appended to the score."));
      try {
        const draft = F.preview(host.score, events, host.transpose());
        const xml = global.PikakirjoitinMusicXML.createMusicXML(draft);
        const div = document.createElement("div");
        staff.appendChild(div);
        const osmd = new global.opensheetmusicdisplay.OpenSheetMusicDisplay(div,{
          autoResize:false,backend:"svg",drawingParameters:"compacttight",drawTitle:false,
          drawComposer:false,drawPartNames:false,drawMeasureNumbers:false,autoBeam:false,stretchLastSystemLine:false
        });
        osmd.EngravingRules.DefaultVexFlowNoteFont = "bravura";
        await osmd.load(xml);
        if (id !== previewId) return;
        osmd.Zoom = .87;
        osmd.render();
        staff.parentElement.scrollTop = 0;
        el("Go").disabled = false;
      } catch (error) {
        if (id !== previewId) return;
        console.error(error);
        info(t("Nuottikuvaa ei voitu piirtää. Vaihda tarkkuutta tai kokeile uutta ottoa.",
          "Could not draw the notes. Change the grid or try a new take."),true);
      }
    }
    function close() {
      if (state === "saving") return;
      ++previewId;
      release();
      stopPlayback();
      take = null; events = [];
      el("Staff").replaceChildren();
      dialog.close();
    }
    async function action() {
      if (state === "idle") { start(); return; }
      if (state === "saving") return;
      if (state !== "review") { stop(); return; }
      if (!events.length || el("Go").disabled) return;
      stopPlayback();
      mode("saving");
      el("Listen").disabled = true;
      try {
        await host.insert(events);
        state = "idle"; close();
      } catch (error) {
        console.error(error); mode("review"); el("Listen").disabled = false;
        info(t("Lisääminen ei onnistunut. Aiempi nuotti on tallella.","Could not add the take. The previous score is intact."),true);
      }
    }
    language();
    document.addEventListener("pk-languagechange",language);
    open.addEventListener("click", () => {
      host.silence();
      language(); reset(); dialog.showModal();
      el("Go").focus({preventScroll:true});
    });
    el("Go").addEventListener("click",action);
    el("Retry").addEventListener("click",reset);
    el("Close").addEventListener("click",close);
    el("Listen").addEventListener("click",listen);
    el("Grid").addEventListener("change",review);
    el("Keep").addEventListener("change",review);
    el("Shift").addEventListener("input",review);
    dialog.addEventListener("cancel",e => { e.preventDefault(); close(); });
    dialog.addEventListener("keydown",e => {
      if (e.code === "Space" && e.repeat) { e.preventDefault(); return; }
      if (e.code === "Space" && session && e.target !== el("Click")) {
        e.preventDefault(); if (!e.repeat) stop();
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden || !dialog.open) return;
      stopPlayback();
      if (session) stop(true);
    });
    global.addEventListener("pagehide",() => { release(); stopPlayback(); });
  }
  global.PikakirjoitinFlute = {setup};
})(window);
