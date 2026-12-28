/* 마이크 녹음 → 음 인식(Basic Pitch, Spotify, Apache-2.0, TensorFlow.js) 도우미. 처음 마이크 버튼을 켤 때만 불러온다. */
(function () {
  'use strict';
  const BASE = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');
  let engine = null;
  const loadScript = src => new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = BASE + src; s.onload = ok; s.onerror = () => no(new Error('load ' + src)); document.head.appendChild(s);
  });
  const SRRec = {
    // 엔진(TF.js + 모델 0.9MB)을 불러온다
    load() {
      if (engine) return engine;
      engine = (async () => {
        await loadScript('tf.min.js'); await loadScript('bp.js');
        await tf.ready();
        const model = tf.loadGraphModel(BASE + 'model.json');
        return new BasicPitchLib.BasicPitch(model);
      })();
      engine.catch(() => { engine = null; });
      return engine;
    },
    // 마이크 권한만 미리 받아 둔다 (바로 닫는다)
    async permission() {
      const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      st.getTracks().forEach(t => t.stop());
    },
    // 녹음 시작. 반환값의 stop()을 부르면 { pcm, rate, t0 } (t0: 첫 샘플의 performance.now() 시각, ms)
    async start() {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      if (ctx.state !== 'running') { try { await ctx.resume(); } catch (e) { /* 무시 */ } }
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const mute = ctx.createGain(); mute.gain.value = 0;
      const chunks = []; let n = 0, t0 = 0;
      proc.onaudioprocess = e => {
        if (!chunks.length) t0 = performance.now() - (e.inputBuffer.length / ctx.sampleRate) * 1000 - (ctx.baseLatency || 0) * 1000;
        const d = e.inputBuffer.getChannelData(0); chunks.push(new Float32Array(d)); n += d.length;
      };
      src.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
      return {
        rate: ctx.sampleRate,
        stop() {
          try { proc.onaudioprocess = null; src.disconnect(); proc.disconnect(); mute.disconnect(); } catch (e) { /* 무시 */ }
          stream.getTracks().forEach(t => t.stop());
          try { ctx.close(); } catch (e) { /* 무시 */ }
          const pcm = new Float32Array(n); let o = 0; chunks.forEach(c => { pcm.set(c, o); o += c.length; });
          return { pcm, rate: ctx.sampleRate, t0 };
        }
      };
    },
    // 22050Hz로 줄인다 (구간 평균으로 간단히 저역 통과)
    resample(pcm, rate) {
      const R = 22050; if (rate === R) return pcm;
      const r = rate / R, len = Math.floor(pcm.length / r), out = new Float32Array(len);
      for (let i = 0; i < len; i++) {
        const a = i * r, b = a + r, i0 = Math.floor(a), i1 = Math.min(pcm.length, Math.ceil(b));
        let s = 0; for (let k = i0; k < i1; k++) s += pcm[k];
        out[i] = s / Math.max(1, i1 - i0);
      }
      return out;
    },
    // 녹음 → 음표 목록 [{ t(초), dur, midi, amp }]
    async transcribe(pcm, rate, onProgress, opt) {
      opt = opt || {};
      const bp = await SRRec.load();
      const x = SRRec.resample(pcm, rate);
      const F = [], O = [];
      await bp.evaluateModel(x, (f, o) => { F.push(...f); O.push(...o); }, p => onProgress && onProgress(p));
      const ev = BasicPitchLib.outputToNotesPoly(F, O, opt.onset || 0.7, opt.frame || 0.4, opt.minLen || 10, true, null, null, false, 11);
      return BasicPitchLib.noteFramesToTime(ev).map(n => ({ t: n.startTimeSeconds, dur: n.durationSeconds, midi: n.pitchMidi, amp: n.amplitude })).sort((a, b) => a.t - b.t);
    }
  };
  window.SRRec = SRRec;
})();
