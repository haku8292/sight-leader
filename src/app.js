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
            sysChords.push({ x: xOfBeat(barX0, W, 0, N) - 6, y: cy, len: (piece.bars[bi].chord || '').length });
            out += `<text class="chord" x="${f1(xOfBeat(barX0, W, 0, N) - 6)}" y="${f1(cy)}">${piece.bars[bi].chord || ''}</text>`;
            if (bi === 0) { // 첫 마디 위: 4분음표 = 템포
              const tx0 = x0 + 8, ty = spec.yTop + tempoRel; // 높은음자리표 위: 빠르기말 + 4분음표 = 템포
              out += `<g class="tempo" data-p="tempo" fill="currentColor" style="color:var(--ink)"><text id="tempoName" x="${f1(tx0)}" y="${f1(ty)}" font-size="20" font-weight="400" font-family="'Satisfy', 'Snell Roundhand', 'Segoe Script', 'Brush Script MT', cursive">${TEMPI[nearestTempo(state.bpm)][0]}</text><g id="tempoRest" transform="translate(${f1(tx0 + 70)} 0)"><ellipse cx="4.5" cy="${f1(ty - 2.5)}" rx="4.6" ry="3.4" transform="rotate(-20 4.5 ${f1(ty - 2.5)})"/><line x1="8.6" y1="${f1(ty - 3.6)}" x2="8.6" y2="${f1(ty - 17)}" stroke="currentColor" stroke-width="1.5"/><text id="tempoVal" x="16" y="${f1(ty)}" font-size="15" font-weight="700" font-family="IBM Plex Sans KR, sans-serif">= ${state.bpm}</text></g></g>`;
              out += cnMarkup(tx0 - 14, ty + 10);
              out += tmrMarkup(x0 + headerW + n * W - 48, ty - 2);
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
    { const tg = $('tmr'); if (tg) svg.appendChild(tg); } // 설정 중 커진 시계가 악보 위에 오도록 항상 맨 위에 둔다(모드가 바뀔 때 옮기면 전환 애니메이션이 끊김)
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
  // ---------- 연습 타이머 ----------
  // 악보 첫 줄 오른쪽(템포의 반대편)의 원형 시계. 꺼짐이 기본이고 설정창에는 들어 있지 않다(필요한 사람만 켠다).
  // 누르면 시계가 커지며 12조각 설정창이 열리고, 한 조각을 누르면 거기까지가 켜지며(조각당 5분) 그 시간이 설정된다.
  // 시계 안은 60등분: 12시에서 시계 방향으로 남은 시간만큼 검게 채워지고, 시간이 가면서 끝이 시계 반대 방향으로 12시까지 돌아온다. 확인 버튼을 누른 순간부터 실제 시간으로 줄어든다
  const tmr = { mode: 'off', total: 0, left: 0, last: 0, setMin: 10, lastSet: 0, prev: null }, TMR_R = 21; // mode: off(꺼짐) · set(시간 맞추기) · run(진행) · pause(일시정지)
  const tmrWedge = (cx, cy, r, frac) => {
    if (frac <= 0) return '';
    if (frac >= 0.9999) return `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r}Z`;
    const t = frac * Math.PI * 2;
    return `M${cx} ${cy}L${cx} ${cy - r}A${r} ${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${(cx + r * Math.sin(t)).toFixed(2)} ${(cy - r * Math.cos(t)).toFixed(2)}Z`;
  };
  // 자명종 그림: 원본 이미지에서 시계판 안의 눈금·시침·분침을 지우고 앱의 글씨색(검정)으로 바꾼 것. 시계판(disc)과 나머지 부품(귀·해머·다리)을 따로 둬서, 꺼짐 상태에서는 시계판만 보인다
  const TMR_IMG = { flat: 'data:image/png;base64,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', disc: 'data:image/png;base64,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', parts: 'data:image/png;base64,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', earL: 'data:image/png;base64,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', earR: 'data:image/png;base64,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', hammer: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAOYAAADuCAYAAAAtOXvWAAADVklEQVR42u3cy2/MWxwA8ENrpkSnelU9EmFxy0K8FmJRjWmox8Ldi1SIqkew8A+IpeTGhiBFkHqsREJCSkSTpgkhEkQiYnEl4jHUo+2tTqeMBcMljcfVzEwzn89qTvLL/E6+J9853/M75zchAAAAAACQPcOEIPe2bmoYtWf/oZ5MO15THW1tq0pl5+5H33/5vGb4120kZoH7e9e20rLyaX2ZdlHxxVQ27/+uf8mI9Y1bkkZCYha8g017o9evnRvZcv7GiokV5Qv/efxsba77VBKNHK+aXrT10pVEpxGSmAVtwtjSd/nUn3F/lJ2ML1624b/lNRKzoMyqmrw28fL1oXzr19OOrqKPa9125W0OFAtBbtTVVsYGKhd3bl6esz7t2Hfhq/aq+pWhta3dYOXAcCHIjXxew1WUx56FEIKHQWZMPnny6HHO+/DiVed4I2HGBCRmflheOS4iCkjMIezA2VuCYI1JNlxIPO/7laQcrOTc+NdswQ/2MfmBKRPH1if7+o6GPNzHbFy6KNbUctkJIKVsKLi9zIdPOprDT25fZMvUSeOPxGuqo/d7em2XKGULT6q/KhlCIkQjkTWx0SOXdP37dsA3O7p7ekNFeawuDNJWSEk0cvx718xbEN82a+4c+5hK2cLVuG7pmKbDLa+/d028pjqafJPo/u1f4eKi96lUf/PVOw8aQvj4ZHigte63r6EhMQtSvKY6uqp+ZTjRfCoMdDa1rrYy1t1R1jEY90qn08cyiVlXWxkLQ+hEklKWrGpta09m40zqpxnz84/BpSvtkjB4+MP/Tai76V5RkJjkmf4Zw0oyM55oKGUJefIvB6fPhNvph8cyZWhpRef2X/2erhex3W037zXMn/nn6hC80gUA4YdPgEUBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAhqgP0tbUlGpjCCgAAAAASUVORK5CYII=', w: 230, h: 238, cx: 115.3, cy: 126.1, r: 81.1 };
  const TMR_KEY = { sh: { u: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFMAAACCCAMAAAANDgS4AAAAYFBMVEUAAABANCoRDQkYEw8+Mig2LCMRDQkUFAEiGxUsIxwRDQkRDQkRDQkRDQkQDAhnV0dYSjwQEApyYVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD8X9PuAAAAIHRSTlMA//3///+5DP//j1pu0iv//zH/AAAAAAAAAAAAAAAAAENNbS8AAAF3SURBVHja7ZfLkoQgDEXlLU/t/v+PHYLa46gLmYaFVfcspLTKY4JC4jAAAAAAAAAAAMiYh8TpOzhDB6dur0yxQ+q8vTPyDmHy9rPZ3PnKylZOk5JJPjhS/jrNfc4JOx1j0RFquZafoCtwPuwXoOd77Hub12p0KPjD7UJO0/r6/8+asxDlIKb34tT8a+w8j4KY53nawrSqAjuKv8qRMVmUQkqZnamEzirJ3oKgjC1dWZ2MnI6Uisn7vhzLxcneSXNsa5Qfl9x88uCk1SSqjRd8nPPw4o2dTLaPk7GyClo7yztSbZ1GP8opz5/ePfrEuXqPTmtVfiRtDzTYS8ZLrNoyOzqXvW83VCBW7/5bct/vnny0o12clOqxmnyJyNORaxwlHx0dotZUCaK7JPgLgj5bqW4apxMV6ER1Ng+VXYIPhxKpmvQzSwkNei13bZslrzlv3i8Z195ZCnuH1rtDn+z4M/r51MFp9EP+43r8bwIAAAAAAAAAAMMPdiMY9TlPBGgAAAAASUVORK5CYII=', w: 83, h: 130 }, wg: { u: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADwAAACCCAMAAAAt4ltFAAAAYFBMVEUAAAARDQlANCoqIhwZFA91Y1AjHBcRDQkRDQg9MSgRDQkRDQkRDQkRDQkSEglqWUk0KyJVRzkQEAleTkAzAABeUEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC7h4a+AAAAIHRSTlMA/P///v//0i7/TrGObxL///8x/wX/AAAAAAAAAAAAAFvENV0AAAU0SURBVHjaxVnZttsgDIwNYbfBue3//2oBsRswaR/KaR+u47FGEiAxvF79cZ7srMdraZxCKSUlpbIa9qF4xB5yGw75AD+26TjWsLiPHttmQBkTgkgJxvYJv9DcNmAJQjXW45F+8xn6SNgeZ4sG26qHFUA5QUOuaDKuNcYD24x6dolxfOVkIqZP7/43yvoOJ7u0Dqvw9smOSBd9lFh6tD8zFQJCOm4n0sOQxHD6r9ff9h8OWNmf8wpS5tHV51lBmn5m0w+DAdakKXx0MgNVfkvcHk9I58CA1/JsWeM5FogHG0fLZ046GgmRSQ8zHTrfZSTEtQwZy4E45nuFyqZFFWvyaDjwxpWZIz1Rj1tcsqOKNUFWWEcPSZEsmhx5BsO7eWmtxyvFG6dwiy/ARXw+34NFAx7M9yVwnDb4tsgXaAfWi5ZVCtgnZjmC1Xq0far8jLsQbEH0iffp85xmsuOB3jtZ413MsDhlrrde5C2qheH/er/fF1laVhksAuvdgh3xBd45UyzE+seB35w0O1tv+D0nUXR/aQ/Whjx2DrCTxOC4eGEA26B1Sklv24/uCZ8oGBdH841b5JLhJ4TjwQN45zvaJunyWYWdACxAlv344fu+j6vk6yOLMumTsmWXLweG2i87fkN9r+pF4bJlbf/xUN1H2HIexiliY+3A9r/BnVZRhA4NVQU2ZdmC/Yi27ecF80McisZmrF4AmbXmEb2nPozakTsx0q7bFOsQLxgXvzdxrkNDVa14JcM+Xns0ri/SID202WJjnhLrgLZMdkOwHQiZ/bffLILhLfUskXQN9mj30A742SB0Y/2K2MplYP4uhyF31gms92ZwfhVYbbLL7AZuDLfGdWZdbFQjw8G4voPVDdwxDMavy4dMdxIVwQOstw4/ZbBowD9DbPwAH4H1Ncd6fC/YL31d+zM2gl2wi62ZR6f+BryvjX8C7/8PbP4bmP8LGEw3Xct4QjYzwHRmWA9pwsq3w5iKdzO3O1BUD2Pyumpanico4CPvZifpJaSH5j2nl7AI8SJieSshtyk4Qpu4ieW2Y0NpOTd2XbkAnQO7MsUTOGd620wXi2vBwuLNfSNyQgAvVmy0OqqSldMW7PdO3oPSfn3OJdb1M5qXpKNMYjsD30AxITMa12DXk/zwG1aVDRETKjBvwQha3gqr2ECsqHIFrafO/m4jySEIJeUEhQ7wSoa38UFDRZmMlqKOyaynckVU2uSvsu2PpRvhecOtQh7O0umrJK0ezr+lW/5kVBienqyAOG1OHN3aPTKdfE4nybhkzseTUfEOy+CVQxmtTiFB70GLx1ha5yMeYpcOdCD2ydfN6aUjsHc6d59wqF09fPu3s42TFkopWwNnr1VxAHjWDMLOwhqnvwLH86o/Tn5JO0WHbV+CcSH3Ba2oUF2eNAOSTZ8yKYD0XNdYVLWwlmjLJPiGkBXCpViSSSoxLWtca0pH9erR13Dnqikbf2/qcqXMhjW9IA7Rm+wZprd5Nn30BFJQpviT0iFoVyBVvnCYbSrRwMn/HlhvWgNanTNsJ6V+itpCbVwlkxMs7oX1AM1D41HF6akVtewd0XJQ20eyP2hG9rzf00my0tGvo95r+7MJjYU8BDuhH4lXN3h8z8FoKYWEVkopWnZSeNg4pJAg0rmuyvdJYpqM3kUZSZ8c1eBPQue+1TWuhCQ6k9vF0DdgkjtfUvdnz6Xfd7m9RvZB/v7I8j7ReUpIap+/vE8t2276jPXzid5Tdb95G7ouVIWnSry+Gu4mmTqcOr5EpvjNitcfxnxB/5IllI8AAAAASUVORK5CYII=', w: 60, h: 130 } };
  function keyMarkup(cx, cy) {
    const k = 22 / TMR_KEY.sh.h, sw = TMR_KEY.sh.w * k, ww = TMR_KEY.wg.w * k, hh = 22, x0 = cx + TMR_R * 0.85, y0 = cy - hh / 2;
    const im = (c, u, x, w) => `<image class="${c}" href="${u}" x="${x.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${hh}"/>`;
    const ex = x0 + sw - 0.3 + ww * 0.06, ew = ww * 0.88, ey = cy - 1.7; // 날개의 두께(옆면): 날개가 얇게 눕는 순간에도 얇은 선이 되지 않게 받쳐 준다
    return im('', TMR_KEY.sh.u, x0, sw) + `<rect class="ke" x="${ex.toFixed(1)}" y="${ey.toFixed(1)}" width="${ew.toFixed(1)}" height="3.4" rx="1.7"/>` + im('kw', TMR_KEY.wg.u, x0 + sw - 0.3, ww);
  }
  // 비활성(꺼짐) 아이콘: 모래시계가 들어 있는 시계 모양. 누르면 180도 돌며 2배로 커지고 사라지면서, 그 원 자리에 시계판과 설정 컨트롤이 나타난다
  const TMR_ICON = { u: 'data:image/png;base64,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', w: 180, h: 188, cx: 90.00, cy: 97.71, outer: 87.19 };
  // 남은 시간 숫자: 시계 사진의 문자판에서 오려낸 숫자(3은 사진에 없어서 준비되기 전까지 임시 글자)
  const TMR_GLY = { '0': { u: 'data:image/png;base64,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', w: 80.00, h: 84.00, ox: 7.75, oy: 7.50, gw: 64.00, gh: 68.50 }, '1': { u: 'data:image/png;base64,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', w: 67.00, h: 83.00, ox: 8.75, oy: 7.25, gw: 50.00, gh: 67.75 }, '2': { u: 'data:image/png;base64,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', w: 90.00, h: 84.00, ox: 8.25, oy: 7.25, gw: 73.50, gh: 68.75 }, '3': { u: 'data:image/png;base64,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', w: 74.00, h: 85.00, ox: 8.25, oy: 7.25, gw: 58.00, gh: 69.50 }, '4': { u: 'data:image/png;base64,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', w: 105.00, h: 85.00, ox: 8.50, oy: 8.25, gw: 87.50, gh: 69.00 }, '5': { u: 'data:image/png;base64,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', w: 93.00, h: 84.00, ox: 7.75, oy: 8.50, gw: 77.50, gh: 68.00 }, '6': { u: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAJ4AAACqCAMAAABrsAbyAAAAYFBMVEUuJx9lXlT+/vz//v7x7dypopTOx7eMhXlLRDvDvKxCOzKCe2///wCWlpH/AAAAAP8A///i4sgAAERmAGZ/fwBmZmbf32r//7oAAAAkHRb17tz99+X///8bFA338N7////VgSzkAAAAIHRSTlP+/qJd4v7///7///8BHAEBARweGRYZGBoA//7+A//8LkVChgoAAAyXSURBVHja7V1Zl9uoEi5JyG7bnWTmrpKQ0P//lxe0QIGgKORW3zyEM2cektPtz7Xvge63fvAH3h94X/BG/db/L+/zd4JnkEXw/h7wFhxzUy+vaZp5nsck6u+Gt/C0EYPc3rA8Iepm1n/xf4ZnwM21gaXUsP+3A61nGh98B+UMODUcnkE5NCQ+uF7kasvPyMvgg8vBKQJcFh9cie1fTT3Q4Aw+MY6/vhXe50Y4oXyZWzUikEJFkQ+uM3LDoquITHK4PR43saF0f15/n+ytdrapD2SS6lF9QN8DfFTVq22F/WvN3e+Bt2MTIeG0ArQVTFNv3mQeVO2g9r9LGz/4ck09YlMGXL9is2963uT3wdsE7ojNiNwRnH7Qfhu8BdyiDIEZ0Vpwu39MR3AY3tWyN1rCDUfCQRzcVG2ypy7W3N3lH5hqCNfHsBnRq3bRG+Sldk//6kZFmCpShDPgoBIWHSF678Mbux91wFVFMHUD1w4SWeXrZG9cwqVA4B4vzVQeOJp478LTKuuh03RcBC6FzYB7KERsKa8MqHx0tMAZcH318GgtSda+C2/sGiRE8kZiM+BaFQhC3V0Hb+xm+3EqC276wDJnIimda1yYSGp0yDzcYeqBQPfU4JSv3qK5LM9dEjAbFcmhosHBXcgg+KubXBp5Gt7qZC2vlEZHgtNWWPqUM+C6a6oE5rfqvNp9orxPJLhbAE7o/JYB7hQ8mx1aZsm2L7ElovlPvnxxEt7CVT86kbc0YwN1NZRrOi64cngmAAgSMCmeaQcWghtqUzb47K6p741LXu0nYLcEOm1oKqyuumZhaird+POq8qP2EmECJltIKK22dL7QreDG7qrqqOfDdj/W50O6NR1a7NzYXVa8xT5syyO0H0tFww8/khEnwBXB06GdkGEeEZe6vr8PB3Dd2F1Y+v40wRP6wEQCtuiEzsIU5utJcCXwcGgnxYuITlyGvQndfBIcH96IXaxsn5QTe3oysAjdz+5SeAE6oAIAuOFMov73CY0ogzeOi5N16KjYqW+lY6xoTvOVDc+QTqJ6FxCc1dm/0x9lCu+f3bXwVkc28EI7xNolVH+HdCx4iyND0lQRtNN6cZeopv0uujw835EpMvA0rsxlH3XXXd6R9NHJ4UWi66dW8hoWXwMvQCeqDLqPwWpQ/WO8Gp4XBEjVAo3OMyr1D9vDvQje6LnZWzXR6LBRMVal+YfrMy8obat5/Bp4Gp3adSJPOsTaRfgGYZq3M7v9XAgPCZ5SLzLNPniztTy6GHMDcp7/1r/wh24zN+bNHTOEAZ5ayFeOdFhrh7BRtXSX9bN/KurmzTxXqwVys1l0nuDFOrfrU8vbOs3d52l4PjrI0q4Hkes9hgXeN2osXvVJPM+yluyUyrxPhnxekQsCIlrLxSdycXQc3k9kUlhqcYJ4Ngspr44uUQpfLVLEk9KfDdkU2Wuj0okIJAQPRe59f454uoFwr5be7W2wkyHawAxK+plSV9Z20RZdFKKLqO1aazavh2e1v4+nbje/UL1PLRJY0pE0rFUFJiVq8zYnCK7DjJ5X4FBE7AUka6nKHeHOYtnc0qf3ykOKMSwC8UBg/7GPiYNPNz+P6DL0Br9zlcAHJGsrFrqjYnBkwrRMVQ4fUKxlqcViVWSAjqdPuC8ZxwcUaxm+zM/O9nSpZ34vXWWzxl/F9BcI1r546ALFWDowXHzgCm1mpGDMwMOsfQCXBmfRrVq1R7ymOTnm4O2sVVprmZ+AFaMQ3YJPpZunkAqQM/l2wmNEUs1pTaCm5FxBpdLqEcITpaz1eCtvIcl18+DVPh6Ptq2eCYC47hGqBwTE21oWfNZi3kYKf2ZuYHu6Uz7R2bE6sBdC4qky1iK9VQd02rKhuQFTLI8no2heKWAvBJKninwtFm01vJIf6zrmUaY48Q3JB3HiMb2Z+dUvaUP+dEkDdQcncmIpIB+8STyL4ejIduAcf7cLcCh9ECtZlBDvY+XLsaSbSo7i+rGzN1BeiDiMEuLtJIroEqpW4dJLO1EBbUA+eI94u94eJM8rgcvBKbB80AbAJ5+F96sbd+IJKHFJiXK9VcalF6n754os7IOVVI98gEOVodTmOcUI5QFVccVSj6oHRdfOrfSpKHN33rLDPCz+gUICcqQmDzORiA0jE/Cc8iLbAkfFaPnEszQKfsi11XZRQlYr8fttzI1L+nA0egURkXVowQ/BwwreRgo9py4ydmH/rlg5INTbM4oRKi4SvHrvWtkPSEUbTteRckAYh57jrRd+4QjOEsJEQ5m+krUtImTuZzduHYIS3vY7D720BDl45EGR9KRymD3wQ18KQs1QBYnMrgB+fXKKhm953bB2AOkuuB8+YZNVRG9R8oBzGwQvbVcfoe5CqBmPvtjfBooRn4X3fGbP5S68oRkuloKYpfZCt7+sYSHEZ2eHi/qs19giUXbujTUNc8smNn7oYaWHjIc2pXJCC6HPKNCMKtaBdpEHJt7oiEfxx1rmIzxVmKEhOiF4TvsC4u2SR36CFT5t+f7C8Da1KlFciFk9G1Yqj3i47DXlc2arG+AnuAWK64J1L1xpZUJtOS2cXV6sboBfl+KW9LzkHvEL8/ZEbWR6DjIKr9yuWN7iL+W8sJ8QWptHpzG7P4zAU2XwvERsp4n1GB5vseTRacwXwsNZrDLliWmZFR2ivGVW+gnmFsLzSwC6PKE7QK5WHOhtzSzdJFWjGF7YysDbmcrf7RqzeUbWsJTCIxukylcMVHLNwUua5TLNJVvzYZ0JuYycy2yDiOqk3SPhhT0ATizlhQRugSj0Grdio5xfp2akGUGhZTjAK/S5ye53pL/IiOODgEWO25BGEFApbt0fV5TX+Y8FQbQ7y4a315PCYH4sT9Rsoj0s4zN7tzs2LIqYS8JzPidMhVy0zKz/oGpwY/ZL93sXseEjpBpkLG5rhZFEsszwuSRtmI/rJulGGM2bNpWGO8vCq4x6GcXYjfbWCjnMTivenjarYxED57lTSRY0zLlRNzQSkxM9eajOH6oELNXdhVhlVhyDKTs6kbFmRYyRGouQ/MLyzlslc/Or3pTdfWJxpD6WH53qsureD8lYrg3R0V3ESIXlZAFtSnQhaHQZqT4EU/HyY1uSgIt/UvA8dLk5tuloVrziLb866lm9kZqf9NCxwm8VbRw4v8go8Fl45LESFIZy0Nn6ShOFZ6ssebdmZY80LJ5JyaKLWT2vryEKOmqcexaYeAyO3J3V+xnrCnFDWjw/QJDPmVKWNUBWL9YwtUUq1pSDK/8kyYeivPxoLNjmnG/ocTe8oBfuHdwYM7xlmdK9ZZXu5+7jSZywwBVT1BjHh4ZO+F83yJD9WYICWbFNg5RtcXrLsaROWIhmfcngXqr776JSy9tHQXspEGWPeo58+Ulq1wGLKAdukDJ4YctJih4UcVVCARl8qDha4/WLbVlkRmPZua86vVRqSglSge0thw9N/9R/d/7izVy7Cw5ZM68NsuINKTn25hYhcaZrdg1tQmSSNjHwF9twJe44wQfEuDeNz5s8k2anxbwt5VXsOVI0yBTJ4IGI0Gh83p6rcuPxyt+7J13Qsmg8ENOjQC0JP2h8YRVIDYeaH70ApX89qp+rJjs7GuC7kakV5JYgkhNxVj6EpK/uQDRrZkaR3gp4ZB3illn3rPApnJk1t7zae8n7/vBKXSeU1FWAffZQIt2feVPfAT5FL/fpixxCHs9QbTeLiO+Fz3iZrZyROzMf4DMEfBJb9Oas1A3ttZgbhe2dPgsEwUC6XvfkbxyE+DTlaYAaYXVv28dNz9e2emMEJnKZEtaDFMr9/vS+S3xX6JcZyZLZE3oYot5p0fsY63ZLLpHyrtuQ2zjpLb9m8I5tDfQBLHYfMwC3Llt9ntjya0RwmOmWvjPBBve8B0eLxHzuyNh6i0Adr/31cJ5w7SCDKyinr3hth/X8u6bD4xzAVcPl4WhRd/5i8LgGbuH5moy5payPv3Rq7gKN7+2GrwCHI0Bua3C9MXoL7hsu98/ev+K13nJWh/OwWktgYjzQJnHxK4ftV951G2DdOjucxTQnCttla295lfde9/VpI30TKnbsk3lijHcTwx4VPVz/9X3ttrfsv9iF6pp93Qbeuzqt3OMsvJqvyL5/VnTNZr12rk5s4eL9cE24/5ZcVILCm3ZaCMvXmHdsa0JXcucBio/uRY7HMnhq6DZ33aVXvKL34yhYG9nUOWynD9zVYpC8t1x1OInt/HnA0dQCRJSEwr3a3cQ4eVgE3vnnHsY58sYz/xLEl5+m5Hxk2XGTrz+LGn1vXXb684+n/IH3m7z/AVf0y1BCPwj0AAAAAElFTkSuQmCC', w: 79.00, h: 85.00, ox: 7.75, oy: 7.50, gw: 63.75, gh: 70.00 }, '7': { u: 'data:image/png;base64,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', w: 73.00, h: 84.00, ox: 7.75, oy: 7.75, gw: 56.75, gh: 68.50 }, '8': { u: 'data:image/png;base64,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', w: 96.00, h: 85.00, ox: 7.50, oy: 8.00, gw: 80.00, gh: 69.50 }, '9': { u: 'data:image/png;base64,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', w: 80.00, h: 86.00, ox: 7.50, oy: 7.50, gw: 65.00, gh: 70.50 } };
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
  function icoMarkup(cx, cy) {
    const k = (TMR_R * 1.2) / TMR_ICON.outer, w = TMR_ICON.w * k, h = TMR_ICON.h * k;
    return `<image class="tm-ico" href="${TMR_ICON.u}" x="${(cx - TMR_ICON.cx * k).toFixed(2)}" y="${(cy - TMR_ICON.cy * k).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" style="transform-origin:${cx.toFixed(1)}px ${cy.toFixed(1)}px"/>`;
  }
  function tmrMarkup(cx, cy) {
    const k = TMR_R / TMR_IMG.r, w = TMR_IMG.w * k, h = TMR_IMG.h * k, x = cx - TMR_IMG.cx * k, y = cy - TMR_IMG.cy * k;
    const im = (c, u) => `<image class="${c}" href="${u}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"/>`;
    const ex = 21.2, ey = -24.9, f = v => v.toFixed(1); // 종(귀)의 중심: 시계판 중심에서의 거리
    return `<g id="tmr" class="tmr off" data-cx="${f(cx)}" data-cy="${f(cy)}" role="button" aria-label="연습 타이머(자명종)">` +
      `<rect class="tm-scrim" x="${f(cx - 4000)}" y="${f(cy - 4000)}" width="8000" height="8000"/>` +
      `<rect class="tm-hit" x="${f(x)}" y="${f(y)}" width="${f(w + 16)}" height="${f(h)}" fill="transparent"/>` +
      // 시계판 말고 나머지(귀·해머·다리·태엽 손잡이)는 꺼짐 상태에서 숨는다. 태엽은 타이머가 도는 동안 날개가 뒤집히듯 돌아 풀리는 모습
      `<defs><filter id="tmInkF" x="-20%" y="-20%" width="140%" height="140%"><feFlood flood-color="#241d16"/><feComposite in2="SourceAlpha" operator="in"/></filter></defs><g class="tm-parts"><g class="tm-body">` + keyMarkup(cx, cy) + im('', TMR_IMG.parts) + im('tm-ear-img el', TMR_IMG.earL).replace('<image ', `<image style="transform-origin:${f(x + 46 * k)}px ${f(y + 46 * k)}px" `) + im('tm-ear-img er', TMR_IMG.earR).replace('<image ', `<image style="transform-origin:${f(x + 181.7 * k)}px ${f(y + 45.5 * k)}px" `) + `</g>` + im('tm-hammer', TMR_IMG.hammer).replace('<image ', `<image style="transform-origin:${f(cx)}px ${f(cy)}px" `) + `</g>` +
      im('tm-dimg', TMR_IMG.disc) + im('tm-dflat', TMR_IMG.flat) +
      `<circle class="tm-face" cx="${f(cx)}" cy="${f(cy)}" r="${TMR_R}" fill="none" pointer-events="none"/>` +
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
  const SET_SCALE = 2.5; // 시간 설정 중 시계 크기
  function tmrUpdate() {
    const g = $('tmr'); if (!g) return;
    const cx = +g.dataset.cx, cy = +g.dataset.cy, m = tmr.mode, mins = tmr.left / 60;
    const cls = 'tmr ' + m + (m === 'run' || m === 'pause' ? (mins <= 5 ? ' crit' : mins <= 10 ? ' warn' : '') + (tmrT.press ? ' press' : '') : (m === 'off' && tmr.fo ? ' fo' : ''));
    if (g.getAttribute('class') !== cls) g.setAttribute('class', cls);
    const frac = m === 'set' ? tmr.setMin / 60 : m === 'off' ? 0 : tmr.left / 3600;
    $('tmWedge').setAttribute('d', tmrWedge(cx, cy, TMR_R - 1.5, frac));
    { const sv = m === 'set' ? String(tmr.setMin) : '', sg = $('tmSet'); // 시간 설정 중: 재생 마크 아래에 맞춘 분을 보여 준다
      if (sg.dataset.v !== sv) { if (sv) { sg.dataset.v = sv; sg.innerHTML = tmrDigits(sv, cx + 1.5, cy + 12, 8.4); } else sg.dataset.v = ''; } }
    const nv = m === 'run' || m === 'pause' || m === 'pend' || m === 'alarm' ? String(Math.max(0, Math.ceil(mins - 1e-6))) : '', nm = $('tmNum');
    if (nm.dataset.v !== nv) { nm.dataset.v = nv; nm.innerHTML = nv ? tmrDigits(nv, cx, cy) : ''; }
    // 시간 맞추기: 시계가 2배로 커진다(오른쪽이 화면 밖으로 나가지 않게 왼쪽으로 조금 밀어 준다)
    const svg = g.ownerSVGElement, vw = svg.viewBox.baseVal.width, tx = m === 'set' ? -Math.max(0, cx + SET_SCALE * 44 + 6 - vw) : 0;
    g.style.transformOrigin = `${cx}px ${cy}px`;
    g.style.transition = '';
    g.style.transform = m === 'set' ? `translate(${tx}px, 0px) scale(${SET_SCALE})` : 'translate(0px, 0px) scale(1)';
  }
  setInterval(() => {
    const now = performance.now(), dt = (now - tmr.last) / 1000; tmr.last = now;
    if (tmr.mode !== 'run') return;
    tmr.left = Math.max(0, tmr.left - Math.min(dt, 1));
    if (tmr.left <= 0) { if (play.on || !$('drawer').hidden) { tmr.mode = 'pend'; tmrUpdate(); } else startAlarm(); } // 0이 되면 알람. 곡이 연주 중이면 곡이 끝난 뒤(진행 바가 첫 마디로 돌아온 1초 뒤)에 울린다
    else tmrUpdate();
  }, 250);
  function tmrStop() { tmr.mode = 'off'; tmr.total = tmr.left = 0; tmr.prev = null; tmrUpdate(); }
  // 시간 맞추기에서 −/+ : 5분 단위로 맞춘다. 5의 배수가 아닌 값(남은 시간 11분 등)이면 가까운 5의 배수로 먼저 맞춘다(− → 10, + → 15)
  function tmrStep(d) {
    let v = tmr.setMin;
    v = d > 0 ? (v % 5 ? Math.ceil(v / 5) * 5 : v + 5) : (v % 5 ? Math.floor(v / 5) * 5 : v - 5);
    tmr.setMin = Math.max(5, Math.min(60, v));
  }
  function tmrEnterSet() { // 꺼짐에서는 지난번 맞춘 시간(처음은 30분)으로, 진행 중에는 남은 시간으로 시작. 맞추는 동안 시간은 멈춘다
    if (tmr.mode === 'run' || tmr.mode === 'pause') { tmr.prev = { mode: tmr.mode, left: tmr.left }; tmr.setMin = Math.max(5, Math.min(60, Math.ceil(tmr.left / 60 - 1e-6))); }
    else { tmr.prev = null; tmr.setMin = tmr.lastSet || 10; }
    tmrT.cand = false; tmr.fo = false; tmr.mode = 'set'; tmrUpdate();
  }
  function tmrCancelSet() { // 설정 취소: 꺼짐에서 왔으면 다시 꺼짐, 진행 중에서 왔으면 하던 상태로 돌아간다
    const p = tmr.prev; tmr.prev = null;
    if (p) { tmr.mode = p.mode; tmr.left = p.left; tmr.last = performance.now(); } else { tmr.mode = 'off'; tmr.total = tmr.left = 0; }
    tmrUpdate();
  }
  // 시계 터치. 꺼짐 → 시간 맞추기(종의 −/+ 로 5분씩, 시계판을 누르면 시작) → 진행.
  // 진행·일시정지 중에는 악보와 같은 규칙: 한 번 누르면 일시정지/이어서, 0.5초 안에 또 누르면 정지. 1초 넘게 누르고 있으면 다시 시간 맞추기
  const tmrT = { earLock: 0, at: 0, cand: false, stopAt: -1e9, lp: null, swallow: false, px: 0, py: 0 };
  // 종소리 전용 소리 장치: 음악 재생·일시정지·정지 때 바뀌거나 닫히는 장치와 따로 둔다 (음악을 먼저 쓴 뒤에도 소리가 나게)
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
  const ALARM_PATTERNS = [{"name": "따르릉 연타", "hits": [0, 75, 150, 225, 300, 375, 450, 525, 600, 675, 750, 825, 900, 975], "period": 2100}, {"name": "딩딩딩 세 번", "hits": [0, 220, 440], "period": 1700}, {"name": "느린 교대", "hits": [0, 520], "period": 1040}, {"name": "점점 빨라짐", "hits": [0, 420, 760, 1035, 1260, 1445, 1600, 1730, 1840, 1935], "period": 3600}, {"name": "따르릉 두 번", "hits": [0, 80, 160, 240, 320, 400, 480, 560, 900, 980, 1060, 1140, 1220, 1300, 1380, 1460], "period": 3300}, {"name": "심장 박동", "hits": [0, 150], "period": 1000}, {"name": "쉼 없는 연타", "hits": [0, 95], "period": 190}, {"name": "3박 + 1박", "hits": [0, 200, 400, 1000], "period": 2000}, {"name": "점점 느려짐", "hits": [0, 70, 145, 230, 330, 450, 595, 770, 985, 1250], "period": 2900}, {"name": "네 번 또박또박", "hits": [0, 320, 640, 960], "period": 2500}];
  const ALARM_PATTERN = 2;
  const ALARM_TEST = true; // 확인용 임시 스위치 // 사용할 패턴 번호
  const alarm = { on: false, tm: [], i: 0, t0: 0, ang: 0, shk: null };
  const alarmAt = i => { const p = ALARM_PATTERNS[ALARM_PATTERN], n = p.hits.length; return alarm.t0 + Math.floor(i / n) * p.period + p.hits[i % n]; };
  function alarmHammer(deg, ms) {
    const h = document.querySelector('#tmr .tm-hammer'); if (!h) return;
    h.classList.remove('hl', 'hr');
    h.style.transition = 'transform ' + Math.max(40, ms) + 'ms ease-in-out'; h.style.transform = 'rotate(' + deg + 'deg)'; alarm.ang = deg;
  }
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
  function tmrTap(e) {
    if (tmrT.swallow) { tmrT.swallow = false; return; } // 길게 눌러 설정으로 들어간 뒤 손을 뗄 때 따라오는 클릭
    const now = performance.now(), m = tmr.mode;
    if (m === 'off') { bellPrep(); tmrEnterSet(); return; }
    if (m === 'alarm') { stopAlarm(); return; } // 알람 중 한 번 터치: 알람 멈춤
    if (m === 'pend') { tmrStop(); return; } // 곡이 끝나길 기다리는 중 터치: 알람 취소
    if (m === 'set') {
      if (e.target.closest('.tm-scrim')) { tmrCancelSet(); return; }
      const ear = e.target.closest('.tm-ear');
      if (ear) { tmrHit(+ear.dataset.d); return; }
      if (e.target.closest('.tm-disc')) { bellPrep(); tmr.lastSet = tmr.setMin; tmr.total = tmr.left = tmr.setMin * 60; tmr.last = now; tmr.mode = 'run'; tmr.prev = null; tmrT.cand = false; tmrUpdate(); }
      return;
    }
    if (now - tmrT.stopAt <= TAP_DOUBLE_MS) return; // 정지 직후 이어진 3번째 이후 터치는 무시
    if (tmrT.cand && now - tmrT.at <= TAP_DOUBLE_MS) { tmrT.cand = false; tmrT.stopAt = now; tmrStop(); return; } // 더블 터치
    tmrT.at = now; tmrT.cand = true;
    if (m === 'run') tmr.mode = 'pause'; else { tmr.mode = 'run'; tmr.last = now; }
    tmrUpdate();
  }
  { // 진행·일시정지 중 시계를 1초 이상 누르고 있으면 설정으로. 설정 중 시계 바깥을 누르면 취소
    // (오른쪽 위 페이지 모서리 영역이 시계 위를 덮고 있어 눌림을 먼저 받으므로, 시계 위인지는 좌표로 알아낸다)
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
    document.addEventListener('click', e => { // 시계 바깥을 누르면 설정 취소(그 누름은 다른 동작으로 이어지지 않는다). 페이지 모서리 영역이 받은 진짜 클릭은 건너뛴다(눌림은 아래 요소로 따로 넘어온다)
      if (tmr.mode === 'set' && !e.target.closest('#tmr') && e.target.id !== 'pgCorner') { e.preventDefault(); e.stopPropagation(); tmrCancelSet(); }
    }, true);
  }
  function cnMarkup(ax, ay) {
    const H = 46, k = H / 542;
    return `<g id="cn" class="b0" style="--beat:${f1(60 / state.bpm * 100) / 100}s" transform="translate(${f1(ax + 170 * k)} ${f1(ay - 370 * k)}) scale(${k.toFixed(4)})" pointer-events="none"><g class="cn-fade">` +
      `<path d="M-120 904H960" stroke="currentColor" stroke-width="7" stroke-linecap="round" opacity=".25"/>` +
      `<image href="anim/stool.webp" x="148" y="772" width="168" height="130"/><g class="cn-piano"><image href="anim/piano.webp" x="318" y="440" width="664" height="468"/></g>` +
      `<g class="cn-f f1"><path class="ink" d="M40 760L20 898M40 760L64 898"/><g class="ub"><path class="ink" d="M40 632V760"/><path class="ink" d="M40 650L14 706"/><path class="ink" d="M40 650L78 700L48 672"/></g><g class="bh"><circle class="ink" cx="40" cy="590" r="36"/><path class="thin" style="stroke-width:6" d="M24 586Q29 593 34 586M46 586Q51 593 56 586"/><path class="thin" style="stroke-width:6" d="M33 602Q40 608 47 602"/></g></g>` +
      `<g class="cn-f f2"><circle class="ink" cx="236" cy="592" r="36"/><circle cx="252" cy="586" r="6" fill="currentColor"/><path class="thin" style="stroke-width:6" d="M248 606Q256 612 264 606"/><path class="ink" d="M232 628L226 770L318 770L318 898"/><path class="ink" d="M232 650L292 700L346 730"/></g>` +
      `<g class="cn-f f3"><g class="fx"><path class="thin" d="M270 430L254 395M336 420L338 382M404 450L434 422"/></g><circle class="ink" cx="196" cy="606" r="36"/><circle cx="212" cy="600" r="6" fill="currentColor"/><path class="thin" style="stroke-width:6" d="M202 582L230 590"/><path class="ink" style="stroke-width:12" d="M214 628L228 628"/><path class="ink" d="M208 640L236 770L318 770L318 898"/>` +
      `<g class="up"><path class="ink" d="M238 654L264 548L298 478"/><circle class="solid" cx="300" cy="480" r="11"/><path class="thin" d="M288 490Q290 522 310 538M302 486Q314 518 338 526M316 478Q338 494 354 516"/><path class="ink" d="M240 656L338 612L372 508"/><circle class="solid" cx="374" cy="506" r="11"/><path class="thin" d="M362 516Q364 550 384 564M376 512Q390 544 414 552M392 506Q414 524 428 546"/></g></g>` +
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
    if (ALARM_TEST && (tmr.mode === 'run' || tmr.mode === 'pause')) setTimeout(() => { if (tmr.mode === 'run') tmr.left = 0; }, 5000); // 확인용: 곡을 재생하면 5초 뒤 타이머를 강제로 0으로 (확인 끝나면 false)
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
  // 일시정지·이어서 재생을 한 직후 0.5초 안에 한 번 더 누르면(더블 노크) 정지: 음악을 멈추고 진행 바가 첫 마디로 돌아간다.
  // 멈춰 있다가 재생을 시작한 첫 터치는 더블 노크 후보로 치지 않는다.
  const TAP_DOUBLE_MS = 500;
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
