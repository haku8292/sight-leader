/* 실시간 채음 테스트 (임시). 마이크 소리를 스펙트럼으로 바로 분석해 지금 들리는 음 이름을 보여 준다. 악보와는 연결되지 않는다. */
(function () {
  'use strict';
  const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const nm = m => NAMES[m % 12] + (Math.floor(m / 12) - 1);
  let ov = null, run = null;
  function css() {
    const s = document.createElement('style');
    s.textContent = '#liveT{position:fixed;inset:0;z-index:99999;background:#14100c;color:#f3e9d8;font:15px/1.4 -apple-system,system-ui,sans-serif;display:flex;flex-direction:column;padding:14px;gap:10px;touch-action:manipulation}' +
      '#liveT button{font:inherit;color:#f3e9d8;background:#3a2c20;border:1px solid #6b5238;border-radius:10px;padding:10px 14px}' +
      '#liveT .big{font-size:44px;font-weight:700;min-height:56px;letter-spacing:.02em;color:#ff7a45}' +
      '#liveT .hist{font-size:17px;opacity:.85;flex:1;overflow:auto;word-break:keep-all}' +
      '#liveT .hist div{padding:3px 0;border-bottom:1px solid #2b2218}' +
      '#liveT .meter{height:8px;background:#2b2218;border-radius:4px;overflow:hidden}' +
      '#liveT .meter i{display:block;height:100%;width:0;background:#ff7a45}' +
      '#liveT .st{font-size:12px;opacity:.65}';
    document.head.appendChild(s);
  }
  function open() {
    if (ov) return; css();
    ov = document.createElement('div'); ov.id = 'liveT';
    ov.innerHTML = '<div style="display:flex;gap:8px"><button id="lvGo">시작</button><button id="lvClr">기록 지우기</button><button id="lvX" style="margin-left:auto">닫기</button></div>' +
      '<div class="big" id="lvNow">–</div><div class="meter"><i id="lvLv"></i></div><div class="st" id="lvSt">시작을 누르고 피아노를 쳐 봐. 소리를 키울수록 잘 잡혀.</div><div class="hist" id="lvH"></div>';
    document.body.appendChild(ov);
    const $ = id => document.getElementById(id);
    $('lvX').onclick = () => { stop(); ov.remove(); ov = null; };
    $('lvClr').onclick = () => { $('lvH').innerHTML = ''; };
    $('lvGo').onclick = () => { if (run) { stop(); $('lvGo').textContent = '시작'; } else go($); };
  }
  function stop() { if (!run) return; run.on = false; try { run.stream.getTracks().forEach(t => t.stop()); run.ctx.close(); } catch (e) { /* 무시 */ } run = null; }
  async function go($) {
    $('lvSt').textContent = '마이크 켜는 중…';
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (e) { $('lvSt').textContent = '마이크를 못 켰어: ' + (e && e.name); return; }
    const AC = window.AudioContext || window.webkitAudioContext; const ctx = new AC();
    try { await ctx.resume(); } catch (e) { /* 무시 */ }
    const an = ctx.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0; an.minDecibels = -120; an.maxDecibels = 0;
    ctx.createMediaStreamSource(stream).connect(an);
    const r = run = { on: true, ctx, stream }; $('lvGo').textContent = '멈춤';
    const sr = ctx.sampleRate, N = an.frequencyBinCount, hz = sr / an.fftSize;
    const db = new Float32Array(N), amp = new Float32Array(N), wav = new Float32Array(an.fftSize);
    let prev = [], cand = [], held = {}, lastT = 0, ms = 0;
    const binOf = f => f / hz;
    const peakAt = (f, w) => { const lo = Math.max(1, Math.floor(binOf(f * Math.pow(2, -w / 12)))), hi = Math.min(N - 2, Math.ceil(binOf(f * Math.pow(2, w / 12)))); let m = 0; for (let i = lo; i <= hi; i++) if (amp[i] > m) m = amp[i]; return m; };
    function frame() {
      if (!r.on) return;
      const t0 = performance.now();
      an.getFloatTimeDomainData(wav); let e = 0; for (let i = 0; i < wav.length; i += 8) e += wav[i] * wav[i]; const rms = Math.sqrt(e / (wav.length / 8));
      $('lvLv').style.width = Math.min(100, Math.max(0, 100 + 20 * Math.log10(rms + 1e-6) * 1.4)) + '%';
      an.getFloatFrequencyData(db); let mx = -200; for (let i = 0; i < N; i++) { amp[i] = Math.pow(10, db[i] / 20); if (db[i] > mx) mx = db[i]; }
      const notes = [];
      if (rms > 0.004) {
        const sal = {}; for (let m = 36; m <= 96; m++) {
          const f = 440 * Math.pow(2, (m - 69) / 12); if (f * 1.01 > sr / 2.4) break;
          const wt = [1, .7, .5, .35, .25]; let s = 0, a1 = 0, mxh = 0;
          for (let h = 1; h <= 5; h++) { const fh = f * h; if (fh > sr / 2.2) break; const a = peakAt(fh, .3); if (h === 1) a1 = a; if (a > mxh) mxh = a; s += wt[h - 1] * a; }
          sal[m] = a1 >= 0.3 * mxh ? s : 0; // 기본음이 없으면 (위 음의 배음일 뿐이면) 후보 제외
        }
        for (let m = 37; m < 96; m++) if (sal[m] && (sal[m - 1] > sal[m] || sal[m + 1] > sal[m])) sal[m] = 0; // 바로 옆 반음보다 약하면 번짐으로 보고 제외
        // 가장 센 음부터 고르고, 그 음의 배음 쪽 에너지는 지운 뒤 다음 음을 찾는다
        let first = 0;
        for (let k = 0; k < 5; k++) {
          let bm = 0, bs = 0; for (const m in sal) if (sal[m] > bs) { bs = sal[m]; bm = +m; }
          if (!bm) break; if (!first) first = bs; if (bs < first * 0.4 || bs < 1e-4) break;
          notes.push(bm);
          for (let h = 2; h <= 6; h++) { const mm = bm + Math.round(12 * Math.log2(h)); if (sal[mm] !== undefined) sal[mm] *= 0.15; }
          sal[bm] = 0;
        }
        notes.sort((a, b) => a - b);
      }
      // 2프레임 연속 잡힌 음만 인정(깜빡임 줄이기)
      const stable = notes.filter(n => cand.indexOf(n) >= 0);
      cand = notes;
      $('lvNow').textContent = stable.length ? stable.map(nm).join(' ') : '–';
      const on = stable.filter(n => prev.indexOf(n) < 0);
      if (on.length) {
        const d = document.createElement('div'), now = new Date();
        d.textContent = ('0' + now.getMinutes()).slice(-2) + ':' + ('0' + now.getSeconds()).slice(-2) + '  ' + stable.map(nm).join(' ');
        $('lvH').insertBefore(d, $('lvH').firstChild); while ($('lvH').childNodes.length > 40) $('lvH').lastChild.remove();
      }
      prev = stable;
      ms = ms * 0.9 + (performance.now() - t0) * 0.1;
      $('lvSt').textContent = '샘플레이트 ' + sr + 'Hz · 분석 ' + ms.toFixed(1) + 'ms/프레임 · 창 ' + Math.round(an.fftSize / sr * 1000) + 'ms';
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  // 버전 글자를 2초 안에 5번 누르면 열린다
  window.SRLive = { open };
})();
