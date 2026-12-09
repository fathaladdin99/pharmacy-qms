// Shared QMS Audio Engine: chime, Cloud Malay TTS, Device TTS, Android 12 audio unlock & WakeLock.
window.QmsAudio = (() => {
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

  function readDefaultSettings() {
    return {
      lang: localStorage.getItem('qms_lang') || 'ms',
      digitMode: localStorage.getItem('qms_digit_mode') || 'digits',
      repeat: Number(localStorage.getItem('qms_repeat')) || 1,
      voiceSource: localStorage.getItem('qms_voice_source') || 'cloud',
      voiceName: localStorage.getItem('qms_voice') || '',
      rate: Number(localStorage.getItem('qms_rate')) || 0.95,
    };
  }

  function createAudioEngine(options = {}) {
    const getSettings = options.getSettings || readDefaultSettings;

    let audioCtx = null;
    let audioEnabled = false;
    let wakeLock = null;
    const audioQueue = [];
    let isSpeaking = false;
    const ttsAudio = new Audio();
    ttsAudio.preload = 'auto';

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

    function releaseWakeLock() {
      if (wakeLock) {
        try {
          wakeLock.release();
        } catch {
          // Ignore
        }
        wakeLock = null;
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

    function formatNumberForSpeech(numStr, digitMode) {
      const clean = String(numStr).trim();
      if (digitMode === 'digits') {
        return clean.split('').join(' ');
      }
      return clean.replace(/([A-Za-z]+)(\d+)/g, '$1 $2');
    }

    function buildUtterances(call) {
      const { lang, digitMode } = getSettings();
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

      const numText = formatNumberForSpeech(call.number, digitMode);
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
      const { voiceName } = getSettings();
      if (voiceName) {
        const exact = voices.find((v) => v.name === voiceName);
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
        const { rate } = getSettings();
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
        ttsAudio.playbackRate = rate || 0.95;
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
        const { rate } = getSettings();
        const utter = new SpeechSynthesisUtterance(text);
        const voice = pickVoice(langHint);
        if (voice) {
          utter.voice = voice;
          utter.lang = voice.lang;
        } else {
          utter.lang = langHint === 'ms' ? 'ms-MY' : 'en-US';
        }
        utter.rate = rate || 0.95;
        utter.volume = 1;
        utter.onend = () => resolve();
        utter.onerror = () => resolve();
        window.speechSynthesis.speak(utter);
      });
    }

    async function speakPhrase(text, langHint) {
      const { voiceSource } = getSettings();
      if (voiceSource === 'cloud') {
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
        const { repeat } = getSettings();
        const repeats = Number(repeat) || 1;
        const phrases = buildUtterances(nextCall);
        for (let r = 0; r < repeats; r += 1) {
          for (const p of phrases) {
            if (!audioEnabled) break;
            await speakPhrase(p.text, p.langHint);
          }
        }
      } finally {
        isSpeaking = false;
        if (audioEnabled && audioQueue.length > 0) {
          processAudioQueue();
        }
      }
    }

    function enqueue(call) {
      if (!audioEnabled) return;
      audioQueue.push(call);
      processAudioQueue();
    }

    async function activate() {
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
      requestWakeLock();

      await playChime();
      await speakPhrase('Sistem giliran farmasi sedia.', 'ms');
    }

    function deactivate() {
      audioEnabled = false;
      audioQueue.length = 0;
      try {
        ttsAudio.pause();
      } catch {
        // Ignore
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      releaseWakeLock();
    }

    return {
      activate,
      deactivate,
      enqueue,
      isActive: () => audioEnabled,
    };
  }

  return {
    isMalayVoice,
    createAudioEngine,
  };
})();
