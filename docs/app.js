(() => {
  const numberInput = document.getElementById('numberInput');
  const fToggleBtn = document.getElementById('fToggleBtn');
  const quickNextWrap = document.getElementById('quickNextWrap');
  const quickNextGrid = document.getElementById('quickNextGrid');
  const callBtn = document.getElementById('callBtn');
  const recallBtn = document.getElementById('recallBtn');
  const nextBtn = document.getElementById('nextBtn');
  const oocBtn = document.getElementById('oocBtn');
  const toast = document.getElementById('toast');
  const connPill = document.getElementById('connPill');
  const connText = document.getElementById('connText');
  const liveC2 = document.getElementById('liveC2');
  const liveC3 = document.getElementById('liveC3');
  const counterBtns = document.querySelectorAll('.counter-btn');
  const callerAudioBanner = document.getElementById('callerAudioBanner');
  const callerAudioTitle = document.getElementById('callerAudioTitle');
  const callerAudioDesc = document.getElementById('callerAudioDesc');
  const callerAudioBtn = document.getElementById('callerAudioBtn');
  const callerTestAudioBtn = document.getElementById('callerTestAudioBtn');

  const audioEngine = window.QmsAudio.createAudioEngine();

  let selectedCounter = Number(localStorage.getItem('qms_counter')) || 2;
  if (![2, 3].includes(selectedCounter)) selectedCounter = 2;

  let fPrefixEnabled = localStorage.getItem('qms_f_prefix') !== 'false';

  let currentState = {
    counters: {
      2: { currentNumber: null },
      3: { currentNumber: null },
    },
  };

  let toastTimer = null;

  function showToast(message, type = 'success') {
    toast.textContent = message;
    toast.className = `toast show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.className = 'toast';
    }, 3000);
  }

  function setFToggle(active) {
    fPrefixEnabled = Boolean(active);
    localStorage.setItem('qms_f_prefix', String(fPrefixEnabled));
    fToggleBtn.classList.toggle('active', fPrefixEnabled);
    fToggleBtn.setAttribute('aria-pressed', String(fPrefixEnabled));
  }

  function formatQueueNumber(raw) {
    let cleaned = String(raw || '').trim().toUpperCase();
    if (!cleaned) return '';

    // Apply F prefix if toggle is active and user only entered digits
    if (fPrefixEnabled && /^\d+$/.test(cleaned)) {
      cleaned = `F${cleaned}`;
    }

    // Pad trailing digits to at least 3 digits (e.g. 7 -> 007, F7 -> F007, F25 -> F025)
    const match = cleaned.match(/^([A-Z-]*)(\d+)$/);
    if (match) {
      const prefix = match[1];
      const digits = match[2].padStart(3, '0');
      return `${prefix}${digits}`;
    }
    return cleaned;
  }

  function getNextNumbers(baseStr, count = 5) {
    const match = String(baseStr || '').match(/^([A-Z-]*)(\d+)$/);
    if (!match) return [];
    const prefix = match[1];
    const startNum = Number(match[2]);
    const width = Math.max(3, match[2].length);
    const list = [];
    for (let i = 1; i <= count; i += 1) {
      list.push(`${prefix}${String(startNum + i).padStart(width, '0')}`);
    }
    return list;
  }

  function renderQuickNext() {
    const typed = numberInput.value.trim();
    const base = typed ? formatQueueNumber(typed) : currentState.counters[selectedCounter]?.currentNumber;
    const nextList = getNextNumbers(base, 5);

    if (nextList.length === 0) {
      quickNextWrap.style.display = 'none';
      quickNextGrid.innerHTML = '';
      return;
    }

    quickNextWrap.style.display = 'block';
    quickNextGrid.innerHTML = '';
    nextList.forEach((num) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quick-chip';
      btn.textContent = num;
      btn.addEventListener('click', () => callNumber(num, true));
      quickNextGrid.appendChild(btn);
    });
  }

  function setCounter(id) {
    selectedCounter = id;
    localStorage.setItem('qms_counter', String(id));
    counterBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.counter) === id);
    });
    renderQuickNext();
  }

  function renderLiveState(state) {
    currentState = state;
    liveC2.textContent = state.counters[2]?.currentNumber || '—';
    liveC3.textContent = state.counters[3]?.currentNumber || '—';
    renderQuickNext();
  }

  let transport = null;

  async function callNumber(numStr, alreadyFormatted = false) {
    const formatted = alreadyFormatted ? String(numStr || '').trim().toUpperCase() : formatQueueNumber(numStr);
    if (!formatted) {
      showToast('Please enter a patient number first.', 'error');
      numberInput.focus();
      return;
    }

    callBtn.disabled = true;
    try {
      const call = await transport.sendCall(selectedCounter, formatted);
      const label = selectedCounter === 2 ? 'Kaunter 2 Farmasi' : 'Kaunter 3 Farmasi';
      showToast(`Called ${call.number} → ${label}`, 'success');
      numberInput.value = '';
      renderQuickNext();
    } catch (err) {
      showToast(err.message || 'Failed to call number', 'error');
    } finally {
      callBtn.disabled = false;
    }
  }

  async function sendOocAlert() {
    oocBtn.disabled = true;
    try {
      await transport.sendOoc(selectedCounter);
      const label = selectedCounter === 2 ? 'Kaunter 2 Farmasi' : 'Kaunter 3 Farmasi';
      showToast(`O O C alert sent for ${label}!`, 'error');
    } catch (err) {
      showToast(err.message || 'Failed to send O O C alert', 'error');
    } finally {
      oocBtn.disabled = false;
    }
  }

  fToggleBtn.addEventListener('click', () => {
    setFToggle(!fPrefixEnabled);
    renderQuickNext();
  });

  counterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setCounter(Number(btn.dataset.counter));
    });
  });

  document.querySelectorAll('.key-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.key;
      const action = btn.dataset.action;
      if (key !== undefined) {
        if (numberInput.value.length < 12) {
          numberInput.value += key;
        }
      } else if (action === 'back') {
        numberInput.value = numberInput.value.slice(0, -1);
      } else if (action === 'clear') {
        numberInput.value = '';
      }
      renderQuickNext();
    });
  });

  numberInput.addEventListener('input', renderQuickNext);

  numberInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      callNumber(numberInput.value);
    }
  });

  callBtn.addEventListener('click', () => callNumber(numberInput.value));
  oocBtn.addEventListener('click', sendOocAlert);

  recallBtn.addEventListener('click', () => {
    const last = currentState.counters[selectedCounter]?.currentNumber;
    if (!last) {
      showToast('No previous number for this counter yet.', 'error');
      return;
    }
    callNumber(last, true);
  });

  nextBtn.addEventListener('click', () => {
    const last = currentState.counters[selectedCounter]?.currentNumber;
    const nextList = getNextNumbers(last, 1);
    if (nextList.length > 0) {
      callNumber(nextList[0], true);
    } else {
      const fallback = numberInput.value.trim() || '1';
      callNumber(fallback);
    }
  });

  callerAudioBtn.addEventListener('click', async () => {
    if (audioEngine.isActive()) {
      audioEngine.deactivate();
      callerAudioBanner.classList.remove('active');
      callerAudioTitle.textContent = 'Host Speaker: Off';
      callerAudioDesc.textContent = "Turn on to announce calls on this phone's Bluetooth speaker while using Caller Mode.";
      callerAudioBtn.textContent = 'Enable Speaker';
      callerTestAudioBtn.style.display = 'none';
      return;
    }

    callerAudioBanner.classList.add('active');
    callerAudioTitle.textContent = 'Host Speaker: Active ✓';
    callerAudioDesc.textContent = 'All incoming calls (and OOC alerts) will play through your Bluetooth speaker.';
    callerAudioBtn.textContent = 'Turn Off';
    callerTestAudioBtn.style.display = 'inline-flex';
    await audioEngine.activate();
  });

  callerTestAudioBtn.addEventListener('click', () => {
    if (audioEngine.isActive()) {
      audioEngine.enqueue({ counter: selectedCounter, number: 'F007' });
    }
  });

  function connectTransport() {
    transport = window.QmsTransport.connect({
      onStatus(connected) {
        connPill.className = connected ? 'status-pill connected' : 'status-pill disconnected';
        connText.textContent = connected ? 'Connected' : 'Reconnecting...';
      },
      onInit(state) {
        renderLiveState(state);
      },
      onCall(payload) {
        renderLiveState(payload.state);
        audioEngine.enqueue(payload.call);
      },
      onOoc(payload) {
        audioEngine.enqueue({
          counter: payload.ooc.counter,
          number: 'OOC',
          isOoc: true,
        });
      },
      onClear(payload) {
        renderLiveState(payload.state);
      },
    });
  }

  setFToggle(fPrefixEnabled);
  setCounter(selectedCounter);
  connectTransport();
})();
