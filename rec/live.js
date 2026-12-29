/* 실시간 채음. 마이크 소리를 스펙트럼으로 바로 분석해 지금 들리는 음을 알려 준다.
   SRLive.listen(cb) → 마이크를 열고 매 프레임 cb(stableMidis[], rms)를 부른다. 반환값 핸들의 stop()으로 끈다.
   SRLive.open() → 테스트 화면. */
(function () {
  'use strict';
  const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const nm = m => NAMES[m % 12] + (Math.floor(m / 12) - 1);

  async function listen(cb, info) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const AC = window.AudioContext || window.webkitAudioContext; const ctx = new AC();
    try { await ctx.resume(); } catch (e) { /* 무시 */ }
    const an = ctx.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0; an.minDecibels = -120; an.maxDecibels = 0;
    ctx.createMediaStreamSource(stream).connect(an);
    const h = { on: true, sr: ctx.sampleRate, stop() { if (!h.on) return; h.on = false; try { stream.getTracks().forEach(t => t.stop()); ctx.close(); } catch (e) { /* 무시 */ } } };
    const sr = ctx.sampleRate, N = an.frequencyBinCount, hz = sr / an.fftSize;
    const db = new Float32Array(N), amp = new Float32Array(N), wav = new Float32Array(an.fftSize);
    let cand = [], ms = 0; const hist = {}, a1now = {};
    const peakAt = (f, w) => { const lo = Math.max(1, Math.floor(f * Math.pow(2, -w / 12) / hz)), hi = Math.min(N - 2, Math.ceil(f * Math.pow(2, w / 12) / hz)); let m = 0; for (let i = lo; i <= hi; i++) if (amp[i] > m) m = amp[i]; return m; };
    // 악보가 요구하는 음 하나를 직접 확인한다: {ok: 기본음이 주변 잡음보다 확실히 튐, onset: 방금 새로 쳤음}
    function noiseAround(f) {
      const lo = Math.max(1, Math.floor(f * Math.pow(2, -3 / 12) / hz)), hi = Math.min(N - 2, Math.ceil(f * Math.pow(2, 3 / 12) / hz));
      const cl = Math.floor(f * Math.pow(2, -0.6 / 12) / hz), ch = Math.ceil(f * Math.pow(2, 0.6 / 12) / hz), v = [];
      for (let i = lo; i <= hi; i++) if (i < cl || i > ch) v.push(amp[i]);
      if (!v.length) return 1e-9; v.sort((x, y) => x - y); return v[v.length >> 1] + 1e-9;
    }
    h.test = function (m, exempt) {
      const f = 440 * Math.pow(2, (m - 69) / 12), a1 = a1now[m] || 0;
      const p1 = a1 / noiseAround(f);
      let ok = p1 >= 8;
      if (ok) { // 진짜 피아노 음이면 기본음이 배음들보다 너무 약하지 않다: 건반 '툭' 소리나 위 음의 배음만 있는 경우를 거른다
        let mh = 0; for (let k = 2; k <= 4; k++) { const fh = f * k; if (fh > sr / 2.2) break; const v = peakAt(fh, .3); if (v > mh) mh = v; }
        if (a1 < 0.3 * mh) ok = false;
      }
      // 아래에서 울리는 음의 2·3·4배음이 이 음처럼 보일 수 있다: 그 음이 더 세게 울리고 악보에도 없으면 제외
      const AL = [[12, 1.0], [19, 1.5], [24, 2.0]];
      for (let k = 0; ok && k < AL.length; k++) {
        const lm = m - AL[k][0]; if (lm < 36 || (exempt && exempt(lm))) continue;
        const lo = a1now[lm] || 0; if (lo >= AL[k][1] * a1 && lo / noiseAround(f / Math.pow(2, AL[k][0] / 12)) >= 3) ok = false;
      }
      const r = hist[m] || [], prev = r.slice(0, -1); let mn = Infinity; for (let i = Math.max(0, prev.length - 6); i < prev.length; i++) if (prev[i] < mn) mn = prev[i];
      const onset = ok && (mn === Infinity || a1 >= 1.5 * mn);
      return { ok, onset, p1 };
    };
    function frame() {
      if (!h.on) return;
      const t0 = performance.now();
      an.getFloatTimeDomainData(wav); let e = 0; for (let i = 0; i < wav.length; i += 8) e += wav[i] * wav[i]; const rms = Math.sqrt(e / (wav.length / 8));
      an.getFloatFrequencyData(db); for (let i = 0; i < N; i++) amp[i] = Math.pow(10, db[i] / 20);
      // 36~96 모든 음의 기본음 세기를 매 프레임 기록(최근 8프레임): 타격(갑자기 커짐) 감지에 쓴다
      for (let m = 36; m <= 96; m++) { const f = 440 * Math.pow(2, (m - 69) / 12); if (f > sr / 2.4) break; const a = peakAt(f, .3); let r = hist[m]; if (!r) r = hist[m] = []; r.push(a); if (r.length > 8) r.shift(); a1now[m] = a; }
      const notes = [];
      if (rms > 0.004) {
        const sal = {};
        for (let m = 36; m <= 96; m++) {
          const f = 440 * Math.pow(2, (m - 69) / 12); if (f * 1.01 > sr / 2.4) break;
          const wt = [1, .7, .5, .35, .25]; let s = 0, a1 = 0, mxh = 0;
          for (let k = 1; k <= 5; k++) { const fh = f * k; if (fh > sr / 2.2) break; const a = peakAt(fh, .3); if (k === 1) a1 = a; if (a > mxh) mxh = a; s += wt[k - 1] * a; }
          sal[m] = a1 >= 0.3 * mxh ? s : 0; // 기본음이 없으면 (위 음의 배음일 뿐이면) 후보 제외
        }
        for (let m = 37; m < 96; m++) if (sal[m] && (sal[m - 1] > sal[m] || sal[m + 1] > sal[m])) sal[m] = 0; // 바로 옆 반음보다 약하면 번짐으로 보고 제외
        let first = 0;
        for (let k = 0; k < 5; k++) {
          let bm = 0, bs = 0; for (const m in sal) if (sal[m] > bs) { bs = sal[m]; bm = +m; }
          if (!bm) break; if (!first) first = bs; if (bs < first * 0.4 || bs < 1e-4) break;
          notes.push(bm);
          for (let q = 2; q <= 6; q++) { const mm = bm + Math.round(12 * Math.log2(q)); if (sal[mm] !== undefined) sal[mm] *= 0.15; }
          sal[bm] = 0;
        }
        notes.sort((a, b) => a - b);
      }
      const stable = notes.filter(n => cand.indexOf(n) >= 0); // 2프레임 연속 잡힌 음만 인정(깜빡임 줄이기)
      cand = notes;
      ms = ms * 0.9 + (performance.now() - t0) * 0.1;
      try { cb(stable, rms, { ms, sr, win: an.fftSize / sr * 1000 }, h); } catch (err) { /* 무시 */ }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return h;
  }

  // ---------- 테스트 화면 ----------
  let ov = null, run = null;
  function css() {
    if (document.getElementById('liveCss')) return;
    const s = document.createElement('style'); s.id = 'liveCss';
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
  function stopRun() { if (run) { run.stop(); run = null; } }
  function open() {
    if (ov) return; css();
    const scoring = !!(window.SRApp && window.SRApp.liveScoreOn && window.SRApp.liveScoreOn());
    ov = document.createElement('div'); ov.id = 'liveT';
    ov.innerHTML = '<div style="display:flex;gap:8px;flex-wrap:wrap"><button id="lvGo">시작</button><button id="lvClr">기록 지우기</button><button id="lvX" style="margin-left:auto">닫기</button></div>' +
      '<button id="lvSc" style="background:#1d3a6b;border-color:#3d74d6">' + (scoring ? '악보 채점 끄기' : '악보 채점 켜기 (맞으면 파란 음표)') + '</button>' +
      '<div class="big" id="lvNow">–</div><div class="meter"><i id="lvLv"></i></div><div class="st" id="lvSt">시작을 누르고 피아노를 쳐 봐. 소리를 키울수록 잘 잡혀.</div><div class="hist" id="lvH"></div>';
    document.body.appendChild(ov);
    const $ = id => document.getElementById(id);
    const close = () => { stopRun(); if (ov) ov.remove(); ov = null; };
    $('lvX').onclick = close;
    $('lvClr').onclick = () => { $('lvH').innerHTML = ''; };
    $('lvSc').onclick = () => { stopRun(); const app = window.SRApp; ov.remove(); ov = null; if (app && app.liveScore) app.liveScore(!(app.liveScoreOn && app.liveScoreOn())); };
    $('lvGo').onclick = async () => {
      if (run) { stopRun(); $('lvGo').textContent = '시작'; return; }
      $('lvSt').textContent = '마이크 켜는 중…';
      let prev = [];
      try {
        run = await listen((stable, rms, inf) => {
          $('lvLv').style.width = Math.min(100, Math.max(0, 100 + 28 * Math.log10(rms + 1e-6))) + '%';
          $('lvNow').textContent = stable.length ? stable.map(nm).join(' ') : '–';
          const on = stable.filter(n => prev.indexOf(n) < 0);
          if (on.length) {
            const d = document.createElement('div'), now = new Date();
            d.textContent = ('0' + now.getMinutes()).slice(-2) + ':' + ('0' + now.getSeconds()).slice(-2) + '  ' + stable.map(nm).join(' ');
            $('lvH').insertBefore(d, $('lvH').firstChild); while ($('lvH').childNodes.length > 40) $('lvH').lastChild.remove();
          }
          prev = stable;
          $('lvSt').textContent = '샘플레이트 ' + inf.sr + 'Hz · 분석 ' + inf.ms.toFixed(1) + 'ms/프레임 · 창 ' + Math.round(inf.win) + 'ms';
        });
        $('lvGo').textContent = '멈춤';
      } catch (e) { $('lvSt').textContent = '마이크를 못 켰어: ' + (e && e.name); }
    };
  }
  window.SRLive = { open, listen };
})();
