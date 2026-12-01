// Shared QMS transport: uses local Node API when on localhost/LAN,
// or free public MQTT-over-WebSocket broker when hosted statically (e.g. GitHub Pages).
window.QmsTransport = (() => {
  const isStaticHost =
    window.location.hostname.endsWith('github.io') ||
    window.location.protocol === 'file:' ||
    new URLSearchParams(window.location.search).get('mode') === 'cloud';

  const DEFAULT_ROOM = 'fathaladdin99-pharmacy-qms-v1';
  const room = new URLSearchParams(window.location.search).get('room') || DEFAULT_ROOM;
  const TOPIC_CALL = `qms/${room}/call`;
  const TOPIC_STATE = `qms/${room}/state`;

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
      async clearBoard() {
        await fetch('/api/clear', { method: 'POST' });
      },
    };
  }

  function createMqttTransport(handlers) {
    let state = emptyState();
    let client = null;
    let initDelivered = false;

    function connect() {
      if (typeof window.mqtt === 'undefined') {
        handlers.onStatus(false);
        return;
      }

      client = window.mqtt.connect('wss://broker.emqx.io:8084/mqtt', {
        clientId: `qms_${Math.random().toString(16).slice(2, 10)}`,
        clean: true,
        reconnectPeriod: 3000,
      });

      client.on('connect', () => {
        handlers.onStatus(true);
        client.subscribe([TOPIC_STATE, TOPIC_CALL], { qos: 1 });
        setTimeout(() => {
          if (!initDelivered) {
            initDelivered = true;
            handlers.onInit(state);
          }
        }, 600);
      });

      client.on('reconnect', () => handlers.onStatus(false));
      client.on('close', () => handlers.onStatus(false));
      client.on('offline', () => handlers.onStatus(false));

      client.on('message', (topic, message) => {
        try {
          const payload = JSON.parse(message.toString());
          if (topic === TOPIC_STATE) {
            state = payload;
            initDelivered = true;
            handlers.onInit(state);
          } else if (topic === TOPIC_CALL) {
            if (payload.type === 'clear') {
              state = payload.state;
              handlers.onClear({ state });
            } else if (payload.call && payload.state) {
              state = payload.state;
              handlers.onCall(payload);
            }
          }
        } catch {
          // Ignore malformed messages
        }
      });
    }

    connect();

    return {
      mode: 'cloud',
      async sendCall(counter, number) {
        if (!client || !client.connected) {
          throw new Error('Connecting to cloud... please try again in a moment.');
        }
        const counterId = Number(counter);
        const cleaned = String(number || '').trim().toUpperCase();
        if (![2, 3].includes(counterId)) throw new Error('Counter must be 2 or 3');
        if (!cleaned || cleaned.length > 12 || !/^[A-Z0-9-]+$/.test(cleaned)) {
          throw new Error('Please enter a valid queue number (A-Z, 0-9, max 12 chars)');
        }

        const now = new Date().toISOString();
        state.seq = (state.seq || 0) + 1;
        state.counters[counterId] = {
          name: counterId === 2 ? 'Kaunter 2 Farmasi' : 'Kaunter 3 Farmasi',
          currentNumber: cleaned,
          updatedAt: now,
        };

        const callEvent = {
          seq: state.seq,
          counter: counterId,
          counterName: state.counters[counterId].name,
          number: cleaned,
          calledAt: now,
        };

        state.history = [callEvent, ...(state.history || [])].slice(0, 15);

        client.publish(TOPIC_STATE, JSON.stringify(state), { qos: 1, retain: true });
        client.publish(TOPIC_CALL, JSON.stringify({ call: callEvent, state }), { qos: 1 });
        return callEvent;
      },
      async clearBoard() {
        if (!client || !client.connected) return;
        state = emptyState();
        client.publish(TOPIC_STATE, JSON.stringify(state), { qos: 1, retain: true });
        client.publish(TOPIC_CALL, JSON.stringify({ type: 'clear', state }), { qos: 1 });
      },
    };
  }

  return {
    isStaticHost,
    connect(handlers) {
      return isStaticHost ? createMqttTransport(handlers) : createLocalTransport(handlers);
    },
  };
})();
