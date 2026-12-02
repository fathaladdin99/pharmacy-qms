// Shared QMS transport: uses local Node API when on localhost/LAN,
// or fast HTTPS + SSE via ntfy.sh (port 443) when hosted statically (e.g. GitHub Pages).
window.QmsTransport = (() => {
  const isStaticHost =
    window.location.hostname.endsWith('github.io') ||
    window.location.protocol === 'file:' ||
    new URLSearchParams(window.location.search).get('mode') === 'cloud';

  const DEFAULT_ROOM = 'fathaladdin99-pharmacy-qms-v1';
  const room = new URLSearchParams(window.location.search).get('room') || DEFAULT_ROOM;
  const NTFY_BASE = 'https://ntfy.sh';
  const TOPIC = `qms-${room}`.replace(/[^a-zA-Z0-9_-]/g, '-');

  const emptyState = () => ({
    counters: {
      2: { name: 'Kaunter 2 Farmasi', currentNumber: null, updatedAt: null },
      3: { name: 'Kaunter 3 Farmasi', currentNumber: null, updatedAt: null },
    },
    history: [],
    seq: 0,
  });

  function createLocalTransport(handlers) {
    const es = new EventSource('/api/events');
    es.addEventListener('open', () => handlers.onStatus(true));
    es.addEventListener('init', (e) => handlers.onInit(JSON.parse(e.data)));
    es.addEventListener('call', (e) => handlers.onCall(JSON.parse(e.data)));
    es.addEventListener('ooc', (e) => handlers.onOoc && handlers.onOoc(JSON.parse(e.data)));
    es.addEventListener('clear', (e) => handlers.onClear(JSON.parse(e.data)));
    es.onerror = () => handlers.onStatus(false);

    return {
      mode: 'local',
      async sendCall(counter, number) {
        const res = await fetch('/api/call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ counter, number }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to call number');
        return data.call;
      },
      async sendOoc(counter) {
        const res = await fetch('/api/ooc', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ counter }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to send OOC');
        return data.ooc;
      },
      async clearBoard() {
        await fetch('/api/clear', { method: 'POST' });
      },
    };
  }

  function createCloudTransport(handlers) {
    let state = emptyState();
    const seenIds = new Set();

    function applyMessagePayload(payload) {
      if (!payload || typeof payload !== 'object') return null;
      if (payload.type === 'clear') {
        state = emptyState();
        return { kind: 'clear', state };
      }
      if (payload.type === 'ooc' && payload.ooc) {
        return { kind: 'ooc', ooc: payload.ooc, state };
      }
      if (payload.type === 'call' && payload.call) {
        const c = payload.call;
        state.seq = Math.max(state.seq || 0, c.seq || 0) + 1;
        state.counters[c.counter] = {
          name: c.counterName,
          currentNumber: c.number,
          updatedAt: c.calledAt,
        };
        state.history = [c, ...(state.history || [])].slice(0, 15);
        return { kind: 'call', call: c, state };
      }
      return null;
    }

    async function loadRecentState() {
      try {
        const res = await fetch(`${NTFY_BASE}/${TOPIC}/json?poll=1&since=12h`);
        if (res.ok) {
          const text = await res.text();
          const lines = text.trim().split('\n').filter(Boolean);
          for (const line of lines) {
            try {
              const envelope = JSON.parse(line);
              if (envelope.id) seenIds.add(envelope.id);
              if (envelope.event === 'message' && envelope.message) {
                applyMessagePayload(JSON.parse(envelope.message));
              }
            } catch {
              // Ignore malformed line
            }
          }
        }
      } catch {
        // Proceed with empty state if poll fails
      }
      handlers.onInit(state);
    }

    function connectSSE() {
      const es = new EventSource(`${NTFY_BASE}/${TOPIC}/sse`);

      es.addEventListener('open', () => {
        handlers.onStatus(true);
      });

      es.addEventListener('message', (e) => {
        try {
          const envelope = JSON.parse(e.data);
          if (envelope.id) {
            if (seenIds.has(envelope.id)) return;
            seenIds.add(envelope.id);
          }
          if (envelope.event !== 'message' || !envelope.message) return;
          const result = applyMessagePayload(JSON.parse(envelope.message));
          if (!result) return;
          if (result.kind === 'clear') {
            handlers.onClear({ state: result.state });
          } else if (result.kind === 'ooc') {
            if (handlers.onOoc) handlers.onOoc({ ooc: result.ooc, state: result.state });
          } else if (result.kind === 'call') {
            handlers.onCall({ call: result.call, state: result.state });
          }
        } catch {
          // Ignore malformed event
        }
      });

      es.onerror = () => {
        handlers.onStatus(false);
      };
    }

    loadRecentState().then(connectSSE);

    return {
      mode: 'cloud',
      async sendCall(counter, number) {
        const counterId = Number(counter);
        const cleaned = String(number || '').trim().toUpperCase();
        if (![2, 3].includes(counterId)) throw new Error('Counter must be 2 or 3');
        if (!cleaned || cleaned.length > 12 || !/^[A-Z0-9-]+$/.test(cleaned)) {
          throw new Error('Please enter a valid queue number (A-Z, 0-9, max 12 chars)');
        }

        const now = new Date().toISOString();
        const callEvent = {
          seq: (state.seq || 0) + 1,
          counter: counterId,
          counterName: counterId === 2 ? 'Kaunter 2 Farmasi' : 'Kaunter 3 Farmasi',
          number: cleaned,
          calledAt: now,
        };

        const res = await fetch(`${NTFY_BASE}/${TOPIC}`, {
          method: 'POST',
          body: JSON.stringify({ type: 'call', call: callEvent }),
        });
        if (!res.ok) {
          throw new Error('Failed to send call. Check internet connection.');
        }
        return callEvent;
      },
      async sendOoc(counter) {
        const counterId = Number(counter);
        if (![2, 3].includes(counterId)) throw new Error('Counter must be 2 or 3');
        const oocEvent = {
          counter: counterId,
          counterName: counterId === 2 ? 'Kaunter 2 Farmasi' : 'Kaunter 3 Farmasi',
          calledAt: new Date().toISOString(),
        };
        const res = await fetch(`${NTFY_BASE}/${TOPIC}`, {
          method: 'POST',
          body: JSON.stringify({ type: 'ooc', ooc: oocEvent }),
        });
        if (!res.ok) {
          throw new Error('Failed to send O O C alert. Check internet connection.');
        }
        return oocEvent;
      },
      async clearBoard() {
        await fetch(`${NTFY_BASE}/${TOPIC}`, {
          method: 'POST',
          body: JSON.stringify({ type: 'clear' }),
        });
      },
    };
  }

  return {
    isStaticHost,
    connect(handlers) {
      return isStaticHost ? createCloudTransport(handlers) : createLocalTransport(handlers);
    },
  };
})();
