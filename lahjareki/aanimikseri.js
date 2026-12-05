'use strict';

function setupSoundMixer(sound) {
  const get = id => document.getElementById(id);
  const dialog = get('soundMixer');
  const rows = get('mixerRows');
  const status = get('mixerStatus');
  const options = get('options');
  const game = get('game');
  const liveButton = get('liveSound');
  const groupControls = new Map();
  let audition = null;
  let live = false;

  function stopPreview() {
    if (!audition) return;
    const previous = audition;
    audition = null;
    previous.button.textContent = previous.idleText;
    previous.button.setAttribute('aria-label', 'Kuuntele – ' + previous.label);
    previous.voice?.source.stop();
  }

  async function listen(button, name, label, level) {
    if (live) return;
    const same = audition?.button === button;
    stopPreview();
    if (same) return;
    const host = button.closest('dialog');
    const message = host === dialog ? status : get('groupStatus');
    const current = {button, label, voice:null, idleText:button.textContent};
    audition = current;
    button.textContent = current.idleText === '▶' ? '■' : 'Pysäytä';
    button.setAttribute('aria-label', 'Pysäytä – ' + label);
    message.textContent = '';
    try {
      const ready = await sound.preparePreview(name);
      if (audition !== current) return;
      if (ready && host.open && !document.hidden) current.voice = sound.play(name, level);
      if (!current.voice) throw new Error();
      current.voice.source.addEventListener('ended', () => {
        if (audition !== current) return;
        current.voice = null;
        stopPreview();
      }, {once:true});
    } catch {
      if (audition === current) {
        stopPreview();
        message.textContent = 'Äänen toisto ei onnistunut. Kokeile kuuntelua uudelleen.';
      }
    }
  }

  function buildRows() {
    for (const {label:title, samples} of Object.values(lahjarekiSoundGroups)) {
      const section = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = title;
      section.append(heading);
      for (const [name, label, level] of samples) {
        const row = document.createElement('div');
        row.className = 'mixer-row';
        row.innerHTML = '<label></label><input type="range" min="0" max="200" step="1">'
          + '<output></output><button type="button">Kuuntele</button>';
        const [caption, slider, reading, button] = row.children;
        slider.id = 'volume-' + name;
        caption.htmlFor = slider.id;
        caption.textContent = label;
        reading.setAttribute('for', slider.id);
        slider.value = sound.sampleLevels[name];
        const display = () => {
          reading.value = slider.value + ' %';
          slider.setAttribute('aria-valuetext', reading.value);
        };
        display();
        slider.oninput = () => {
          display();
          if (!sound.setSampleLevel(name, Number(slider.value))) {
            status.textContent = 'Säätö on käytössä tämän istunnon ajan. Selain esti tallennuksen.';
          }
        };
        button.setAttribute('aria-label', 'Kuuntele – ' + label);
        button.onclick = () => listen(button, name, label, level);
        section.append(row);
      }
      rows.append(section);
    }
  }

  function buildGroupControls(container) {
    for (const [id, group] of Object.entries(lahjarekiSoundGroups)) {
      if (id === 'wind') continue; // Wind already has a separate master control.
      const row = document.createElement('div');
      row.className = 'group-row';
      row.innerHTML = '<label></label><input type="range" min="0" max="200" step="1">'
        + '<output></output><button type="button" class="group-listen">▶</button>';
      const [caption, slider, reading, button] = row.children;
      slider.id = container.id + '-' + id;
      caption.htmlFor = slider.id;
      caption.textContent = group.label;
      reading.setAttribute('for', slider.id);
      const display = () => {
        slider.value = sound.groupLevels[id];
        reading.value = slider.value + ' %';
        slider.setAttribute('aria-valuetext', reading.value);
      };
      display();
      if (!groupControls.has(id)) groupControls.set(id, []);
      groupControls.get(id).push(display);
      slider.oninput = () => {
        const saved = sound.setGroupLevel(id, Number(slider.value));
        for (const update of groupControls.get(id)) update();
        if (!saved) {
          const message = container.id === 'settingsGroups' ? get('groupStatus') : status;
          message.textContent = 'Säätö on käytössä tämän istunnon ajan. Selain esti tallennuksen.';
        }
      };
      button.setAttribute('aria-label', 'Kuuntele – ' + group.label);
      button.title = 'Kuuntele – ' + group.label;
      let next = 0;
      button.onclick = () => {
        const [name, , level] = group.samples[next];
        if (audition?.button !== button) next = (next + 1) % group.samples.length;
        listen(button, name, group.label, level);
      };
      container.append(row);
    }
  }

  get('settings').onclick = () => {
    const controls = get('settingsGroups');
    if (!controls.childElementCount) buildGroupControls(controls);
    options.showModal();
  };
  options.addEventListener('close', stopPreview);
  function openMixer(inGame) {
    if (dialog.open) return;
    stopPreview();
    if (!get('mixerGroups').childElementCount) buildGroupControls(get('mixerGroups'));
    if (!rows.childElementCount) buildRows();
    get('sampleDetails').open = !inGame;
    status.textContent = '';
    live = inGame;
    if (live) {
      game.classList.add('mixing-live');
      liveButton.setAttribute('aria-expanded', 'true');
      dialog.show();
    } else {
      dialog.showModal();
    }
    dialog.scrollTop = 0;
  }
  function resetLive() {
    live = false;
    game.classList.remove('mixing-live');
    liveButton.setAttribute('aria-expanded', 'false');
  }
  function closeLive() {
    if (!live) return false;
    dialog.close();
    resetLive();
    if (!liveButton.hidden) liveButton.focus({preventScroll:true});
    return true;
  }
  get('openMixer').onclick = () => openMixer(false);
  liveButton.onclick = () => { if (!closeLive()) openMixer(true); };
  get('closeMixer').onclick = () => { if (!closeLive()) dialog.close(); };
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    if (live) resetLive();
    stopPreview();
  });
  for (const bus of ['effects','wind']) {
    const controls = [get(bus+'Volume'), get(bus+'MixVolume')];
    const display = () => {
      const percent = Math.round(sound.volume[bus]*100);
      for (const slider of controls) {
        slider.value = percent;
        slider.parentElement.querySelector('output').value = percent + ' %';
        slider.setAttribute('aria-valuetext', percent + ' %');
      }
    };
    for (const slider of controls) {
      slider.oninput = () => {
        sound.setLevel(bus, Number(slider.value)/100);
        display();
      };
    }
    display();
  }
  window.addEventListener('pagehide', stopPreview);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopPreview(); });
  get('exportLevels').onclick = () => {
    const source = 'window.LAHJAREKI_AANITASOT = ' + JSON.stringify({...sound.sampleLevels, groups:sound.groupLevels, masters:sound.volume}, null, 2) + ';\n';
    const url = URL.createObjectURL(new Blob([source], {type:'text/javascript'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aanitasot.js';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    status.textContent = 'Korvaa lahjareki-kansion aanitasot.js ladatulla tiedostolla, niin tasot tulevat pelin oletuksiksi.';
  };
  return {
    closeLive,
    setRoundActive(active) {
      liveButton.hidden = !active;
      if (!active) closeLive();
    }
  };
}
