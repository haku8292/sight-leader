/* 초견 트레이너: 화면, 악보 그리기, 소리, 재생 */
(function () {
  'use strict';
  const SR = window.SR;
  const S = 10; // 오선 한 칸(px)
  const $ = id => document.getElementById(id);
  const LETTERS = SR.LETTERS;

  // ---------- 상태 ----------
  const state = {
    key: { letter: 'C', accidental: 'none', mode: 'major' },
    level: 1,
    bpm: 72,
    hands: { rh: true, lh: true },
    style: 'mozart',
    piece: null
  };
  const STORE = 'sr-trainer-v1';

  const TEMPI = [['Grave',40],['Largo',46],['Lento',52],['Larghetto',56],['Adagio',60],['Adagietto',66],['Andante',72],['Andantino',80],['Maestoso',88],['Moderato',96],['Allegretto',108],['Allegro',132],['Vivace',160],['Presto',184],['Prestissimo',208]];
  let tdSyncHook = null; // 템포 휠을 현재 state.bpm에 맞춘다 (곡이 템포를 자동으로 정할 때)
  const nearestTempo = v => TEMPI.reduce((b, t, i) => Math.abs(t[1] - v) < Math.abs(TEMPI[b][1] - v) ? i : b, 0);
  function loadPrefs() {
    try {
      const d = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!d) return;
      if (d.key && LETTERS.includes(d.key.letter) && (d.key.mode === 'major' || d.key.mode === 'minor')) {
        state.key = SR.normalizeKey({ letter: d.key.letter, accidental: d.key.accidental || 'none', mode: d.key.mode });
      }
      if (d.tier >= 1 && d.tier <= 4) state.level = d.tier | 0;
      else if (d.level >= 1 && d.level <= 7) state.level = [1, 1, 2, 2, 3, 3, 4][(d.level | 0) - 1]; // 예전 7단계 저장값 변환
      if (d.bpm >= 30 && d.bpm <= 208) state.bpm = TEMPI[nearestTempo(d.bpm)][1];
      if (d.style && SR.STYLES[d.style]) state.style = d.style;
      if (d.hands && (d.hands.rh || d.hands.lh)) state.hands = { rh: !!d.hands.rh, lh: !!d.hands.lh };
    } catch (e) { /* 저장소를 쓸 수 없어도 동작한다 */ }
  }
  function savePrefs() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ key: state.key, tier: state.level, bpm: state.bpm, hands: state.hands, style: state.style }));
    } catch (e) { /* 무시 */ }
  }

  // ---------- 악보 도형 ----------
  const TREBLE = 'M3.5 24.5 C3.5 9 3.5 -12 2.2 -29 C1.4 -38.5 5.8 -43.5 9.2 -38 C12.8 -32 7.5 -22 -1.5 -16 C-11.5 -9 -14 3 -7.5 8.5 C-1 13.5 9.5 11.5 10.8 3 C12 -5.5 4.2 -10.2 -1.8 -5.2 C-5.5 -1.8 -4 4.8 1 5.2';
  const TREBLE_HOOK = 'M3.5 24.5 C3.5 31 -3.8 33 -5 27.5';
  const BASS = 'M0 -2.5 C7 -9 17 -5.5 16 4 C15 14 6 24 -9 31';

  const SHARP_POS = { treble: [38, 35, 39, 36, 33, 37, 34], bass: [24, 21, 25, 22, 19, 23, 20] };
  const FLAT_POS = { treble: [34, 37, 33, 36, 32, 35, 31], bass: [20, 23, 19, 22, 18, 21, 17] };

  const f1 = n => Math.round(n * 10) / 10;

  function sharp(cx, cy) {
    return `<g stroke="currentColor" fill="none" stroke-linecap="butt">` +
      `<path d="M${f1(cx - 2.4)} ${f1(cy - 10)}V${f1(cy + 8)}M${f1(cx + 2.4)} ${f1(cy - 8)}V${f1(cy + 10)}" stroke-width="1"/>` +
      `<path d="M${f1(cx - 4.6)} ${f1(cy - 1)}L${f1(cx + 4.6)} ${f1(cy - 4)}M${f1(cx - 4.6)} ${f1(cy + 5)}L${f1(cx + 4.6)} ${f1(cy + 2)}" stroke-width="2.2"/></g>`;
  }
  function flat(cx, cy) {
    return `<g stroke="currentColor" fill="none" stroke-linecap="round">` +
      `<path d="M${f1(cx - 2.6)} ${f1(cy - 10.5)}V${f1(cy + 4.2)}" stroke-width="1.2"/>` +
      `<path d="M${f1(cx - 2.6)} ${f1(cy + 4.2)}C${f1(cx + 5.5)} ${f1(cy - 0.5)} ${f1(cx + 5.5)} ${f1(cy - 6.8)} ${f1(cx - 2.6)} ${f1(cy - 3.2)}" stroke-width="1.5"/></g>`;
  }
  function natural(cx, cy) {
    return `<g stroke="currentColor" fill="none">` +
      `<path d="M${f1(cx - 2.4)} ${f1(cy - 10)}V${f1(cy + 3.6)}M${f1(cx + 2.4)} ${f1(cy - 3.6)}V${f1(cy + 10)}" stroke-width="1"/>` +
      `<path d="M${f1(cx - 2.4)} ${f1(cy - 2.2)}L${f1(cx + 2.4)} ${f1(cy - 3.6)}M${f1(cx - 2.4)} ${f1(cy + 3.6)}L${f1(cx + 2.4)} ${f1(cy + 2.2)}" stroke-width="1.9"/></g>`;
  }
  function accGlyph(alter, cx, cy) {
    if (alter === 1) return sharp(cx, cy);
    if (alter === -1) return flat(cx, cy);
    return natural(cx, cy);
  }
  function noteHead(x, y, hollow) {
    const common = `cx="${f1(x)}" cy="${f1(y)}" rx="6" ry="4.3" transform="rotate(-20 ${f1(x)} ${f1(y)})"`;
    return hollow
      ? `<ellipse ${common} fill="none" stroke="currentColor" stroke-width="1.6"/>`
      : `<ellipse ${common} fill="currentColor"/>`;
  }
  const line = (x1, y1, x2, y2, w) => `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="currentColor" stroke-width="${w}"/>`;

  // ---------- 악보 그리기 ----------
  let layout = null;

  function staffSpec(clef, yTop) {
    const b = clef === 'treble' ? 30 : 18;
    const mid = clef === 'treble' ? 34 : 22;
    return { clef, yTop, b, mid, yOf: p => (yTop + 40) - (p - b) * S / 2 };
  }

  // 박 위치 → x (마디 시작 x 기준). 재생 막대도 같은 식을 쓴다.
  const xOfBeat = (barX0, W, beat, N, wp) => {
    if (!wp) return barX0 + 30 + beat * ((W - 54) / (N || 3));
    const bs = wp.bs, xs = wp.xs;
    let j = 0; while (j < bs.length - 2 && beat > bs[j + 1]) j++;
    const t = bs[j + 1] > bs[j] ? Math.max(0, Math.min(1, (beat - bs[j]) / (bs[j + 1] - bs[j]))) : 0;
    return barX0 + 30 + xs[j] + t * (xs[j + 1] - xs[j]);
  };
  // 임시표가 붙은 음표는 왼쪽에 임시표 자리(앞 음표와의 간격 약 23px)가 있어야 앞 음표와 겹치지 않는다.
  // 16분음표 같은 빠른 구간은 박 위치에 비례해 놓으면 간격이 그보다 좁으므로, 그 구간만 넓히고 나머지를 줄여 마디 폭은 그대로 둔다.
  // 두 손과 재생 막대가 같은 가로 위치를 써야 하므로 마디 단위로 한 번 계산한다. 늘릴 구간이 없으면 null(원래의 비례 배치)
  const ACC_NEED = 23;
  function barWarp(dbar, sigAlters, W, N) {
    const accAt = new Set(), beats = new Set([0, N]);
    ['rh', 'lh'].forEach(h => {
      const st = {};
      (dbar[h] || []).forEach(ev => {
        beats.add(ev.beat);
        if (ev.rest || !ev.notes || !ev.notes.length) return;
        ev.notes.map(n => ({ n, pos: n.oct * 7 + n.li })).sort((p, q) => q.pos - p.pos).forEach(o => {
          const k = o.n.li + ':' + o.n.oct, cur = k in st ? st[k] : sigAlters[o.n.li];
          if (cur !== o.n.alter) { accAt.add(ev.beat); st[k] = o.n.alter; }
        });
      });
    });
    if (!accAt.size) return null;
    const bs = [...beats].sort((p, q) => p - q), avail = W - 54, k = avail / N;
    const base = [], need = [];
    for (let j = 0; j + 1 < bs.length; j++) { base.push((bs[j + 1] - bs[j]) * k); need.push(accAt.has(bs[j + 1]) ? ACC_NEED : 0); }
    if (!base.some((b, j) => need[j] > b + 0.01)) return null;
    const w = base.map((b, j) => Math.max(b, need[j]));
    const tight = w.map((x, j) => need[j] > base[j] + 0.01);
    const C = w.reduce((s, x, j) => s + (tight[j] ? x : 0), 0), F = base.reduce((s, x, j) => s + (tight[j] ? 0 : x), 0);
    let ws;
    if (F > 0 && avail - C > F * 0.45) ws = w.map((x, j) => (tight[j] ? x : x * (avail - C) / F));
    else { const T = w.reduce((s, x) => s + x, 0); ws = w.map(x => x * avail / T); }
    const xs = [0]; ws.forEach(x => xs.push(xs[xs.length - 1] + x));
    return { bs, xs };
  }

  function restGlyph(it, spec) {
    const { yTop } = spec;
    const x = it.x, yc = yTop + 2 * S, d = it.ev.dur;
    const dot = (d === 1.5 || d === 0.75) ? `<circle cx="${f1(x + 9)}" cy="${f1(yc - 2)}" r="1.6" fill="currentColor"/>` : '';
    if (d === 3 || d === 4) return `<rect x="${f1(x - 7)}" y="${f1(yTop + S)}" width="14" height="5" fill="currentColor"/>`;
    if (d === 2) return `<rect x="${f1(x - 7)}" y="${f1(yc - 5)}" width="14" height="5" fill="currentColor"/>`;
    if (d === 1 || d === 1.5 || Math.abs(d - 2 / 3) < 1e-6) {
      return `<g transform="translate(${f1(x)} ${f1(yc)})"><path d="M-2.5 -10 L3 -3.5 L-2.5 1.5 L2.5 7 C-2.5 5 -5 9 -2 13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/></g>` + dot;
    }
    const dots = d <= 0.25 + 1e-9 ? 2 : 1;
    let o = `<g transform="translate(${f1(x)} ${f1(yc)})" fill="currentColor" stroke="currentColor">`;
    for (let k = 0; k < dots; k++) o += `<circle cx="${-3 - k * 2}" cy="${-4 + k * 6}" r="2.1" stroke="none"/>`;
    o += `<path d="M4 -6 L${-2 - (dots - 1) * 2} ${12 + (dots - 1) * 2}" stroke-width="1.8" fill="none"/>`;
    o += `<path d="M-3 -2 Q2 -2 4 -6" stroke-width="1.6" fill="none"/></g>`;
    return o + dot;
  }

  const flagPath = (sx, tip, up, n) => {
    let o = '';
    for (let k = 0; k < n; k++) {
      const dy = k * 6.5;
      o += `<path transform="translate(${f1(sx)} ${f1(tip)}) scale(1 ${up ? 1 : -1}) translate(0 ${dy})" d="M0 0 C1 7 10 9 9 19 C9 13 3 10 0 8 Z" fill="currentColor"/>`;
    }
    return o;
  };

  // 한 손의 한 마디를 그린다. 쉼표, 점음표, 16분음표 보, 꼬리, 2도 화음을 지원한다.
  function drawBarHand(events, spec, barX0, W, sigAlters, N, gl, tag, wp) {
    const { b, mid, yOf } = spec;
    const accState = {};
    const stateOf = (li, oct) => { const k = li + ':' + oct; return k in accState ? accState[k] : sigAlters[li]; };
    let out = '';

    const info = events.map(ev => {
      const x = xOfBeat(barX0, W, ev.beat, N, wp);
      if (ev.rest || !ev.notes.length) return { ev, x, rest: true };
      const notes = ev.notes.map(n => ({ n, pos: n.oct * 7 + n.li })).sort((a, c) => c.pos - a.pos);
      const accs = [];
      notes.forEach(o => {
        if (stateOf(o.n.li, o.n.oct) !== o.n.alter) {
          accs.push(o);
          accState[o.n.li + ':' + o.n.oct] = o.n.alter;
        }
      });
      const avg = notes.reduce((s, o) => s + o.pos, 0) / notes.length;
      return { ev, x, notes, accs, avg };
    });

    // 보 묶음: 같은 박 안에서 이어지는 8분/16분음표
    const groups = [];
    for (let i = 0; i < info.length; i++) {
      const it = info[i];
      if (it.rest) continue;
      const g = [it];
      while (it && g[g.length - 1].ev.dur < 0.6) {
        const last = g[g.length - 1], nx = info[info.indexOf(last) + 1];
        if (nx && !nx.rest && nx.ev.dur < 0.6 && Math.abs(nx.ev.beat - (last.ev.beat + last.ev.dur)) < 1e-6 && Math.floor((nx.ev.beat + 1e-6) / gl) === Math.floor((last.ev.beat + 1e-6) / gl)) g.push(nx); else break;
      }
      if (g.length > 1) { i = info.indexOf(g[g.length - 1]); }
      groups.push(g);
    }
    groups.forEach(g => { const up = g.reduce((s, it) => s + it.avg, 0) / g.length < mid; g.forEach(it => { it.up = up; }); });

    // 2도 화음의 음표 머리 옮기기
    info.forEach(it => {
      if (it.rest) return;
      const asc = it.notes.slice().reverse(); // 낮은 음부터
      it.shift = new Map();
      if (it.up) {
        for (let k = 1; k < asc.length; k++) if (asc[k].pos - asc[k - 1].pos === 1 && !it.shift.get(asc[k - 1])) it.shift.set(asc[k], 11);
      } else {
        for (let k = asc.length - 2; k >= 0; k--) if (asc[k + 1].pos - asc[k].pos === 1 && !it.shift.get(asc[k + 1])) it.shift.set(asc[k], -11);
      }
      it.leftExtra = [...it.shift.values()].some(v => v < 0) ? 11 : 0;
      it.rightExtra = [...it.shift.values()].some(v => v > 0) ? 11 : 0;
      it.ys = it.notes.map(o => yOf(o.pos));
    });

    // 임시표 (위에서 아래로, 겹치면 왼쪽 열로)
    info.forEach(it => {
      if (it.rest) return;
      const lastPos = [];
      it.accs.forEach(o => {
        let col = 0;
        while (lastPos[col] !== undefined && Math.abs(lastPos[col] - o.pos) < 6) col++;
        lastPos[col] = o.pos;
        out += accGlyph(o.n.alter, it.x - 12 - it.leftExtra - col * 10.5, yOf(o.pos));
      });
    });

    // 보조선
    info.forEach(it => {
      if (it.rest) return;
      const set = new Set();
      it.notes.forEach(o => {
        if (o.pos <= b - 2) {
          const lowest = o.pos % 2 === 0 ? o.pos : o.pos + 1;
          for (let p = b - 2; p >= lowest; p -= 2) set.add(p);
        }
        if (o.pos >= b + 10) {
          const highest = o.pos % 2 === 0 ? o.pos : o.pos - 1;
          for (let p = b + 10; p <= highest; p += 2) set.add(p);
        }
      });
      set.forEach(p => { out += line(it.x - 9 - it.leftExtra, yOf(p), it.x + 9 + it.rightExtra, yOf(p), 1.2); });
    });

    // 음표 머리, 점, 쉼표
    info.forEach((it, ei) => {
      if (it.rest) { out += restGlyph(it, spec); return; }
      const hollow = it.ev.dur >= 2;
      const dotted = [3, 1.5, 0.75].includes(it.ev.dur);
      it.notes.forEach(o => {
        const y = yOf(o.pos);
        const nx = it.x + (it.shift.get(o) || 0);
        out += tag ? `<g class="nh" data-k="${tag}:${ei}:${it.ev.notes.indexOf(o.n)}">` + noteHead(nx, y, hollow) + '</g>' : noteHead(nx, y, hollow);
        if (dotted) {
          const dy = ((o.pos - b) % 2 === 0) ? -S / 2 : 0;
          out += `<circle cx="${f1(it.x + 11 + it.rightExtra)}" cy="${f1(y + dy)}" r="1.6" fill="currentColor"/>`;
        }
      });
    });

    // 기둥, 보, 꼬리
    groups.forEach(g => {
      const up = g[0].up;
      const sx = it => (up ? it.x + 5.3 : it.x - 5.3);
      const tops = g.map(it => Math.min(...it.ys)), bots = g.map(it => Math.max(...it.ys));
      let tip = up ? Math.min(...tops) - 3.5 * S : Math.max(...bots) + 3.5 * S;
      tip = up ? Math.min(tip, yOf(mid)) : Math.max(tip, yOf(mid));
      if (g[0].ev.dur >= 4) return; // 온음표는 기둥이 없다
      g.forEach((it, k) => { out += line(sx(it), up ? bots[k] : tops[k], sx(it), tip, 1.3); });
      g.forEach(it => { it.stemX = sx(it); it.stemUp = up; it.beamY = g.length > 1 ? tip + (up ? 2.1 : -2.1) : tip; }); // 셋잇단 '3'을 보(기둥 끝) 위치에 맞추기 위해 기억
      if (g.length === 1) {
        const d = g[0].ev.dur;
        const nFlag = d <= 0.25 + 1e-9 ? 2 : d < 0.6 ? 1 : 0; // 셋잇단 8분(1/3)은 꼬리 1개, 16분(1/6)은 2개, 4분 셋잇단(2/3)은 없음
        if (nFlag) out += flagPath(sx(g[0]), tip, up, nFlag);
        return;
      }
      const off = up ? 2.1 : -2.1;
      out += `<line x1="${f1(sx(g[0]) - 0.65)}" y1="${f1(tip + off)}" x2="${f1(sx(g[g.length - 1]) + 0.65)}" y2="${f1(tip + off)}" stroke="currentColor" stroke-width="4.2"/>`;
      const y2 = tip + off + (up ? 6.4 : -6.4);
      const two = g.map(it => it.ev.dur <= 0.25);
      const done = new Array(g.length).fill(false);
      for (let k = 0; k < g.length - 1; k++) {
        if (two[k] && two[k + 1]) {
          out += `<line x1="${f1(sx(g[k]) - 0.65)}" y1="${f1(y2)}" x2="${f1(sx(g[k + 1]) + 0.65)}" y2="${f1(y2)}" stroke="currentColor" stroke-width="3.6"/>`;
          done[k] = done[k + 1] = true;
        }
      }
      for (let k = 0; k < g.length; k++) {
        if (two[k] && !done[k]) {
          const dir = k < g.length - 1 ? 1 : -1;
          out += `<line x1="${f1(sx(g[k]))}" y1="${f1(y2)}" x2="${f1(sx(g[k]) + dir * 8)}" y2="${f1(y2)}" stroke="currentColor" stroke-width="3.6"/>`;
        }
      }
    });
    // 셋잇단음표: 한 박(또는 반 박) 안에서 이어지는 셋잇단 길이 음표 묶음 위/아래에 3을 표시
    const isTrip = d => Math.abs(d * 4 - Math.round(d * 4)) > 1e-6;
    for (let ci = 0; ci < info.length;) {
      if (!isTrip(info[ci].ev.dur)) { ci++; continue; }
      const bk = Math.floor(info[ci].ev.beat + 1e-6);
      const chunk = []; let sum = 0, cj = ci;
      while (cj < info.length && isTrip(info[cj].ev.dur) && Math.floor(info[cj].ev.beat + 1e-6) === bk) {
        chunk.push(info[cj]); sum += info[cj].ev.dur; cj++;
        if (Math.abs(sum - 0.5) < 1e-6 || Math.abs(sum - 1) < 1e-6) break;
      }
      if (chunk.length && (Math.abs(sum - 0.5) < 1e-6 || Math.abs(sum - 1) < 1e-6)) {
        const nts = chunk.filter(c => !c.rest && c.beamY !== undefined);
        let cx = (chunk[0].x + chunk[chunk.length - 1].x) / 2, ty;
        if (nts.length) { // 묶음의 첫·끝 기둥 한가운데, 보(또는 기둥 끝)의 바깥쪽에 붙여서 표시
          const up = nts[0].stemUp;
          cx = (nts[0].stemX + nts[nts.length - 1].stemX) / 2;
          ty = up ? Math.min(...nts.map(c => c.beamY)) - 6 : Math.max(...nts.map(c => c.beamY)) + 13;
        } else ty = yOf(mid) - 20;
        out += `<text x="${f1(cx)}" y="${f1(ty)}" font-size="11.5" font-style="italic" font-weight="700" text-anchor="middle" fill="currentColor" font-family="Georgia, serif">3</text>`;
      }
      ci = Math.max(cj, ci + 1);
    }
    return out;
  }

  function keySigSvg(sig, spec, x0) {
    let out = '';
    const pos = (sig.type === 'sharp' ? SHARP_POS : FLAT_POS)[spec.clef];
    for (let i = 0; i < sig.count; i++) {
      const cx = x0 + i * 10 + 5;
      out += sig.type === 'sharp' ? sharp(cx, spec.yOf(pos[i])) : flat(cx, spec.yOf(pos[i]));
    }
    return out;
  }

  function staffLines(x1, x2, yTop) {
    let o = '';
    for (let i = 0; i < 5; i++) o += line(x1, yTop + i * S, x2, yTop + i * S, 1);
    return o;
  }

  let titleWide = '';
  // ---- 8va / 8vb (옥타브 기호) ----
  // 오른손: 보조선이 4개 이상 필요한 음(G6=MIDI 91 이상)이 나오면 그 대목을 한 옥타브 낮게 적고 8va로 표시.
  // 왼손: 보조선 4개 이상 아래(F1=MIDI 29 이하)면 한 옥타브 높게 적고 8vb로 표시.
  // 이어지는 음이 높은 편(오른손 G5 이상 / 왼손 G3 이하)이면 같은 기호 안에 넣고, 낮은 음이 섞이면 그 앞에서 끝낸다.
  const OTT = {
    rh: { dir: 1, trig: m => m.max >= 91, elig: m => m.min >= 72 && m.max >= 79, label: '8va' },
    lh: { dir: -1, trig: m => false, /* 왼손 8vb는 쓰지 않는다 (m.min <= 29였음) */ elig: m => m.max <= 55 && m.min <= 40, label: '8vb' }
  };
  function ottavaPlan(piece) {
    const disp = piece.bars.map(b => ({ rh: b.rh, lh: b.lh })), reg = piece.bars.map(() => ({ rh: [], lh: [] }));
    ['rh', 'lh'].forEach(hand => {
      const O = OTT[hand], flat = [];
      piece.bars.forEach((bar, bi) => bar[hand].forEach((ev, ei) => {
        const ms = (ev.notes || []).map(n => n.midi), rest = !ms.length;
        flat.push({ bi, ei, ev, rest, min: rest ? 0 : Math.min(...ms), max: rest ? 0 : Math.max(...ms) });
      }));
      const inReg = new Array(flat.length).fill(false), regions = [];
      flat.forEach((f, i) => {
        if (f.rest || inReg[i] || !O.trig(f) || !O.elig(f)) return;
        let l = i, r = i;
        for (;;) { let j = l - 1; while (j >= 0 && flat[j].rest) j--; if (j >= 0 && O.elig(flat[j])) l = j; else break; }
        for (;;) { let j = r + 1; while (j < flat.length && flat[j].rest) j++; if (j < flat.length && O.elig(flat[j])) r = j; else break; }
        for (let k = l; k <= r; k++) inReg[k] = true;
        regions.push([l, r]);
      });
      if (!regions.length) return;
      const copies = piece.bars.map(b => b[hand].slice());
      regions.forEach(([l, r]) => {
        for (let k = l; k <= r; k++) {
          const f = flat[k]; if (f.rest) continue;
          copies[f.bi][f.ei] = Object.assign({}, f.ev, { notes: f.ev.notes.map(n => Object.assign({}, n, { oct: n.oct - O.dir, midi: n.midi - 12 * O.dir })) });
        }
        for (let bi = flat[l].bi; bi <= flat[r].bi; bi++) {
          const idx = []; for (let k = l; k <= r; k++) if (flat[k].bi === bi) idx.push(flat[k].ei);
          if (!idx.length) { reg[bi][hand].push({ i0: 0, i1: -1, fromPrev: true, toNext: true }); continue; }
          reg[bi][hand].push({ i0: Math.min(...idx), i1: Math.max(...idx), fromPrev: flat[l].bi < bi, toNext: flat[r].bi > bi });
        }
      });
      copies.forEach((c, bi) => { disp[bi][hand] = c; });
    });
    return { disp, reg };
  }

  function render() { try { renderInner(); } finally { syncStyleCtl(); } }
  function renderInner() {
    const piece = state.piece;
    const sheet = $('sheet');
    const svg = $('score');
    if (!piece) return;
    const sig = piece.sig;
    const ott = ottavaPlan(piece); // 8va/8vb 적용된 표시용 음표
    // 위로 향한 기둥/보의 가장 높은 끝(y). drawBarHand 의 보 묶음·기둥 방향·기둥 길이 규칙과 같게 계산한다
    const stemTipTop = (events, spec) => {
      const { mid, yOf } = spec, N0 = piece.beats || 3, gl = piece.comp ? 1.5 : N0 >= 4 ? 2 : N0 === 2 ? 2 : 1;
      const has = ev => !ev.rest && ev.notes && ev.notes.length;
      const avgOf = ev => ev.notes.reduce((s, n) => s + n.oct * 7 + n.li, 0) / ev.notes.length;
      let top = Infinity;
      for (let i = 0; i < events.length; i++) {
        if (!has(events[i])) continue;
        const g = [events[i]];
        while (g[g.length - 1].dur < 0.6) {
          const last = g[g.length - 1], nx = events[events.indexOf(last) + 1];
          if (nx && has(nx) && nx.dur < 0.6 && Math.abs(nx.beat - (last.beat + last.dur)) < 1e-6 && Math.floor((nx.beat + 1e-6) / gl) === Math.floor((last.beat + 1e-6) / gl)) g.push(nx); else break;
        }
        if (g.length > 1) i = events.indexOf(g[g.length - 1]);
        if (g[0].dur >= 4 || g.reduce((s, ev) => s + avgOf(ev), 0) / g.length >= mid) continue; // 온음표는 기둥 없음, 아래로 향한 기둥은 코드와 상관없음
        let tip = Math.min(...g.map(ev => Math.min(...ev.notes.map(n => yOf(n.oct * 7 + n.li)))) ) - 3.5 * S;
        top = Math.min(top, Math.min(tip, yOf(mid)));
      }
      return top;
    };
    const chordY = (bi, spec) => { // 코드 기호의 글자 아랫선: 높은 음/보조선, 8va 기호와 겹치지 않게
      let hi = Infinity;
      ott.disp[bi].rh.forEach(ev => ev.notes.forEach(nt => { hi = Math.min(hi, spec.yOf(nt.oct * 7 + nt.li)); }));
      let cy = Math.min(spec.yTop - 14, hi - 16);
      cy = Math.min(cy, stemTipTop(ott.disp[bi].rh, spec) - 7); // 위로 올라간 기둥·보 끝보다 위에 둔다 (코드 글자가 보와 겹치지 않게)
      if (ott.reg[bi].rh.length) cy = Math.min(cy, Math.min(spec.yTop - 15, hi - 20) - 14);
      return cy;
    };
    const cw = Math.max(300, sheet.clientWidth);
    const padX = 14;
    const sigW = sig.count ? sig.count * 10 + 8 : 0;
    const headerW = 44 + sigW + 28;
    const avail = cw - padX * 2 - headerW;
    const N = piece.beats || 3;
    const dense = piece.level === 7; // 레벨 7은 16분음표가 있어 마디를 더 넓게
    let n = 4;
    if (avail / 4 < (dense ? (N === 4 ? 285 : 230) : 165)) n = 2;
    // 아무리 좁은 화면이어도 한 줄에 두 마디는 표시한다 (한 마디만 남기지 않는다). 단 비르투오조(레벨 7)는 16분음표 때문에 예전처럼 한 마디까지 줄인다
    if (dense && avail / 2 < (N === 4 ? 250 : 200)) n = 1;
    // 음표가 촘촘한 곡(예: Player의 8분음표)은 폭이 좁으면 한 줄에 한 마디만: 가장 가까운 두 음 사이가 16px는 되도록, 한 마디에 필요한 폭(54 + 16px × 박 수 ÷ 최소 간격)을 잰다
    if (!dense && n === 2) {
      let dmin = 9;
      piece.bars.forEach(b => ['rh', 'lh'].forEach(h => { const bs = [...new Set((b[h] || []).map(e => e.beat))].sort((x, y) => x - y); for (let k = 1; k < bs.length; k++) dmin = Math.min(dmin, bs[k] - bs[k - 1]); }));
      if (avail / 2 < 54 + 16 * N / dmin) n = 1;
    }
    const W = avail / n;
    const sysCount = SR.BARS / n;
    const sysH = 250;
    const top = 54, gap = 80;
    const narrow = cw < 560;
    // 설정창이 열려 있는 동안엔 작곡가 줄을 항상 보여 준다 (Virtuoso가 아니면 꺼진 회색, Virtuoso를 고르면 바로 켜진다)
    const tparts = ((!$('drawer').hidden && piece.titleFull) ? piece.titleFull : piece.titleParts) || [{ t: piece.title || '' }];
    const fsz = narrow ? 17 : 21;
    let twoLine = tparts.length > 3; // 작곡가가 있으면 기기 폭과 상관없이 항상 두 줄
    if (false) try { // 제목이 화면 가로보다 길면 두 줄: 윗줄 작곡가, 아랫줄 '레벨 in 조성'
      const cx = document.createElement('canvas').getContext('2d');
      cx.font = `800 ${fsz}px Georgia, 'Times New Roman', 'Noto Serif KR', serif`;
      const full = tparts.map(x => x.t).join('');
      twoLine = tparts.length > 3 && cx.measureText(full).width + full.length * fsz * 0.02 > Math.min(cw, sheet.clientWidth || cw) - 20;
      // 웹폰트가 늦게 로드돼 실제 글자가 더 넓어진 경우: 그리고 난 뒤 잰 결과를 기억해 두었다가 두 줄로
      if (tparts.length > 3 && titleWide === full + '|' + Math.min(cw, sheet.clientWidth || cw)) twoLine = true;
    } catch (e) { /* 측정 불가면 한 줄 */ }
    const tempoGap = 54; // 첫 마디 코드 기호가 템포 글자를 피해 옆으로 밀리지 않도록, 악보를 이만큼 내려 템포와 악보 사이를 비운다
    // 첫 줄에 높은 음이 있어 코드/번호/곡명 줄이 위로 올라가면, 템포 글자는 그대로 두고 악보 전체를 그만큼 더 내린다
    const hasTitle = !!(piece.ref && piece.ref.segs), defRel = -tempoGap - (twoLine ? 31 : 38);
    let ct0 = Infinity; for (let k = 0; k < n; k++) ct0 = Math.min(ct0, chordY(k, staffSpec('treble', 0)));
    const needRel = ct0 - 15 - (hasTitle ? 17 : 0) - 10, tempoRel = Math.min(defRel, needRel);
    const pad = (narrow && !twoLine ? 122 : 80) + (twoLine ? 34 : 0) + tempoGap + (defRel - tempoRel); // 제목(맨 위 가운데)과 위쪽 아이콘 버튼 자리. 좁은 화면에서는 제목을 버튼 아래로 내린다
    layout = { n, W, headerW, padX, sysH, top, gap, sysCount, pad, N, warp: {} };
    const tsp = x => x.p ? `<tspan class="tt" data-p="${x.p}">${x.t}</tspan>` : x.t;
    const titleBody = twoLine
      ? `<tspan x="${f1(cw / 2)}" dy="0">${tparts[0].p ? tsp(tparts[0]) : tparts[0].t}</tspan><tspan x="${f1(cw / 2)}" dy="${fsz + 28}">${tparts.slice(2).map(tsp).join('')}</tspan>`
      : tparts.map(tsp).join('');
    let out = `<text x="${f1(cw / 2)}" y="${twoLine ? 30 : narrow ? 82 : 38}" text-anchor="middle" font-size="${narrow ? 20 : 24}" font-weight="400" fill="var(--ink)" font-family="'Satisfy', 'Snell Roundhand', 'Segoe Script', 'Brush Script MT', cursive">${titleBody}</text>`;
    for (let si = 0; si < sysCount; si++) {
      const y0 = pad + si * sysH;
      const tSpec = staffSpec('treble', y0 + top);
      const bSpec = staffSpec('bass', y0 + top + 40 + gap);
      const xEnd = padX + headerW + n * W;
      const x0 = padX;

      out += '<g class="sys">';
      const sysChords = []; // 이 줄 코드 기호들의 위치 (마디 번호·곡명을 같은 줄에 놓기 위해)
      [['rh', tSpec], ['lh', bSpec]].forEach(([hand, spec]) => {
        out += `<g class="hnd ${hand}">`;
        out += staffLines(x0, xEnd, spec.yTop);
        if (spec.clef === 'treble') {
          out += `<g transform="translate(${x0 + 22} ${spec.yTop + 3 * S})" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="${TREBLE}"/><path d="${TREBLE_HOOK}"/><circle cx="-5.4" cy="27.8" r="2.2" fill="currentColor" stroke="none"/></g>`;
        } else {
          out += `<g transform="translate(${x0 + 14} ${spec.yTop + S})" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><circle cx="0" cy="-0.5" r="3.2" fill="currentColor" stroke="none"/><path d="${BASS}"/><circle cx="22" cy="-5" r="1.9" fill="currentColor" stroke="none"/><circle cx="22" cy="5" r="1.9" fill="currentColor" stroke="none"/></g>`;
        }
        out += keySigSvg(sig, spec, x0 + 44);
        if (si === 0) {
          const tx = x0 + 44 + sigW + 14;
          out += `<text x="${tx}" y="${spec.yTop + 17}" font-size="22" font-weight="700" text-anchor="middle" fill="currentColor" font-family="IBM Plex Sans KR, sans-serif">${piece.tsTop || N}</text>`;
          out += `<text x="${tx}" y="${spec.yTop + 37}" font-size="22" font-weight="700" text-anchor="middle" fill="currentColor" font-family="IBM Plex Sans KR, sans-serif">${piece.tsBot || 4}</text>`;
        }
        for (let c = 0; c < n; c++) {
          const bi = si * n + c;
          const barX0 = x0 + headerW + c * W;
          const wp = layout.warp[bi] !== undefined ? layout.warp[bi] : (layout.warp[bi] = barWarp(ott.disp[bi], sig.alters, W, N));
          if (hand === 'rh') {
            const cy = chordY(bi, spec);
            // 코드 이름은 Virtuoso 에서만 보여 준다. 그 아래 난이도(Beginner·Reader·Player)는 음표를 보고 치게 하려고 숨긴다(코드에 기대서 치는 버릇 방지).
            // 숨길 때도 자리(y)는 그대로 두고, 마디 번호·곡명이 없는 코드를 피해 비키지 않게 길이만 0 으로 한다.
            const showChord = state.level === 4;
            sysChords.push({ x: xOfBeat(barX0, W, 0, N) - 6, y: cy, len: showChord ? (piece.bars[bi].chord || '').length : 0 });
            if (showChord) out += `<text class="chord" x="${f1(xOfBeat(barX0, W, 0, N) - 6)}" y="${f1(cy)}">${piece.bars[bi].chord || ''}</text>`;
            if (bi === 0) { // 첫 마디 위: 4분음표 = 템포
              const tx0 = x0 + 8, ty = spec.yTop + tempoRel; // 높은음자리표 위: 빠르기말 + 4분음표 = 템포
              out += `<g class="tempo" data-p="tempo" fill="currentColor" style="color:var(--ink)"><text id="tempoName" x="${f1(tx0)}" y="${f1(ty)}" font-size="20" font-weight="400" font-family="'Satisfy', 'Snell Roundhand', 'Segoe Script', 'Brush Script MT', cursive">${TEMPI[nearestTempo(state.bpm)][0]}</text><g id="tempoRest" transform="translate(${f1(tx0 + 70)} 0)"><ellipse cx="4.5" cy="${f1(ty - 2.5)}" rx="4.6" ry="3.4" transform="rotate(-20 4.5 ${f1(ty - 2.5)})"/><line x1="8.6" y1="${f1(ty - 3.6)}" x2="8.6" y2="${f1(ty - 17)}" stroke="currentColor" stroke-width="1.5"/><text id="tempoVal" x="16" y="${f1(ty)}" font-size="15" font-weight="700" font-family="IBM Plex Sans KR, sans-serif">= ${state.bpm}</text></g></g>`;
              out += cnMarkup(tx0 - 14, ty + 10);
              out += tmrMarkup(TMR_POS.x, TMR_POS.y); // 악보 왼쪽 위 모서리
            }
          }
          out += drawBarHand(ott.disp[bi][hand], spec, barX0, W, sig.alters, N, piece.comp ? 1.5 : N >= 4 ? 2 : N === 2 ? 2 : 1, bi + ':' + hand, wp);
          ott.reg[bi][hand].forEach(rg => { // 8va/8vb 기호: 이름표 + 점선 + 끝의 갈고리
            const O = OTT[hand], evs = ott.disp[bi][hand], below = O.dir < 0;
            let ext = Infinity;
            for (let k = Math.max(0, rg.i0); k <= rg.i1; k++) (evs[k].notes || []).forEach(nt => { const yy = spec.yOf(nt.oct * 7 + nt.li); ext = below ? (ext === Infinity ? yy : Math.max(ext, yy)) : Math.min(ext, yy); });
            const y = below ? Math.max(spec.yTop + 4 * S + 16, (ext === Infinity ? 0 : ext) + 22) : Math.min(spec.yTop - 15, (ext === Infinity ? 1e9 : ext) - 20);
            const xa = rg.i1 < 0 ? barX0 : xOfBeat(barX0, W, evs[rg.i0].beat, N, wp), xb = rg.i1 < 0 ? barX0 + W : xOfBeat(barX0, W, evs[rg.i1].beat, N, wp);
            const x1 = rg.fromPrev ? barX0 + 2 : xa - 9, x2 = rg.toNext ? barX0 + W : xb + 12;
            const label = !rg.fromPrev || c === 0;
            const tx = label ? 26 : 0;
            if (label) out += `<text x="${f1(x1)}" y="${f1(y + 4)}" font-size="13" font-style="italic" font-weight="700" fill="currentColor" font-family="Georgia, serif">${O.label}</text>`;
            out += `<path d="M${f1(x1 + tx)} ${f1(y)} H${f1(x2)}${rg.toNext ? '' : ' v' + (below ? -7 : 7)}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="4 3"/>`;
          });
        }
        out += `<rect class="hit" data-hand="${hand}" x="${x0}" y="${spec.yTop - 20}" width="44" height="80"><title>${hand === 'rh' ? '오른손' : '왼손'} 켜기/끄기</title></rect>`;
        out += '</g>';
      });

      // 세로선(시작선과 마디선), 마디 번호
      out += `<g class="bars" style="color:var(--ink)">`;
      out += line(x0, tSpec.yTop, x0, bSpec.yTop + 40, 1.6);
      for (let c = 0; c < n; c++) {
        const bx = x0 + headerW + (c + 1) * W;
        const last = si === sysCount - 1 && c === n - 1;
        out += line(bx, tSpec.yTop, bx, bSpec.yTop + 40, 1.2);
        if (last) out += line(bx + 4.5, tSpec.yTop, bx + 4.5, bSpec.yTop + 40, 4);
      }
      out += '</g>';
      { // 한 줄에: 마디 번호 · 코드 · (간격) · 곡명. 번호와 곡명은 이 줄 첫 마디 코드 기호와 같은 높이에 둔다
        const sg = piece.ref && piece.ref.segs;
        const t = sg && sg.find(s => s.bar >= si * n && s.bar < si * n + n);
        const f0 = sysChords[0] || { x: x0 + headerW, y: tSpec.yTop - 14, len: 1 };
        if (si > 0) out += `<text class="sys-label" x="${x0 + 2}" y="${f1(f0.y)}">${si * n + 1}</text>`; // 첫 줄의 '1'은 생략 (첫 마디라 뻔하고, 그 자리가 이미 복잡하다)
        if (t) {
          const tx = f0.x + f0.len * 9.5 + 26, tw = t.title.length * 6.4 + 4;
          // 오른쪽 마디의 코드 기호와 가로로 겹치고 높이도 비슷하면 곡명만 한 줄 위로
          const hit = sysChords.slice(1).some(c => c.len && tx < c.x + c.len * 9.5 + 4 && tx + tw + 6 > c.x && Math.abs(c.y - f0.y) < 17);
          out += `<text class="sys-label src" x="${f1(tx)}" y="${f1(f0.y - (hit ? 17 : 0))}" font-style="italic" font-weight="400" style="font-style:italic">${t.title}</text>`;
        }
      }
      out += '</g>';
    }
    const totalH = pad + sysCount * sysH + 40;
    svg.setAttribute('width', cw);
    svg.setAttribute('height', totalH);
    svg.setAttribute('viewBox', `0 0 ${cw} ${totalH}`);
    svg.innerHTML = out;
    { const tg = $('tmr'); if (tg) { const sc = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); sc.id = 'tmScrim'; sc.setAttribute('class', 'tm-scrim'); svg.appendChild(sc); svg.appendChild(tg); } } // 설정 중 커진 시계가 악보 위에 오도록 항상 맨 위에 둔다(모드가 바뀔 때 옮기면 전환 애니메이션이 끊김)
    tmrUpdate();
    if (typeof applyHits === 'function') applyHits();
    { // 빨간 진행 바는 svg 밖의 가벼운 div: 위치만 transform 으로 옮겨서 재생 중 악보를 다시 그리지 않는다
      let cd = document.getElementById('cursor');
      if (!cd) { cd = document.createElement('div'); cd.id = 'cursor'; svg.parentNode.appendChild(cd); }
      cd.style.height = (40 + gap + 40 + 52) + 'px';
      if (svgOff.cw !== cw || svgOff.ww !== window.innerWidth + 'x' + window.innerHeight) { svgOff = { cw, ww: window.innerWidth + 'x' + window.innerHeight, x: svg.offsetLeft, y: svg.offsetTop }; } // 위치는 폭이 바뀔 때만 읽는다 (페이지를 넘기는 중 강제 레이아웃 방지)
      layout.ox = svgOff.x; layout.oy = svgOff.y;
    }
    drawRedNotes();
    sheet.classList.toggle('rh-off', !state.hands.rh);
    sheet.classList.toggle('lh-off', !state.hands.lh);
    setCursor(play.on ? play.gb : 0, false);
    layoutTempo();
    addHitAreas();
    try { // 실제로 그려진 제목이 화면보다 넓으면(글꼴이 늦게 로드된 경우 등) 두 줄로 다시 그린다
      const tt = svg.querySelector('text:not(.tsh)');
      const vw = Math.min(cw, sheet.clientWidth || cw);
      if (tt && !twoLine && tparts.length > 3 && tt.getComputedTextLength() > vw - 20) {
        const key = tparts.map(x => x.t).join('') + '|' + vw;
        if (titleWide !== key) { titleWide = key; render(); return; }
      }
    } catch (e) { /* 측정 불가 */ }
  }

  let svgOff = {};
  function setCursor(gb, scroll) {
    if (!layout) return;
    const cur = $('cursor');
    if (!cur) return;
    const { n, W, headerW, padX, sysH, top, pad, N } = layout;
    const g = Math.max(0, Math.min(SR.BARS * N, gb));
    let bar = Math.floor(g / N);
    let within = g - bar * N;
    if (bar >= SR.BARS) { bar = SR.BARS - 1; within = N; }
    const si = Math.floor(bar / n), c = bar % n;
    const x = xOfBeat(padX + headerW + c * W, W, within, N, layout.warp[bar]);
    const y = pad + si * sysH + top - 26;
    cur.style.transform = 'translate(' + f1(x - 1.5 + (layout.ox || 0)) + 'px,' + (y + (layout.oy || 0)) + 'px)';
    if (scroll && si !== layout.lastSys) {
      layout.lastSys = si;
      const sheet = $('sheet');
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const to = Math.max(0, pad + si * sysH - 70);
      const vt = sheet.scrollTop, vb = vt + sheet.clientHeight, st0 = pad + si * sysH;
      const nSys = Math.ceil(SR.BARS / n), need = st0 + sysH * (si + 1 < nSys ? 2 : 1); // 지금 줄과 다음 줄이 함께 보이도록 한 줄 먼저 올린다
      if (si === 0 && st0 >= vt && st0 + sysH <= vb) return; // 첫 줄이 이미 화면에 다 보이면 (다음 줄이 안 보여도) 악보를 움직이지 않는다 (재생을 눌렀다고 위로 밀려 올라가지 않게). 두 번째 줄부터는 화면이 커도 줄이 바뀔 때마다 올린다
      // 올라가는 시간은 한 줄을 연주하는 시간에 비례한다 (빠른 곡에서도 다음 줄이 시작되기 전에 자리를 잡도록). 느린 곡은 예전처럼 최대 2.2초
      const dur = Math.max(450, Math.min(2200, n * N * (play.on && play.beatSec ? play.beatSec : 60 / state.bpm) * 500));
      layout.scrollTo = { top: to, until: performance.now() + dur + 200 }; // 부드럽게 올라가는 중에 손을 대면 브라우저가 그 자리에서 멈춰 버린다 → 아래에서 목표까지 마저 보낸다
      slowScroll(sheet, to, reduce, dur);
    }
  }
  // 알갱이(종이 질감)는 악보와 같이 올라가도록 스크롤에 맞춰 옮긴다
  { const sh0 = $('sheet'), gr = document.querySelector('.grain');
    if (sh0) sh0.addEventListener('scroll', () => { if (gr) gr.style.transform = 'translateY(' + (-(sh0.scrollTop % 900)) + 'px)'; }, { passive: true }); }
  // 줄이 바뀔 때 천천히 올라가는 스크롤 (등속, 약 2.2초)
  let scrollRaf = 0;
  document.addEventListener('touchstart', () => cancelAnimationFrame(scrollRaf), { passive: true }); // 손으로 잡으면 자동 스크롤은 멈춘다
  function slowScroll(el, to, instant, durMs) {
    cancelAnimationFrame(scrollRaf);
    if (instant) { el.scrollTop = to; return; }
    const from = el.scrollTop, dist = to - from, dur = durMs || 2200, t0 = performance.now();
    if (Math.abs(dist) < 1) return;
    const step = now => {
      const p = Math.min(1, (now - t0) / dur), e = p; // 등속
      el.scrollTop = from + dist * e;
      if (p < 1) scrollRaf = requestAnimationFrame(step);
    };
    scrollRaf = requestAnimationFrame(step);
  }

  // ---------- 소리 ----------
  const audio = { ctx: null, master: null, comp: null, wave: null };

  // 아이폰 무음(매너) 모드에서도 소리가 나게 한다. 사파리는 웹 오디오를 '효과음'으로 취급해 무음 스위치에 막히므로, 오디오 세션을 '재생(playback)'으로 바꾼다.
  // 이 속성이 없는 구형 iOS는 소리 없는 <audio>를 계속 재생해 같은 효과를 낸다. 터치 순간(ensureAudio가 불리는 때)에 한 번만 켠다
  function silentModeSound() {
    try {
      const as = navigator.audioSession;
      if (as) { if (as.type !== 'playback') as.type = 'playback'; if (as.type === 'playback') return; } // 설정이 먹었으면 끝. 안 먹으면(앱 안 등) 아래 무음 <audio>로
      let el = audio.silent;
      if (!el) {
        const n = 800, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
        w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
        b.fill(128, 44); // 8비트 무음
        let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
        el = new Audio('data:audio/wav;base64,' + btoa(s));
        el.loop = true; el.volume = 0.01; el.setAttribute('playsinline', '');
        audio.silent = el;
      }
      // 터치 없이 켜면 아이폰이 거부한다(열고 2.8초 뒤의 자동 준비가 그렇다). 멈춰 있으면 다음 터치에서 다시 켠다. 돌고 있으면 아무것도 안 한다
      if (el.paused && !audio.silentTry) {
        audio.silentTry = true;
        const done = () => { audio.silentTry = false; };
        const p = el.play(); if (p && p.then) p.then(done, done); else done();
      }
    } catch (_) { /* 지원하지 않으면 그대로 */ }
  }
  function ensureAudio() {
    if (!audio.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      audio.ctx = new AC(); audio.born = performance.now();
      silentModeSound();
      const comp = audio.ctx.createDynamicsCompressor();
      audio.comp = comp;
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = 0.55;
      audio.master.connect(comp);
      audio.master.gain.setValueAtTime(0.0001, audio.ctx.currentTime);
      audio.master.gain.linearRampToValueAtTime(0.55, audio.ctx.currentTime + 0.05);
      comp.connect(audio.ctx.destination);
      // 작은 홀 정도의 잔향(생성한 임펄스 응답). 첫 터치 순간에 멈칫하지 않게 다음 틈에, 지수 함수 대신 곱셈으로 만든다
      try {
        const ctx = audio.ctx, len = Math.floor(ctx.sampleRate * 1.8), ir = ctx.createBuffer(2, len, ctx.sampleRate), dt = 1 / ctx.sampleRate;
        const f1 = Math.exp(-2.2 * dt), f2 = Math.exp(-3.3 * dt), CH = 16384; // 시간이 갈수록 고음이 먼저 사라진다
        const st = [{ lpv: 0, e1: 1, e2: 1 }, { lpv: 0, e1: 1, e2: 1 }];
        let pos = 0;
        const step = () => { // 한 번에 조금씩만 만들어서 터치 반응을 막지 않는다
          if (audio.ctx !== ctx) return;
          const end = Math.min(len, pos + CH);
          for (let c = 0; c < 2; c++) {
            const d = ir.getChannelData(c), q = st[c]; let { lpv, e1, e2 } = q;
            for (let i = pos; i < end; i++) {
              lpv += (0.55 + 0.4 * e1) * ((Math.random() * 2 - 1) - lpv);
              d[i] = lpv * e2 * (i < 600 ? i / 600 : 1);
              e1 *= f1; e2 *= f2;
            }
            q.lpv = lpv; q.e1 = e1; q.e2 = e2;
          }
          pos = end;
          if (pos < len) { setTimeout(step, 8); return; }
          const conv = ctx.createConvolver(); conv.buffer = ir;
          const wet = ctx.createGain(); wet.gain.value = 0.13;
          audio.comp.connect(conv); conv.connect(wet); wet.connect(ctx.destination);
        };
        setTimeout(step, 0);
      } catch (e) { /* 잔향 없이 */ }
      const imag = new Float32Array([0, 1, 0.55, 0.32, 0.2, 0.12, 0.07, 0.045, 0.03]);
      const real = new Float32Array(imag.length);
      audio.wave = audio.ctx.createPeriodicWave(real, imag);
    }
    if (audio.ctx.state !== 'running') { try { const pr = audio.ctx.resume(); if (pr && pr.catch) pr.catch(() => { /* 조작 전이면 거절될 수 있다 */ }); } catch (e) { /* 무시 */ } }
    return true;
  }

  // ---- 피아노 음원: 샐러맨더 그랜드 피아노(야마하 C5, CC BY 3.0) 실제 녹음 샘플. 단3도 간격 30개를 받아 가까운 음에서 음높이만 옮겨 쓴다.
  // 샘플이 아직 로드 전이면 아래 합성음(synthNote)으로 대신 낸다.
  // 녹음된 피아노는 저음이 낮고 고음이 높게 조율돼 있다(늘려 맞춘 조율). 샘플마다 실제 음높이를 측정해(기본음, 센트) 평균율(A=440)로 맞춰 재생한다
  const CENTS = { A0: -24, C1: -21, Ds1: -13, Fs1: -11, A1: -7.5, C2: -10.5, Ds2: -9, Fs2: -5.4, A2: -5.5, C3: -5, Ds3: -1.8, Fs3: -5.5, A3: 0.7, C4: -1, Ds4: 1.2, Fs4: -2.8, A4: 1.4, C5: 3.5, Ds5: 3.2, Fs5: 4.3, A5: 7.5, C6: 8, Ds6: 8.5, Fs6: 13, A6: 13.5, C7: 23.5, Ds7: 18.6, Fs7: 24, A7: 39.5, C8: 63 };
  const samples = []; // { midi, buf, cents }
  (function listSamples() {
    const base = { C: 0, Ds: 3, Fs: 6, A: 9 };
    const push = (n, o) => samples.push({ name: n + o, midi: 12 * (o + 1) + base[n], buf: null, cents: CENTS[n + o] || 0 });
    push('A', 0);
    for (let o = 1; o <= 7; o++) ['C', 'Ds', 'Fs', 'A'].forEach(n => push(n, o));
    push('C', 8);
    samples.sort((x, y) => x.midi - y.midi);
  })();
  function loadSamples() {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return;
    const dec = new OAC(1, 1, 44100); // 소리를 내지 않고 디코딩만 하는 문맥. 만들어진 버퍼는 다른 문맥에서도 쓸 수 있다
    // 약한 기기를 위해 한 번에 2개씩만 받아서 푼다. 한꺼번에 30개를 풀면 멈칫한다.
    // 가운데 음(자주 쓰는 음역)부터 먼저 불러와서 앞쪽에서 소리가 빨리 난다.
    const order = samples.slice().sort((x, y) => Math.abs(x.midi - 64) - Math.abs(y.midi - 64));
    let next = 0;
    const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 30));
    function one() {
      if (next >= order.length) return;
      const s = order[next++];
      fetch('samples/' + s.name + '.mp3').then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(ab => new Promise((ok, no) => {
        const p = dec.decodeAudioData(ab, ok, no); if (p && p.then) p.then(ok, no);
      })).then(buf => {
        // 음마다 녹음 크기가 달라서, 처음 0.5초의 세기를 같게 맞춘다
        const d = buf.getChannelData(0), n = Math.min(d.length, 22050);
        let e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i];
        const rms = Math.sqrt(e / Math.max(1, n));
        s.norm = rms > 0 ? 0.09 / rms : 1;
        s.buf = buf;
      }).catch(() => { /* 못 받으면 합성음으로 */ }).then(() => idle(one));
    }
    one(); one();
  }
  function nearestSample(midi) {
    let best = null, bd = 99;
    for (const s of samples) { if (!s.buf) continue; const d = Math.abs(s.midi - midi); if (d < bd) { bd = d; best = s; } }
    return bd <= 2 ? best : null; // 반음 2개 안쪽으로만 옮겨 쓴다(그보다 멀면 합성음)
  }
  function playNote(midi, when, durSec, vel) {
    const s = nearestSample(midi);
    if (!s) { synthNote(midi, when, durSec, vel); return; }
    const ctx = audio.ctx;
    const src = ctx.createBufferSource();
    src.buffer = s.buf;
    src.playbackRate.value = Math.pow(2, (midi - s.midi) / 12 - s.cents / 1200);
    const lp = ctx.createBiquadFilter(); // 약하게 치면 어두운 소리
    lp.type = 'lowpass'; lp.frequency.value = Math.min(18000, 2200 + 24000 * vel);
    const g = ctx.createGain();
    const peak = Math.min(1.2, vel * 3.4 * s.norm);
    const end = when + durSec;
    g.gain.setValueAtTime(peak, when);
    g.gain.setValueAtTime(peak, Math.max(when, end - 0.02));
    g.gain.setTargetAtTime(0.0001, end, 0.09); // 건반을 떼면 댐퍼가 내려온다
    src.connect(lp); lp.connect(g);
    let out = g;
    if (ctx.createStereoPanner) { // 낮은 음은 왼쪽, 높은 음은 오른쪽으로 살짝
      const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-0.4, Math.min(0.4, (midi - 60) / 60));
      g.connect(pn); out = pn;
    }
    out.connect(audio.master);
    src.start(when);
    src.stop(end + 0.7);
  }

  // 해머가 귀를 때릴 때 나는 종소리(합성): − 귀 = 맑은 종(높은음), + 귀 = 바 차임. 부분음(배음)마다 따로 줄어드는 소리
  const BELLS = {
    '-1': { f0: 1480, r: [1, 2.76, 5.4, 8.9], a: [1, .5, .25, .12], dc: [3.5, 5, 8, 12], dur: 2.2 },
    '1': { f0: 1760, r: [1, 2.756, 5.404], a: [1, .4, .15], dc: [2.2, 4, 7], dur: 2.5 }
  };
  function bellSound(d, short) { // short: 알람처럼 빠르게 이어 칠 때 울림을 짧게
    const ctx = bell.ctx, B = BELLS[d];
    if (!ctx || !B) return;
    const go = () => {
      const t0 = ctx.currentTime + 0.005, sum = B.a.reduce((n, v) => n + v, 0);
      B.r.forEach((r, i) => {
        const f = B.f0 * r; if (f > 16000) return;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        const peak = 0.42 * B.a[i] / sum, dc = B.dc[i] * (short ? 2.8 : 1), dur = short ? 0.7 : B.dur;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.004);
        g.gain.setTargetAtTime(0.0001, t0 + 0.004, 1 / dc);
        o.connect(g); g.connect(bell.out); o.start(t0); o.stop(t0 + dur);
      });
    };
    if (ctx.state === 'running') go(); else ctx.resume().then(go).catch(() => { /* 무시 */ });
  }

  function synthNote(midi, when, durSec, vel) {
    const ctx = audio.ctx;
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(audio.wave);
    osc.frequency.value = f;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.min(9000, f * 7);
    const g = ctx.createGain();
    const tau = 0.5 + (100 - midi) / 40;
    const atOff = Math.max(0.0004, vel * Math.exp(-durSec / tau));
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(vel, when + 0.006);
    g.gain.exponentialRampToValueAtTime(atOff, when + durSec);
    g.gain.exponentialRampToValueAtTime(0.0001, when + durSec + 0.14);
    osc.connect(lp); lp.connect(g); g.connect(audio.master);
    osc.start(when);
    osc.stop(when + durSec + 0.2);
  }

  // 스케일 컨트롤 미리듣기: 건반을 누르면 그 음, 장/단조를 바꾸면 그 으뜸음의 3화음
  const LPC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function tonicMidi(k) { // 기준은 높은 음자리표의 아래 기준 도(가운데 도, C4=60): 건반을 C D E F G A B 순서대로 누르면 계속 올라간다
    return 60 + LPC[k.letter] + (k.accidental === 'sharp' ? 1 : k.accidental === 'flat' ? -1 : 0);
  }
  function previewNotes(midis) {
    if (play.on) stopPlay(false); // 설정을 바꾸면 어차피 새 곡이 된다: 재생(일시정지 포함)을 정리하고 미리듣기
    if (!ensureAudio()) return;
    const go = () => { const t = audio.ctx.currentTime + 0.06; midis.forEach(m => playNote(m, t, 1.2, 0.4)); };
    if (audio.ctx.state === 'running') go(); else audio.ctx.resume().then(go, go);
  }
  function previewKey(k) { previewNotes([tonicMidi(k)]); }
  function previewTriad(k) { const r = tonicMidi(k); previewNotes([r, r + (k.mode === 'minor' ? 3 : 4), r + 7]); }

  // ---- 컨트롤을 넘길 때 나는 소리(합성): 'pod' = 아이팟 클릭 휠의 짧고 또렷한 "딱", 'wheel' = 아이폰 시간 선택 휠의 부드러운 "톡"
  const tk = { last: 0, noise: null, nctx: null, pend: 0 };
  function tickSound(kind) {
    const ctx = audio.ctx;
    if (!ctx || !audio.master) { tk.pend = performance.now(); return; } // 소리가 아직 없으면 놓친 소리를 기억해 둔다 (손가락을 뗄 때 한 번 낸다)
    if (ctx.state !== 'running') { // 첫 터치 직후엔 아직 켜지는 중이다: 켜지면 바로 이어서 낸다 (너무 늦으면 버린다)
      const t0 = performance.now();
      if (ctx.state === 'suspended') ctx.resume().then(() => { if (performance.now() - t0 < 300) tickSound(kind); }).catch(() => { /* 무시 */ });
      return;
    }
    if (ctx.currentTime < 0.09) { setTimeout(() => tickSound(kind), 100); return; } // 막 켜진 소리는 볼륨이 올라가는 중이라 작게 들린다: 다 올라온 뒤에 낸다
    const now = performance.now();
    if (now - tk.last < 45) return; // 아주 빠르게 넘길 때 소리가 뭉개지지 않게
    tk.last = now;
    if (tk.nctx !== ctx) { // 짧은 잡음 조각(한 번만 만든다)
      const n = Math.floor(ctx.sampleRate * 0.14), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      tk.noise = b; tk.nctx = ctx;
    }
    const t = ctx.currentTime + 0.005;
    if (kind === 'lp') { // 음반 한 장을 넘기는 "사락": 앞의 "사라락"과 같은 부드러운 종이 스치는 소리, 조각만 2개로 줄였다
      for (let i = 0; i < 2; i++) {
        const gt = t + i * 0.03 + Math.random() * 0.008, dur = 0.04 + Math.random() * 0.02;
        const ns = ctx.createBufferSource(); ns.buffer = tk.noise;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700 + Math.random() * 1900; bp.Q.value = 0.7;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4800;
        const g = ctx.createGain();
        const peak = (0.14 + Math.random() * 0.1) * (1 - i * 0.15);
        g.gain.setValueAtTime(0.0001, gt); g.gain.linearRampToValueAtTime(peak, gt + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, gt + dur);
        ns.connect(bp); bp.connect(lp); lp.connect(g); g.connect(audio.master);
        ns.start(gt, Math.random() * 0.09, dur + 0.01);
      }
      return;
    }
    const pod = kind === 'pod';
    const ns = ctx.createBufferSource(); ns.buffer = tk.noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = pod ? 3600 : 1700; bp.Q.value = pod ? 1.1 : 2.2;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(pod ? 0.55 : 0.4, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + (pod ? 0.012 : 0.02));
    ns.connect(bp); bp.connect(ng); ng.connect(audio.master);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(pod ? 2300 : 520, t); o.frequency.exponentialRampToValueAtTime(pod ? 1500 : 300, t + 0.02);
    const og = ctx.createGain();
    og.gain.setValueAtTime(pod ? 0.18 : 0.3, t); og.gain.exponentialRampToValueAtTime(0.0001, t + (pod ? 0.02 : 0.035));
    o.connect(og); og.connect(audio.master);
    ns.start(t); ns.stop(t + 0.04); o.start(t); o.stop(t + 0.05);
  }

  // ---- 설정 패널을 옆으로 넘길 때: 카드가 짧게 스치는 가벼운 소리(합성). 오른쪽으로 넘기면 음이 올라가고, 왼쪽이면 내려간다
  const lea = { noise: null, nctx: null, pend: null };
  function leatherSound(dir) {
    try {
      if (play.on) return;
      const ctx = audio.ctx;
      // 소리 장치가 아직 없거나 잠겨 있으면(첫 조작 전) 놓친 소리를 기억해 두고, 손가락을 뗄 때/켜지는 즉시 한 번 낸다
      if (!ctx || !audio.master) { lea.pend = { dir, t: performance.now() }; return; }
      if (ctx.state !== 'running') {
        lea.pend = { dir, t: performance.now() };
        if (ctx.state === 'suspended') ctx.resume().then(() => { const p = lea.pend; if (p && performance.now() - p.t < 1500) { lea.pend = null; leatherSound(p.dir); } }).catch(() => { /* 무시 */ });
        return;
      }
      lea.pend = null;
      if (ctx.currentTime < 0.09) { setTimeout(() => leatherSound(dir), 100); return; } // 막 켜진 소리는 볼륨이 올라가는 중
      if (lea.nctx !== ctx) { const n = Math.floor(ctx.sampleRate * 0.6), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let k = 0; k < n; k++) d[k] = Math.random() * 2 - 1; lea.noise = b; lea.nctx = ctx; }
      const t = ctx.currentTime + 0.005, att = 0.012, dur = 0.07, up = dir === 'R';
      const s = ctx.createBufferSource(); s.buffer = lea.noise; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
      f.frequency.setValueAtTime(up ? 1800 : 3200, t); f.frequency.exponentialRampToValueAtTime(up ? 3200 : 1800, t + dur);
      const e = ctx.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.28, t + att); e.gain.exponentialRampToValueAtTime(0.0001, t + att + dur);
      const m = ctx.createGain(); m.gain.value = 0.75; // 카드 모서리가 드르륵 스치는 결(80Hz 톱니 떨림)
      const l = ctx.createOscillator(); l.type = 'sawtooth'; l.frequency.value = 80;
      const ld = ctx.createGain(); ld.gain.value = 0.25; l.connect(ld); ld.connect(m.gain);
      s.connect(f); f.connect(e); e.connect(m); m.connect(audio.master);
      s.start(t); l.start(t); s.stop(t + att + dur + 0.05); l.stop(t + att + dur + 0.05);
    } catch (e) { /* 소리 없이 */ }
  }
  // 조작 전에 만들어져 잠긴 채 남은 소리 장치는 버리고, 조작이 있은 뒤에 새로 만든다 (조작 뒤에 만든 장치는 정상으로 켜진다)
  const userActive = () => !!(audio.act || (navigator.userActivation && navigator.userActivation.hasBeenActive));
  function reviveAudio() {
    const c = audio.ctx;
    if (c && c.state !== 'running' && !play.on && !play.paused && userActive() && performance.now() - (audio.born || 0) > 400) {
      audio.ctx = null; audio.master = null; audio.comp = null; audio.wave = null;
      try { c.close(); } catch (e) { /* 무시 */ }
    }
    return ensureAudio();
  }
  // 진짜 사용자 조작(탭·클릭·키)이 한 번이라도 있으면 그때 소리를 만들고 켠다. 드래그가 끝난 손가락 뗌은 조작으로 안 치는 기기가 있어서 '탭'만 센다
  const tapT = { x: 0, y: 0, t: 0 };
  const unlockAudio = () => { audio.act = true; try { reviveAudio(); } catch (err) { /* 소리를 못 켜면 재생할 때 다시 시도 */ } };
  document.addEventListener('touchstart', e => { const p = e.touches[0]; if (p) { tapT.x = p.clientX; tapT.y = p.clientY; tapT.t = performance.now(); } }, { capture: true, passive: true });
  document.addEventListener('touchend', e => { const p = e.changedTouches[0]; if (p && Math.hypot(p.clientX - tapT.x, p.clientY - tapT.y) < 10 && performance.now() - tapT.t < 600) unlockAudio(); }, { capture: true, passive: true });
  document.addEventListener('click', unlockAudio, { capture: true, passive: true });
  // 드래그가 끝나 손가락을 뗄 때도 소리를 켜 본다. 조작으로 안 쳐서 잠겨도, 다음 조작 때 버리고 새로 만든다. 그 사이 놓친 첫 소리는 여기서 한 번 낸다
  const onRelease = () => {
    try { reviveAudio(); } catch (e) { return; }
    const c = audio.ctx; if (!c) return;
    const go = () => {
      if (tk.pend && performance.now() - tk.pend < 900) { tk.pend = 0; tickSound('lp'); }
      const p = lea.pend; if (p && performance.now() - p.t < 1500) { lea.pend = null; leatherSound(p.dir); }
    };
    if (c.state === 'running') go(); else { try { c.resume().then(() => setTimeout(go, 0)).catch(() => { /* 무시 */ }); } catch (e) { /* 무시 */ } }
  };
  document.addEventListener('pointerup', onRelease, { capture: true, passive: true });
  // 손가락을 대는 순간에도 소리를 켜 본다(일부 기기는 이것만으로도 풀린다. 안 풀리면 아무 일 없음)
  document.addEventListener('touchstart', () => { try { if (!audio.ctx) ensureAudio(); else silentModeSound(); const c = audio.ctx; if (c && c.state === 'suspended') c.resume().catch(() => { /* 무시 */ }); } catch (e) { /* 무시 */ } }, { capture: true, passive: true });
  // 쓸어 넘기다 손가락을 뗄 때도 소리를 켜 본다(맨 처음 조작이 '쓸기'뿐이면 위의 탭 감지로는 소리가 안 켜진다). 그때 놓친 가죽·카드 소리는 여기서 낸다
  document.addEventListener('touchend', () => {
    try {
      if (!audio.ctx) ensureAudio(); else silentModeSound();
      const c = audio.ctx; if (!c) return;
      const fire = () => { const p = lea.pend; if (p && performance.now() - p.t < 1500) { lea.pend = null; leatherSound(p.dir); } };
      if (c.state === 'running') fire(); else c.resume().then(fire).catch(() => { /* 무시 */ });
    } catch (e) { /* 무시 */ }
  }, { capture: true, passive: true });
  document.addEventListener('touchend', onRelease, { capture: true, passive: true });
  document.addEventListener('keydown', unlockAudio, { capture: true, passive: true });
  // 페이지 넘길 때 소리는 작곡가 커버플로우에서 사진을 옮길 때의 소리와 같다
  // 페이지 넘김 소리: 종이 끝이 튕기는 듯한 "파라락" (후보 4번)
  const pgSnd = { ctx: null, buf: null, last: 0, tries: 0 };
  function pageSound() {
    try { reviveAudio(); } catch (e) { return; }
    const ctx = audio.ctx;
    if (!ctx || !audio.master) return;
    if (ctx.state !== 'running') { if (ctx.state === 'suspended' && pgSnd.tries++ < 3) ctx.resume().then(() => setTimeout(pageSound, 30)).catch(() => {}); return; }
    if (ctx.currentTime < 0.09) { if (pgSnd.tries++ < 3) setTimeout(pageSound, 100); return; } // 막 켜진 소리는 볼륨이 올라가는 중
    pgSnd.tries = 0;
    const nowMs = performance.now(); if (nowMs - pgSnd.last < 80) return; pgSnd.last = nowMs;
    if (pgSnd.ctx !== ctx) { const n = Math.floor(ctx.sampleRate * 0.8), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; pgSnd.buf = b; pgSnd.ctx = ctx; }
    const nz = (t, dur, f0, f1, q, peak, att) => {
      const s = ctx.createBufferSource(); s.buffer = pgSnd.buf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(bp); bp.connect(g); g.connect(audio.master); s.start(t, Math.random() * 0.5, dur + 0.02);
    };
    const t = ctx.currentTime + 0.02;
    for (let i = 0; i < 5; i++) { const f = 2400 + Math.random() * 2500; nz(t + i * 0.028 + Math.random() * 0.01, 0.05, f, f, 1.3, 0.2 - i * 0.02, 0.004); }
    nz(t, 0.25, 2000, 5000, 0.8, 0.2, 0.06);
  }
  function armTick(el) { // 손가락을 댄 순간(제스처)에 소리를 켠다. 재생 중이던 곡은 설정을 바꾸면 어차피 새 곡이 되므로 정리한다
    // 손가락 터치는 '탭'이 있기 전에는 소리를 만들지 않는다: 그 전에 만든 소리는 기기가 잠가 두는 경우가 있다 (마우스는 누르는 순간부터 된다)
    el.addEventListener('pointerdown', e => { if (play.on) stopPlay(false); if (e.pointerType === 'mouse' || userActive()) reviveAudio(); }, { capture: true });
  }


  // 도입 박자계 옆 4컷 애니메이션(졸라맨이 인사 → 앉기 → 두 손 들기 → 내려치기). 템포 글자 아래에 그린다
  // =====================================================================================================
  // 연습 타이머(자명종)  ── 이 블록(tmr…, bell…, alarm… 함수·상수)과 index.html 의 `#score .tmr …` CSS 가 한 묶음이다.
  // =====================================================================================================
  // [무엇을 하나]
  //   악보 왼쪽 위 모서리(TMR_POS)에 있는 시계. 처음엔 모래시계 아이콘(꺼짐). 누르면 커져서(2.5배) 시간 설정 → ▶ 로 시작 → 남은 시간(분)을 보여 주며 줄어듦 → 0 이 되면 알람.
  // [모드 `tmr.mode` — 상태 기계. 전환은 모두 이 파일의 아래 함수들에서만 일어난다]
  //   off    꺼짐(아이콘만 보임)            → 터치: tmrEnterSet() → set
  //   set    시간 설정(시계가 2.5배, 화면 어둡게) → 귀(−/+): tmrHit(), ▶(시계판): run, 바깥 터치: tmrCancelSet()
  //   run    진행                           → 한 번 터치: 0.3초 기다려 두 번째가 없으면 pause / 0.3초 안에 한 번 더: 곧바로 정지(off) / 0.5초 이상 누름: set(재설정)
  //   pause  일시정지                       → 한 번 터치: 0.3초 기다려 두 번째가 없으면 run / 더블 터치: off / 길게 누름: set
  //   pend   0 이 됐는데 곡이 연주 중이거나 설정창이 열려 있어 알람 대기 → 곡 정지·설정창 닫힘 1초 뒤 alarm, 터치하면 취소(off)
  //   alarm  알람 울리는 중                  → 터치: stopAlarm() → off
  // [화면 구조] SVG 안의 <g id="tmr"> 하나가 전부(tmrMarkup). 악보를 다시 그릴 때마다(render) 통째로 새로 만들어진다.
  //   모양은 CSS 클래스(모드 이름 + warn/crit/press/fo/pv)로만 바꾼다. 클래스 계산은 tmrUpdate() 한 곳.
  // [검토할 만한 부분 — 직접 보시라고 적어 둔 것]
  //   1) 남은 시간 계산(tmrTick)이 '틱 사이 경과 시간'을 더하는 방식이고 한 틱에 최대 1초만 인정한다 → 화면이 꺼지거나 탭이 백그라운드로 가서 JS 가 멈춘 시간은 타이머에서 빠진다.
  //      (정석은 '끝나는 시각'을 저장해 두고 비교하는 것. 알람도 JS 가 멈춰 있으면 울리지 않는다)
  //   2) 귀 연타 방지(earLock 0.5초)는 '왼쪽 귀 두 번 침' 버그의 원인을 못 찾은 채 넣은 우회책이다. 폰에서 재현·원인 확인이 필요하다.
  //   3) 진행 중 시계 몸통을 한 색으로 칠하려고 SVG 필터(#tmInkF, feFlood)를 쓴다. 그림을 따로 한 벌 더 두는 것보다 용량은 적지만, 필터는 렌더 비용이 있다.
  //   4) 종소리용 AudioContext(bell)를 음악용(audio.ctx)과 따로 쓴다 — '음악을 먼저 켜면 종소리가 안 난다'는 보고를 재현 못 한 채 넣은 가설 수정이다.
  //   5) 알람 박자는 setTimeout 연쇄(alarmFire)라 탭이 느려지면 박자가 밀릴 수 있다. WebAudio 시계로 미리 예약하는 쪽이 정확하다.
  //   6) 꺼짐 상태에서 시계가 사라지고 나타나는 전환은 CSS 전환(transition) 타이밍(.3s/.35s 지연)에 맞춰 손으로 맞춘 값들이다. 값을 바꾸면 서로 어긋난다(index.html 주석 참고).
  //   7) 시계가 악보 위에 오도록 render() 에서 #tmr 을 SVG 맨 끝으로 옮기는 코드가 있다. 그 위치를 바꾸면 전환 애니메이션이 끊긴다(자식 요소를 다시 붙이면 CSS 전환이 초기화되기 때문).
  // [빠르게 바꿔 볼 수 있는 값] TMR_POS(위치) · BASE_SCALE(평소 크기) · SET_SCALE(설정 때 크기) · ALARM_PATTERN(알람 박자) · TAP_DOUBLE_MS/LONG_MS(터치 규칙)
  // 상태. total: 시작할 때 설정한 초 / left: 남은 초 / last: 마지막으로 시간을 센 시각(performance.now) / setMin: 설정창에서 맞춰 둔 분 /
  // lastSet: 마지막으로 시작한 분(다음에 설정창을 열 때 이 값으로 시작, 처음엔 0 → 기본 10분) / prev: 진행 중에 재설정으로 들어왔을 때 돌아갈 곳({mode,left}) /
  // fo: 알람이 끝난 뒤의 꺼짐(true)이면 아이콘이 '거꾸로 뒤집힌 데서 돌아오며' 나타난다(클래스 fo)
  const tmr = { mode: 'off', total: 0, left: 0, last: 0, setMin: 10, lastSet: 0, prev: null }, TMR_R = 21; // TMR_R: 시계판 반지름(SVG 단위). 아래 모든 그림 치수의 기준
  const TMR_POS = { x: 34, y: 38 }; // 시계 중심(SVG 좌표): 악보 왼쪽 위 모서리. 설정 때 커진 시계가 화면 밖으로 나가지 않게 하는 보정은 tmrUpdate 의 tx/ty
  // 시계판 위 부채꼴 경로. 12시에서 시계 방향으로 frac(0~1)만큼. 설정 중엔 설정한 분/60, 진행 중엔 남은 초/3600 (1시간이 한 바퀴)
  const tmrWedge = (cx, cy, r, frac) => {
    if (frac <= 0) return '';
    if (frac >= 0.9999) return `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r}Z`;
    const t = frac * Math.PI * 2;
    return `M${cx} ${cy}L${cx} ${cy - r}A${r} ${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${(cx + r * Math.sin(t)).toFixed(2)} ${(cy - r * Math.cos(t)).toFixed(2)}Z`;
  };
  // 자명종 그림: 원본 이미지에서 시계판 안의 눈금·시침·분침을 지우고 앱의 글씨색(검정)으로 바꾼 것. 시계판(disc)과 나머지 부품(귀·해머·다리)을 따로 둬서, 꺼짐 상태에서는 시계판만 보인다
  // 시계 그림 조각들(base64 PNG, 모두 같은 230×238 캔버스에서 잘린 것이라 같은 좌표계를 쓴다). 원본 사진에서 만든 것: 사진을 그대로 바탕으로 쓴다는 규칙에 따라 다시 그리지 않았다.
  //   disc: 시계판(크림색 판+테두리) / parts: 다리 / earL·earR: 양쪽 귀(설정 중 −/+ 버튼) / hammer: 가운데 해머(귀를 침) / w,h: 캔버스 크기 / cx,cy,r: 시계판 중심과 반지름(픽셀)
  //   귀·▶ 는 같은 질감(거의 검정 + 흰 반사광)으로 만들어 서로 맞춘 것이다 — 한쪽만 바꾸지 말 것.
  const TMR_IMG = { disc: 'data:image/png;base64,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', parts: 'data:image/png;base64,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', earL: 'data:image/png;base64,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', earR: 'data:image/png;base64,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', hammer: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAOYAAADuCAYAAAAtOXvWAAADVklEQVR42u3cy2/MWxwA8ENrpkSnelU9EmFxy0K8FmJRjWmox8Ldi1SIqkew8A+IpeTGhiBFkHqsREJCSkSTpgkhEkQiYnEl4jHUo+2tTqeMBcMljcfVzEwzn89qTvLL/E6+J9853/M75zchAAAAAACQPcOEIPe2bmoYtWf/oZ5MO15THW1tq0pl5+5H33/5vGb4120kZoH7e9e20rLyaX2ZdlHxxVQ27/+uf8mI9Y1bkkZCYha8g017o9evnRvZcv7GiokV5Qv/efxsba77VBKNHK+aXrT10pVEpxGSmAVtwtjSd/nUn3F/lJ2ML1624b/lNRKzoMyqmrw28fL1oXzr19OOrqKPa9125W0OFAtBbtTVVsYGKhd3bl6esz7t2Hfhq/aq+pWhta3dYOXAcCHIjXxew1WUx56FEIKHQWZMPnny6HHO+/DiVed4I2HGBCRmflheOS4iCkjMIezA2VuCYI1JNlxIPO/7laQcrOTc+NdswQ/2MfmBKRPH1if7+o6GPNzHbFy6KNbUctkJIKVsKLi9zIdPOprDT25fZMvUSeOPxGuqo/d7em2XKGULT6q/KhlCIkQjkTWx0SOXdP37dsA3O7p7ekNFeawuDNJWSEk0cvx718xbEN82a+4c+5hK2cLVuG7pmKbDLa+/d028pjqafJPo/u1f4eKi96lUf/PVOw8aQvj4ZHigte63r6EhMQtSvKY6uqp+ZTjRfCoMdDa1rrYy1t1R1jEY90qn08cyiVlXWxkLQ+hEklKWrGpta09m40zqpxnz84/BpSvtkjB4+MP/Tai76V5RkJjkmf4Zw0oyM55oKGUJefIvB6fPhNvph8cyZWhpRef2X/2erhex3W037zXMn/nn6hC80gUA4YdPgEUBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAhqgP0tbUlGpjCCgAAAAASUVORK5CYII=', w: 230, h: 238, cx: 115.3, cy: 126.1, r: 81.1 };
  // 태엽 손잡이 두 조각: sh = 축(고정), wg = 날개(타이머가 도는 동안 scaleY 로 뒤집히듯 돈다. css tmWind). w,h 는 원본 픽셀
  const TMR_KEY = { sh: { u: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFMAAACCCAMAAAANDgS4AAAAYFBMVEUAAABANCoRDQkYEw8+Mig2LCMRDQkUFAEiGxUsIxwRDQkRDQkRDQkRDQkQDAhnV0dYSjwQEApyYVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD8X9PuAAAAIHRSTlMA//3///+5DP//j1pu0iv//zH/AAAAAAAAAAAAAAAAAENNbS8AAAF3SURBVHja7ZfLkoQgDEXlLU/t/v+PHYLa46gLmYaFVfcspLTKY4JC4jAAAAAAAAAAAMiYh8TpOzhDB6dur0yxQ+q8vTPyDmHy9rPZ3PnKylZOk5JJPjhS/jrNfc4JOx1j0RFquZafoCtwPuwXoOd77Hub12p0KPjD7UJO0/r6/8+asxDlIKb34tT8a+w8j4KY53nawrSqAjuKv8qRMVmUQkqZnamEzirJ3oKgjC1dWZ2MnI6Uisn7vhzLxcneSXNsa5Qfl9x88uCk1SSqjRd8nPPw4o2dTLaPk7GyClo7yztSbZ1GP8opz5/ePfrEuXqPTmtVfiRtDzTYS8ZLrNoyOzqXvW83VCBW7/5bct/vnny0o12clOqxmnyJyNORaxwlHx0dotZUCaK7JPgLgj5bqW4apxMV6ER1Ng+VXYIPhxKpmvQzSwkNei13bZslrzlv3i8Z195ZCnuH1rtDn+z4M/r51MFp9EP+43r8bwIAAAAAAAAAAMMPdiMY9TlPBGgAAAAASUVORK5CYII=', w: 83, h: 130 }, wg: { u: 'data:image/png;base64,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', w: 60, h: 130 } };
  // 태엽 손잡이를 시계판 오른쪽에 붙여 그린다. .ke 는 날개가 옆으로 눕는 순간 얇은 선이 되지 않게 받쳐 주는 가짜 두께(css tmEdge 로 그때만 보임)
  function keyMarkup(cx, cy) {
    const k = 22 / TMR_KEY.sh.h, sw = TMR_KEY.sh.w * k, ww = TMR_KEY.wg.w * k, hh = 22, x0 = cx + TMR_R * 0.85, y0 = cy - hh / 2;
    const im = (c, u, x, w) => `<image class="${c}" href="${u}" x="${x.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${hh}"/>`;
    const ex = x0 + sw - 0.3 + ww * 0.06, ew = ww * 0.88, ey = cy - 1.7; // 날개의 두께(옆면): 날개가 얇게 눕는 순간에도 얇은 선이 되지 않게 받쳐 준다
    return im('', TMR_KEY.sh.u, x0, sw) + `<rect class="ke" x="${ex.toFixed(1)}" y="${ey.toFixed(1)}" width="${ew.toFixed(1)}" height="3.4" rx="1.7"/>` + im('kw', TMR_KEY.wg.u, x0 + sw - 0.3, ww);
  }
  // 비활성(꺼짐) 아이콘: 모래시계가 들어 있는 시계 모양. 누르면 180도 돌며 2배로 커지고 사라지면서, 그 원 자리에 시계판과 설정 컨트롤이 나타난다
  // (u: 이미지, w,h: 원본 크기, cx,cy: 중심, outer: 바깥 원 반지름 — 시계판과 같은 크기로 맞추는 기준)
  const TMR_ICON = { u: 'data:image/png;base64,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', w: 180, h: 188, cx: 90.00, cy: 97.71, outer: 87.19 };
  // 남은 시간 숫자: 시계 사진의 문자판에서 오려낸 숫자(3은 사진에 없어서 준비되기 전까지 임시 글자)
  // 글자 하나하나: u 이미지 / w,h 이미지 크기 / ox,oy 글자 시작점 보정 / gw,gh 실제 글자 크기. 단위는 원본 사진 픽셀(높이 약 68)이다. 이미지는 화면에 그려지는 크기의 약 1.3배 해상도로 줄여 두었다
  const TMR_GLY = { '0': { u: 'data:image/png;base64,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', w: 80.00, h: 84.00, ox: 7.75, oy: 7.50, gw: 64.00, gh: 68.50 }, '1': { u: 'data:image/png;base64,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', w: 67.00, h: 83.00, ox: 8.75, oy: 7.25, gw: 50.00, gh: 67.75 }, '2': { u: 'data:image/png;base64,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', w: 90.00, h: 84.00, ox: 8.25, oy: 7.25, gw: 73.50, gh: 68.75 }, '3': { u: 'data:image/png;base64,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', w: 74.00, h: 85.00, ox: 8.25, oy: 7.25, gw: 58.00, gh: 69.50 }, '4': { u: 'data:image/png;base64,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', w: 105.00, h: 85.00, ox: 8.50, oy: 8.25, gw: 87.50, gh: 69.00 }, '5': { u: 'data:image/png;base64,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', w: 93.00, h: 84.00, ox: 7.75, oy: 8.50, gw: 77.50, gh: 68.00 }, '6': { u: 'data:image/png;base64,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', w: 79.00, h: 85.00, ox: 7.75, oy: 7.50, gw: 63.75, gh: 70.00 }, '7': { u: 'data:image/png;base64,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', w: 73.00, h: 84.00, ox: 7.75, oy: 7.75, gw: 56.75, gh: 68.50 }, '8': { u: 'data:image/png;base64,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', w: 96.00, h: 85.00, ox: 7.50, oy: 8.00, gw: 80.00, gh: 69.50 }, '9': { u: 'data:image/png;base64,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', w: 80.00, h: 86.00, ox: 7.50, oy: 7.50, gw: 65.00, gh: 70.50 } };
  // 숫자 문자열(최대 두 자리)을 이미지로 이어 붙인 SVG 조각을 만든다. (cx,cy) 가운데 정렬, hh = 글자 높이(SVG 단위; 기본 13.2, 설정창의 작은 숫자는 8.4)
  function tmrDigits(str, cx, cy, hh) {
    // 시계 사진의 10·11·12 실측: 앞 글자 왼쪽 끝 → 뒤 글자 왼쪽 끝 간격 = 앞 글자 폭 − 약 10px(글자 높이 68 기준), 두 자리도 글자 크기는 한 자리와 같음
    const k = (hh || 13.2) / 68.5, ov = 10, OW = { 0: 64, 1: 51, 2: 74, 3: 58, 4: 89, 5: 77, 6: 63, 7: 57, 8: 80, 9: 64 }; // OW: 사진에서 오린 원래 글자 폭
    const items = [...str].map(ch => TMR_GLY[ch]);
    const adv = [...str].map(ch => OW[ch] - ov);
    let total = 0;
    items.forEach((g, i) => { total += i < items.length - 1 ? adv[i] : g.gw; });
    let x = cx - total * k / 2, out = '';
    items.forEach((g, i) => {
      out += `<image href="${g.u}" x="${(x - g.ox * k).toFixed(2)}" y="${(cy + 0.4 - (g.oy + g.gh / 2) * k).toFixed(2)}" width="${(g.w * k).toFixed(2)}" height="${(g.h * k).toFixed(2)}"/>`;
      x += adv[i] * k;
    });
    return out;
  }
  // 꺼짐 아이콘(모래시계). 설정 때 180도 돌며 커졌다 사라지고(css .tm-ico), 알람이 끝나면 거꾸로 된 데서 원위치로 돌아온다
  function icoMarkup(cx, cy) {
    const k = (TMR_R * 1.2) / TMR_ICON.outer, w = TMR_ICON.w * k, h = TMR_ICON.h * k;
    return `<image class="tm-ico" href="${TMR_ICON.u}" x="${(cx - TMR_ICON.cx * k).toFixed(2)}" y="${(cy - TMR_ICON.cy * k).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" style="transform-origin:${cx.toFixed(1)}px ${cy.toFixed(1)}px"/>`;
  }
  // 설명: 진행·알람·일시정지 상태에서는 시계판을 그리지 않고(악보 종이색이 그대로 보이게) 이 테두리만 그린다. 사진에서 반지름을 재서 맞췄다.
  // 진행 중 시계의 테두리(바깥 지름 99.6, 안쪽 81.1: 사진 속 시계 기준): 이미지 대신 도형으로 그려 메모리를 아낀다
  function ringPath(cx, cy) {
    const k = TMR_R / TMR_IMG.r, ro = 99.6 * k, ri = 80.8 * k, c = (r) => `M${(cx - r).toFixed(2)} ${cy.toFixed(2)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0Z`;
    return c(ro) + c(ri);
  }
  // 시계 한 벌의 SVG 마크업. 아래 순서가 그리는 순서(= 위에 겹치는 순서)이므로 바꾸지 말 것.
  //   tm-hit(눌림 영역; 꺼짐에선 키 포함 넓게) → [몸통 .tm-body(태엽·다리·귀) + 해머] .tm-parts → 시계판 이미지(.tm-dimg, 설정 때) / 테두리 도형(.tm-ring, 진행 때)
  //   → 웨지 → 일시정지 막 → 숫자들 → 꺼짐 아이콘 → 시계판 눌림 영역 → ▶ → 귀 눌림 영역(투명 원)과 −/+ 글자
  //   귀 눌림 영역(.tm-ear)은 귀 그림과 따로 둔 투명 원이다(귀 그림은 흔들리고 눌려 들어가므로 눌림 판정이 같이 움직이면 안 된다).
  function tmrMarkup(cx, cy) {
    const k = TMR_R / TMR_IMG.r, w = TMR_IMG.w * k, h = TMR_IMG.h * k, x = cx - TMR_IMG.cx * k, y = cy - TMR_IMG.cy * k;
    const im = (c, u) => `<image class="${c}" href="${u}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"/>`;
    const ex = 21.2, ey = -24.9, f = v => v.toFixed(1); // 종(귀)의 중심: 시계판 중심에서의 거리
    return `<g id="tmr" class="tmr off" data-cx="${f(cx)}" data-cy="${f(cy)}" role="button" aria-label="연습 타이머(자명종)">` +
      `<rect class="tm-hit" x="${f(x)}" y="${f(y)}" width="${f(w + 16)}" height="${f(h)}" fill="transparent"/>` +
      // 시계판 말고 나머지(귀·해머·다리·태엽 손잡이)는 꺼짐 상태에서 숨는다. 태엽은 타이머가 도는 동안 날개가 뒤집히듯 돌아 풀리는 모습
      `<defs><filter id="tmInkF" x="-20%" y="-20%" width="140%" height="140%"><feFlood flood-color="#3a332c"/><feComposite in2="SourceAlpha" operator="in"/></filter></defs><g class="tm-parts"><g class="tm-body">` + keyMarkup(cx, cy) + im('', TMR_IMG.parts) + im('tm-ear-img el', TMR_IMG.earL).replace('<image ', `<image style="transform-origin:${f(x + 46 * k)}px ${f(y + 46 * k)}px" `) + im('tm-ear-img er', TMR_IMG.earR).replace('<image ', `<image style="transform-origin:${f(x + 181.7 * k)}px ${f(y + 45.5 * k)}px" `) + `</g>` + im('tm-hammer', TMR_IMG.hammer).replace('<image ', `<image style="transform-origin:${f(cx)}px ${f(cy)}px" `) + `</g>` +
      im('tm-dimg', TMR_IMG.disc) + `<path class="tm-ring" fill-rule="evenodd" d="${ringPath(cx, cy)}" pointer-events="none"/>` +
      `<path id="tmWedge" class="tm-wedge" d="" pointer-events="none"/>` +
      `<circle class="tm-pz" cx="${f(cx)}" cy="${f(cy)}" r="${TMR_R - 1.5}" pointer-events="none"/>` +
      `<g id="tmNum" class="tm-num" data-v=""></g><g id="tmSet" class="tm-setnum" data-v="" pointer-events="none"></g>` +
      icoMarkup(cx, cy) +
      `<circle class="tm-disc" cx="${f(cx)}" cy="${f(cy)}" r="${f(TMR_R * 1.2)}" fill="transparent"/>` +
      `<g class="tm-play" pointer-events="none">` +
      `<path class="tm-play-b" d="M${f(cx - 4.2)} ${f(cy - 6.5)}L${f(cx + 7.2)} ${f(cy)}L${f(cx - 4.2)} ${f(cy + 6.5)}Z" fill="#0c0a09"/>` +
      `<path d="M${f(cx - 2.4)} ${f(cy - 4.17)}Q${f(cx + .85)} ${f(cy - 3.0)} ${f(cx + 3.6)} ${f(cy - .7)}Q${f(cx + .35)} ${f(cy - 1.87)} ${f(cx - 2.4)} ${f(cy - 4.17)}Z" fill="#fff" stroke="none"/>` +
      `<circle cx="${f(cx - 1.9)}" cy="${f(cy - 2.5)}" r=".5" fill="#fff" stroke="none"/></g>` +
      `<circle class="tm-ear" data-d="-1" cx="${f(cx - ex)}" cy="${f(cy + ey)}" r="8.5" fill="transparent"/><text class="tm-sign" x="${f(cx - ex)}" y="${f(cy + ey + 0.4)}" pointer-events="none">\u2212</text>` +
      `<circle class="tm-ear" data-d="1" cx="${f(cx + ex)}" cy="${f(cy + ey)}" r="8.5" fill="transparent"/><text class="tm-sign" x="${f(cx + ex)}" y="${f(cy + ey + 0.4)}" pointer-events="none">+</text></g>`;
  }
  // [스크린] #tmScrim 은 #tmr 밖(그 바로 아래)에 있다. 시계 안에 두면 시계가 2.5배로 커질 때 스크린도 같이 커져서 매우 커야 했기 때문.
  // 설정 중 어둡게 덮는 스크린: 시계와 따로 두고, 지금 보이는 화면(창)의 크기와 위치에 정확히 맞춘다(스크롤·크기 변경 때도 따라간다)
  function tmrFitScrim() {
    const sc = $('tmScrim'), m = sc && sc.ownerSVGElement && sc.ownerSVGElement.getScreenCTM(); if (!m) return;
    sc.setAttribute('x', (-m.e / m.a - 1).toFixed(1)); sc.setAttribute('y', (-m.f / m.d - 1).toFixed(1));
    sc.setAttribute('width', (window.innerWidth / m.a + 2).toFixed(1)); sc.setAttribute('height', (window.innerHeight / m.d + 2).toFixed(1));
  }
  window.addEventListener('scroll', () => { if (tmr.mode === 'set') tmrFitScrim(); }, { capture: true, passive: true });
  window.addEventListener('resize', () => { if (tmr.mode === 'set') tmrFitScrim(); });
  const SET_SCALE = 2.5; // 시간 설정 중 시계 크기(평소 크기 BASE_SCALE 이 아니라 원래 그림 크기 기준 배율)
  const BASE_SCALE = 0.8; // 꺼짐 아이콘·진행 중 시계 크기(설정 시계 대비 비율이 아니라 원래 크기에 곱하는 값)
  // 화면을 지금 상태(tmr.*)에 맞게 고치는 유일한 함수. 상태를 바꾼 곳은 모두 마지막에 이걸 부른다. 같은 값이면 DOM 을 건드리지 않게 비교해서 쓴다.
  //   클래스 문자열: 'tmr <모드>' + [진행·정지: 남은 10분 이하 warn(주황) / 5분 이하 crit(빨강), 길게 누르는 중 press(살짝 눌린 모양)] / [꺼짐: 알람 뒤 fo] / [설정: 진행 중에서 왔으면 pv]
  //   pv = '진행 중에서 설정으로 온 것' → 시계판이 크림색으로 바로 바뀌고 서서히 나타나는 연출은 건너뛴다.
  function tmrUpdate() {
    const g = $('tmr'); if (!g) return;
    const cx = +g.dataset.cx, cy = +g.dataset.cy, m = tmr.mode, mins = tmr.left / 60;
    const cls = 'tmr ' + m + (m === 'run' || m === 'pause' ? (mins <= 5 ? ' crit' : mins <= 10 ? ' warn' : '') + (tmrT.press ? ' press' : '') : (m === 'off' && tmr.fo ? ' fo' : m === 'set' && tmr.prev ? ' pv' : ''));
    if (g.getAttribute('class') !== cls) g.setAttribute('class', cls);
    // 웨지(부채꼴) 각도·숫자 갱신
    const frac = m === 'set' ? tmr.setMin / 60 : m === 'off' ? 0 : tmr.left / 3600;
    $('tmWedge').setAttribute('d', tmrWedge(cx, cy, TMR_R - 1.5, frac));
    { const sv = m === 'set' ? String(tmr.setMin) : '', sg = $('tmSet'); // 시간 설정 중: 재생 마크 아래에 맞춘 분을 보여 준다
      if (sg.dataset.v !== sv) { if (sv) { sg.dataset.v = sv; sg.innerHTML = tmrDigits(sv, cx + 1.5, cy + 12, 8.4); } else sg.dataset.v = ''; } }
    const nv = m === 'run' || m === 'pause' || m === 'pend' || m === 'alarm' ? String(Math.max(0, Math.ceil(mins - 1e-6))) : '', nm = $('tmNum');
    if (nm.dataset.v !== nv) { nm.dataset.v = nv; nm.innerHTML = nv ? tmrDigits(nv, cx, cy) : ''; }
    // 시간 맞추기: 시계가 SET_SCALE 배로 커진다. 모서리에 있으므로 커진 시계가 화면 밖으로 나가지 않게 tx(오른쪽으로)·ty(아래로) 밀어 준다
    //   (34·44·46 은 설정 시계가 중심에서 왼쪽/오른쪽(태엽 포함)/위로 뻗는 길이, 6·8 은 여백. 시계 그림을 바꾸면 이 값도 같이 봐야 한다)
    const svg = g.ownerSVGElement, vw = svg.viewBox.baseVal.width, lx = Math.max(0, SET_SCALE * 34 + 6 - cx), tx = m === 'set' ? lx - Math.max(0, cx + lx + SET_SCALE * 44 + 6 - vw) : 0, ty = m === 'set' ? Math.max(0, SET_SCALE * 46 + 8 - cy) : 0;
    // 설정 중: ① 어두운 스크린을 화면 전체에 ② body 에 tmr-set 을 달아 페이지 넘김 모서리(#pgCorner·#pgHint)는 어둡게 하고 눌러도 반응하지 않게 한다(css 참고)
    // 모서리는 SVG 바깥 HTML 이라 SVG 안의 스크린이 덮을 수 없어서 따로 처리한다. 모서리를 누르면 그 아래의 스크린이 눌려 설정이 취소된다
    { const sc = $('tmScrim'); if (sc) { sc.classList.toggle('on', m === 'set'); if (m === 'set') tmrFitScrim(); } document.body.classList.toggle('tmr-set', m === 'set'); }
    g.style.transformOrigin = `${cx}px ${cy}px`;
    g.style.transition = '';
    g.style.transform = m === 'set' ? `translate(${tx}px, ${ty}px) scale(${SET_SCALE})` : `translate(0px, 0px) scale(${BASE_SCALE})`;
    tmrShown = Math.ceil(mins - 1e-6); tmrDrawn = performance.now(); tmrSync();
  }
  // 타이머 틱: 돌아가는 동안에만 켜 둔다(꺼져 있을 땐 깨우지 않는다). 화면은 분이 바뀌거나 2초마다만 다시 그린다(조각 각도는 1초에 0.1도)
  let tmrIv = null, tmrShown = -1, tmrDrawn = 0;
  function tmrTick() {
    const now = performance.now(), dt = (now - tmr.last) / 1000; tmr.last = now;
    if (tmr.mode !== 'run') return;
    tmr.left = Math.max(0, tmr.left - Math.min(dt, 1));
    if (tmr.left <= 0) { if (play.on || !$('drawer').hidden) { tmr.mode = 'pend'; tmrUpdate(); } else startAlarm(); } // 0이 되면 알람. 곡이 연주 중이면 곡이 끝난 뒤(진행 바가 첫 마디로 돌아온 1초 뒤)에 울린다
    else if (Math.ceil(tmr.left / 60) !== tmrShown || now - tmrDrawn >= 2000) tmrUpdate();
  }
  function tmrSync() { // 모드에 맞춰 틱을 켜고 끈다
    if (tmr.mode === 'run') { if (!tmrIv) { tmr.last = performance.now(); tmrIv = setInterval(tmrTick, 250); } } else if (tmrIv) { clearInterval(tmrIv); tmrIv = null; }
  }
  // 정지: 꺼짐으로(아이콘만 보임). tmrCancelSet 과 달리 시간·이전 상태를 모두 버린다
  function tmrStop() { tmr.mode = 'off'; tmr.total = tmr.left = 0; tmr.prev = null; tmrUpdate(); }
  // 시간 맞추기에서 −/+ : 5분 단위로 맞춘다. 5의 배수가 아닌 값(남은 시간 11분 등)이면 가까운 5의 배수로 먼저 맞춘다(− → 10, + → 15)
  function tmrStep(d) {
    let v = tmr.setMin;
    v = d > 0 ? (v % 5 ? Math.ceil(v / 5) * 5 : v + 5) : (v % 5 ? Math.floor(v / 5) * 5 : v - 5);
    tmr.setMin = Math.max(5, Math.min(60, v));
  }
  function tmrEnterSet() { // 꺼짐에서는 지난번 맞춘 시간(처음은 10분)으로, 진행 중에는 남은 시간으로 시작. 맞추는 동안 시간은 멈춘다
    if (tmr.mode === 'run' || tmr.mode === 'pause') { tmr.prev = { mode: tmr.mode, left: tmr.left }; tmr.setMin = Math.max(5, Math.min(60, Math.ceil(tmr.left / 60 - 1e-6))); }
    else { tmr.prev = null; tmr.setMin = tmr.lastSet || 10; }
    tmrT.cand = false; if (tmrT.tp) { clearTimeout(tmrT.tp); tmrT.tp = null; } tmr.fo = false; tmr.mode = 'set'; tmrUpdate();
  }
  function tmrCancelSet() { // 설정 취소: 꺼짐에서 왔으면 다시 꺼짐, 진행 중에서 왔으면 하던 상태로 돌아간다
    const p = tmr.prev; tmr.prev = null;
    if (p) { tmr.mode = p.mode; tmr.left = p.left; tmr.last = performance.now(); } else { tmr.mode = 'off'; tmr.total = tmr.left = 0; }
    tmrUpdate();
  }
  // 시계 터치. 꺼짐 → 시간 맞추기(종의 −/+ 로 5분씩, 시계판을 누르면 시작) → 진행.
  // 진행·일시정지 중에는 악보와 같은 규칙: 한 번 누르면 일시정지/이어서, 0.3초 안에 또 누르면 정지. 1초 넘게 누르고 있으면 다시 시간 맞추기
  // 터치 처리용 임시 값(상태가 아니라 '손가락' 정보): earLock 귀 잠금이 풀리는 시각 / at·cand 더블터치 첫 터치 시각과 대기 여부 / stopAt 정지한 시각(직후 터치 무시용) / lp·pr 길게 누름·눌림 표시 타이머 / tp 한 번 터치 뒤 일시정지를 0.3초 미루는 타이머 / press 눌림 표시 중 / swallow 길게 눌러 들어간 뒤 손 뗄 때 오는 클릭 무시 / px,py 누르기 시작한 좌표
  const tmrT = { earLock: 0, at: 0, cand: false, stopAt: -1e9, lp: null, tp: null, swallow: false, px: 0, py: 0 };
  // 종소리 전용 소리 장치: 음악 재생·일시정지·정지 때 바뀌거나 닫히는 장치와 따로 둔다 (음악을 먼저 쓴 뒤에도 소리가 나게)
  // [종소리] 귀를 칠 때(set)와 알람(alarm)이 쓴다. bellPrep() 은 반드시 사용자 터치 안에서 불러야 소리가 난다(iOS 소리 잠금). 알람은 터치 없이 울려야 하므로 ▶ 를 누를 때·귀를 칠 때 미리 불러 둔다.
  const bell = { ctx: null, last: -1e9 };
  function bellPrep() { // 손가락이 닿은 그 클릭 안에서 만들고 깨운다
    try {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      if (!bell.ctx || bell.ctx.state === 'closed') { bell.ctx = new C(); bell.out = bell.ctx.createGain(); bell.out.gain.value = 0.9; bell.out.connect(bell.ctx.destination); }
      if (bell.ctx.state !== 'running') bell.ctx.resume().catch(() => { /* 무시 */ });
      if (typeof silentModeSound === 'function') silentModeSound();
    } catch (e) { /* 소리 없이 */ }
  }
  // ---------- 알람: 타이머가 0이 되면 ----------
  // 해머가 왼쪽·오른쪽 귀를 번갈아 때리고(종소리), 맞을 때마다 귀가 떨리고 시계가 옆으로 흔들린다. 한 번 터치하면 멈추고 비활성 아이콘으로 돌아간다.
  // 패턴 = 한 주기 안에서 때리는 시각(ms)과 주기(ms). 왼쪽부터 번갈아 때린다.
  // 박자: 한 주기(period ms) 안에서 때리는 시각(hits, ms). 짝수 번째는 왼쪽 귀·홀수 번째는 오른쪽 귀(−: 높고 맑은 종 / +: 바 차임). 여러 후보 중 사용자가 고른 '느린 교대'만 남겼다.
  const ALARM_PATTERN = { hits: [0, 520], period: 1040 };
  const alarm = { on: false, tm: [], i: 0, t0: 0, ang: 0, shk: null };
  // i 번째 타격의 예정 시각(performance.now 기준): 시작 시각 + 지난 주기 수 × 주기 + 주기 안 위치
  const alarmAt = i => { const p = ALARM_PATTERN, n = p.hits.length; return alarm.t0 + Math.floor(i / n) * p.period + p.hits[i % n]; };
  // 해머를 deg 도(왼쪽 −41 / 오른쪽 41 / 가운데 0)로 ms 동안 돌린다. 귀를 칠 때 쓰는 CSS 애니메이션(hl/hr)과 달리 인라인 transition 으로 직접 움직인다
  function alarmHammer(deg, ms) {
    const h = document.querySelector('#tmr .tm-hammer'); if (!h) return;
    h.classList.remove('hl', 'hr');
    h.style.transition = 'transform ' + Math.max(40, ms) + 'ms ease-in-out'; h.style.transform = 'rotate(' + deg + 'deg)'; alarm.ang = deg;
  }
  // 귀 진동(눌려 들어갔다 떨며 돌아옴; css earVib). 같은 클래스를 지웠다 다시 붙이려고 중간에 레이아웃을 한 번 강제로 읽는다(void ...getBoundingClientRect)
  function earVib(side) {
    const ear = document.querySelector('#tmr .tm-ear-img.' + (side < 0 ? 'el' : 'er'));
    if (ear) { ear.classList.remove('vib'); void ear.getBoundingClientRect(); ear.classList.add('vib'); }
  }
  function alarmShake(side, ms) { // 맞은 쪽으로 밀렸다가 흔들리며 돌아온다
    const g = $('tmr'); if (!g || !g.animate) return;
    if (alarm.shk) { try { alarm.shk.cancel(); } catch (e) { /* 무시 */ } }
    const k = side * 2.4;
    try { alarm.shk = g.animate([{ translate: '0px 0px' }, { translate: k + 'px 0px', offset: .2 }, { translate: (-k * .6) + 'px 0px', offset: .5 }, { translate: (k * .3) + 'px 0px', offset: .75 }, { translate: '0px 0px' }], { duration: Math.max(120, Math.min(260, ms)), easing: 'ease-out' }); } catch (e) { /* 무시 */ }
  }
  // i 번째 타격: 소리+귀 진동+시계 흔들림을 내고, 해머를 다음 귀로 보낸 뒤, 다음 타격을 예약한다(setTimeout 연쇄)
  function alarmFire(i) {
    if (!alarm.on) return;
    const side = i % 2 === 0 ? -1 : 1;
    bellSound(side, true); earVib(side); alarmShake(side, 240);
    const tn = alarmAt(i + 1), gap = tn - alarmAt(i), nside = side < 0 ? 1 : -1;
    if (gap <= 350) alarmHammer(nside * 41, gap); // 곧 다음 박: 반대쪽 귀로 바로 건너간다
    else { alarmHammer(0, 220); alarm.tm.push(setTimeout(() => alarmHammer(nside * 41, 160), Math.max(0, tn - performance.now() - 160))); }
    alarm.i = i + 1;
    alarm.tm.push(setTimeout(() => alarmFire(i + 1), Math.max(0, tn - performance.now())));
  }
  // 알람 시작: 모드를 alarm 으로 바꾸고 0.45초 뒤 첫 타격. (해머는 그 전에 왼쪽 귀로 미리 올라가 있는다)
  function startAlarm() {
    alarm.on = true; alarm.tm.forEach(clearTimeout); alarm.tm = []; alarm.ang = 0; alarm.i = 0;
    tmr.mode = 'alarm'; tmr.left = 0; tmr.fo = false; tmrUpdate();
    bellPrep();
    const h = document.querySelector('#tmr .tm-hammer'); if (h) { h.classList.remove('hl', 'hr'); h.style.transition = 'none'; h.style.transform = 'rotate(0deg)'; void h.getBoundingClientRect(); }
    alarm.t0 = performance.now() + 450; // 알람이 시작되고 첫 타격까지
    alarm.tm.push(setTimeout(() => alarmHammer(-41, 160), 450 - 160));
    alarm.tm.push(setTimeout(() => alarmFire(0), 450));
  }
  function stopAlarm() { // 터치하면: 멈추고 시계가 사라지며 비활성 아이콘이 나타난다
    alarm.on = false; alarm.tm.forEach(clearTimeout); alarm.tm = [];
    if (alarm.shk) { try { alarm.shk.cancel(); } catch (e) { /* 무시 */ } alarm.shk = null; }
    const h = document.querySelector('#tmr .tm-hammer'); if (h) { h.style.transition = ''; h.style.transform = ''; }
    tmr.mode = 'off'; tmr.total = tmr.left = 0; tmr.prev = null; tmr.fo = true; tmrUpdate();
  }
  // 0이 됐을 때 설정창이 열려 있으면 닫힌 뒤, 곡이 아직 연주 중이면 끝나서 진행 바가 첫 마디로 돌아온 뒤 1초 뒤에 알람을 울린다
  // [알람 대기 해제 지점] 곡이 정지·종료될 때(stopPlay 끝)와 설정창이 닫힐 때 불린다. pend 일 때만 1초 뒤 알람을 시작한다(그 사이 다시 곡이 시작되면 취소).
  function tmrPlayEnded() {
    if (tmr.mode !== 'pend') return;
    setTimeout(() => { if (tmr.mode === 'pend' && !play.on && $('drawer').hidden) startAlarm(); }, 1000);
  }

  function tmrHit(d) { // 가운데 해머가 눌린 귀 쪽으로 휘둘러 때린다. 때리는 순간(애니메이션의 30%)에 시간이 바뀐다
    const nowH = performance.now();
    if (nowH < tmrT.earLock) return; // 귀를 한 번 누르면 0.5초 동안은 양쪽 귀 모두 눌러도 반응하지 않는다(연속 타종 방지)
    tmrT.earLock = nowH + 500; bellPrep();
    const h = document.querySelector('#tmr .tm-hammer');
    if (h) { h.classList.remove('hl', 'hr'); void h.getBoundingClientRect(); h.classList.add(d < 0 ? 'hl' : 'hr'); }
    setTimeout(() => {
      if (tmr.mode !== 'set') return;
      const ear = document.querySelector('#tmr .tm-ear-img.' + (d < 0 ? 'el' : 'er'));
      if (ear) { ear.classList.remove('vib'); void ear.getBoundingClientRect(); ear.classList.add('vib'); }
      bellSound(d); tmrStep(d); tmrUpdate();
    }, 90);
  }
  // 악보 위를 길게 누를 때(타이머 재설정 등) 폰이 글자·영역을 선택해 파란 손잡이가 뜨는 것을 막는다
  document.addEventListener('selectstart', e => { if (e.target && e.target.closest && e.target.closest('#sheet, #pgCorner')) e.preventDefault(); }, true);
  document.addEventListener('contextmenu', e => { if (e.target && e.target.closest && e.target.closest('#sheet, #pgCorner')) e.preventDefault(); }, true);
  // 시계 위 터치(클릭) 처리의 입구. 모드별 동작은 위 [모드] 표 참고. 시계 위 클릭은 문서 클릭 처리(2500줄 근처 `closest('#tmr')`)에서 이리로 온다.
  function tmrTap(e) {
    if (tmrT.swallow) { tmrT.swallow = false; return; } // 길게 눌러 설정으로 들어간 뒤 손을 뗄 때 따라오는 클릭
    const now = performance.now(), m = tmr.mode;
    if (m === 'off') { bellPrep(); tmrEnterSet(); return; }
    if (m === 'alarm') { stopAlarm(); return; } // 알람 중 한 번 터치: 알람 멈춤
    if (m === 'pend') { tmrStop(); return; } // 곡이 끝나길 기다리는 중 터치: 알람 취소
    if (m === 'set') {
      const ear = e.target.closest('.tm-ear');
      if (ear) { tmrHit(+ear.dataset.d); return; }
      if (e.target.closest('.tm-disc')) { bellPrep(); tmr.lastSet = tmr.setMin; tmr.total = tmr.left = tmr.setMin * 60; tmr.last = now; tmr.mode = 'run'; tmr.prev = null; tmrT.cand = false; tmrUpdate(); }
      return;
    }
    if (now - tmrT.stopAt <= TAP_DOUBLE_MS) return; // 정지 직후 이어진 3번째 이후 터치는 무시
    if (tmrT.cand && now - tmrT.at <= TAP_DOUBLE_MS) { tmrT.cand = false; if (tmrT.tp) { clearTimeout(tmrT.tp); tmrT.tp = null; } tmrT.stopAt = now; tmrStop(); return; } // 더블 터치: 대기 중이던 일시정지는 취소하고 바로 정지
    // 한 번 터치: 곧바로 일시정지/이어서 하지 않고 TAP_DOUBLE_MS 동안 두 번째 터치를 기다린다.
    // 기다리는 동안 두 번째 터치가 오면 위에서 '정지'가 되고(일시정지가 잠깐 보이지 않는다), 안 오면 그때 일시정지/이어서 한다.
    tmrT.at = now; tmrT.cand = true;
    if (tmrT.tp) clearTimeout(tmrT.tp);
    tmrT.tp = setTimeout(() => {
      tmrT.tp = null;
      if (!tmrT.cand) return; // 그 사이 정지됐거나 다른 모드로 바뀌었으면 아무것도 하지 않는다
      tmrT.cand = false;
      if (tmr.mode === 'run') tmr.mode = 'pause'; else if (tmr.mode === 'pause') { tmr.mode = 'run'; tmr.last = performance.now(); } else return;
      tmrUpdate();
    }, TAP_DOUBLE_MS);
  }
  { // 진행·일시정지 중 시계를 1초 이상 누르고 있으면 설정으로. 설정 중 시계 바깥을 누르면 취소
    // (시계가 페이지 넘김 모서리 영역 근처에 있을 때 그 영역이 눌림을 먼저 받는 경우가 있어, 시계 위인지는 좌표로 알아낸다(overClock). 이전에 시계가 오른쪽 위에 있을 때 만든 방식이라, 지금 위치(왼쪽)에서는 꼭 필요하진 않다 — 검토 대상)
    const LONG_MS = 500;
    const pressOff = () => { if (tmrT.pr) { clearTimeout(tmrT.pr); tmrT.pr = null; } tmrT.press = false; const g = $('tmr'); if (g) g.classList.remove('press'); };
    const clr = () => { if (tmrT.lp) { clearTimeout(tmrT.lp); tmrT.lp = null; } pressOff(); };
    const overClock = (x, y) => document.elementsFromPoint(x, y).some(n => n.id === 'tmr' || (n.closest && n.closest('#tmr')));
    document.addEventListener('pointerdown', e => {
      tmrT.swallow = false; clr();
      if ((tmr.mode !== 'run' && tmr.mode !== 'pause') || !overClock(e.clientX, e.clientY)) return;
      tmrT.px = e.clientX; tmrT.py = e.clientY;
      tmrT.pr = setTimeout(() => { tmrT.pr = null; const g = $('tmr'); if (g && (tmr.mode === 'run' || tmr.mode === 'pause')) { tmrT.press = true; g.classList.add('press'); } }, 100); // 꾹 누르는 중: 시계가 살짝 눌려 줄어든다
      tmrT.lp = setTimeout(() => { tmrT.lp = null; pressOff(); if (tmr.mode === 'run' || tmr.mode === 'pause') { tmrT.swallow = true; tmrEnterSet(); } }, LONG_MS);
    }, true);
    document.addEventListener('pointermove', e => { if (tmrT.lp && Math.hypot(e.clientX - tmrT.px, e.clientY - tmrT.py) > 12) clr(); }, true);
    ['pointerup', 'pointercancel'].forEach(n => document.addEventListener(n, clr, true));
    $('score').addEventListener('contextmenu', e => { if (e.target.closest('#tmr')) e.preventDefault(); });
    // 설정 중에는 시계·스크린 말고 어디를 눌러도(페이지 모서리 포함) 설정 취소. 캡처 단계에서 가로채므로 눌림이 다른 동작으로 이어지지 않는다.
    document.addEventListener('click', e => { // 시계 바깥을 누르면 설정 취소(그 누름은 다른 동작으로 이어지지 않는다). 페이지 모서리 영역이 받은 진짜 클릭은 건너뛴다(눌림은 아래 요소로 따로 넘어온다)
      if (tmr.mode === 'set' && !e.target.closest('#tmr') && e.target.id !== 'pgCorner') { e.preventDefault(); e.stopPropagation(); tmrCancelSet(); }
    }, true);
  }
  function cnMarkup(ax, ay) {
    const H = 46, k = H / 542;
    return `<g id="cn" class="b0" style="--beat:${f1(60 / state.bpm * 100) / 100}s" transform="translate(${f1(ax + 170 * k)} ${f1(ay - 370 * k)}) scale(${k.toFixed(4)})" pointer-events="none"><g class="cn-fade">` +
      `<path d="M-120 904H960" stroke="currentColor" stroke-width="7" stroke-linecap="round" opacity=".25"/>` +
      `<image href="anim/stool.webp" x="148" y="772" width="168" height="130"/><g class="cn-piano"><image href="anim/piano.webp" x="318" y="440" width="664" height="468"/></g>` +
      `<g class="cn-f f1"><path class="ink" d="M40 760L20 898M40 760L64 898"/><g class="bow"><g class="ub"><path class="ink" d="M40 632V760"/><path class="ink" d="M40 650L14 706"/><path class="ink" d="M40 650L78 700L48 672"/></g><g class="bh"><circle class="ink" cx="40" cy="590" r="36"/><path class="thin" style="stroke-width:6" d="M24 586Q29 593 34 586M46 586Q51 593 56 586"/><path class="thin" style="stroke-width:6" d="M33 602Q40 608 47 602"/></g></g></g>` +
      `<g class="cn-f f2"><circle class="ink" cx="236" cy="592" r="36"/><circle cx="252" cy="586" r="6" fill="currentColor"/><path class="thin" style="stroke-width:6" d="M248 606Q256 612 264 606"/><path class="ink" d="M232 628L226 770L318 770L318 898"/><path class="ink" d="M232 650L292 700L346 730"/></g>` +
      `<g class="cn-f f3"><g class="fx"><path class="thin" d="M270 430L254 395M336 420L338 382M404 450L434 422"/></g><circle class="ink" cx="196" cy="606" r="36"/><circle cx="212" cy="600" r="6" fill="currentColor"/><path class="thin" style="stroke-width:6" d="M202 582L230 590"/><path class="ink" style="stroke-width:12" d="M214 628L228 628"/><path class="ink" d="M208 640L236 770L318 770L318 898"/>` +
      `<g class="up"><path class="ink" d="M238 654L264 548L298 478"/><circle class="solid" cx="300" cy="480" r="11"/><path class="thin" d="M288 490Q289 506 294.5 518M302 486Q308 502 317 512M316 478Q327 486 336.5 495.5"/><path class="ink" d="M240 656L338 612L372 508"/><circle class="solid" cx="374" cy="506" r="11"/><path class="thin" d="M362 516Q363 533 368.5 545M376 512Q383 528 392.5 538M392 506Q403 515 412 525"/></g></g>` +
      `<g class="cn-f f4"><g class="lean"><circle class="ink" cx="270" cy="604" r="36"/><circle cx="286" cy="598" r="6" fill="currentColor"/><path class="thin" style="stroke-width:6" d="M276 580L304 590"/><path class="ink" d="M284 624L300 624"/><path class="ink" d="M258 636L240 770L318 770L318 898"/><g class="down"><path class="ink" d="M262 654L316 690L352 728"/><path class="ink" d="M262 658L312 700L348 732"/></g></g><g class="burst"><path class="thin" d="M352 712L370 676M366 718L404 700M370 736L410 744M346 704L346 664"/></g></g>` +
      `</g></g>`;
  }
  // 카운트인 박(1~4컷): 마지막 클릭이 항상 4컷(내려치기)이 되도록 뒤에서부터 맞춘다. 0이면 숨김
  ['anim/piano.webp', 'anim/stool.webp'].forEach(u => { new Image().src = u; });
  // 지금 시각에 보여줄 컷(0~4). 카운트인은 언제나 3박: 인사·앉기·손 들기 다음, 연주가 시작되는 순간 4컷(내려치기).
  // 내려치는 손이 닿는 순간이 박에 오도록 4컷은 조금 일찍 바꾼다
  function cnFrameNow(now) {
    const bs = play.beatSec;
    const tv = now - (audio.ctx && audio.ctx.outputLatency ? audio.ctx.outputLatency : 0); // 소리가 실제로 들리는 시각에 맞춘다
    let f = 1;
    for (let p = 1; p < 3; p++) if (tv >= play.startAt + p * bs) f = p + 1;
    if (tv >= play.t0 - 0.15 * bs) f = 4;
    if (f === 4 && tv > play.t0 + bs) f = 0; // 내려친 뒤 한 박 동안 서서히 사라진다
    return f;
  }
  function cnSet(f) {
    const g = document.getElementById('cn'); if (!g) return;
    if (g.dataset.f === String(f)) return;
    g.dataset.f = String(f);
    g.setAttribute('class', 'b' + f);
    if (f) { const w = g.querySelector('.cn-fade'); w.style.animation = 'none'; void w.getBoundingClientRect(); w.style.animation = ''; }
  }

  function click(when, accent) {
    const ctx = audio.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = accent ? 1500 : 1000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(accent ? 0.5 : 0.32, when + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.07);
    osc.connect(g); g.connect(audio.master);
    osc.start(when); osc.stop(when + 0.09);
  }

  // ---------- 재생 ----------
  const play = { on: false, t0: 0, beatSec: 1, events: [], next: 0, timer: 0, raf: 0, gb: 0, startAt: 0 };

  function buildTimeline(piece) {
    const evs = [];
    piece.bars.forEach((bar, bi) => {
      ['rh', 'lh'].forEach(hand => {
        bar[hand].forEach(e => evs.push({ gb: bi * (piece.beats || 3) + e.beat, hand, dur: e.dur, midis: e.notes.map(n => n.midi) }));
      });
    });
    return evs.sort((a, b) => a.gb - b.gb);
  }

  function startPlay() {
    if (!ensureAudio()) { setStatus('이 브라우저는 소리를 지원하지 않아요'); return; }
    // 새로 만든 오디오는 아직 멈춰 있을 수 있다: 시계가 돌기 시작한 뒤에 카운트인을 예약해야 소리가 한꺼번에 튀지 않는다
    if (audio.ctx.state !== 'running') {
      if (play.starting) return;
      play.starting = true;
      const go = () => { play.starting = false; startPlayNow(); };
      audio.ctx.resume().then(go, go);
      return;
    }
    startPlayNow();
  }

  function startPlayNow() {
    applyPending(); // 설정창이 열린 채 재생을 눌렀다면 바뀐 설정부터 반영
    if (!state.piece) return;
    if (!ensureAudio()) { setStatus('이 브라우저는 소리를 지원하지 않아요'); return; }
    play.beatSec = 60 / state.bpm;
    play.events = buildTimeline(state.piece);
    play.next = 0;
    play.startAt = audio.ctx.currentTime + 0.15;
    play.N = state.piece.beats || 3;
    play.clicks = [0, 1, 2]; // 박자와 상관없이 카운트인은 언제나 3박 (인사·앉기·손 들기, 곡이 시작되는 순간 내려치기)
    play.t0 = play.startAt + 3 * play.beatSec;
    play.clicks.forEach((b, i) => click(play.startAt + b * play.beatSec, i === 0));
    play.on = true;
    { const g = document.getElementById('cn'); if (g) { g.style.setProperty('--beat', play.beatSec + 's'); delete g.dataset.f; } cnSet(0); }
    play.gb = 0; play.minGb = 0; play.seekBar = null;
    liveBegin();
    recBegin();
    layout.lastSys = -1;
    setDrawer(false); // 재생 중에는 악보만 보이게 설정을 닫는다
    $('tdial').classList.add('locked'); $('tbarw').classList.add('locked');
    setPlayButton(true);
    play.timer = setInterval(tick, 25);
    play.raf = requestAnimationFrame(frame);
  }

  function tick() {
    const ctx = audio.ctx;
    const horizon = ctx.currentTime + 0.18;
    while (play.next < play.events.length) {
      const e = play.events[play.next];
      const when = play.t0 + e.gb * play.beatSec;
      if (when > horizon) break;
      play.next++;
      if (!state.hands[e.hand] || rec.on || (live && live.on)) continue; // 마이크 채점 중에는 앱 피아노 소리를 끈다 (마이크가 주워 가지 않게)
      const vel = e.midis.length > 1 ? 0.2 : 0.26;
      const dur = Math.max(0.12, e.dur * play.beatSec * 0.97);
      e.midis.forEach(m => playNote(m, Math.max(when, ctx.currentTime), dur, vel));
    }
  }

  function frame() {
    if (!play.on) return;
    if (play.paused) { play.raf = requestAnimationFrame(frame); return; }
    const now = audio.ctx.currentTime;
    const gb = (now - play.t0) / play.beatSec;
    play.gb = gb;
    cnSet(cnFrameNow(now));
    if (gb < 0 && !play.minGb) {
      const k = Math.min(play.clicks.length, play.clicks.filter(b => b * play.beatSec <= now - play.startAt + 1e-6).length);
      setStatus('카운트 ' + Math.max(1, k));
      setCursor(0, true);
    } else if (gb >= SR.BARS * play.N + 0.25) {
      stopPlay(true);
      return;
    } else {
      setStatus(Math.min(SR.BARS, Math.floor(gb / play.N) + 1) + ' / ' + SR.BARS + ' 마디');
      setCursor(Math.max(gb, play.minGb || 0), true);
    }
    play.raf = requestAnimationFrame(frame);
  }

  // 재생 중 설정창을 열면 일시정지: 오디오 시계를 멈춰서 예약된 소리와 커서가 그 자리에서 함께 멈춘다
  function pausePlay() {
    if (!play.on || play.paused) return;
    play.paused = true;
    cnSet(0);
    recPause();
    // 먼저 소리를 0으로 줄인 뒤 시계를 멈춘다: 멈춘 오디오 장치 버퍼에 남은 소리가 나중에 "삑" 하고 새어 나오는 걸 막는다
    const t = audio.ctx.currentTime;
    audio.master.gain.cancelScheduledValues(t);
    audio.master.gain.setValueAtTime(audio.master.gain.value, t);
    audio.master.gain.linearRampToValueAtTime(0.0001, t + 0.02);
    clearTimeout(play.susT);
    play.susT = setTimeout(() => { if (play.paused && audio.ctx) audio.ctx.suspend(); }, 50);
    const gb = play.gb;
    setStatus(gb < 0 ? '일시정지' : '일시정지 · ' + Math.min(SR.BARS, Math.floor(gb / play.N) + 1) + ' / ' + SR.BARS + ' 마디');
    $('tdial').classList.remove('locked'); $('tbarw').classList.remove('locked'); // 일시정지 중에는 템포를 바꿀 수 있다
    setPlayButton(false);
  }
  function resumePlay() {
    if (!play.on || !play.paused) return;
    play.paused = false;
    recAbort('이어서 재생하면 이번 녹음은 버려져요'); // 시계가 멈췄다 다시 가서 시간 맞추기가 어긋난다
    clearTimeout(play.susT);
    $('tdial').classList.add('locked'); $('tbarw').classList.add('locked');
    const nb = 60 / state.bpm;
    if (Math.abs(nb - play.beatSec) > 1e-9) { // 멈춰 있는 동안 템포를 바꿨다: 지금 박 위치에서 새 템포로 이어서 연주
      const pos = Math.max(0, Math.floor((play.gb || 0) * 2) / 2); // 반 박 단위로 내림
      play.beatSec = nb;
      if (play.seekBar === null || play.seekBar === undefined) play.seekBar = pos / play.N; // 아래 '선택한 마디부터 다시 시작' 경로를 그대로 쓴다
    }
    if (play.seekBar !== null && play.seekBar !== undefined) { // 선택한 마디부터 다시 시작
      const seekGb = play.seekBar * play.N;
      audio.master.disconnect(); // 이미 예약된 옛 소리는 끊는다
      audio.master = audio.ctx.createGain(); audio.master.gain.value = 0.55; audio.master.connect(audio.comp);
      audio.ctx.resume();
      play.t0 = audio.ctx.currentTime + 0.15 - seekGb * play.beatSec;
      play.next = play.events.findIndex(e => e.gb >= seekGb - 1e-9);
      if (play.next < 0) play.next = play.events.length;
      play.minGb = seekGb; play.seekBar = null;
      layout.lastSys = -1;
    } else {
      audio.ctx.resume();
      const t = audio.ctx.currentTime;
      audio.master.gain.cancelScheduledValues(t);
      audio.master.gain.setValueAtTime(0.0001, t);
      audio.master.gain.linearRampToValueAtTime(0.55, t + 0.03);
    }
    setPlayButton(true);
  }

  function stopPlay(finished) {
    cnSet(0);
    play.paused = false; play.seekBar = null; play.minGb = 0;
    clearTimeout(play.susT);
    if (audio.ctx) {
      // 일시정지 중이면 컨텍스트를 아예 닫는다: 다시 켜는 순간 남은 소리가 새어 나오지 않게. 다음 재생 때 새로 만든다.
      const old = audio.ctx, wasPaused = old.state === 'suspended';
      try { audio.master.gain.value = 0; audio.master.disconnect(); } catch (e) { /* 무시 */ }
      if (wasPaused) {
        audio.ctx = null; audio.master = null; audio.comp = null; audio.wave = null;
        try { old.close(); } catch (e) { /* 무시 */ }
      } else {
        audio.master = audio.ctx.createGain(); audio.master.gain.value = 0.55; audio.master.connect(audio.comp);
      }
    }
    play.on = false;
    recFinish();
    clearInterval(play.timer);
    cancelAnimationFrame(play.raf);
    $('tdial').classList.remove('locked'); $('tbarw').classList.remove('locked');
    setPlayButton(false);
    if (finished && live && live.on && live.total) {
      const avg = live.dts.length ? live.dts.reduce((s, v) => s + v, 0) / live.dts.length : null;
      const hh = { rh: 0, lh: 0 }; live.hits.forEach(k => { hh[k.split(':')[1]]++; });
      const part = (h, nm) => live.tot[h] ? nm + ' ' + hh[h] + '/' + live.tot[h] : '';
      liveToast([part('rh', '오른손'), part('lh', '왼손')].filter(Boolean).join(' · ') + ' (' + Math.round(100 * live.hits.size / live.total) + '%)' + (avg === null ? '' : ' · 평균 ' + (avg >= 0 ? '+' : '') + Math.round(avg) + 'ms'), 9000);
    }
    setStatus(finished ? '끝. 새 악보로 이어서 연습해 보세요' : '준비됨 · ' + SR.BARS + '마디');
    setCursor(0, false); // 끝났을 때도 중간에 멈췄을 때도 첫 마디로 되돌린다
    layout.lastSys = -1;
    // 줄이 바뀔 때 올라가던 자동 스크롤이 아직 돌고 있으면 맨 위로 보내는 동작을 덮어써서 악보가 끝 줄에 남는다 → 먼저 멈춘다
    cancelAnimationFrame(scrollRaf); if (layout) layout.scrollTo = null;
    slowScroll($('sheet'), 0, !finished, 900);
    tmrPlayEnded();
  }

  // 화면 아래 안내: 지금 할 수 있는 노크 동작
  function setPlayButton() { /* 재생 버튼이 없어졌다: 상태는 빨간 진행 바로 보인다 */ }


  // ---------- 마이크 채점 (실험): 내가 친 음을 마이크로 듣고 악보에 빨간 음표로 표시 ----------
  // 엔진: Basic Pitch(Spotify, Apache-2.0) + TensorFlow.js. rec/ 폴더의 파일을 처음 켤 때만 불러온다.
  const REC_OFFSET_MS = 0; // 마이크 지연 보정(밀리초). 빨간 음표가 전체적으로 늦거나 빠르면 여기 값을 바꾼다
  var rec = { on: false, active: false, handle: null, result: null, busy: false }; // var: 첫 렌더가 이 선언보다 먼저 일어나도 안전하게
  const recSay = t => { const b = $('recBtn'); if (b) { b.dataset.msg = t || ''; b.classList.toggle('msg', !!t); } };
  function recLoadScript() {
    return new Promise((ok, no) => {
      if (window.SRRec) return ok();
      const s = document.createElement('script'); s.src = 'rec/rec.js'; s.onload = ok; s.onerror = () => no(new Error('rec.js')); document.head.appendChild(s);
    });
  }
  async function recToggle() {
    if (rec.busy) return;
    if (rec.on) { rec.on = false; recAbort(''); $('recBtn').classList.remove('on'); recSay(''); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { recSay('이 브라우저는 마이크를 못 써요'); setTimeout(() => recSay(''), 2500); return; }
    if (play.on) stopPlay(false);
    rec.busy = true; recSay('마이크 허용 확인…');
    try {
      await recLoadScript();
      await window.SRRec.permission();
      rec.on = true; $('recBtn').classList.add('on'); recSay('엔진 불러오는 중…');
      await window.SRRec.load(); // 0.9MB 모델 + TF.js: 미리 받아 둔다
      recSay('');
    } catch (e) {
      rec.on = false; $('recBtn').classList.remove('on');
      recSay(/denied|NotAllowed|Permission/i.test(String(e && (e.name + e.message))) ? '마이크 권한이 필요해요' : '불러오지 못했어요');
      setTimeout(() => recSay(''), 3000);
    }
    rec.busy = false;
  }
  function recBegin() {
    clearRed();
    if (!rec.on || !window.SRRec) return;
    // 카운트인 첫 박이 들리는 시각(performance.now 기준). 출력 지연을 더한다.
    const ctx = audio.ctx, lat = (ctx.outputLatency || ctx.baseLatency || 0);
    rec.clickPerf = performance.now() + (play.t0 - ctx.currentTime + lat) * 1000 + REC_OFFSET_MS;
    rec.beatSec = play.beatSec; rec.N = play.N;
    rec.active = true; rec.handle = null;
    window.SRRec.start().then(h => { if (!rec.active) { try { h.stop(); } catch (e) { /* 무시 */ } return; } rec.handle = h; recSay('녹음 중'); },
      () => { rec.active = false; recSay('마이크를 못 켰어요'); setTimeout(() => recSay(''), 2500); });
  }
  // 일시정지: 녹음은 그대로 두고 멈춘 지점만 적어 둔다. 곧바로 정지(더블 노크)하면 거기까지는 채점하고, 이어서 재생하면 버린다.
  function recPause() { if (rec.active) { rec.paused = true; rec.pauseGb = play.gb; recSay('일시정지'); } }
  function recAbort(msg) {
    if (!rec.active) return;
    rec.active = false; rec.paused = false;
    if (rec.handle) { try { rec.handle.stop(); } catch (e) { /* 무시 */ } rec.handle = null; }
    recSay(msg || ''); if (msg) setTimeout(() => recSay(''), 2500);
  }
  async function recFinish() {
    if (!rec.active) return;
    rec.active = false;
    const cutGb = rec.paused ? rec.pauseGb + 0.3 : Infinity; rec.paused = false;
    const h = rec.handle; rec.handle = null;
    if (!h) { recSay(''); return; }
    const r = h.stop();
    if (r.pcm.length < r.rate * 1.5) { recSay(''); return; }
    rec.busy = true; recSay('분석 중 0%');
    try {
      const notes = await window.SRRec.transcribe(r.pcm, r.rate, p => recSay('분석 중 ' + Math.round(p * 100) + '%'));
      const tt = rec.clickPerf, bs = rec.beatSec;
      rec.result = { notes: notes.map(n => ({ midi: n.midi, dur: n.dur, amp: n.amp, gb: ((r.t0 + n.t * 1000) - tt) / 1000 / bs })).filter(n => n.gb <= cutGb), N: rec.N };
      drawRedNotes();
      recSay(rec.result.notes.length + '개 음 인식');
      setTimeout(() => { if (!rec.busy) recSay(''); }, 3500);
    } catch (e) { recSay('분석에 실패했어요'); setTimeout(() => recSay(''), 3000); }
    rec.busy = false;
  }
  function clearRed() { rec.result = null; const o = $('redNotes'); if (o) o.remove(); }
  const REC_LET_PC = [0, 2, 4, 5, 7, 9, 11];
  function recSpell(midi, sig) { // 소리 높이 → 오선 위치. 조표에 있는 음이면 그대로, 아니면 샤프조는 #, 플랫조는 b로 적는다
    const pc = midi % 12;
    for (let li = 0; li < 7; li++) {
      const al = sig.alters[li], p = (((REC_LET_PC[li] + al) % 12) + 12) % 12;
      if (p === pc) return { li, oct: Math.round((midi - (REC_LET_PC[li] + al)) / 12) - 1, alter: al, acc: false };
    }
    const T = sig.type === 'flat'
      ? [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]]
      : [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]];
    const [li, al] = T[pc];
    return { li, oct: Math.round((midi - (REC_LET_PC[li] + al)) / 12) - 1, alter: al, acc: true };
  }
  function drawRedNotes() {
    const old = $('redNotes'); if (old) old.remove();
    const R = rec && rec.result; if (!R || !layout || !state.piece) return;
    const svg = $('score'), sig = state.piece.sig;
    const { n, W, headerW, padX, sysH, top, gap, pad, N } = layout;
    const total = SR.BARS * N;
    let out = '';
    R.notes.forEach(nt => {
      if (nt.gb < -0.3 || nt.gb >= total + 0.3) return; // 카운트인이나 악보가 끝난 뒤의 소리는 그리지 않는다
      const g = Math.max(0, Math.min(total - 0.01, nt.gb));
      const bar = Math.floor(g / R.N), within = g - bar * R.N;
      const si = Math.floor(bar / n), c = bar % n;
      const x = xOfBeat(padX + headerW + c * W, W, within, N, layout.warp[bar]);
      const y0 = pad + si * sysH;
      const spec = nt.midi >= 60 ? staffSpec('treble', y0 + top) : staffSpec('bass', y0 + top + 40 + gap);
      const sp = recSpell(nt.midi, sig), pos = sp.oct * 7 + sp.li, y = spec.yOf(pos), b = spec.b;
      for (let p = b - 2; (((pos - b) % 2 + 2) % 2 === 0 ? p >= pos : p > pos); p -= 2) out += line(x - 9, spec.yOf(p), x + 9, spec.yOf(p), 1.2);
      for (let p = b + 10; (((pos - b) % 2 + 2) % 2 === 0 ? p <= pos : p < pos); p += 2) out += line(x - 9, spec.yOf(p), x + 9, spec.yOf(p), 1.2);
      if (sp.acc) out += accGlyph(sp.alter, x - 13, y);
      out += noteHead(x, y, false);
    });
    const gEl = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    gEl.setAttribute('id', 'redNotes'); gEl.setAttribute('style', 'color:#e5192b;opacity:.92;pointer-events:none');
    gEl.innerHTML = out; svg.appendChild(gEl);
  }

  // ---------- 실시간 채점 (1단계): 악보가 요구하는 음이 들렸는지만 본다. 맞으면 그 음표가 굵은 파란색 ----------
  // 마이크는 '악보 채점 켜기'를 누를 때 열린다(버전 글자 5번 연타 → 테스트 화면). 재생 중에만 판정하고, 앱 피아노 소리는 꺼진다.
  function liveToast(t, ms) { // 상태 줄이 없어서, 채점 안내와 결과는 화면 위에 잠깐 띄운다
    let el = document.getElementById('ltoast');
    if (!el) { el = document.createElement('div'); el.id = 'ltoast'; el.addEventListener('click', e => { e.stopPropagation(); el.classList.remove('show'); }); document.body.appendChild(el); }
    el.textContent = t; el.classList.add('show'); clearTimeout(el._t);
    if (ms) el._t = setTimeout(() => el.classList.remove('show'), ms);
  }
  const LIVE_LAT = 0.15;  // 소리를 내고 분석 결과가 나오기까지의 지연(초). 파란 음표가 늦게/빨리 뜨면 이 값을 바꾼다
  const LIVE_EARLY = 0.3, LIVE_LATE = 0.5; // 박 위치 허용 오차(초): 미리 치는 쪽, 늦게 치는 쪽. 초견은 늦기 쉬워서 늦은 쪽을 넉넉히
  var live = { on: false, h: null, evs: [], hits: new Set(), total: 0, dts: [], blk: {}, tot: { rh: 0, lh: 0 } };
  function applyHits() {
    if (!live || !live.hits || !live.hits.size) return;
    live.hits.forEach(k => { const el = document.querySelector('.nh[data-k="' + k + '"]'); if (el) el.classList.add('ok'); });
  }
  function liveBuild() {
    live.evs = []; live.total = 0; live.tot = { rh: 0, lh: 0 }; live.hits.clear(); live.dts = []; live.blk = {};
    document.querySelectorAll('.nh.ok').forEach(el => el.classList.remove('ok'));
    const p = state.piece, N = (p && p.beats) || 3; if (!p) return;
    p.bars.forEach((bar, bi) => ['rh', 'lh'].forEach(hand => {
      if (!state.hands[hand]) return;
      bar[hand].forEach((e, ei) => {
        if (!e.notes || !e.notes.length) return;
        live.evs.push({ gb: bi * N + e.beat, dur: e.dur, notes: e.notes.map((n, ni) => ({ midi: n.midi, key: bi + ':' + hand + ':' + ei + ':' + ni })) });
        live.total += e.notes.length; live.tot[hand] += e.notes.length;
      });
    }));
    live.evs.sort((x, y) => x.gb - y.gb); // 시간순(왼손·오른손이 섞여 있어도 아래 반복이 일찍 끊기지 않게)
  }
  function liveBegin() { const t = document.getElementById('ltoast'); if (t) t.classList.remove('show'); if (live.on) liveBuild(); }
  // 마이크 분석이 올 때마다: 지금 박 위치 근처에서 아직 못 맞춘 음을 하나씩 직접 확인한다. 새로 쳤다는(타격) 신호가 있어야 맞음.
  function liveFeed(stable, rms, info, api) {
    if (!play.on || play.paused || !audio.ctx || !api || !api.test) return;
    const bs = play.beatSec, onGb = (audio.ctx.currentTime - play.t0 - LIVE_LAT) / bs;
    const eB = LIVE_EARLY / bs, lB = LIVE_LATE / bs, near = [], want = new Set();
    for (let i = 0; i < live.evs.length; i++) {
      const e = live.evs[i];
      if (onGb < e.gb - eB) break;           // 아직 올 때가 아닌 음부터는 정렬되어 있어 볼 필요 없다
      if (onGb > e.gb + lB) continue;
      near.push(e); e.notes.forEach(n => want.add(n.midi));
    }
    const exempt = m => want.has(m); // 옥타브 아래 음도 악보에 있으면(양손 옥타브 등) 그 음의 배음 의심에서 뺀다
    near.forEach(e => {
      e.notes.forEach(n => {
        if (live.hits.has(n.key) || (live.blk[n.midi] || -1e9) > onGb) return; // 같은 음을 방금 맞췄으면 잠깐 막는다(한 번 친 소리가 연타 두 개를 채우지 않게)
        const r = api.test(n.midi, exempt);
        if (!r.ok || !r.onset) return;
        live.hits.add(n.key); live.dts.push((onGb - e.gb) * bs * 1000); live.blk[n.midi] = onGb + 0.25 / bs;
        const el = document.querySelector('.nh[data-k="' + n.key + '"]'); if (el) el.classList.add('ok');
      });
    });
  }
  async function liveScore(on) {
    if (on === live.on) return;
    if (!on) { live.on = false; if (live.h) { live.h.stop(); live.h = null; } setVerTag(); return; }
    if (!window.SRLive) await new Promise(ok => { const s = document.createElement('script'); s.src = 'rec/live.js'; s.onload = ok; document.head.appendChild(s); });
    try {
      live.h = await window.SRLive.listen(liveFeed);
      live.on = true; liveBuild(); setVerTag();
      if (play.on) stopPlay(false);
      liveToast('채점 켜짐 · 재생하고 치면 맞은 음이 파랗게 돼요', 4000);
    } catch (e) { live.on = false; liveToast('마이크를 못 켰어요 (' + (e && e.name) + ')', 5000); }
  }
  function setVerTag() { const v = $('ver'); if (v) v.textContent = 'v' + (v.dataset.v || (v.dataset.v = v.textContent.replace(/^v/, '').split(' ')[0])) + (live.on ? ' · 채점' : ''); }
  (function () { // 버전 글자 5번 연타(2초 안) → 실시간 채음 테스트 화면
    const v = $('ver'); if (!v) return; let n = 0, t = 0;
    v.addEventListener('click', e => { e.stopPropagation(); const now = Date.now(); n = now - t < 2000 ? n + 1 : 1; t = now; if (n >= 5) { n = 0; const go = () => window.SRLive && window.SRLive.open(); if (window.SRLive) go(); else { const s = document.createElement('script'); s.src = 'rec/live.js'; s.onload = go; document.head.appendChild(s); } } });
  })();
  (function () { const b = $('recBtn'); if (b) b.addEventListener('click', e => { e.stopPropagation(); recToggle(); }); })();

  // ---------- 터치 조작 (센서는 쓰지 않는다) ----------
  // 악보의 빈 곳을 톡 누른다. 멈춰 있으면 재생 / 재생 중이면 일시정지 / 일시정지 중이면 이어서 재생.
  // 일시정지·이어서 재생을 한 직후 0.3초 안에 한 번 더 누르면(더블 노크) 정지: 음악을 멈추고 진행 바가 첫 마디로 돌아간다.
  // 멈춰 있다가 재생을 시작한 첫 터치는 더블 노크 후보로 치지 않는다.
  const TAP_DOUBLE_MS = 300; // 모바일 표준(Android 더블탭 제한 300ms)
  const tapSt = { at: -1e9, cand: false, stopAt: -1e9 };
  (function () { // 재생 중 화면을 누르면 진행 중이던 부드러운 스크롤이 멈추는 것을 막는다: 누르는 동안 멈춘 만큼 목표 위치까지 마저 이동
    const sh = $('sheet'); if (!sh) return;
    const fin = () => { const s = layout && layout.scrollTo; if (s && play.on && performance.now() < s.until + 600 && Math.abs(sh.scrollTop - s.top) > 2) slowScroll(sh, s.top, false); };
    sh.addEventListener('pointerup', () => setTimeout(fin, 30), { passive: true });
    sh.addEventListener('touchend', () => setTimeout(fin, 30), { passive: true });
  })();
  function touchCmd() {
    const el = $('sheet'); el.classList.add('kn'); setTimeout(() => el.classList.remove('kn'), 140); // 눌림 표시: 악보 테두리가 잠깐 밝아진다
    const now = performance.now();
    if (now - tapSt.stopAt <= TAP_DOUBLE_MS) return; // 정지 직후 이어진 3번째 이후 터치는 무시
    if (tapSt.cand && now - tapSt.at <= TAP_DOUBLE_MS) { // 더블 노크
      tapSt.cand = false; tapSt.stopAt = now;
      if (play.on) stopPlay(false);
      return;
    }
    tapSt.at = now;
    if (!play.on) { tapSt.cand = false; startPlay(); }
    else if (play.paused) { tapSt.cand = true; resumePlay(); }
    else { tapSt.cand = true; pausePlay(); }
  }

  // ---- 페이지 터너 ----
  // 오른쪽 위 모서리: 잡은 모서리와 손가락 위치의 수직이등분선이 접힘선이 되어 대각선으로 접혀 넘어간다.
  function initPageTurn() {
    const sheet = $('sheet'), stage = sheet.parentElement;
    const mkEl = (id) => { const d = document.createElement('div'); d.id = id; d.setAttribute('aria-hidden', 'true'); stage.appendChild(d); return d; };
    const corner = mkEl('pgCorner');
    const hint = mkEl('pgHint'); hint.appendChild(document.createElement('i')); hint.classList.add('off'); // 설정창이 처음 닫힐 때까지 접힌 귀퉁이는 펴져(없는 상태로) 있다가, 그때 말려 올라온다
    window.__pgHintHook = () => { if (hint.classList.contains('off')) { hint.getBoundingClientRect(); hint.classList.remove('off'); } }; // 모서리가 살짝 들린 모양: 끌 수 있다는 표시
    let t = null;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    function mk(cls, parent) { const d = document.createElement('div'); d.className = cls; parent.appendChild(d); return d; }
    // ----- 대각선 접힘 (오른쪽 위 모서리) -----
    function paintCorner() {
      const W = t.W, H = t.H, P = t.P, dx = P.x - W, dy = P.y, L = Math.hypot(dx, dy);
      if (L < 1) { t.front.style.clipPath = 'none'; t.flap.style.display = 'none'; t.fold.style.display = 'none'; return; }
      t.flap.style.display = ''; t.fold.style.display = '';
      const nx = dx / L, ny = dy / L, Mx = (W + P.x) / 2, My = P.y / 2, tx = -ny, ty = nx, B = 4000;
      const poly = s => 'polygon(' + [[-1, 0], [1, 0], [1, s], [-1, s]].map(([u, v]) => (Mx + u * B * tx + v * B * nx).toFixed(1) + 'px ' + (My + u * B * ty + v * B * ny).toFixed(1) + 'px').join(',') + ')';
      const pos = poly(1), neg = poly(-1);
      t.front.style.clipPath = pos;                                   // 접히지 않은 앞면: 손가락 쪽
      const k = 2 * (Mx * nx + My * ny);                               // 접힘선에 대한 반사 변환
      t.flap.style.transform = 'matrix(' + [1 - 2 * nx * nx, -2 * nx * ny, -2 * nx * ny, 1 - 2 * ny * ny, k * nx, k * ny].map(v => v.toFixed(5)).join(',') + ')';
      t.flapIn.style.clipPath = neg;                                   // 젖혀지는 쪽(모서리 쪽)만
      // 접힘선에서 멀어지는 방향(g = -n)으로 어두워졌다 사라지는 그림자
      const gx = -nx, gy = -ny, ang = Math.atan2(gx, -gy), len = Math.abs(W * Math.sin(ang)) + Math.abs(H * Math.cos(ang));
      const sx = W / 2 - gx * len / 2, sy = H / 2 - gy * len / 2, s0 = (Mx - sx) * gx + (My - sy) * gy;
      const deg = (ang * 180 / Math.PI).toFixed(2);
      const shade = (c0, c1, c2, w) => 'linear-gradient(' + deg + 'deg, rgba(' + c0 + ') ' + s0.toFixed(1) + 'px, rgba(' + c1 + ') ' + (s0 + w * 0.3).toFixed(1) + 'px, rgba(' + c2 + ') ' + (s0 + w).toFixed(1) + 'px)';
      t.back.style.clipPath = neg;
      t.noteBox.style.clipPath = neg;
    }
    const paint = () => { if (t && t.page) paintCorner(); };
    // 페이지를 넘길 때 뒷면에 보이는 연습 격언 (두 줄, 반말체). 넘길 때마다 무작위로, 바로 앞에 나온 것은 피한다
    const PG_NOTES = [
      ["연습은 모든 강사 중", "최고의 스승이다"],
      ["천천히 치면", "결국 빨라진다"],
      ["하루 십 분이", "내일의 손을 만든다"],
      ["틀린 곳에서", "연습이 시작된다"],
      ["느린 연습이", "가장 빠른 길이다"],
      ["어제의 반복이", "오늘의 자유가 된다"],
      ["손은 반복을", "기억한다"],
      ["완벽함보다", "꾸준함이 이긴다"],
      ["어려운 마디는", "잘게 쪼개면 쉽다"],
      ["틀려도 멈추지 말고", "끝까지 읽어라"],
      ["눈이 먼저 가고", "손이 따라간다"],
      ["쉼표도 음악이니", "서두르지 마라"],
      ["매일 조금씩 친 손이", "결국 멀리 간다"],
      ["급할수록", "천천히 친다"],
      ["재능은 씨앗이고", "연습은 물이다"],
      ["반복은 지루하고", "결과는 달콤하다"],
      ["천 번의 반복이", "한 번의 감각이 된다"],
      ["작은 습관이", "큰 실력을 만든다"],
      ["실수는 실력이", "자라는 소리다"],
      ["못하는 자리가", "성장하는 자리다"],
      ["느려도 멈추지 않으면", "도착한다"],
      ["하루를 건너뛰면", "두 배로 멀어진다"],
      ["오늘 할 연습은", "오늘 끝낸다"],
      ["꾸준함은", "재능을 이긴다"],
      ["쉬운 길에는", "성장이 없다"],
      ["어려운 만큼", "단단해진다"],
      ["기본이 흔들리면", "응용도 흔들린다"],
      ["기초는 지루하지만", "가장 오래 간다"],
      ["느리게 익힌 것은", "오래 남는다"],
      ["빠르게 배운 것은", "빨리 잊는다"],
      ["한 가지를 깊게 파면", "길이 열린다"],
      ["연습은 배신하지 않고", "한 만큼 돌려준다"],
      ["잘하는 사람도", "처음엔 서툴렀다"],
      ["서툰 시간이 쌓여", "능숙함이 된다"],
      ["오늘의 실수는", "내일의 요령이다"],
      ["안 되는 날에도", "앉는 사람이 이긴다"],
      ["싫은 날의 연습이", "진짜 연습이다"],
      ["기분보다", "습관이 앞선다"],
      ["의욕은 흔들려도", "습관은 남는다"],
      ["몸이 기억할 때까지", "반복한다"],
      ["머리로 알고", "몸으로 익힌다"],
      ["아는 것과 하는 것은", "연습으로 이어진다"],
      ["한 마디를 제대로", "열 번 친다"],
      ["빠르기 전에", "정확해야 한다"],
      ["정확함이 쌓이면", "속도는 따라온다"],
      ["소리를 듣는 귀가", "손보다 앞선다"],
      ["귀를 열면", "손이 달라진다"],
      ["쉬는 것도", "연습의 일부다"],
      ["잘 쉬어야", "잘 늘어난다"],
      ["졸린 연습은", "습관만 망친다"],
      ["짧아도 집중하면", "충분하다"],
      ["오래보다", "깊게 한다"],
      ["시간보다", "집중이 중요하다"],
      ["목표 없는 반복은", "제자리걸음이다"],
      ["작게 나누면", "산도 오를 수 있다"],
      ["한 계단씩 오르면", "언젠가 정상이다"],
      ["어느새 쌓인 하루가", "실력이 된다"],
      ["처음의 서툼을", "부끄러워 마라"],
      ["비교는 어제의 나와", "하는 것이다"],
      ["남의 속도가 아닌", "내 속도로 간다"],
      ["늦었다고 느낄 때가", "가장 빠른 때다"],
      ["시작하지 않으면", "영원히 못한다"],
      ["지금 한 번 더", "해 보는 것이다"],
      ["포기하는 순간", "연습은 끝난다"],
      ["다시 하면", "처음보다 낫다"],
      ["틀린 곳만", "골라서 반복한다"],
      ["잘되는 곳은 넘기고", "약한 곳을 친다"],
      ["못하는 것을 마주해야", "늘어난다"],
      ["편안한 자리에선", "아무것도 안 자란다"],
      ["어려워 보여도", "한 마디씩이다"],
      ["산은 한 걸음씩", "넘는다"],
      ["큰 곡도", "한 마디에서 시작한다"],
      ["한 음이 모여", "한 곡이 된다"],
      ["한 줄 한 줄 읽으면", "악보도 길이 된다"],
      ["넓게 읽는 눈이", "손을 이끈다"],
      ["앞을 읽는 눈이", "연주를 만든다"],
      ["눈은 한 마디 앞서고", "손은 지금을 친다"],
      ["멈추지 않는 박자가", "음악을 살린다"],
      ["박자는 약속이고", "음악은 자유다"],
      ["느린 템포에서", "진짜 실력이 드러난다"],
      ["메트로놈은", "정직한 친구다"],
      ["박을 지키는 손이", "음악을 지킨다"],
      ["틀린 음보다", "끊긴 박이 더 아프다"],
      ["쉬운 곡도", "정성껏 치면 음악이다"],
      ["어려운 곡도", "천천히 치면 보인다"],
      ["어려운 곡은", "쉬운 마디의 모임이다"],
      ["연주는 연습의", "거울이다"],
      ["무대는 연습한 만큼만", "보여 준다"],
      ["연습실의 땀이", "무대의 여유다"],
      ["조용한 연습이", "화려한 무대를 만든다"],
      ["보이지 않는 시간이", "보이는 실력이다"],
      ["빛나는 순간 뒤에는", "수많은 반복이 있다"],
      ["잘하는 비결은", "매일 하는 것이다"],
      ["비결이 없다는 것이", "비결이다"],
      ["하루 한 걸음이", "일 년의 거리다"],
      ["매일의 오늘이 모여", "한 해가 된다"],
      ["작심삼일도", "백 번 하면 습관이다"],
      ["오늘도 앉았다면", "이미 이긴 것이다"],
      ["앉는 것이", "절반이다"],
      ["펼치는 순간", "시작이 된다"],
      ["시작한 사람에게", "길이 열린다"],
      ["처음부터 잘하려", "하지 마라"],
      ["잘하려 하기 전에", "먼저 해 본다"],
      ["완벽을 기다리면", "아무것도 못 한다"],
      ["일단 하고", "고쳐 나간다"],
      ["고치면서", "배운다"],
      ["틀리며 배운 것은", "잊히지 않는다"],
      ["실패는 연습의", "다른 이름이다"],
      ["넘어진 만큼", "단단해진다"],
      ["넘어져도", "다시 치면 된다"],
      ["한 번 더 치면", "한 번 더 는다"],
      ["열 번 틀리면", "열 가지를 배운다"],
      ["쉬운 것부터", "확실하게 한다"],
      ["확실하게 아는 것이", "가장 빠르다"],
      ["어설프게 아는 것은", "모르는 것과 같다"],
      ["약한 곳을 찾는 것이", "공부의 절반이다"],
      ["모르는 것은", "부끄럽지 않다"],
      ["묻는 사람이", "빨리 자란다"],
      ["따라 해 보면", "길이 보인다"],
      ["흉내 내다 보면", "내 것이 생긴다"],
      ["보는 것보다", "해 보는 것이 빠르다"],
      ["읽기만 해서는", "손이 모른다"],
      ["손으로 익힌 것이", "내 것이다"],
      ["글도 소리도", "써 봐야 는다"],
      ["말은 입을 열어야", "는다"],
      ["외국어는", "매일의 입이 만든다"],
      ["한 문장씩 매일", "쌓으면 유창해진다"],
      ["단어는 반복으로", "내 것이 된다"],
      ["달리기는", "달려야 는다"],
      ["운동은 한 번에", "몰아서 되지 않는다"],
      ["근육은 쉬는 동안", "자란다"],
      ["자세가 먼저고", "힘은 나중이다"],
      ["기본 자세가", "오래 간다"],
      ["느려도 바른 동작이", "빠른 실수를 이긴다"],
      ["숨을 고르고", "다시 시작한다"],
      ["호흡이 안정되면", "손도 안정된다"],
      ["긴장은 연습으로", "풀린다"],
      ["떨림은 준비의", "다른 이름이다"],
      ["준비한 만큼", "떨림은 줄어든다"],
      ["많이 해 본 사람은", "덜 떨린다"],
      ["익숙함이", "자신감을 만든다"],
      ["자신감은 반복에서", "나온다"],
      ["믿음은 연습에서", "자란다"],
      ["스스로 정한 약속을", "지키는 것이 연습이다"],
      ["나와의 약속이", "실력의 시작이다"],
      ["오늘의 나는", "어제의 반복이다"],
      ["내일의 나는", "오늘의 반복이 된다"],
      ["지금의 반복이", "미래의 습관이다"],
      ["쌓인 시간은", "배신하지 않는다"],
      ["시간은 반복하는", "사람의 편이다"],
      ["오래 하는 사람이", "결국 잘한다"],
      ["오래 남는 사람이", "이긴다"],
      ["끝까지 간 사람이", "길을 안다"],
      ["조금 늘면", "조금 즐거워진다"],
      ["즐기면", "오래 한다"],
      ["오래 하면", "잘하게 된다"],
      ["잘하면", "더 즐겁다"],
      ["기도보다 연습이", "더 나은 결과를 가져온다"],
      ["연습하지 않는 날은", "점점 더 나빠지는 날이다"],
      ["연습의 목표는 항상 초심자의", "마음을 유지하는 것이다"],
      ["연습하지 않으면", "이길 자격이 없다"],
      ["연습이", "주인을 만든다"],
      ["연습은 근육에", "두뇌를 넣는다"],
      ["한 번도 이긴 적이 없는", "것처럼 연습하라"]
    ];
    let pgNoteLast = -1, pgBag = []; // 한 바퀴(사이클) 동안은 한 번 나온 격언이 다시 나오지 않는다: 다 나오면 다시 섞는다
    const pgNoteNext = () => {
      if (!pgBag.length) {
        pgBag = PG_NOTES.map((_, k) => k);
        for (let k = pgBag.length - 1; k > 0; k--) { const r = Math.floor(Math.random() * (k + 1)); [pgBag[k], pgBag[r]] = [pgBag[r], pgBag[k]]; }
        if (pgBag.length > 1 && pgBag[pgBag.length - 1] === pgNoteLast) { const r = Math.floor(Math.random() * (pgBag.length - 1)); [pgBag[pgBag.length - 1], pgBag[r]] = [pgBag[r], pgBag[pgBag.length - 1]]; } // 새 바퀴의 첫 격언이 직전과 같지 않게 (뒤에서부터 꺼낸다)
      }
      return (pgNoteLast = pgBag.pop());
    };
    try { document.fonts && document.fonts.load('40px "Nanum Pen Script"', PG_NOTES.map(n => n.join('')).join('')); } catch (_) { /* 무시 */ }
    function begin() {
      const W = sheet.clientWidth, H = sheet.clientHeight, st = sheet.scrollTop;
      const cl = () => { const c = sheet.cloneNode(true); c.removeAttribute('id'); c.classList.remove('kn'); c.classList.add('pgc'); return c; }; // svg의 id는 남긴다: #score 글자 스타일이 그대로 적용되도록
      const wrap = mk('pgwrap', stage);
      wrap.classList.add('cn');
      t.fold = mk('pgfold', wrap);
      t.front = cl(); wrap.appendChild(t.front);
      t.flap = mk('pgflap', wrap); t.flapIn = cl(); t.flap.appendChild(t.flapIn);
      t.back = mk('pgback', t.flap);
      t.noteBox = mk('pgnotes', t.flap); t.note = mk('pgnote', t.noteBox); // 젖혀진 종이 뒷면의 낙서 (글씨는 거울처럼 뒤집히지 않게 바로 세운다)
      t.note.style.transform = 'translate(' + (W - 80).toFixed(1) + 'px,' + 90 + 'px) scaleX(-1) rotate(128deg) translate(-50%,-50%)'; // 종이 뒷면 한 곳에 고정: 종이와 함께 움직인다
      const ni = pgNoteNext(); t.noteIdx = ni;
      t.note.innerHTML = PG_NOTES[ni].map(s => '<span>' + s + '</span>').join('<br>'); t.note.style.fontSize = Math.round(clamp(W * 0.07, 20, 40) * Math.min(1, 10 / Math.max(...PG_NOTES[ni].map(l => l.length)))) + 'px';
      t.front.scrollTop = st; t.flapIn.scrollTop = st;
      t.saved = { piece: state.piece, prog: state.prog, progSig: state.progSig, bpm: state.bpm, tempoSig: state.tempoSig, genSig, top: st };
      t.page = wrap; t.W = W; t.H = H;
      t.s0 = hint.offsetWidth || 0; hint.style.transition = 'none'; hint.style.opacity = '0'; // 힌트로 보이던 접힌 크기에서 그대로 이어서 접는다 (펴졌다가 다시 접히지 않게)
      // 재생 중이면 소리를 짧게 줄인 뒤 멈춘다 (갑자기 끊기는 소리가 나지 않게)
      if (play.on && audio.master && audio.ctx) { try { audio.master.gain.cancelScheduledValues(0); audio.master.gain.setTargetAtTime(0.0001, audio.ctx.currentTime, 0.02); } catch (e) { /* 무시 */ } setTimeout(() => newPiece(true), 90); }
      else newPiece(true); // 아래 페이지: 새 악보
    }
    function finish(done) {
      if (!t) return;
      const page = t.page, s = t.saved, W = t.W, t0 = performance.now(), dur = done ? 240 : 420, cur = t;
      const fromP = { x: t.P.x, y: t.P.y };
      const toP = done ? { x: -2 * W, y: fromP.y * 0.5 } : { x: W - t.s0, y: t.s0 }; // 못 넘기면 처음의 접힌 귀퉁이 모양으로 천천히 돌아온다
      t.anim = true; if (done) pageSound(); // 되돌아올 때는 소리를 내지 않는다
      (function step(now) {
        const k = clamp((now - t0) / dur, 0, 1), e = done ? 1 - Math.pow(1 - k, 3) : 0.5 - 0.5 * Math.cos(Math.PI * k); // 돌아올 땐 출발·도착 모두 부드럽게
        cur.P = { x: fromP.x + (toP.x - fromP.x) * e, y: fromP.y + (toP.y - fromP.y) * e };
        paint();
        if (k < 1) return requestAnimationFrame(step);
        page.remove();
        if (!done && s) { // 놓은 자리가 모자라면 원래 악보로 되돌린다
          if (cur.noteIdx !== undefined) pgBag.push(cur.noteIdx); // 넘기지 못했으면 그 격언은 아직 안 쓴 것으로 돌려 둔다
          state.piece = s.piece; state.prog = s.prog; state.progSig = s.progSig; state.bpm = s.bpm; state.tempoSig = s.tempoSig; genSig = s.genSig;
          if (tdSyncHook) tdSyncHook(); refreshTempoUI();
          layout && (layout.lastSys = -1); render(); sheet.scrollTop = s.top;
        }
        if (t === cur) t = null;
        hint.style.transition = 'none'; hint.style.opacity = ''; // 같은 모양이라 바로 바꿔 끼운다
        requestAnimationFrame(() => { hint.style.transition = ''; });
      })(t0);
    }
    function bind(el, mode) {
      el.addEventListener('pointerdown', e => {
        if (t) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        t = { id: e.pointerId, mode, x0: e.clientX, y0: e.clientY, dx: 0, P: null, page: null, saved: null, W: 0, H: 0, anim: false, vx: 0, lx: e.clientX, lt: performance.now() };
        try { el.setPointerCapture(e.pointerId); } catch (_) { /* 캡처 실패는 무시 */ }
        e.preventDefault();
      });
      el.addEventListener('pointermove', e => {
        if (!t || t.anim || t.mode !== mode || e.pointerId !== t.id) return;
        const n = performance.now(); t.vx = (t.lx - e.clientX) / Math.max(1, n - t.lt); t.lx = e.clientX; t.lt = n;
        const ddx = Math.min(0, e.clientX - t.x0), ddy = Math.max(0, e.clientY - t.y0); // 잡은 모서리를 왼쪽·아래로만 끈다
        if (!t.page) { if (Math.hypot(ddx, ddy) < 8) return; begin(); }
        t.P = { x: sheet.clientWidth - t.s0 + ddx, y: t.s0 + ddy }; t.dx = ddx; paint(); // 접힌 모서리 점의 처음 위치 = 힌트가 접힌 모양
      });
      const up = e => {
        if (!t || t.anim || t.mode !== mode || e.pointerId !== t.id) return;
        if (!t.page) { // 끌지 않고 뗀 것 = 탭: 영역이 커서 가린 아래 요소(제목 글자 등)에 눌림을 그대로 넘겨 준다
          const x = e.clientX, y = e.clientY; t = null; hint.style.transition = ''; hint.style.opacity = '';
          if (e.type === 'pointerup') { el.style.pointerEvents = 'none'; const under = document.elementFromPoint(x, y); el.style.pointerEvents = ''; if (under) under.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y })); }
          return;
        }
        // 손가락을 놓은 자리가 화면 왼쪽 50% 안이면 넘어가고, 아니면 원래대로 돌아온다
        const fx = e.clientX - sheet.getBoundingClientRect().left;
        finish(e.type === 'pointerup' && fx < t.W * 0.5);
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    }
    bind(corner, 'corner');
  }
  // 센서가 없을 때: 악보의 빈 곳 톡이 노크를 대신한다
  function tapKnock() { touchCmd(); }
  // 소리는 손가락을 댄 적이 있어야 켤 수 있어서, 첫 터치에 미리 켜 둔다 (그래야 노크로 시작해도 소리가 난다)
  function setStatus(t) { /* 상태 표시는 없앴다 */ }

  // ---------- 컨트롤 ----------
  // 설정창에서 바꾼 내용은 창을 닫을 때(또는 재생을 시작할 때) 한 번에 악보에 반영한다
  let pending = false;
  // 새 곡이 필요한지는 '값이 실제로 바뀌었는가'로 정한다: 지난 곡을 만든 설정과 같아지면(되돌리면) 다시 만들지 않는다
  let genSig = '';
  const recentSigs = []; // 최근 악보의 마디별 모양 (새 악보가 직전과 닮지 않게)
  const effStyle = () => (state.level === 4 ? state.style : null); // 작곡가는 Virtuoso에서만 쓴다
  const sigNow = () => JSON.stringify([state.key, state.level, effStyle()]);
  const markPending = () => { pending = sigNow() !== genSig; };
  function applyPending() { if (pending) { pending = false; newPiece(false); } }
  // 칩을 누르면 그 항목의 컨트롤만 열린다. 모두 닫힐 때 바뀐 설정이 악보에 반영된다.
  // 설정창이 열려 있는 동안 제목·템포 글자를 반투명 판 위로 올린다: 사본을 위쪽 겹 위에 얹어 그대로 눌러 다른 설정으로 바꿀 수 있다
  function buildCtlLayer() { try { buildCtlLayerInner(); } finally { syncStyleCtl(); } }
  function buildCtlLayerInner() {
    const svg = $('score'), stage = $('drawer').parentElement; if (!svg) return;
    let L = document.getElementById('ctl');
    if (!L) {
      L = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); L.id = 'ctl'; stage.appendChild(L);
      L.addEventListener('click', e => { const pp = e.target.closest('[data-p]'); if (pp && !(pp.dataset.p === 'style' && state.level !== 4)) (window.__ctlGo || (w => setDrawer(true, w)))(pp.dataset.p); });
    }
    const r = svg.getBoundingClientRect(), s = stage.getBoundingClientRect();
    L.style.left = (r.left - s.left) + 'px'; L.style.top = (r.top - s.top) + 'px';
    L.setAttribute('width', r.width); L.setAttribute('height', r.height); L.setAttribute('viewBox', svg.getAttribute('viewBox'));
    L.innerHTML = '';
    [...svg.querySelectorAll(':scope > text:not(.sys-label), g.tempo')].forEach(n => {
      const c = n.cloneNode(true);
      c.querySelectorAll('[id]').forEach(x => x.removeAttribute('id')); c.removeAttribute('id');
      L.appendChild(c);
    });
    // 설정 중에는 글꼴이 달라져(CSS) 글자 폭이 바뀐다: 템포의 '♩=N' 위치와 눌림 영역을 이 층에서 다시 잰다
    const NS = 'http://www.w3.org/2000/svg';
    const hit = (box, p, parent, before) => {
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('class', 'thit'); r.setAttribute('data-p', p); r.setAttribute('fill', 'transparent'); r.setAttribute('rx', '6');
      r.setAttribute('x', (box.x - 8).toFixed(1)); r.setAttribute('y', (box.y - 8).toFixed(1));
      r.setAttribute('width', (box.width + 16).toFixed(1)); r.setAttribute('height', (box.height + 16).toFixed(1)); r.style.cursor = 'pointer';
      parent.insertBefore(r, before);
    };
    let relaid = false;
    try {
      const tg = [...L.children].find(n => n.matches('g.tempo') && !n.classList.contains('tsh'));
      if (tg) {
        tg.querySelectorAll('.thit').forEach(n => n.remove());
        const nm = tg.querySelector(':scope > text'), rest = tg.querySelector(':scope > g');
        if (nm && rest) rest.setAttribute('transform', 'translate(' + (+nm.getAttribute('x') + nm.getComputedTextLength() + 10).toFixed(1) + ' 0)');
        hit(tg.getBBox(), 'tempo', tg, tg.firstChild);
      }
      const title = [...L.children].find(n => n.matches('text') && !n.classList.contains('tsh') && n.querySelector('.tt'));
      if (title) {
        const ext = x => { const n = x.getNumberOfChars(); if (!n) return x.getBBox(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < n; i++) { const e = x.getExtentOfChar(i); x0 = Math.min(x0, e.x); y0 = Math.min(y0, e.y); x1 = Math.max(x1, e.x + e.width); y1 = Math.max(y1, e.y + e.height); } return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }; };
        title.querySelectorAll('.tt').forEach(x => hit(ext(x), x.dataset.p, L, null));
        relaid = true;
      }
    } catch (e) { /* 아직 잴 수 없음 */ }
    if (!relaid) svg.querySelectorAll(':scope > .thit').forEach(n => L.appendChild(n.cloneNode(true))); // 못 쟀으면 악보 쪽 눌림 영역을 그대로 복사
    // 지금 고치는 항목 표시: 나머지는 CSS로 흐리게(#ctl[data-open]), 고치는 항목은 가운데를 기준으로 살짝 커졌다 작아지는 펄스
    const which = $('drawer').dataset.open || '';
    L.dataset.open = which;
    try {
      const tops = [...L.children].filter(n => n.matches('text, g.tempo') && (n.getAttribute('data-p') === which || n.querySelector(`[data-p="${which}"]`)));
      const act = tops.map(n => n.matches('[data-p]') ? n : n.querySelector(`[data-p="${which}"]`)).find((n, k) => n && !tops[k].classList.contains('tsh'));
      if (act) {
        let cx, cy;
        if (act.getNumberOfChars) { // 제목 조각: 첫·끝 글자의 위치로 가운데를 잰다
          const nc = act.getNumberOfChars(), e0 = act.getExtentOfChar(0), e1 = act.getExtentOfChar(nc - 1);
          cx = (e0.x + e1.x + e1.width) / 2; cy = e0.y + e0.height / 2;
        } else { const bb = act.getBBox(); cx = bb.x + bb.width / 2; cy = bb.y + bb.height / 2; }
        const pg = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        pg.setAttribute('class', 'pulse'); pg.setAttribute('style', `transform-origin:${cx.toFixed(1)}px ${cy.toFixed(1)}px`);
        tops.forEach(t => { // 글자와 그 그림자 사본을 한 묶음으로 복사해 묶음째 키운다. 원래 것은 숨긴다
          const c = t.cloneNode(true);
          const ca = c.matches('[data-p]') ? c : c.querySelector(`[data-p="${which}"]`);
          if (ca) ca.classList.add('pa');
          pg.appendChild(c);
          const oa = t.matches('[data-p]') ? t : t.querySelector(`[data-p="${which}"]`);
          if (oa) oa.classList.add('hid');
        });
        L.insertBefore(pg, L.querySelector(':scope > .thit'));
      }
    } catch (e) { /* 글자 크기를 아직 못 잼 */ }
  }
  // 설정 컨트롤 4개의 높이를 같게 맞춘다: 가장 높은 컨트롤(작곡가)을 기준으로 나머지는 가운데 영역을 늘려 채운다
  let drawerFixW = 0, layoutHook = null;
  function fixDrawerHeight() {
    const dr = $('drawer');
    if (dr.hidden) return;
    if (dr.clientWidth !== drawerFixW) {
      const keep = dr.dataset.open, maxH0 = dr.style.maxHeight;
      dr.style.maxHeight = 'none'; dr.style.removeProperty('--ph');
      // 설정창이 처음 뜨는 애니메이션 중엔 창이 0.82배로 작게 보여서 getBoundingClientRect 높이가 줄어든다 → 그 비율로 되돌려 실제 높이를 잰다
      const zr = dr.offsetWidth ? dr.getBoundingClientRect().width / dr.offsetWidth : 1, zf = zr > 0.2 && zr < 5 ? zr : 1;
      const hOf = el => el.getBoundingClientRect().height / zf;
      const ps = $('drawer').querySelector('.p-scale'); ps.style.setProperty('--kx', '0px');
      const sd = $('styleDesc'), ld = $('lvDesc'), sdT = sd.textContent, ldT = ld.textContent;
      const levelDescs = SR.LEVELS.map(L => L.desc).concat('Virtuoso는 위에서 작곡가를 고르면 그 스타일로 만들어져요 (지금은 Player 수준)');
      // 설명 글 자리는 가장 긴 설명 기준으로 고정(설명이 짧아도 아래 여백이 변하지 않게)
      const descMax = (panel, el, texts) => {
        dr.dataset.open = panel; el.style.minHeight = ''; let m = 0;
        texts.forEach(t => { el.textContent = t; m = Math.max(m, hOf(el)); });
        el.style.minHeight = Math.ceil(m) + 'px';
      };
      descMax('style', sd, Object.values(SD)); descMax('level', ld, levelDescs);
      sd.textContent = sdT; ld.textContent = ldT;
      const nat = {}; let H = 0;
      ['style', 'level', 'scale', 'tempo'].forEach(k => {
        dr.dataset.open = k;
        nat[k] = Math.ceil(hOf(dr.querySelector('.p-' + k)) - 0.01);
        H = Math.max(H, nat[k]);
      });
      dr.style.setProperty('--ph', H + 'px');
      ps.style.setProperty('--kx', Math.max(0, H - nat.scale) + 'px'); // 남는 높이는 건반 길이로
      dr.dataset.open = keep; dr.style.maxHeight = maxH0;
      drawerFixW = dr.clientWidth;
    }
    if (layoutHook) layoutHook();
  }
  window.addEventListener('resize', () => { drawerFixW = 0; });
  // 닫을 때: 진짜 설정창은 바로 숨기고(상태 처리는 그대로), 겉모습만 복사해 천천히 사라지게 한다
  function drawerGhost() {
    try {
      const d = $('drawer'), sc = $('scrim'), stage = d.parentElement;
      const mk = (el, cls) => { const g = el.cloneNode(true); g.removeAttribute('id'); g.querySelectorAll('[id]').forEach(e => e.removeAttribute('id')); g.classList.add('ghost', cls); g.hidden = false; g.setAttribute('aria-hidden', 'true'); return g; };
      const s = mk(sc, 'gs'), g = mk(d, 'gd');
      stage.appendChild(s); stage.appendChild(g);
      const kill = () => { g.remove(); s.remove(); };
      g.addEventListener('animationend', kill); setTimeout(kill, 1200);
    } catch (e) { /* 효과만 생략 */ }
  }
  function setDrawer(open, which) {
    const drawer = $('drawer');
    const wasOpen = !drawer.hidden;
    if (!open && wasOpen) drawerGhost();
    if (!(open && wasOpen)) delete drawer.dataset.slide; // 새로 열거나 닫을 땐 기본 애니메이션으로
    if (open && !wasOpen) pausePlay();
    drawer.hidden = !open;
    if (!open && wasOpen && window.__pgHintHook) window.__pgHintHook();
    if (state.piece && state.piece.titleFull && state.piece.titleFull !== state.piece.titleParts) { layout && (layout.lastSys = -1); render(); } // 열릴 땐 작곡가 줄을 넣고, 닫힐 땐 뺀다
    $('score').classList.toggle('ctl-on', !!open);
    $('scrim').hidden = !open;
    const switching = open && wasOpen && drawer.dataset.open !== which;
    if (open) drawer.dataset.open = which; else delete drawer.dataset.open;
    if (switching) { applyPending(); refreshTempoScore(); } // 다른 컨트롤로 넘어가면 앞 컨트롤의 변경이 제목에 반영된다
    if (open) {
      // 설정 패널은 제목·템포 글자 바로 아래(첫 줄 음표 자리)에 띄운다. 글자는 가려지지 않아서 다른 설정으로 바로 바꿔 누를 수 있다
      let top = 8;
      try {
        const st = drawer.parentElement.getBoundingClientRect();
        const tg = document.querySelector('#score g.tempo:not(.tsh)'), tt = document.querySelector('#score text:not(.tsh)');
        const bottoms = [tg, tt].filter(Boolean).map(el => el.getBoundingClientRect().bottom - st.top);
        if (bottoms.length) top = Math.max(8, Math.round(Math.max(...bottoms) + 10));
        top = Math.min(top, Math.round(st.height * 0.5));
      } catch (e) { /* 기본 위치 */ }
      drawer.style.top = top + 'px'; drawer.style.maxHeight = `calc(100% - ${top + 8}px)`;
      fixDrawerHeight();
      $('scrim').style.top = '0px'; // 위쪽 제목·템포 영역도 같은 반투명 판으로 덮는다
      drawer.scrollTop = 0;
      buildCtlLayer();
    } else { const cl = document.getElementById('ctl'); if (cl) cl.innerHTML = ''; }
    if (wasOpen && !open) { applyPending(); refreshTempoScore(); tmrPlayEnded(); } // 설정창 때문에 기다리던 알람은 닫힌 1초 뒤에 울린다
  }
  function buildKeyboard() {
    const kb = $('kb');
    let html = '';
    LETTERS.forEach((l, i) => {
      html += `<button type="button" class="wk" data-letter="${l}" style="left:calc(var(--kw) * ${i})" aria-label="${l}">${l}</button>`;
    });
    [0, 1, 3, 4, 5].forEach(j => {
      html += `<button type="button" class="bk" data-j="${j}" style="left:calc(var(--kw) * ${j + 1} - var(--kw) * 0.29)" aria-disabled="true"></button>`;
    });
    kb.innerHTML = html;
    // 피아노 윗면(거울면)에 건반이 위아래로 뒤집혀 희미하게 비친다
    const kbody = $('kbody');
    if (kbody && !kbody.querySelector('.krefl')) {
      let r = '';
      for (let i = 0; i < 7; i++) r += `<i class="rw" style="left:calc(var(--kw) * ${i})"></i>`;
      [0, 1, 3, 4, 5].forEach(j => { r += `<i class="rb" style="left:calc(var(--kw) * ${j + 1} - var(--kw) * 0.29)"></i>`; });
      const d = document.createElement('div'); d.className = 'krefl'; d.setAttribute('aria-hidden', 'true'); d.innerHTML = r;
      kbody.insertBefore(d, kb);
    }
  }

  const COMPOSER = { bach: 'J.S.Bach', mozart: 'W.A.Mozart', beethoven: 'L.V.Beethoven', schubert: 'F.Schubert', chopin: 'F.Chopin', liszt: 'F.Liszt', evans: 'Bill Evans' };
  function germanName(k) {
    const L = k.letter;
    let s;
    if (k.accidental === 'sharp') s = L + 'is';
    else if (k.accidental === 'flat') s = (L === 'B' || L === 'D' || L === 'E' || L === 'A') ? L + 's' : L + 'es';
    else s = L; // B는 H가 아니라 B로 적는다
    if (k.mode === 'minor') s = s.charAt(0).toLowerCase() + s.slice(1);
    return s + (k.mode === 'major' ? '-dur' : '-moll');
  }

  const SD = {
    bach: '푸가·인벤션 / 대위법(주제 제시와 응답, 반진행, 스트레토) / 독립된 두 성부 / 딸림음 페달포인트',
    mozart: '알베르티 베이스 / 음계 진행과 장식 / 순수한 3화음 중심의 고전 소나타 진행',
    beethoven: '짧은 모티프의 발전 / 옥타브·지속음·분산화음 반주 / I–V 대비가 강한 소나타 진행',
    schubert: '노래 같은 선율(리트) / 장·단조 차용화음 / 왼손 동음 화음연타·분산화음 반주',
    chopin: '녹턴(넓은 아르페지오) / 왈츠 반주 / 서정적 선율과 풍부한 화성',
    liszt: '빠른 옥타브·분산화음 / 반복음 연타 / 넓은 음역의 도약',
    evans: 'ii–V–I 재즈 진행 / 9·11·13 텐션과 얼터드 화음 / 근음 없는 왼손 보이싱'
  };

  function refreshStyleUI() {
    $('styleTitle').textContent = state.style ? COMPOSER[state.style] : '—';
    $('styleDesc').textContent = state.style ? SD[state.style] : '';
  }

  function accSym(a) { return a === 'sharp' ? '♯' : a === 'flat' ? '♭' : ''; }

  function refreshKeyUI() {
    const k = state.key;
    const info = SR.BLACK_KEYS[k.mode];
    document.querySelectorAll('.wk').forEach(el => {
      const same = el.dataset.letter === k.letter;
      el.classList.toggle('sel', same && k.accidental === 'none');
      el.setAttribute('aria-pressed', String(same && k.accidental === 'none'));
    });
    document.querySelectorAll('.bk').forEach(el => {
      const j = +el.dataset.j;
      const [l, acc] = info[j];
      const enabled = !!SR.VALID_ACC[k.mode][l] && SR.VALID_ACC[k.mode][l].includes(acc);
      el.setAttribute('aria-disabled', String(!enabled));
      el.classList.toggle('on', enabled);
      el.classList.toggle('sel', enabled && k.letter === l && k.accidental === acc);
      el.textContent = enabled ? l + accSym(acc) : '';
      el.setAttribute('aria-label', enabled ? l + accSym(acc) + (k.mode === 'major' ? ' 장조' : ' 단조') : '선택할 수 없음');
    });
    $('kbody').setAttribute('aria-checked', String(k.mode === 'minor'));
    $('kmode').textContent = k.mode === 'minor' ? 'minor' : 'MAJOR';
    $('keyName').textContent = germanName(k);
  }

  // 작곡가 이름 컨트롤은 Virtuoso에서만 켠다. 설정창에서 난이도를 바꾸는 즉시(곡이 새로 만들어지기 전에도) 흐리게 하고 눌러지지 않게 한다
  function syncStyleCtl() {
    const off = state.level !== 4;
    document.querySelectorAll('#ctl [data-p="style"], #score [data-p="style"]').forEach(n => { if (off) n.setAttribute('data-off', ''); else n.removeAttribute('data-off'); });
  }
  function refreshLevelUI() {
    const L = SR.LEVELS[state.level - 1];
    $('lvName').textContent = (L.special ? '✦ ' : '') + L.name; $('lvName').classList.toggle('gold', !!L.special);
    syncStyleCtl();
    $('lvDesc').textContent = state.level === 4 && !state.style ? 'Virtuoso는 위에서 작곡가를 고르면 그 스타일로 만들어져요 (지금은 Player 수준)' : SR.LEVELS[state.level - 1].desc;
  }
  function refreshHandsUI() {
    const sheet = $('sheet');
    sheet.classList.toggle('rh-off', !state.hands.rh);
    sheet.classList.toggle('lh-off', !state.hands.lh);
  }
  // 작은 글씨도 손가락으로 누를 수 있게, 제목 조각과 템포 주위에 투명한 눌림 영역을 깐다
  // 첫 마디 코드 기호가 위로 올라와 템포 글자와 겹치면, 코드 기호를 템포 글자 오른쪽으로 비킨다(템포 위치는 그대로)
  function avoidTempoChord() {
    const svg = $('score'), tg = svg.querySelector('g.tempo:not(.tsh)'), ch = svg.querySelector('text.chord');
    if (!tg || !ch) return;
    try {
      const tb = tg.getBBox(), cb = ch.getBBox();
      const vOver = cb.y < tb.y + tb.height + 2 && cb.y + cb.height > tb.y - 2;
      const hOver = cb.x < tb.x + tb.width + 6 && cb.x + cb.width > tb.x;
      if (vOver && hOver) ch.setAttribute('x', (+ch.getAttribute('x') + (tb.x + tb.width + 8 - cb.x)).toFixed(1));
    } catch (e) { /* 아직 그려지지 않음 */ }
  }
  function addHitAreas() { try { addHitAreasInner(); } finally { syncStyleCtl(); } }
  function addHitAreasInner() {
    avoidTempoChord();
    const svg = $('score'); if (!svg) return;
    svg.querySelectorAll('.thit, .tsh').forEach(r => r.remove());
    // 눌리는 글자 그림자: 필터 대신 어두운 사본을 아래·옆으로 어긋나게 두 겹 깔아 어떤 브라우저에서도 선명하게 보이게 한다
    const shadow = (src, dx, dy, op) => {
      if (!src) return;
      const c = src.cloneNode(true);
      c.querySelectorAll('.thit, .tsh').forEach(n => n.remove()); c.removeAttribute('id'); c.removeAttribute('data-p'); c.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
      c.setAttribute('class', (c.getAttribute('class') || '') + ' tsh'); c.setAttribute('aria-hidden', 'true');
      c.setAttribute('transform', `translate(${dx} ${dy})`); c.style.opacity = String(op); c.style.pointerEvents = 'none';
      src.parentNode.insertBefore(c, src);
    };
    const tempoG = svg.querySelector('g.tempo'), titleT = svg.querySelector('text');
    shadow(tempoG, 1, 3, 0.28); shadow(tempoG, 0.6, 1.6, 0.5);
    shadow(titleT, 1, 3, 0.28); shadow(titleT, 0.6, 1.6, 0.5);
    const mk = (box, p, parent, before) => {
      const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r.setAttribute('class', 'thit'); r.setAttribute('data-p', p); r.setAttribute('fill', 'transparent'); r.setAttribute('rx', '6');
      r.setAttribute('x', (box.x - 8).toFixed(1)); r.setAttribute('y', (box.y - 8).toFixed(1));
      r.setAttribute('width', (box.width + 16).toFixed(1)); r.setAttribute('height', (box.height + 16).toFixed(1));
      r.style.cursor = 'pointer';
      parent.insertBefore(r, before);
    };
    try {
      const title = svg.querySelector('text:not(.tsh)');
      // 글자별 영역을 합쳐서 구한다: 두 줄 제목에서 getBBox가 제목 전체를 돌려주는 브라우저가 있다
      const ext = t => {
        try {
          const n = t.getNumberOfChars(); if (!n) return t.getBBox();
          let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
          for (let i = 0; i < n; i++) { const r = t.getExtentOfChar(i); x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.width); y1 = Math.max(y1, r.y + r.height); }
          return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
        } catch (e) { return t.getBBox(); }
      };
      svg.querySelectorAll('text:not(.tsh) .tt').forEach(t => mk(ext(t), t.dataset.p, svg, title));
      const tg = svg.querySelector('g.tempo:not(.tsh)');
      if (tg) mk(tg.getBBox(), 'tempo', tg, tg.firstChild);
    } catch (e) { /* 글자 크기를 아직 잴 수 없을 때는 글자 자체를 눌러야 한다 */ }
  }
  // 악보 위 빠르기말: 이름 길이에 맞춰 '♩ = N'을 바로 옆에 붙인다
  function layoutTempo() {
    const nm = document.getElementById('tempoName'), rest = document.getElementById('tempoRest');
    if (!nm || !rest) return;
    nm.textContent = TEMPI[nearestTempo(state.bpm)][0];
    let w = 70; try { w = nm.getComputedTextLength(); } catch (e) { /* 아직 그려지지 않음 */ }
    rest.setAttribute('transform', 'translate(' + (+nm.getAttribute('x') + w + 10).toFixed(1) + ' 0)');
  }
  function refreshTempoUI() {
    $('bpmNum').textContent = state.bpm;
    $('tbarw').setAttribute('aria-valuenow', state.bpm);
    if (!$('drawer').hidden) return; // 설정창이 열려 있는 동안 악보 위 템포 글자는 그대로 두고, 닫히는 순간 바꾼다
    refreshTempoScore();
  }
  function refreshTempoScore() {
    const tv = document.getElementById('tempoVal'); if (tv) tv.textContent = '= ' + state.bpm;
    layoutTempo();
    addHitAreas();
  }

  // 작곡가별 곡 자료(kw/<작곡가>.js)는 Virtuoso에서 그 작곡가를 쓸 때만 내려받는다 (시작할 때 몽땅 받지 않는다)
  const kwLoad = {};
  function kwEnsure(id) {
    if (window.SR_KEYWIN && window.SR_KEYWIN[id]) return Promise.resolve();
    if (kwLoad[id]) return kwLoad[id];
    return (kwLoad[id] = new Promise((ok, no) => {
      const s = document.createElement('script'); const m = /[?&]v=(\w+)/.exec((document.querySelector('script[src*="app.js"]') || {}).src || ''); s.src = 'kw/' + id + '.js' + (m ? '?v=' + m[1] : '');
      s.onload = ok; s.onerror = () => { s.remove(); delete kwLoad[id]; no(new Error('kw')); };
      document.head.appendChild(s);
    }));
  }
  const kwFailed = {};
  function newPiece(fresh) {
    clearRed();
    pending = false;
    if (state.level === 4 && state.style && !kwFailed[state.style] && !(window.SR_KEYWIN && window.SR_KEYWIN[state.style])) {
      setStatus('곡 자료 불러오는 중…');
      kwEnsure(state.style).catch(() => { kwFailed[state.style] = true; }).then(() => newPiece(fresh));
      return;
    }
    // 조성·작곡가가 그대로고 난이도만 바뀐 경우엔 코드진행을 유지하고 음표만 새로 만든다. '새 악보' 버튼은 코드진행도 새로 만든다
    const sty = effStyle();
    const ks = JSON.stringify([state.key, sty]);
    const keep = !fresh && state.prog && state.progSig === ks;
    if (play.on) stopPlay(false);
    // Beginner~Player: 재즈 화음·리듬 변화를 쓰는 가벼운 생성기. 새 악보는 최근 악보와 닮으면 다시 만든다 (Virtuoso는 기존 방식 그대로)
    const light = state.level <= 3;
    const make = () => SR.generate(state.key, SR.LEVELS[state.level - 1].eng, null, sty, keep ? state.prog : null, light ? { light: true } : null);
    state.piece = make();
    if (light && !keep) {
      const sigOf = p => p.bars.map(b => b.deg + b.chord + '|' + b.rh.map(e => e.beat + ':' + e.dur + ':' + e.notes.map(n => n.midi).join('.')).join(','));
      const sim = (a, b) => { let c = 0; for (let i = 0; i < a.length; i++) if (a[i] === b[i]) c++; return c / a.length; };
      for (let tries = 0; tries < 12; tries++) {
        const sg = sigOf(state.piece);
        if (!recentSigs.some(r => sim(sg, r) > 0.25)) break;
        state.piece = make();
      }
      recentSigs.push(sigOf(state.piece)); if (recentSigs.length > 5) recentSigs.shift();
    }
    state.prog = { degs: state.piece.bars.map(b => b.deg), tpl: state.piece.tpl, jz: state.piece.jz }; state.progSig = ks; genSig = sigNow();
    const lvName = (state.level === 4 && !state.style) ? SR.LEVELS[2].name : SR.LEVELS[state.level - 1].name; // 작곡가 없이 Virtuoso면 Player 수준
    const tRest = [{ t: lvName, p: 'level' }, { t: ' in ' }, { t: germanName(state.key), p: 'scale' }];
    const tComp = state.style ? [{ t: COMPOSER[state.style], p: 'style' }, { t: ' - ' }] : [];
    state.piece.titleFull = tComp.concat(tRest);                 // 설정창이 열려 있을 때 보이는 제목 (작곡가 줄 포함)
    state.piece.titleParts = sty ? state.piece.titleFull : tRest; // 평소 악보의 제목: 작곡가는 Virtuoso에서만
    state.piece.title = state.piece.titleParts.map(x => x.t).join('');
    // 마에스트로: 참고한 원곡의 템포를 자동으로 설정 (같은 구간이면 사용자가 바꾼 템포를 유지)
    if (state.piece.bpm) {
      const tk = JSON.stringify([state.key, sty, state.piece.tpl]);
      if (tk !== state.tempoSig) { state.bpm = TEMPI[nearestTempo(state.piece.bpm)][1]; state.tempoSig = tk; if (tdSyncHook) tdSyncHook(); refreshTempoUI(); savePrefs(); }
    } else state.tempoSig = null;
    layout && (layout.lastSys = -1);
    render();
    $('sheet').scrollTo({ top: 0 });
    setStatus('준비됨 · ' + SR.BARS + '마디' + (state.piece.ref ? ' · 참고: ' + (state.piece.ref.text || state.piece.ref.file) : ''));
  }

  function keyChanged() {
    refreshKeyUI();
    savePrefs();
    markPending();
  }

  function toggleHand(h) {
    const other = h === 'rh' ? 'lh' : 'rh';
    const hs = state.hands;
    if (!hs[h]) hs[h] = true;
    else if (hs[other]) hs[h] = false;
    else { hs[h] = false; hs[other] = true; } // 하나만 남은 손을 끄면 반대 손이 켜진다
    refreshHandsUI();
    savePrefs();
  }


  function init() {
    loadPrefs();
    buildKeyboard();
    // ---- 레벨: 좌우로 움직이는 커버플로우 (인류 진화 그림 4컷) (정면 카드가 선택된 레벨) ----
    const ldial = $('levels'), NL = SR.LEVELS.length;
    // 박물관 전시장: 선택된 인물만 위에서 조명을 받아 원래 그림으로, 나머지는 실루엣으로 서 있다
    ldial.innerHTML = '<div class="lfloor"></div><div class="lbeam"></div><div class="lpool"></div><div class="lamp"></div><div class="ldust">' +
      [8, 30, 52, 70, 42, 18].map((x, k) => `<i style="left:${x + 18}%;top:${(k * 13) % 60}%;animation-delay:${(-k * 0.83).toFixed(2)}s;animation-duration:${(4 + k * 0.6).toFixed(1)}s"></i>`).join('') + '</div>' +
      SR.LEVELS.map((l, i) => `<div class="lcell${l.special ? ' special' : ''}" role="option" data-i="${i}" aria-label="${l.name}" style="left:${i * 25}%"><img class="sil" decoding="async" src="evo/sil${i + 1}.webp" alt="" draggable="false"><img class="fig" decoding="async" src="evo/fig${i + 1}.webp" alt="${l.name}" draggable="false"></div>`).join('');
    const lcs = [...ldial.querySelectorAll('.lcell')], lbeam = ldial.querySelector('.lbeam');
    armTick(ldial);
    function ldRender() {
      const sel = state.level - 1;
      ldial.style.setProperty('--sel', sel);
      lbeam.classList.toggle('gold', !!SR.LEVELS[sel].special);
      lcs.forEach((el, i) => { el.classList.toggle('sel', i === sel); el.setAttribute('aria-selected', String(i === sel)); });
    }
    function ldPick(i, user) {
      i = Math.max(0, Math.min(NL - 1, i));
      if (i + 1 === state.level) return;
      state.level = i + 1;
      if (user) tickSound('lp');
      ldRender(); refreshLevelUI(); refreshStyleUI(); savePrefs();
      if (user) markPending();
    }
    const ldIndexAt = x => { const r = ldial.getBoundingClientRect(); return Math.floor((x - r.left) / (r.width / NL)); };
    let ldDown = false, ldStart = state.level, ldPend = false;
    ldial.addEventListener('pointerdown', e => { ldStart = state.level; ldPend = pending; ldDown = true; ldial.setPointerCapture(e.pointerId); ldPick(ldIndexAt(e.clientX), true); });
    // 옆으로 쓸어 다른 컨트롤로 넘어갈 때: 쓸면서 바뀐 레벨을 되돌리고 다이얼 조작을 끝낸다
    ldial.__cancel = () => { if (!ldDown) return; ldDown = false; if (state.level !== ldStart) { ldPick(ldStart - 1, false); pending = ldPend; } };
    ldial.addEventListener('pointermove', e => { if (ldDown) ldPick(ldIndexAt(e.clientX), true); }); // 누른 채 옆으로 훑으면 그 아래 인물이 차례로 조명을 받는다
    const ldEnd = () => { ldDown = false; };
    ldial.addEventListener('pointerup', ldEnd); ldial.addEventListener('pointercancel', ldEnd);
    ldial.addEventListener('keydown', e => {
      if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); ldPick(state.level - 1 + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1), true); }
    });
    ldial.addEventListener('wheel', e => {
      e.preventDefault();
      ldPick(state.level - 1 + ((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1), true);
    }, { passive: false });
    ldRender();

    $('kb').addEventListener('click', e => {
      const w = e.target.closest('.wk');
      const b = e.target.closest('.bk');
      if (w) {
        state.key = { letter: w.dataset.letter, accidental: 'none', mode: state.key.mode };
        keyChanged(); previewKey(state.key);
      } else if (b && b.getAttribute('aria-disabled') !== 'true') {
        const [l, acc] = SR.BLACK_KEYS[state.key.mode][+b.dataset.j];
        state.key = { letter: l, accidental: acc, mode: state.key.mode };
        keyChanged(); previewKey(state.key);
      }
    });
    const setMode = m => {
      if (state.key.mode === m) return;
      const k = state.key;
      let nk = { letter: k.letter, accidental: k.accidental, mode: m };
      if (k.accidental !== 'none') { // 검은건반은 같은 자리의 건반을 유지 (D♭ ↔ c♯)
        const hit = Object.entries(SR.BLACK_KEYS[k.mode]).find(([, [l, ac]]) => l === k.letter && ac === k.accidental);
        const j = hit ? hit[0] : -1;
        if (j >= 0) { const [l, ac] = SR.BLACK_KEYS[m][j]; nk = { letter: l, accidental: ac, mode: m }; }
      }
      state.key = SR.normalizeKey(nk);
      keyChanged(); previewTriad(state.key);
    };
    const body = $('kbody');
    const flip = () => setMode(state.key.mode === 'major' ? 'minor' : 'major');
    body.addEventListener('click', e => { if (!e.target.closest('.kb')) flip(); }); // 건반 밖(몸통 여백)을 누르면 전환
    body.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === body) { e.preventDefault(); flip(); } });

    // ---- 작곡가 커버플로우: 6장이 무한히 도는 회전목마. 정면에 온 작곡가가 곧 선택된 스타일 ----
    const ids = Object.keys(SR.STYLES), NC = ids.length, wrap = $('styles');
    wrap.innerHTML = ids.map(id => `<div class="cs" role="option" data-style="${id}" aria-label="${COMPOSER[id]}" title="${COMPOSER[id]}"><div class="fl"><div class="face off"><img src="faces/${id}.webp" alt="" draggable="false" decoding="async"></div><div class="face on"><img src="faces/${id}_on.webp" alt="" draggable="false" decoding="async"></div></div><div class="refl"><img class="off" src="faces/${id}.webp" alt=""><img class="on" src="faces/${id}_on.webp" alt=""></div></div>`).join('');
    const cards = [...wrap.querySelectorAll('.cs')];
    const cf = { pos: Math.max(0, ids.indexOf(state.style)), target: 0, raf: 0, size: 140, drag: null };
    armTick(wrap);
    cf.target = cf.pos;
    const mod = (x, m) => ((x % m) + m) % m;
    function cfLayout() {
      const W = wrap.clientWidth;
      if (!W) return;
      cf.size = Math.max(110, Math.min(250, W * 0.40));
      wrap.style.setProperty('--cs', cf.size + 'px');
      cfRender(false);
    }
    // 커버플로우 효과음: 소리 장치가 잠겨 있으면 먼저 새로 켠 뒤 낸다
    const cfTick = () => { try { reviveAudio(); } catch (e) { /* 소리 없이 */ } tickSound('lp'); };
    let cfLast = mod(Math.round(cf.pos), NC);
    function cfRender(user) {
      const sz = cf.size, front = mod(Math.round(cf.pos), NC);
      if (front !== cfLast) { cfLast = front; if (user) cfTick(); }
      cards.forEach((el, i) => {
        let d = i - cf.pos; d -= NC * Math.round(d / NC); // -3 ~ 3 (원형)
        const ad = Math.abs(d), sg = d < 0 ? -1 : 1, c1 = Math.min(ad, 1);
        const x = ad <= 1 ? d * sz * 0.78 : sg * (sz * 0.78 + (ad - 1) * sz * 0.36);
        const rot = -Math.max(-1, Math.min(1, d)) * 58;
        const sc = 1 - 0.2 * c1;
        const z = -c1 * 90;
        el.style.transform = `translateX(${x.toFixed(1)}px) translateZ(${z.toFixed(1)}px) rotateY(${rot.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
        el.style.zIndex = String(100 - Math.round(ad * 10));
        el.style.opacity = ad <= 2 ? '1' : String(Math.max(0, 3 - ad));
        el.style.setProperty('--dim', (ad < 0.5 ? 0 : 0.3 * c1).toFixed(2));
        el.classList.toggle('front', i === front);
        el.setAttribute('aria-selected', String(i === front));
      });
      if (ids[front] !== state.style) {
        state.style = ids[front];
        refreshStyleUI();
        savePrefs();
        if (user) markPending();
      }
    }
    function cfAnimate() {
      cancelAnimationFrame(cf.raf);
      const step = () => {
        const diff = cf.target - cf.pos;
        if (Math.abs(diff) < 0.002) { cf.pos = cf.target; cfRender(true); return; }
        cf.pos += diff * 0.16;
        cfRender(true);
        cf.raf = requestAnimationFrame(step);
      };
      cf.raf = requestAnimationFrame(step);
    }
    const spacing = () => cf.size * 0.5;
    wrap.addEventListener('pointerdown', e => {
      cancelAnimationFrame(cf.raf);
      cf.drag = { x: e.clientX, pos: cf.pos, moved: false, t: performance.now(), lx: e.clientX, lt: performance.now(), v: 0, card: e.target.closest('.cs') };
      wrap.setPointerCapture(e.pointerId);
      wrap.classList.add('drag');
    });
    wrap.addEventListener('pointermove', e => {
      const g = cf.drag; if (!g) return;
      const dx = e.clientX - g.x;
      if (Math.abs(dx) > 5) g.moved = true;
      if (!g.moved) return;
      const now = e.timeStamp || performance.now(); // 이벤트가 찍힌 실제 시각 (처리가 밀려도 속도가 부풀지 않게)
      g.v = now - g.lt > 120 ? 0 : 0.8 * g.v + 0.2 * Math.max(-3, Math.min(3, (e.clientX - g.lx) / Math.max(4, now - g.lt))); // px/ms
      g.lx = e.clientX; g.lt = now;
      cf.pos = g.pos - dx / spacing();
      cfRender(true);
    });
    const endDrag = e => {
      const g = cf.drag; if (!g) return;
      cf.drag = null; wrap.classList.remove('drag');
      if (g.moved) {
        // 관성: 세게 밀면 놓은 뒤에도 미끄러지다 마찰로 느려지고, 멈추면 가장 가까운 카드가 정면으로 온다 (회전목마라 끝이 없다)
        let vel = (e && e.timeStamp || performance.now()) - g.lt > 90 ? 0 : Math.max(-0.008, Math.min(0.008, -g.v / spacing())); // 칸/ms
        if (Math.abs(vel) > 0.0006) {
          let last = performance.now();
          const glide = () => {
            const now = performance.now(), dt = Math.min(48, now - last); last = now;
            cf.pos += vel * dt; vel *= Math.exp(-dt / 300);
            cfRender(true);
            if (Math.abs(vel) < 0.0004) { cf.target = Math.round(cf.pos); cfAnimate(); return; }
            cf.raf = requestAnimationFrame(glide);
          };
          cancelAnimationFrame(cf.raf); cf.raf = requestAnimationFrame(glide);
          return;
        }
        cf.target = Math.round(cf.pos);
      } else if (g.card) { // 옆 카드를 탭하면 그 카드를 정면으로
        const i = cards.indexOf(g.card);
        let d = i - cf.pos; d -= NC * Math.round(d / NC);
        cf.target = Math.round(cf.pos + d);
      } else return;
      cfAnimate();
    };
    wrap.addEventListener('pointerup', endDrag);
    wrap.addEventListener('pointercancel', endDrag);
    wrap.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        cf.target = Math.round(cf.target) + (e.key === 'ArrowRight' ? 1 : -1);
        cfAnimate();
      }
    });
    wrap.addEventListener('wheel', e => {
      if (Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
      e.preventDefault();
      cf.pos += e.deltaX / (spacing() * 2); cf.target = Math.round(cf.pos); cfRender(true); cfAnimate();
    }, { passive: false });
    if (window.ResizeObserver) new ResizeObserver(cfLayout).observe(wrap); else window.addEventListener('resize', cfLayout);
    cfLayout();


    $('score').addEventListener('click', e => {
      if (e.target.closest('#tmr')) { tmrTap(e); return; }
      const t = e.target.closest('.hit');
      if (t) { toggleHand(t.dataset.hand); return; }
      const pp = e.target.closest('[data-p]'); // 악보 위 제목 조각이나 템포를 누르면 그 설정이 열린다
      if (pp) { if (!(pp.dataset.p === 'style' && state.level !== 4)) (window.__ctlGo || (w => setDrawer(true, w)))(pp.dataset.p); return; }
      tapKnock(); // 센서가 없을 때만: 악보의 빈 곳 톡이 노크를 대신한다
    });

    // ---- 템포 조그셔틀: 커버플로우와 같은 방식(무한 반복은 없음, 40~208 양 끝에서 멈춤) ----
    const tdial = $('tdial'), NT = TEMPI.length;
    tdial.innerHTML = TEMPI.map((t, i) => `<div class="tc" role="option" data-i="${i}" aria-label="${t[0]} ${t[1]}"><span class="tn">${t[0]}</span><span class="tv"><svg class="qn" viewBox="0 0 14 22" width="11" height="17" aria-label="4분음표" role="img"><ellipse cx="5" cy="17" rx="4.6" ry="3.4" transform="rotate(-20 5 17)" fill="currentColor"/><line x1="9.1" y1="16" x2="9.1" y2="2" stroke="currentColor" stroke-width="1.6"/></svg>=${t[1]}</span></div>`).join('');
    const tcs = [...tdial.querySelectorAll('.tc')];
    const td = { pos: nearestTempo(state.bpm), target: 0, raf: 0, w: 100, drag: null, barMode: false, sp: 32 };
    armTick(tdial);
    layoutHook = () => { // 설정창 높이가 정해진 뒤, 보이는 컨트롤의 가운데 영역 크기에 카드·글자 간격을 맞춘다
      const th = tdial.clientHeight;
      if (th) { // 위아래로 영문 템포명이 3개씩 보이게(총 7줄) 간격을 정한다
        td.sp = Math.max(24, Math.min(34, Math.floor(th / 7)));
        tdial.style.setProperty('--sp', td.sp + 'px'); tdRender(false);
      }
    };
    td.target = td.pos;
    const clampT = x => Math.max(0, Math.min(NT - 1, x));
    function tdLayout() {
      const W = tdial.clientWidth; if (!W) return;
      td.w = Math.max(84, Math.min(120, W * 0.27));
      tdial.style.setProperty('--tw', td.w + 'px');
      tdRender(false);
    }
    let tdLast = Math.round(clampT(td.pos));
    function tdRender(user) {
      const front = Math.round(clampT(td.pos));
      if (front !== tdLast) { tdLast = front; if (user) tickSound('wheel'); }
      tcs.forEach((el, i) => {
        const d = i - td.pos, ad = Math.abs(d);
        // 원통을 돌리는 느낌: 위치는 R·sin(각도)로 감기고(끝으로 갈수록 간격이 촘촘), 글자 폭·높이·농도는 cos 곡률로 서서히 줄어든다
        const ph = Math.min(ad, 5) * 14 * Math.PI / 180, ps = Math.min(ad, 5) * 19 * Math.PI / 180;
        const sw = (1 + Math.cos(ph)) / 2;                         // 폭(글자 크기) 비율
        const sc = ad < 1 ? 1.12 + ((1 + Math.cos(14 * Math.PI / 180)) / 2 - 1.12) * ad : sw;
        const dy = Math.sign(d) * (td.sp * 3.06) * Math.sin(ps);   // 3.06 = 1/sin(19°)·(1칸 간격)
        const lean = Math.sign(d) * Math.min(ad, 4.2) * 14;
        el.style.transform = `perspective(300px) translateY(${dy.toFixed(1)}px) rotateX(${(-lean).toFixed(1)}deg) scale(${sc.toFixed(3)})`;
        el.style.zIndex = String(100 - Math.round(ad * 10));
        el.style.opacity = (Math.exp(-0.5 * Math.max(0, ad - 0.2)) * Math.max(0, Math.min(1, 4.7 - ad))).toFixed(2); // 위·아래 4칸까지 보인다
        el.classList.toggle('front', i === front);
        el.setAttribute('aria-selected', String(i === front));
      });
      // 진행 막대: 정면 카드의 빠르기를 따라 부드럽게 이동 (40~208)
      const p = clampT(td.pos), lo = Math.floor(p), hi = Math.min(NT - 1, lo + 1);
      const val = td.barMode ? state.bpm : TEMPI[lo][1] + (TEMPI[hi][1] - TEMPI[lo][1]) * (p - lo);
      const pct = ((val - 40) / (208 - 40) * 100).toFixed(2) + '%';
      $('tfill').style.width = pct; $('tthumb').style.left = pct;
      if (!td.barMode && TEMPI[front][1] !== state.bpm) {
        state.bpm = TEMPI[front][1];
        refreshTempoUI();
        savePrefs();
      }
    }
    function tdAnimate() {
      cancelAnimationFrame(td.raf);
      const step = () => {
        const diff = td.target - td.pos;
        if (Math.abs(diff) < 0.002) { td.pos = td.target; tdRender(true); return; }
        td.pos += diff * 0.18; tdRender(true);
        td.raf = requestAnimationFrame(step);
      };
      td.raf = requestAnimationFrame(step);
    }
    const tdSpacing = () => td.sp;
    // 진행 막대를 직접 움직이면 템포가 바로 바뀌고, 가장 가까운 빠르기말 카드가 정면으로 온다
    tdSyncHook = () => { cancelAnimationFrame(td.raf); td.barMode = false; td.pos = td.target = nearestTempo(state.bpm); tdRender(false); }; // 곡이 템포를 자동으로 정할 때는 휠 소리를 내지 않는다(사용자가 휠을 돌릴 때만)
    const tbw = $('tbarw');
    const posOf = v => { let i = 0; while (i < NT - 2 && v >= TEMPI[i + 1][1]) i++; return i + (v - TEMPI[i][1]) / (TEMPI[i + 1][1] - TEMPI[i][1]); };
    const barSet = e => {
      const r = tbw.querySelector('.tbar').getBoundingClientRect();
      const v = Math.round(40 + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 168);
      td.barMode = true; cancelAnimationFrame(td.raf);
      if (v !== state.bpm) { state.bpm = v; refreshTempoUI(); }
      td.pos = posOf(v); td.target = nearestTempo(v);
      tdRender(true);
    };
    let barDrag = false;
    tbw.addEventListener('pointerdown', e => { barDrag = true; tbw.setPointerCapture(e.pointerId); barSet(e); });
    tbw.addEventListener('pointermove', e => { if (barDrag) barSet(e); });
    const barEnd = () => { if (!barDrag) return; barDrag = false; savePrefs(); tdAnimate(); };
    tbw.addEventListener('pointerup', barEnd); tbw.addEventListener('pointercancel', barEnd);
    tdial.addEventListener('pointerdown', e => {
      td.barMode0 = td.barMode; td.barMode = false;
      cancelAnimationFrame(td.raf);
      td.drag = { x: e.clientY, pos: td.pos, moved: false, lx: e.clientY, lt: performance.now(), v: 0, card: e.target.closest('.tc'), s: { pos: td.pos, target: td.target, bm: td.barMode0, bpm: state.bpm } };
      tdial.setPointerCapture(e.pointerId); tdial.classList.add('drag');
    });
    tdial.addEventListener('pointermove', e => {
      const g = td.drag; if (!g) return;
      const dx = e.clientY - g.x;
      if (Math.abs(dx) > 5) g.moved = true;
      if (!g.moved) return;
      const now = e.timeStamp || performance.now(); // 이벤트가 찍힌 실제 시각 (처리가 밀려도 속도가 부풀지 않게)
      g.v = now - g.lt > 120 ? 0 : 0.8 * g.v + 0.2 * Math.max(-3, Math.min(3, (e.clientY - g.lx) / Math.max(4, now - g.lt)));
      g.lx = e.clientY; g.lt = now;
      td.pos = clampT(g.pos - dx / tdSpacing());
      tdRender(true);
    });
    const tdEnd = e => {
      const g = td.drag; if (!g) return;
      td.drag = null; tdial.classList.remove('drag');
      if (g.moved) {
        // 관성: 놓는 순간의 속도로 계속 미끄러지다 마찰로 느려지고, 멈추면 가장 가까운 항목에 맞춘다
        let vel = (e && e.timeStamp || performance.now()) - g.lt > 90 ? 0 : Math.max(-0.008, Math.min(0.008, -g.v / tdSpacing())); // 칸/ms (놓기 직전에 멈췄으면 관성 없음)
        if (Math.abs(vel) > 0.0006) {
          let last = performance.now();
          const glide = () => {
            const now = performance.now(), dt = Math.min(48, now - last); last = now;
            td.pos = clampT(td.pos + vel * dt);
            vel *= Math.exp(-dt / 300);
            tdRender(true);
            if ((td.pos <= 0 && vel < 0) || (td.pos >= NT - 1 && vel > 0) || Math.abs(vel) < 0.0004) {
              td.target = Math.round(td.pos); tdAnimate(); return;
            }
            td.raf = requestAnimationFrame(glide);
          };
          cancelAnimationFrame(td.raf); td.raf = requestAnimationFrame(glide);
          return;
        }
        td.target = clampT(Math.round(td.pos));
      }
      else if (g.card) td.target = +g.card.dataset.i;
      else return;
      tdAnimate();
    };
    tdial.addEventListener('pointerup', tdEnd); tdial.addEventListener('pointercancel', tdEnd);
    // 옆으로 쓸어 다른 컨트롤로 넘어갈 때: 쓰다가 움직인 템포를 원래대로 되돌리고 다이얼 조작을 끝낸다
    tdial.__cancel = () => {
      const g = td.drag; if (!g) return;
      td.drag = null; tdial.classList.remove('drag'); cancelAnimationFrame(td.raf);
      td.pos = g.s.pos; td.target = g.s.target; td.barMode = !!g.s.bm; state.bpm = g.s.bpm;
      tdRender(false); refreshTempoUI(); savePrefs();
    };
    tdial.addEventListener('keydown', e => {
      if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault(); td.barMode = false;
        td.target = clampT(Math.round(td.target) + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1)); tdAnimate();
      }
    });
    tdial.addEventListener('wheel', e => {
      e.preventDefault(); td.barMode = false;
      td.pos = clampT(td.pos + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / (tdSpacing() * 2)); td.target = Math.round(td.pos); tdRender(true); tdAnimate();
    }, { passive: false });
    if (window.ResizeObserver) new ResizeObserver(tdLayout).observe(tdial); else window.addEventListener('resize', tdLayout);
    tdLayout();

    const drawer = $('drawer');
    $('scrim').addEventListener('click', () => setDrawer(false));
    // 컨트롤 넘기기: 지금 컨트롤이 dir 쪽(R=오른쪽, L=왼쪽)으로 밀려 나가고, 다음 컨트롤이 반대쪽에서 밀려 들어온다
    let slideBusy = 0;
    function slideTo(from, to, dir) {
      const dr = $('drawer');
      if (slideBusy) return;
      const cur = dr.querySelector('.p-' + from); if (!cur) return;
      slideBusy = 1;
      try {
        const out = cur.cloneNode(true);
        out.removeAttribute('id'); out.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
        out.classList.add('pg-out', dir === 'R' ? 'to-r' : 'to-l'); out.setAttribute('aria-hidden', 'true');
        out.style.cssText = `left:${cur.offsetLeft}px;top:${cur.offsetTop}px;width:${cur.offsetWidth}px;height:${cur.offsetHeight}px;`;
        dr.appendChild(out);
        const hk = { level: $('levels'), tempo: $('tdial') }[from]; if (hk && hk.__cancel) hk.__cancel(); // 쓸다가 건드린 다이얼 값을 되돌린다
        leatherSound(dir);
        dr.classList.add('sliding'); dr.dataset.slide = dir === 'R' ? 'inL' : 'inR';
        setDrawer(true, to);
        // 끝난 뒤 'done'으로 둔다: 속성을 지우면 안쪽 줄 애니메이션이 다시 재생되어 위에서 떨어지는 효과가 나온다
        setTimeout(() => { out.remove(); dr.classList.remove('sliding'); dr.dataset.slide = 'done'; slideBusy = 0; }, 520);
      } catch (e) { slideBusy = 0; setDrawer(true, to); }
    }
    // 제목·템포 글자를 눌러 설정을 고를 때: 설정창이 이미 열려 있으면 쓸어 넘길 때와 같은 애니메이션으로 해당 컨트롤을 보여 준다
    window.__ctlGo = which => {
      const dr = $('drawer'), cur = dr.dataset.open;
      if (dr.hidden || !cur || cur === which || slideBusy) { setDrawer(true, which); return; }
      const chain = state.level === 4 ? ['level', 'style', 'scale', 'tempo'] : ['level', 'scale', 'tempo'];
      const i = chain.indexOf(cur), j = chain.indexOf(which);
      if (i < 0 || j < 0) { setDrawer(true, which); return; }
      slideTo(cur, which, j > i ? 'R' : 'L');
    };
    // 설정창을 잡고 위로 가볍게 쓸어 올리면 닫힌다 (열릴 때 애니메이션의 반대로 올라가며 사라진다).
    // 템포 다이얼·템포 막대는 위아래 동작을 직접 쓰므로 거기서 시작한 동작만 뺀다. 나머지 컨트롤(작곡가, 레벨, 건반 등)에서는 위로 쓸면 닫힌다.
    (function () {
      let t = null;
      const dr = $('drawer');
      // 좌우 쓸기로 컨트롤을 돌려 가며 본다: 난이도 → (Virtuoso면 작곡가) → 스케일 → 템포 → 난이도 …
      // 오른쪽으로 쓸면 순서상 다음, 왼쪽으로 쓸면 이전 컨트롤이 나온다.
      const nextPanel = (which, sx) => {
        const chain = state.level === 4 ? ['level', 'style', 'scale', 'tempo'] : ['level', 'scale', 'tempo'];
        const i = chain.indexOf(which); if (i < 0) return null;
        return chain[(i + (sx > 0 ? 1 : chain.length - 1)) % chain.length];
      };
      dr.addEventListener('touchstart', e => {
        t = null;
        if (e.touches.length !== 1) return;
        const scrollable = dr.scrollHeight > dr.clientHeight + 1;
        const canScroll = scrollable && dr.scrollTop + dr.clientHeight < dr.scrollHeight - 1; // 안쪽이 더 스크롤될 수 있으면 위로 쓸기는 스크롤이 먼저(닫기 안 함)
        // up: 위로 쓸어 닫기 가능(템포 다이얼·막대는 위아래를 직접 쓴다) / side: 좌우 쓸기로 컨트롤 넘기기 가능(작곡가 회전목마와 템포 막대는 좌우를 직접 쓴다)
        t = { x: e.touches[0].clientX, y: e.touches[0].clientY, done: false, up: !canScroll && !e.target.closest('.tdial, .tbarw'), side: !e.target.closest('.styles, .tbarw') };
      }, { passive: true });
      dr.addEventListener('touchmove', e => {
        if (!t || t.done) return;
        const dy = t.y - e.touches[0].clientY, dx = Math.abs(e.touches[0].clientX - t.x);
        if (t.up && dy > 26 && dx < dy) { t.done = true; if (e.cancelable) e.preventDefault(); setDrawer(false); }
        else if (t.side && dx > 34 && dx > Math.abs(dy) * 1.2) {
          const sx = e.touches[0].clientX - t.x, to = nextPanel(dr.dataset.open, sx);
          if (to) { t.done = true; if (e.cancelable) e.preventDefault(); slideTo(dr.dataset.open, to, sx > 0 ? 'R' : 'L'); }
        }
      }, { passive: false });
      dr.addEventListener('touchend', () => { t = null; }, { passive: true });
      dr.addEventListener('touchcancel', () => { t = null; }, { passive: true });
    })();
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !drawer.hidden) setDrawer(false); });

    initPageTurn();

    let resizeTimer = 0;
    const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 120); };
    if (window.ResizeObserver) new ResizeObserver(onResize).observe($('sheet'));
    else window.addEventListener('resize', onResize);

    refreshKeyUI(); refreshStyleUI(); refreshLevelUI(); refreshHandsUI(); refreshTempoUI();
    setPlayButton(false);
    newPiece(true);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(render);
    // 앱을 켤 때마다: 난이도 설정창을 열어 두어, 악보 위의 글자가 눌러서 바꾸는 컨트롤임을 알려 준다
    // (저장소·캐시를 쓰지 않는다. 열림이 확인될 때까지 몇 번 다시 시도)
    {
      // 첫 화면의 제목·템포 글자가 자리 잡는 즉시(보통 첫 몇 프레임 안에) 연다. 글꼴이 늦게 로드돼 위치가 달라지면 다시 맞춘다
      let tries = 0, frames = 0;
      const laidOut = () => { const e = document.querySelector('#score text:not(.tsh)'), g = document.querySelector('#score g.tempo:not(.tsh)'); return !!e && !!g && e.getBoundingClientRect().bottom > 0 && g.getBoundingClientRect().bottom > 0; };
      const showIntro = () => {
        setDrawer(true, 'level');
        if ($('drawer').hidden && ++tries < 6) setTimeout(showIntro, 200);
      };
      const wait = () => { if (laidOut() || ++frames > 60) showIntro(); else requestAnimationFrame(wait); };
      wait();
      const refit = () => { if (!$('drawer').hidden && $('drawer').dataset.open === 'level') setDrawer(true, 'level'); };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => setTimeout(refit, 150));
    }
  }


  // ---------- 처음 한 번만 보이는 인트로: 검은 실크 장막 + 접힌 모서리 (끌어서 넘기면 설정창이 나온다) ----------
  function initIntro() {
    const KEY = 'sr_intro';
    const INTRO_TEST = false; // true 로 바꾸면 켤 때마다 인트로를 보여 준다 (테스트용)
    if (!INTRO_TEST) { try { if (localStorage.getItem(KEY)) return; } catch (_) { if (window.__introDone) return; } }
    const stage = document.querySelector('.stage'); if (!stage) return;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const mk = (cls, parent, tag) => { const d = document.createElement(tag || 'div'); if (cls) d.className = cls; parent.appendChild(d); return d; };
    const root = mk('', stage); root.id = 'intro';
    const silk = mk('in-silk', root);
    const txt = mk('in-txt', silk); txt.innerHTML = '<div class="in-name">Sight Leader</div><img class="in-pic" src="intro/heifetz-draw.webp" alt="" draggable="false"><div class="in-quote"><p class="q0">If I don\u2019t practice..</p><p class="s1">One day<br><em>I know it</em></p><p class="s2">Two days<br><em>the critics know it</em></p><p class="s3">Three days<br><em>the public knows it</em></p><p class="by">Jascha Heifetz</p></div>';
    // 배경: 올려 준 자필 악보 사진을 70% 농도로 깐다
    { const w = mk('in-ms', silk); silk.insertBefore(w, txt); w.innerHTML = '<img src="intro/ms-photo.jpg" alt="" draggable="false">'; }
    const hint = mk('', root); hint.id = 'introHint'; hint.appendChild(document.createElement('i'));
    const corner = mk('', root); corner.id = 'introCorner';
    let t = null, idle = true, raf = 0, ph = 0, s = 40;
    const sizes = () => { const W = stage.clientWidth; return [clamp(W * 0.085, 30, 44), clamp(W * 0.23, 72, 118)]; };
    // 모서리 접힘 크기를 대각선(왼쪽 아래 ↔ 오른쪽 위)을 따라 숨 쉬듯 키웠다 줄였다 한다
    let tp0 = 0;
    function idleStep(now) {
      if (!idle) return;
      const [a, b] = sizes(); if (!tp0) tp0 = now;
      const k = ((now - tp0) % 2400) / 2400, e = 0.5 - 0.5 * Math.cos(Math.PI * 2 * Math.min(1, k * 1.0)), w = Math.pow(e, 0.8);
      s = a + (b - a) * w;
      silk.style.clipPath = 'polygon(0 0, calc(100% - ' + s.toFixed(1) + 'px) 0, 100% ' + s.toFixed(1) + 'px, 100% 100%, 0 100%)';
      hint.style.width = hint.style.height = b.toFixed(0) + 'px';
      hint.style.transform = 'scale(' + (s / b).toFixed(4) + ')';
      raf = requestAnimationFrame(idleStep);
    }
    function startIdle() { idle = true; tp0 = 0; hint.style.display = ''; silk.style.visibility = ''; cancelAnimationFrame(raf); raf = requestAnimationFrame(idleStep); }
    // ----- 끌 때: 대각선으로 접히는 종이 (악보 페이지 넘김과 같은 방식) -----
    function paint() {
      const W = t.W, H = t.H, P = t.P, dx = P.x - W, dy = P.y, L = Math.hypot(dx, dy);
      if (L < 1) { t.front.style.clipPath = 'none'; t.flap.style.display = 'none'; return; }
      t.flap.style.display = '';
      const nx = dx / L, ny = dy / L, Mx = (W + P.x) / 2, My = P.y / 2, tx = -ny, ty = nx, B = 4000;
      const poly = k => 'polygon(' + [[-1, 0], [1, 0], [1, k], [-1, k]].map(([u, v]) => (Mx + u * B * tx + v * B * nx).toFixed(1) + 'px ' + (My + u * B * ty + v * B * ny).toFixed(1) + 'px').join(',') + ')';
      t.front.style.clipPath = poly(1);
      const k = 2 * (Mx * nx + My * ny);
      t.flap.style.transform = 'matrix(' + [1 - 2 * nx * nx, -2 * nx * ny, -2 * nx * ny, 1 - 2 * ny * ny, k * nx, k * ny].map(v => v.toFixed(5)).join(',') + ')';
      t.flapIn.style.clipPath = poly(-1);
      const gx = -nx, gy = -ny, ang = Math.atan2(gx, -gy), len = Math.abs(W * Math.sin(ang)) + Math.abs(H * Math.cos(ang));
      const sx = W / 2 - gx * len / 2, sy = H / 2 - gy * len / 2, s0 = (Mx - sx) * gx + (My - sy) * gy, deg = (ang * 180 / Math.PI).toFixed(2);
      t.shade.style.background = 'linear-gradient(' + deg + 'deg, rgba(0,0,0,.62) ' + s0.toFixed(1) + 'px, rgba(70,44,16,.12) ' + (s0 + 60).toFixed(1) + 'px, rgba(70,44,16,0) ' + (s0 + 130).toFixed(1) + 'px, rgba(70,44,16,0) ' + (s0 + 200).toFixed(1) + 'px)';
    }
    function begin() {
      idle = false; cancelAnimationFrame(raf);
      const W = stage.clientWidth, H = stage.clientHeight;
      const wrap = mk('in-wrap', stage);
      t.front = silk.cloneNode(true); t.front.classList.add('still'); wrap.appendChild(t.front);
      t.flap = mk('in-flap', wrap); t.flapIn = mk('in-back', t.flap); t.shade = mk('in-shade', t.flapIn);
      t.page = wrap; t.W = W; t.H = H; t.s0 = s;
      silk.style.visibility = 'hidden'; hint.style.display = 'none';
    }
    function finish(done) {
      if (!t) return;
      const page = t.page, W = t.W, t0 = performance.now(), dur = done ? 260 : 200, cur = t, fromP = { x: t.P.x, y: t.P.y };
      const toP = done ? { x: -2 * W, y: fromP.y * 0.5 } : { x: W, y: 0 };
      t.anim = true; if (done) { try { pageSound(); } catch (_) { /* 소리 실패는 무시 */ } }
      (function step(now) {
        const k = clamp((now - t0) / dur, 0, 1), e = 1 - Math.pow(1 - k, 3);
        cur.P = { x: fromP.x + (toP.x - fromP.x) * e, y: fromP.y + (toP.y - fromP.y) * e }; paint();
        if (k < 1) return requestAnimationFrame(step);
        page.remove();
        if (done) { if (!INTRO_TEST) { try { localStorage.setItem(KEY, '1'); } catch (_) { window.__introDone = true; } } root.remove(); t = null; return; }
        t = null; startIdle();
      })(t0);
    }
    corner.addEventListener('pointerdown', e => {
      if (t) return; if (e.pointerType === 'mouse' && e.button !== 0) return;
      t = { id: e.pointerId, x0: e.clientX, y0: e.clientY, page: null, anim: false };
      try { corner.setPointerCapture(e.pointerId); } catch (_) { /* 무시 */ }
      e.preventDefault();
    });
    corner.addEventListener('pointermove', e => {
      if (!t || t.anim || e.pointerId !== t.id) return;
      const ddx = Math.min(0, e.clientX - t.x0), ddy = Math.max(0, e.clientY - t.y0);
      if (!t.page) { if (Math.hypot(ddx, ddy) < 8) return; begin(); }
      t.P = { x: t.W - t.s0 + ddx, y: t.s0 + ddy }; paint();
    });
    const up = e => {
      if (!t || t.anim || e.pointerId !== t.id) return;
      if (!t.page) { t = null; return; }
      const fx = e.clientX - stage.getBoundingClientRect().left;
      finish(e.type === 'pointerup' && fx < t.W * 0.5);
    };
    corner.addEventListener('pointerup', up); corner.addEventListener('pointercancel', up);
    // 그림·종이·서명 글꼴이 모두 준비된 뒤에 한꺼번에 보여 준다 (준비되는 동안엔 종이색 바탕만)
    root.classList.add('ld');
    const ready = [];
    ['intro/ms-paper.webp', 'intro/heifetz-draw.webp'].forEach(u => { const im = new Image(); im.src = u; ready.push(im.decode ? im.decode().catch(() => 0) : 0); });
    try { if (document.fonts && document.fonts.load) ready.push(document.fonts.load('40px "Mrs Saint Delafield"', 'Jascha Heifetz').catch(() => 0)); } catch (_) { /* 무시 */ }
    let shown = false;
    const show = () => { if (shown) return; shown = true; root.classList.remove('ld'); startIdle(); };
    Promise.all(ready).then(show); setTimeout(show, 2500); // 너무 오래 걸리면 있는 대로 보여 준다
  }

  window.SRApp = { state, render, toggleHand, newPiece, liveScore, liveScoreOn: () => !!(live && live.on), _leather: leatherSound, _liveFeed: liveFeed, _live: () => live, _clock: () => ({ t: audio.ctx ? audio.ctx.currentTime : 0, t0: play.t0, bs: play.beatSec, on: play.on }) };
  initIntro();
  init();
  // 첫 화면이 그려진 뒤에 피아노 음원을 받는다 (시작 속도를 위해)
  setTimeout(loadSamples, 1200);
  setTimeout(() => { try { if (!audio.ctx) ensureAudio(); } catch (e) { /* 무시 */ } }, 2800); // 오디오 준비는 첫 터치 전에 미리 (첫 터치에서 멈칫하지 않게)
  // 앱을 보고 있는 동안 화면이 어두워지거나 꺼지지 않게 한다 (화면 켜짐 유지 API). 지원하지 않거나 막힌 곳에서는 조용히 넘어간다
  (function () {
    let lock = null, want = false;
    const ask = () => {
      try {
        if (!navigator.wakeLock || lock || document.visibilityState !== 'visible') return;
        navigator.wakeLock.request('screen').then(l => { lock = l; l.addEventListener('release', () => { lock = null; }); }).catch(() => { /* 막혀 있으면 무시 */ });
      } catch (e) { /* 무시 */ }
    };
    ask();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ask(); });
    // 처음엔 거부되는 기기가 있어서 첫 터치 때도 다시 시도한다
    const again = () => { if (lock) { document.removeEventListener('pointerup', again, true); document.removeEventListener('touchend', again, true); return; } ask(); };
    document.addEventListener('pointerup', again, { capture: true, passive: true });
    document.addEventListener('touchend', again, { capture: true, passive: true });
  })();
  // 이미지·소리·글꼴을 폰에 저장해 두는 서비스워커 (github.io 에서만 동작)
  try {
    if ('serviceWorker' in navigator && /\.github\.io$/.test(location.hostname)) {
      window.addEventListener('load', () => setTimeout(() => navigator.serviceWorker.register('sw.js').catch(() => {}), 2500));
    }
  } catch (e) { /* 저장 기능 없이도 앱은 동작 */ }

})();
