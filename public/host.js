(() => {
  const audioBanner = document.getElementById('audioBanner');
  const audioTitle = document.getElementById('audioTitle');
  const audioDesc = document.getElementById('audioDesc');
  const enableAudioBtn = document.getElementById('enableAudioBtn');
  const testAudioBtn = document.getElementById('testAudioBtn');
  const clearBtn = document.getElementById('clearBtn');

  const connPill = document.getElementById('connPill');
  const connText = document.getElementById('connText');

  const cardC2 = document.getElementById('cardC2');
  const cardC3 = document.getElementById('cardC3');
  const numC2 = document.getElementById('numC2');
  const numC3 = document.getElementById('numC3');
  const timeC2 = document.getElementById('timeC2');
  const timeC3 = document.getElementById('timeC3');
  const historyList = document.getElementById('historyList');
  const lanUrlsEl = document.getElementById('lanUrls');

  const langSelect = document.getElementById('langSelect');
  const digitModeSelect = document.getElementById('digitModeSelect');
  const repeatSelect = document.getElementById('repeatSelect');
  const voiceSourceSelect = document.getElementById('voiceSourceSelect');
  const voiceSelect = document.getElementById('voiceSelect');
  const voiceHint = document.getElementById('voiceHint');
  const rateRange = document.getElementById('rateRange');
  const rateVal = document.getElementById('rateVal');

  let audioCtx = null;
  let audioEnabled = false;
  let wakeLock = null;
  let transport = null;
  const audioQueue = [];
  let isSpeaking = false;
  const ttsAudio = new Audio();
  ttsAudio.preload = 'auto';

  // Load saved settings
  langSelect.value = localStorage.getItem('qms_lang') || 'ms';
  digitModeSelect.value = localStorage.getItem('qms_digit_mode') || 'digits';
  repeatSelect.value = localStorage.getItem('qms_repeat') || '1';
  voiceSourceSelect.value = localStorage.getItem('qms_voice_source') || 'cloud';
  rateRange.value = localStorage.getItem('qms_rate') || '0.95';
  rateVal.textContent = rateRange.value;

  langSelect.addEventListener('change', () => localStorage.setItem('qms_lang', langSelect.value));
  digitModeSelect.addEventListener('change', () => localStorage.setItem('qms_digit_mode', digitModeSelect.value));
  repeatSelect.addEventListener('change', () => localStorage.setItem('qms_repeat', repeatSelect.value));
  voiceSourceSelect.addEventListener('change', () => localStorage.setItem('qms_voice_source', voiceSourceSelect.value));
  voiceSelect.addEventListener('change', () => localStorage.setItem('qms_voice', voiceSelect.value));
  rateRange.addEventListener('input', () => {
    rateVal.textContent = rateRange.value;
    localStorage.setItem('qms_rate', rateRange.value);
  });

  function isMalayVoice(v) {
    const lang = (v.lang || '').toLowerCase();
    const name = (v.name || '').toLowerCase();
    return (
      lang === 'ms-my' ||
      lang === 'ms_my' ||
      lang.startsWith('ms') ||
      name.includes('malay') ||
      name.includes('malaysia') ||
      name.includes('yasmin') ||
      name.includes('osman')
    );
  }

  function populateVoices() {
    if (!('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    const saved = localStorage.getItem('qms_voice') || '';

    const malayVoices = voices.filter(isMalayVoice);
    const otherVoices = voices.filter((v) => !isMalayVoice(v));
    const sorted = [...malayVoices, ...otherVoices];

    voiceSelect.innerHTML = '<option value="">Auto (Malay Malaysia ms-MY)</option>';
    sorted.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.name;
      const star = isMalayVoice(v) ? '★ ' : '';
      opt.textContent = `${star}${v.name} (${v.lang})`;
      if (v.name === saved) opt.selected = true;
      voiceSelect.appendChild(opt);
    });

    if (voiceHint) {
      if (malayVoices.length > 0) {
        voiceHint.textContent = `Malaysian voice ready: ${malayVoices[0].name}`;
        voiceHint.style.color = '#15803d';
      } else {
        voiceHint.textContent =
          'No Malaysian (ms-MY) voice found on this browser. Tip: Open in Microsoft Edge for free Malaysian Female (Yasmin) & Male (Osman) voices, or install Bahasa Melayu (Malaysia) in Android TTS settings.';
        voiceHint.style.color = '#b45309';
      }
    }
  }

  if ('speechSynthesis' in window) {
    populateVoices();
    window.speechSynthesis.onvoiceschanged = populateVoices;
  }

  async function requestWakeLock() {
    if ('wakeLock' in navigator && !wakeLock) {
      try {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => {
          wakeLock = null;
        });
      } catch {
        // Ignore if not supported or denied
      }
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && audioEnabled) {
      requestWakeLock();
    }
  });

  function ensureAudioContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      return audioCtx.resume();
    }
    return Promise.resolve();
  }

  function playChime() {
    return new Promise((resolve) => {
      if (!audioCtx) {
        resolve();
        return;
      }
      const now = audioCtx.currentTime;
      const notes = [
        { freq: 659.25, start: 0, dur: 0.22 },    // E5
        { freq: 523.25, start: 0.22, dur: 0.35 }, // C5
      ];
      notes.forEach((n) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, now + n.start);
        gain.gain.setValueAtTime(0.001, now + n.start);
        gain.gain.exponentialRampToValueAtTime(0.35, now + n.start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.dur + 0.02);
      });
      setTimeout(resolve, 620);
    });
  }

  function formatNumberForSpeech(numStr) {
    const clean = String(numStr).trim();
    if (digitModeSelect.value === 'digits') {
      return clean.split('').join(' ');
    }
    return clean.replace(/([A-Za-z]+)(\d+)/g, '$1 $2');
  }

  function buildUtterances(call) {
    const lang = langSelect.value;
    const msCounter = call.counter === 2 ? 'Kaunter Dua Farmasi' : 'Kaunter Tiga Farmasi';
    const enCounter = call.counter === 2 ? 'Pharmacy Counter Two' : 'Pharmacy Counter Three';

    if (call.isOoc) {
      const phrases = [];
      if (lang === 'ms' || lang === 'both') {
        phrases.push({ text: 'O, O, C.', langHint: 'ms' });
        phrases.push({ text: `O, O, C, ${msCounter}.`, langHint: 'ms' });
      }
      if (lang === 'en' || lang === 'both') {
        phrases.push({ text: 'O, O, C.', langHint: 'en' });
        phrases.push({ text: `O, O, C, ${enCounter}.`, langHint: 'en' });
      }
      return phrases;
    }

    const numText = formatNumberForSpeech(call.number);
    const phrases = [];
    if (lang === 'ms' || lang === 'both') {
      phrases.push({
        text: `${numText}, ${msCounter}.`,
        langHint: 'ms',
      });
    }
    if (lang === 'en' || lang === 'both') {
      phrases.push({
        text: `Queue number ${numText}, please proceed to ${enCounter}.`,
        langHint: 'en',
      });
    }
    return phrases;
  }

  function pickVoice(langHint) {
    const voices = window.speechSynthesis.getVoices();
    const chosenName = voiceSelect.value;
    if (chosenName) {
      const exact = voices.find((v) => v.name === chosenName);
      if (exact) return exact;
    }
    if (langHint === 'ms') {
      return (
        voices.find((v) => (v.lang || '').toLowerCase() === 'ms-my') ||
        voices.find(isMalayVoice) ||
        null
      );
    }
    return voices.find((v) => (v.lang || '').toLowerCase().startsWith('en')) || voices[0] || null;
  }

  function speakViaCloudAudio(text, langHint) {
    return new Promise((resolve, reject) => {
      const tl = langHint === 'ms' ? 'ms' : 'en';
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${tl}&client=tw-ob&q=${encodeURIComponent(text)}`;
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        ttsAudio.onended = null;
        ttsAudio.onerror = null;
        if (ok) resolve();
        else reject(new Error('Cloud TTS failed'));
      };
      ttsAudio.onended = () => done(true);
      ttsAudio.onerror = () => done(false);
      ttsAudio.src = url;
      ttsAudio.playbackRate = Number(rateRange.value) || 0.95;
      const playPromise = ttsAudio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => done(false));
      }
      setTimeout(() => done(true), 12000);
    });
  }

  function speakViaDeviceTTS(text, langHint) {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window)) {
        resolve();
        return;
      }
      const utter = new SpeechSynthesisUtterance(text);
      const voice = pickVoice(langHint);
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = langHint === 'ms' ? 'ms-MY' : 'en-US';
      }
      utter.rate = Number(rateRange.value) || 0.95;
      utter.volume = 1;
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      window.speechSynthesis.speak(utter);
    });
  }

  async function speakPhrase(text, langHint) {
    if (voiceSourceSelect.value === 'cloud') {
      try {
        await speakViaCloudAudio(text, langHint);
        return;
      } catch {
        // Fall back to device TTS if cloud audio fails
      }
    }
    await speakViaDeviceTTS(text, langHint);
  }

  async function processAudioQueue() {
    if (isSpeaking || !audioEnabled) return;
    const nextCall = audioQueue.shift();
    if (!nextCall) return;

    isSpeaking = true;
    try {
      await ensureAudioContext();
      await playChime();
      const repeats = Number(repeatSelect.value) || 1;
      const phrases = buildUtterances(nextCall);
      for (let r = 0; r < repeats; r += 1) {
        for (const p of phrases) {
          await speakPhrase(p.text, p.langHint);
        }
      }
    } finally {
      isSpeaking = false;
      if (audioQueue.length > 0) {
        processAudioQueue();
      }
    }
  }

  function enqueueCall(call) {
    if (!audioEnabled) return;
    audioQueue.push(call);
    processAudioQueue();
  }

  async function activateHostAudio() {
    // Synchronously unlock HTMLAudioElement inside the user gesture for Android 12
    try {
      ttsAudio.src =
        'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
      await ttsAudio.play();
    } catch {
      // Ignore unlock error; we will still try cloud/device TTS
    }

    await ensureAudioContext();
    audioEnabled = true;
    audioBanner.classList.add('active');
    audioTitle.textContent = 'Bluetooth Speaker Audio: Active';
    audioDesc.textContent = 'Host is ready. All incoming patient calls will be announced through your connected speaker.';
    enableAudioBtn.textContent = 'Audio Active ✓';
    requestWakeLock();

    await playChime();
    await speakPhrase('Sistem giliran farmasi sedia.', 'ms');
  }

  enableAudioBtn.addEventListener('click', activateHostAudio);

  testAudioBtn.addEventListener('click', async () => {
    if (!audioEnabled) {
      await activateHostAudio();
    }
    enqueueCall({ counter: 2, number: '101' });
  });

  clearBtn.addEventListener('click', async () => {
    if (transport) await transport.clearBoard();
  });

  function formatTime(iso) {
    if (!iso) return 'Waiting for call...';
    const d = new Date(iso);
    return `Called at ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
  }

  function flashCard(counterId) {
    const el = counterId === 2 ? cardC2 : cardC3;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 2200);
  }

  function renderState(state) {
    const c2 = state.counters[2];
    const c3 = state.counters[3];

    numC2.textContent = c2?.currentNumber || '—';
    timeC2.textContent = formatTime(c2?.updatedAt);

    numC3.textContent = c3?.currentNumber || '—';
    timeC3.textContent = formatTime(c3?.updatedAt);

    if (!state.history || state.history.length === 0) {
      historyList.innerHTML = '<li class="history-item" style="color: var(--text-muted);">No calls yet.</li>';
      return;
    }

    historyList.innerHTML = state.history
      .map(
        (item) => `
        <li class="history-item">
          <span>
            <span class="history-num">#${item.number}</span>
            <span style="color: var(--text-muted); margin-left: 8px;">${item.counterName}</span>
          </span>
          <span style="font-size: 0.82rem; color: var(--text-muted);">
            ${new Date(item.calledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </li>
      `
      )
      .join('');
  }

  function connectTransport() {
    transport = window.QmsTransport.connect({
      onStatus(connected) {
        connPill.className = connected ? 'status-pill connected' : 'status-pill disconnected';
        connText.textContent = connected ? 'Connected' : 'Reconnecting...';
      },
      onInit(state) {
        renderState(state);
      },
      onCall(payload) {
        renderState(payload.state);
        flashCard(payload.call.counter);
        enqueueCall(payload.call);
      },
      onOoc(payload) {
        flashCard(payload.ooc.counter);
        enqueueCall({
          counter: payload.ooc.counter,
          number: 'OOC',
          isOoc: true,
        });
      },
      onClear(payload) {
        renderState(payload.state);
      },
    });
  }

  async function loadLanInfo() {
    if (window.QmsTransport.isStaticHost) {
      const callerUrl = new URL('../', window.location.href).href;
      lanUrlsEl.innerHTML = `<div>${callerUrl}</div>`;
      return;
    }
    try {
      const res = await fetch('/api/info');
      const info = await res.json();
      if (info.lanUrls && info.lanUrls.length > 0) {
        lanUrlsEl.innerHTML = info.lanUrls.map((u) => `<div>${u}</div>`).join('');
      } else {
        lanUrlsEl.textContent = window.location.origin;
      }
    } catch {
      lanUrlsEl.textContent = window.location.origin;
    }
  }

  connectTransport();
  loadLanInfo();
})();
