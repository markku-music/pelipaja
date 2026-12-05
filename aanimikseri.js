'use strict';

function setupSoundMixer(sound) {
  const get = id => document.getElementById(id);
  const dialog = get('soundMixer');
  const rows = get('mixerRows');
  const status = get('mixerStatus');
  // Preview each sample at its solo game level, through the same gain controls.
  const groups = [
    ['Askeleet lumessa', [
      ['askel_01', 'Askel 1', .92], ['askel_02', 'Askel 2', .92],
      ['askel_03', 'Askel 3', .92], ['askel_04', 'Askel 4', .92]
    ]],
    ['Lahjapaketit', [
      ['paperi_01', 'Paperin kahina 1', .96], ['paperi_02', 'Paperin kahina 2', .96],
      ['paketti_puuhun', 'Ensimmäinen paketti rekeen', .95],
      ['paketti_pinoon_01', 'Paketti pinoon 1', .95], ['paketti_pinoon_02', 'Paketti pinoon 2', .95]
    ]],
    ['Reen lähtö', [
      ['aisakello', 'Kulkuset', .9], ['pororeen_lahto', 'Pororeen lähtö', 1]
    ]],
    ['Maisema', [['talvituuli_loop', 'Talvituuli', 1]]]
  ];
  let audition = null;

  function stopPreview() {
    if (!audition) return;
    const previous = audition;
    audition = null;
    previous.button.textContent = 'Kuuntele';
    previous.button.setAttribute('aria-label', 'Kuuntele – ' + previous.label);
    previous.voice?.source.stop();
  }

  async function listen(button, name, label, level) {
    const same = audition?.button === button;
    stopPreview();
    if (same) return;
    const current = {button, label, voice:null};
    audition = current;
    button.textContent = 'Pysäytä';
    button.setAttribute('aria-label', 'Pysäytä – ' + label);
    status.textContent = '';
    try {
      const ready = await sound.preparePreview(name);
      if (audition !== current) return;
      if (ready && dialog.open && !document.hidden) current.voice = sound.play(name, level);
      if (!current.voice) throw new Error();
      current.voice.source.addEventListener('ended', () => {
        if (audition !== current) return;
        current.voice = null;
        stopPreview();
      }, {once:true});
    } catch {
      if (audition === current) {
        stopPreview();
        status.textContent = 'Äänen toisto ei onnistunut. Kokeile kuuntelua uudelleen.';
      }
    }
  }

  function buildRows() {
    for (const [title, samples] of groups) {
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

  get('openMixer').onclick = () => {
    if (!rows.childElementCount) buildRows();
    status.textContent = '';
    dialog.showModal();
  };
  get('closeMixer').onclick = () => dialog.close();
  dialog.addEventListener('close', stopPreview);
  window.addEventListener('pagehide', stopPreview);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopPreview(); });
  get('exportLevels').onclick = () => {
    const source = 'window.LAHJAREKI_AANITASOT = ' + JSON.stringify(sound.sampleLevels, null, 2) + ';\n';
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
}
