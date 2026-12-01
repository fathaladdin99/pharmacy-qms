(() => {
  const numberInput = document.getElementById('numberInput');
  const callBtn = document.getElementById('callBtn');
  const recallBtn = document.getElementById('recallBtn');
  const nextBtn = document.getElementById('nextBtn');
  const toast = document.getElementById('toast');
  const connPill = document.getElementById('connPill');
  const connText = document.getElementById('connText');
  const liveC2 = document.getElementById('liveC2');
  const liveC3 = document.getElementById('liveC3');
  const counterBtns = document.querySelectorAll('.counter-btn');

  let selectedCounter = Number(localStorage.getItem('qms_counter')) || 2;
  if (![2, 3].includes(selectedCounter)) selectedCounter = 2;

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

  function setCounter(id) {
    selectedCounter = id;
    localStorage.setItem('qms_counter', String(id));
    counterBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.counter) === id);
    });
  }

  function renderLiveState(state) {
    currentState = state;
    liveC2.textContent = state.counters[2]?.currentNumber || '—';
    liveC3.textContent = state.counters[3]?.currentNumber || '—';
  }

  async function callNumber(numStr) {
    const cleaned = String(numStr || '').trim().toUpperCase();
    if (!cleaned) {
      showToast('Please enter a patient number first.', 'error');
      numberInput.focus();
      return;
    }

    callBtn.disabled = true;
    try {
      const res = await fetch('/api/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ counter: selectedCounter, number: cleaned }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to call number', 'error');
        return;
      }
      const label = selectedCounter === 2 ? 'Kaunter 2 Farmasi' : 'Kaunter 3 Farmasi';
      showToast(`Called #${data.call.number} → ${label}`, 'success');
      numberInput.value = '';
    } catch {
      showToast('Network error. Check Wi-Fi connection.', 'error');
    } finally {
      callBtn.disabled = false;
    }
  }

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
    });
  });

  numberInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      callNumber(numberInput.value);
    }
  });

  callBtn.addEventListener('click', () => callNumber(numberInput.value));

  recallBtn.addEventListener('click', () => {
    const last = currentState.counters[selectedCounter]?.currentNumber;
    if (!last) {
      showToast('No previous number for this counter yet.', 'error');
      return;
    }
    callNumber(last);
  });

  nextBtn.addEventListener('click', () => {
    const last = currentState.counters[selectedCounter]?.currentNumber;
    const match = last ? String(last).match(/^(.*?)(\d+)$/) : null;
    if (match) {
      const prefix = match[1];
      const numPart = match[2];
      const nextNum = String(Number(numPart) + 1).padStart(numPart.length, '0');
      callNumber(`${prefix}${nextNum}`);
    } else {
      const fallback = numberInput.value.trim() || '1';
      callNumber(fallback);
    }
  });

  function connectSSE() {
    const es = new EventSource('/api/events');
    es.addEventListener('open', () => {
      connPill.className = 'status-pill connected';
      connText.textContent = 'Connected';
    });
    es.addEventListener('init', (e) => {
      renderLiveState(JSON.parse(e.data));
    });
    es.addEventListener('call', (e) => {
      const payload = JSON.parse(e.data);
      renderLiveState(payload.state);
    });
    es.addEventListener('clear', (e) => {
      const payload = JSON.parse(e.data);
      renderLiveState(payload.state);
    });
    es.onerror = () => {
      connPill.className = 'status-pill disconnected';
      connText.textContent = 'Reconnecting...';
    };
  }

  setCounter(selectedCounter);
  connectSSE();
})();
