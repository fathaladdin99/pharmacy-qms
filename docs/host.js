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

  let transport = null;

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

  const audioEngine = window.QmsAudio.createAudioEngine({
    getSettings: () => ({
      lang: langSelect.value,
      digitMode: digitModeSelect.value,
      repeat: Number(repeatSelect.value) || 1,
      voiceSource: voiceSourceSelect.value,
      voiceName: voiceSelect.value,
      rate: Number(rateRange.value) || 0.95,
    }),
  });

  function populateVoices() {
    if (!('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    const saved = localStorage.getItem('qms_voice') || '';

    const malayVoices = voices.filter(window.QmsAudio.isMalayVoice);
    const otherVoices = voices.filter((v) => !window.QmsAudio.isMalayVoice(v));
    const sorted = [...malayVoices, ...otherVoices];

    voiceSelect.innerHTML = '<option value="">Auto (Malay Malaysia ms-MY)</option>';
    sorted.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.name;
      const star = window.QmsAudio.isMalayVoice(v) ? '★ ' : '';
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

  async function activateHostAudio() {
    audioBanner.classList.add('active');
    audioTitle.textContent = 'Bluetooth Speaker Audio: Active';
    audioDesc.textContent = 'Host is ready. All incoming patient calls will be announced through your connected speaker.';
    enableAudioBtn.textContent = 'Audio Active ✓';
    await audioEngine.activate();
  }

  enableAudioBtn.addEventListener('click', activateHostAudio);

  testAudioBtn.addEventListener('click', async () => {
    if (!audioEngine.isActive()) {
      await activateHostAudio();
    }
    audioEngine.enqueue({ counter: 2, number: '101' });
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
        audioEngine.enqueue(payload.call);
      },
      onOoc(payload) {
        flashCard(payload.ooc.counter);
        audioEngine.enqueue({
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
