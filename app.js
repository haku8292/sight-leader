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
  const xOfBeat = (barX0, W, beat, N) => barX0 + 30 + beat * ((W - 54) / (N || 3));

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
  function drawBarHand(events, spec, barX0, W, sigAlters, N, gl) {
    const { b, mid, yOf } = spec;
    const accState = {};
    const stateOf = (li, oct) => { const k = li + ':' + oct; return k in accState ? accState[k] : sigAlters[li]; };
    let out = '';

    const info = events.map(ev => {
      const x = xOfBeat(barX0, W, ev.beat, N);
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
    info.forEach(it => {
      if (it.rest) { out += restGlyph(it, spec); return; }
      const hollow = it.ev.dur >= 2;
      const dotted = [3, 1.5, 0.75].includes(it.ev.dur);
      it.notes.forEach(o => {
        const y = yOf(o.pos);
        const nx = it.x + (it.shift.get(o) || 0);
        out += noteHead(nx, y, hollow);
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

  function render() {
    const piece = state.piece;
    const sheet = $('sheet');
    const svg = $('score');
    if (!piece) return;
    const sig = piece.sig;
    const ott = ottavaPlan(piece); // 8va/8vb 적용된 표시용 음표
    const chordY = (bi, spec) => { // 코드 기호의 글자 아랫선: 높은 음/보조선, 8va 기호와 겹치지 않게
      let hi = Infinity;
      ott.disp[bi].rh.forEach(ev => ev.notes.forEach(nt => { hi = Math.min(hi, spec.yOf(nt.oct * 7 + nt.li)); }));
      let cy = Math.min(spec.yTop - 14, hi - 16);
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
    if (avail / 2 < (dense ? (N === 4 ? 250 : 200) : 130)) n = 1;
    const W = avail / n;
    const sysCount = SR.BARS / n;
    const sysH = 250;
    const top = 54, gap = 80;
    const narrow = cw < 560;
    const tparts = piece.titleParts || [{ t: piece.title || '' }];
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
    const tempoGap = 30; // 첫 마디 코드 기호가 템포 글자를 피해 옆으로 밀리지 않도록, 악보를 이만큼 내려 템포와 악보 사이를 비운다
    // 첫 줄에 높은 음이 있어 코드/번호/곡명 줄이 위로 올라가면, 템포 글자는 그대로 두고 악보 전체를 그만큼 더 내린다
    const hasTitle = !!(piece.ref && piece.ref.segs), defRel = -tempoGap - (twoLine ? 31 : 38);
    let ct0 = Infinity; for (let k = 0; k < n; k++) ct0 = Math.min(ct0, chordY(k, staffSpec('treble', 0)));
    const needRel = ct0 - 15 - (hasTitle ? 17 : 0) - 10, tempoRel = Math.min(defRel, needRel);
    const pad = (narrow && !twoLine ? 122 : 80) + (twoLine ? 34 : 0) + tempoGap + (defRel - tempoRel); // 제목(맨 위 가운데)과 위쪽 아이콘 버튼 자리. 좁은 화면에서는 제목을 버튼 아래로 내린다
    layout = { n, W, headerW, padX, sysH, top, gap, sysCount, pad, N };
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
          if (hand === 'rh') {
            const cy = chordY(bi, spec);
            sysChords.push({ x: xOfBeat(barX0, W, 0, N) - 6, y: cy, len: (piece.bars[bi].chord || '').length });
            out += `<text class="chord" x="${f1(xOfBeat(barX0, W, 0, N) - 6)}" y="${f1(cy)}">${piece.bars[bi].chord || ''}</text>`;
            if (bi === 0) { // 첫 마디 위: 4분음표 = 템포
              const tx0 = x0 + 8, ty = spec.yTop + tempoRel; // 높은음자리표 위: 빠르기말 + 4분음표 = 템포
              out += `<g class="tempo" data-p="tempo" fill="currentColor" style="color:var(--ink)"><text id="tempoName" x="${f1(tx0)}" y="${f1(ty)}" font-size="20" font-weight="400" font-family="'Satisfy', 'Snell Roundhand', 'Segoe Script', 'Brush Script MT', cursive">${TEMPI[nearestTempo(state.bpm)][0]}</text><g id="tempoRest" transform="translate(${f1(tx0 + 70)} 0)"><ellipse cx="4.5" cy="${f1(ty - 2.5)}" rx="4.6" ry="3.4" transform="rotate(-20 4.5 ${f1(ty - 2.5)})"/><line x1="8.6" y1="${f1(ty - 3.6)}" x2="8.6" y2="${f1(ty - 17)}" stroke="currentColor" stroke-width="1.5"/><text id="tempoVal" x="16" y="${f1(ty)}" font-size="15" font-weight="700" font-family="IBM Plex Sans KR, sans-serif">= ${state.bpm}</text></g></g>`;
            }
          }
          out += drawBarHand(ott.disp[bi][hand], spec, barX0, W, sig.alters, N, piece.comp ? 1.5 : N >= 4 ? 2 : N === 2 ? 2 : 1);
          ott.reg[bi][hand].forEach(rg => { // 8va/8vb 기호: 이름표 + 점선 + 끝의 갈고리
            const O = OTT[hand], evs = ott.disp[bi][hand], below = O.dir < 0;
            let ext = Infinity;
            for (let k = Math.max(0, rg.i0); k <= rg.i1; k++) (evs[k].notes || []).forEach(nt => { const yy = spec.yOf(nt.oct * 7 + nt.li); ext = below ? (ext === Infinity ? yy : Math.max(ext, yy)) : Math.min(ext, yy); });
            const y = below ? Math.max(spec.yTop + 4 * S + 16, (ext === Infinity ? 0 : ext) + 22) : Math.min(spec.yTop - 15, (ext === Infinity ? 1e9 : ext) - 20);
            const xa = rg.i1 < 0 ? barX0 : xOfBeat(barX0, W, evs[rg.i0].beat, N), xb = rg.i1 < 0 ? barX0 + W : xOfBeat(barX0, W, evs[rg.i1].beat, N);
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
        out += `<text class="sys-label" x="${x0 + 2}" y="${f1(f0.y)}">${si * n + 1}</text>`;
        if (t) {
          const tx = f0.x + f0.len * 9.5 + 26, tw = t.title.length * 6.4 + 4;
          // 오른쪽 마디의 코드 기호와 가로로 겹치고 높이도 비슷하면 곡명만 한 줄 위로
          const hit = sysChords.slice(1).some(c => c.len && tx < c.x + c.len * 9.5 + 4 && tx + tw + 6 > c.x && Math.abs(c.y - f0.y) < 17);
          out += `<text class="sys-label src" x="${f1(tx)}" y="${f1(f0.y - (hit ? 17 : 0))}" font-style="italic" font-weight="400" style="font-style:italic">${t.title}</text>`;
        }
      }
    }
    const totalH = pad + sysCount * sysH + 40;
    out += `<rect id="cursor" x="0" y="0" width="3" height="${40 + gap + 40 + 52}" rx="1.5" opacity="0.9"/>`;
    svg.setAttribute('width', cw);
    svg.setAttribute('height', totalH);
    svg.setAttribute('viewBox', `0 0 ${cw} ${totalH}`);
    svg.innerHTML = out;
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
    const x = xOfBeat(padX + headerW + c * W, W, within, N);
    const y = pad + si * sysH + top - 26;
    cur.setAttribute('x', f1(x - 1.5));
    cur.setAttribute('y', y);
    if (scroll && si !== layout.lastSys) {
      layout.lastSys = si;
      const sheet = $('sheet');
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      sheet.scrollTo({ top: Math.max(0, pad + si * sysH - 70), behavior: reduce ? 'auto' : 'smooth' });
    }
  }

  // ---------- 소리 ----------
  const audio = { ctx: null, master: null, comp: null, wave: null };

  function ensureAudio() {
    if (!audio.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      audio.ctx = new AC();
      const comp = audio.ctx.createDynamicsCompressor();
      audio.comp = comp;
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = 0.55;
      audio.master.connect(comp);
      audio.master.gain.setValueAtTime(0.0001, audio.ctx.currentTime);
      audio.master.gain.linearRampToValueAtTime(0.55, audio.ctx.currentTime + 0.05);
      comp.connect(audio.ctx.destination);
      try { // 작은 홀 정도의 잔향을 살짝 더한다(생성한 임펄스 응답)
        const ctx = audio.ctx, len = Math.floor(ctx.sampleRate * 1.8), ir = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let c = 0; c < 2; c++) {
          const d = ir.getChannelData(c); let lpv = 0;
          for (let i = 0; i < len; i++) {
            const t = i / ctx.sampleRate, k = 0.55 + 0.4 * Math.exp(-t * 2.2); // 시간이 갈수록 고음이 먼저 사라진다
            lpv += k * ((Math.random() * 2 - 1) - lpv);
            d[i] = lpv * Math.exp(-t * 3.3) * (i < 600 ? i / 600 : 1);
          }
        }
        const conv = ctx.createConvolver(); conv.buffer = ir;
        const wet = ctx.createGain(); wet.gain.value = 0.13;
        comp.connect(conv); conv.connect(wet); wet.connect(ctx.destination);
      } catch (e) { /* 잔향 없이 */ }
      const imag = new Float32Array([0, 1, 0.55, 0.32, 0.2, 0.12, 0.07, 0.045, 0.03]);
      const real = new Float32Array(imag.length);
      audio.wave = audio.ctx.createPeriodicWave(real, imag);
    }
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    return true;
  }

  // ---- 피아노 음원: 샐러맨더 그랜드 피아노(야마하 C5, CC BY 3.0) 실제 녹음 샘플. 단3도 간격 30개를 받아 가까운 음에서 음높이만 옮겨 쓴다.
  // 샘플이 아직 로드 전이면 아래 합성음(synthNote)으로 대신 낸다.
  const samples = []; // { midi, buf }
  (function listSamples() {
    const base = { C: 0, Ds: 3, Fs: 6, A: 9 };
    const push = (n, o) => samples.push({ name: n + o, midi: 12 * (o + 1) + base[n], buf: null });
    push('A', 0);
    for (let o = 1; o <= 7; o++) ['C', 'Ds', 'Fs', 'A'].forEach(n => push(n, o));
    push('C', 8);
    samples.sort((x, y) => x.midi - y.midi);
  })();
  function loadSamples() {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return;
    const dec = new OAC(1, 1, 44100); // 소리를 내지 않고 디코딩만 하는 문맥. 만들어진 버퍼는 다른 문맥에서도 쓸 수 있다
    samples.forEach(s => {
      fetch('samples/' + s.name + '.mp3').then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(ab => new Promise((ok, no) => {
        const p = dec.decodeAudioData(ab, ok, no); if (p && p.then) p.then(ok, no);
      })).then(buf => {
        // 음마다 녹음 크기가 달라서, 처음 0.5초의 세기를 같게 맞춘다
        const d = buf.getChannelData(0), n = Math.min(d.length, 22050);
        let e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i];
        const rms = Math.sqrt(e / Math.max(1, n));
        s.norm = rms > 0 ? 0.09 / rms : 1;
        s.buf = buf;
      }).catch(() => { /* 못 받으면 합성음으로 */ });
    });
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
    src.playbackRate.value = Math.pow(2, (midi - s.midi) / 12);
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
  function tonicMidi(k) {
    const pc = (LPC[k.letter] + (k.accidental === 'sharp' ? 1 : k.accidental === 'flat' ? -1 : 0) + 12) % 12;
    const m = 60 + pc;
    return m > 66 ? m - 12 : m; // G3~F♯4 사이로 맞춘다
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
  const tk = { last: 0, noise: null, nctx: null };
  function tickSound(kind) {
    const ctx = audio.ctx;
    if (!ctx || ctx.state !== 'running' || !audio.master) return;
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
  function armTick(el) { // 손가락을 댄 순간(제스처)에 소리를 켠다. 재생 중이던 곡은 설정을 바꾸면 어차피 새 곡이 되므로 정리한다
    el.addEventListener('pointerdown', () => { if (play.on) stopPlay(false); ensureAudio(); }, { capture: true });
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
    play.clicks = state.piece.clicks || Array.from({ length: play.N }, (_, i) => i);
    play.t0 = play.startAt + play.N * play.beatSec; // 한 마디 카운트인
    play.clicks.forEach((b, i) => click(play.startAt + b * play.beatSec, i === 0));
    play.on = true;
    play.gb = 0; play.minGb = 0; play.seekBar = null;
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
      if (!state.hands[e.hand]) continue;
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
    // 먼저 소리를 0으로 줄인 뒤 시계를 멈춘다: 멈춘 오디오 장치 버퍼에 남은 소리가 나중에 "삑" 하고 새어 나오는 걸 막는다
    const t = audio.ctx.currentTime;
    audio.master.gain.cancelScheduledValues(t);
    audio.master.gain.setValueAtTime(audio.master.gain.value, t);
    audio.master.gain.linearRampToValueAtTime(0.0001, t + 0.02);
    clearTimeout(play.susT);
    play.susT = setTimeout(() => { if (play.paused && audio.ctx) audio.ctx.suspend(); }, 50);
    const gb = play.gb;
    setStatus(gb < 0 ? '일시정지' : '일시정지 · ' + Math.min(SR.BARS, Math.floor(gb / play.N) + 1) + ' / ' + SR.BARS + ' 마디');
    setPlayButton(false);
  }
  function resumePlay() {
    if (!play.on || !play.paused) return;
    play.paused = false;
    clearTimeout(play.susT);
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
    clearInterval(play.timer);
    cancelAnimationFrame(play.raf);
    $('tdial').classList.remove('locked'); $('tbarw').classList.remove('locked');
    setPlayButton(false);
    setStatus(finished ? '끝. 새 악보로 이어서 연습해 보세요' : '준비됨 · ' + SR.BARS + '마디');
    setCursor(0, false); // 끝났을 때도 중간에 멈췄을 때도 첫 마디로 되돌린다
    layout.lastSys = -1;
    $('sheet').scrollTo({ top: 0, behavior: finished ? 'smooth' : 'auto' });
  }

  const ICON_PLAY = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9 5.5v21l17-10.5z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="8" y="6" width="6" height="20" rx="1.5"/><rect x="18" y="6" width="6" height="20" rx="1.5"/></svg>';
  // on=true: 재생 중(일시정지 아이콘), false: 멈춤/일시정지(재생 아이콘)
  function setPlayButton(on) {
    const b = $('playBtn');
    b.innerHTML = on ? ICON_PAUSE : ICON_PLAY;
    b.setAttribute('aria-label', on ? '일시정지' : (play.paused ? '이어서 재생' : '재생'));
    b.classList.toggle('on', on);
  }
  function setStatus(t) { /* 상태 표시는 없앴다 */ }

  // 작곡가별 도안: 실제 얼굴 묘사가 아니라 시대를 상징하는 머리 모양/소품만 단순하게 그린 아이콘
  const SK = '#f2c9a0', ST = '#2b2118';
  const face = (hair, extra) => `<svg viewBox="0 0 40 40" aria-hidden="true">${hair[0] || ''}<ellipse cx="20" cy="22" rx="9" ry="11" fill="${SK}" stroke="${ST}" stroke-width="1.2"/>${hair[1] || ''}<circle cx="16.3" cy="21.5" r="1.1" fill="${ST}"/><circle cx="23.7" cy="21.5" r="1.1" fill="${ST}"/>${extra || ''}</svg>`;
  const mouth = '<path d="M17 27.5q3 2 6 0" fill="none" stroke="#7a3b2e" stroke-width="1.2" stroke-linecap="round"/>';
  const FACES = {
    bach: face([
      '<circle cx="9.5" cy="21" r="4.2" fill="#e9e6df" stroke="#9a968c"/><circle cx="30.5" cy="21" r="4.2" fill="#e9e6df" stroke="#9a968c"/><circle cx="9.5" cy="28" r="3.4" fill="#e9e6df" stroke="#9a968c"/><circle cx="30.5" cy="28" r="3.4" fill="#e9e6df" stroke="#9a968c"/>',
      '<path d="M10.5 18C10 6 30 6 29.5 18C26 12 14 12 10.5 18Z" fill="#e9e6df" stroke="#9a968c" stroke-width="1.2"/>'], mouth),
    mozart: face([
      '<circle cx="9.5" cy="19" r="3.8" fill="#f4f2ec" stroke="#9a968c"/><circle cx="30.5" cy="19" r="3.8" fill="#f4f2ec" stroke="#9a968c"/><path d="M26 10Q36 14 33 32" fill="none" stroke="#9a968c" stroke-width="5" stroke-linecap="round"/><path d="M26 10Q36 14 33 32" fill="none" stroke="#f4f2ec" stroke-width="3.5" stroke-linecap="round"/>',
      '<path d="M10.5 18C10 5 30 5 29.5 18C26 11.5 14 11.5 10.5 18Z" fill="#f4f2ec" stroke="#9a968c" stroke-width="1.2"/><path d="M31 31l4-2.5-.5 5z M31 31l-3.5-2.5.5 5z" fill="#1d1d24"/>'], mouth),
    beethoven: face([
      '<path d="M7 24C2 14 8 6 14 8C15 2 25 2 26 8C33 6 38 14 33 24C31 14 28 12 20 12C12 12 9 14 7 24Z" fill="#6d6a68" stroke="#3b3937" stroke-width="1.2" stroke-linejoin="round"/>',
      '<path d="M13 17l5 2M27 17l-5 2" stroke="#3b3937" stroke-width="1.6" stroke-linecap="round"/>'], '<path d="M17 28.5q3-2 6 0" fill="none" stroke="#7a3b2e" stroke-width="1.3" stroke-linecap="round"/>'),
    schubert: face([
      '<path d="M8 26C3 16 7 7 14 8C16 3 24 3 26 8C33 7 37 16 32 26C31 17 28 13 20 13C12 13 9 17 8 26Z" fill="#4a3426" stroke="#2a1d14" stroke-width="1.2" stroke-linejoin="round"/><circle cx="9" cy="14" r="3" fill="#4a3426"/><circle cx="31" cy="14" r="3" fill="#4a3426"/><circle cx="14" cy="8.5" r="3" fill="#4a3426"/><circle cx="26" cy="8.5" r="3" fill="#4a3426"/>',
      '<path d="M11 18Q20 11 29 18" fill="#4a3426" stroke="#2a1d14" stroke-width="1"/>'],
      '<circle cx="16.3" cy="21.5" r="3.3" fill="rgba(255,255,255,.3)" stroke="#6b5a3a" stroke-width="1"/><circle cx="23.7" cy="21.5" r="3.3" fill="rgba(255,255,255,.3)" stroke="#6b5a3a" stroke-width="1"/><path d="M19.6 21.5h.8" stroke="#6b5a3a"/>' + mouth),
    chopin: face([
      '<path d="M8.5 30C4 20 7 8 20 7C33 8 36 20 31.5 30C31 22 30 16 26 14C19 18 13 15 12 14C10 16 9 22 8.5 30Z" fill="#6b4a32" stroke="#3b2a1c" stroke-width="1.2" stroke-linejoin="round"/>',
      '<path d="M11.5 17Q20 9 28.5 17" fill="#6b4a32" stroke="#3b2a1c" stroke-width="1"/>'], mouth),
    evans: face([
      '',
      '<path d="M11 17C11 8 29 8 29 17C26 13.5 14 13.5 11 17Z" fill="#3a2e28" stroke="#1d1613" stroke-width="1.2"/>'],
      '<circle cx="16.3" cy="21.5" r="3.3" fill="rgba(255,255,255,.35)" stroke="#1d1613" stroke-width="1.2"/><circle cx="23.7" cy="21.5" r="3.3" fill="rgba(255,255,255,.35)" stroke="#1d1613" stroke-width="1.2"/><path d="M19.6 21.5h.8" stroke="#1d1613" stroke-width="1.2"/>' + mouth)
  };

  // ---------- 컨트롤 ----------
  // 설정창에서 바꾼 내용은 창을 닫을 때(또는 재생을 시작할 때) 한 번에 악보에 반영한다
  let pending = false;
  // 새 곡이 필요한지는 '값이 실제로 바뀌었는가'로 정한다: 지난 곡을 만든 설정과 같아지면(되돌리면) 다시 만들지 않는다
  let genSig = '';
  const sigNow = () => JSON.stringify([state.key, state.level, state.style]);
  const markPending = () => { pending = sigNow() !== genSig; };
  function applyPending() { if (pending) { pending = false; newPiece(false); } }
  // 칩을 누르면 그 항목의 컨트롤만 열린다. 모두 닫힐 때 바뀐 설정이 악보에 반영된다.
  // 설정창이 열려 있는 동안 제목·템포 글자를 반투명 판 위로 올린다: 사본을 위쪽 겹 위에 얹어 그대로 눌러 다른 설정으로 바꿀 수 있다
  function buildCtlLayer() {
    const svg = $('score'), stage = $('drawer').parentElement; if (!svg) return;
    let L = document.getElementById('ctl');
    if (!L) {
      L = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); L.id = 'ctl'; stage.appendChild(L);
      L.addEventListener('click', e => { const pp = e.target.closest('[data-p]'); if (pp) setDrawer(true, pp.dataset.p); });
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
      const ps = $('drawer').querySelector('.p-scale'); ps.style.setProperty('--kx', '0px');
      const sd = $('styleDesc'), ld = $('lvDesc'), sdT = sd.textContent, ldT = ld.textContent;
      const levelDescs = SR.LEVELS.map(L => L.desc).concat('Virtuoso는 위에서 작곡가를 고르면 그 스타일로 만들어져요 (지금은 Player 수준)');
      // 설명 글 자리는 가장 긴 설명 기준으로 고정(설명이 짧아도 아래 여백이 변하지 않게)
      const descMax = (panel, el, texts) => {
        dr.dataset.open = panel; el.style.minHeight = ''; let m = 0;
        texts.forEach(t => { el.textContent = t; m = Math.max(m, el.getBoundingClientRect().height); });
        el.style.minHeight = Math.ceil(m) + 'px';
      };
      descMax('style', sd, Object.values(SD)); descMax('level', ld, levelDescs);
      sd.textContent = sdT; ld.textContent = ldT;
      const nat = {}; let H = 0;
      ['style', 'level', 'scale', 'tempo'].forEach(k => {
        dr.dataset.open = k;
        nat[k] = Math.ceil(dr.querySelector('.p-' + k).getBoundingClientRect().height);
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
  function setDrawer(open, which) {
    const drawer = $('drawer');
    const wasOpen = !drawer.hidden;
    if (open && !wasOpen) pausePlay();
    drawer.hidden = !open;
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
    if (wasOpen && !open) { applyPending(); refreshTempoScore(); }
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
  }

  const COMPOSER = { bach: 'J.S.Bach', mozart: 'W.A.Mozart', beethoven: 'L.V.Beethoven', schubert: 'F.Schubert', chopin: 'F.Chopin', evans: 'Bill Evans' };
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

  function refreshLevelUI() {
    const L = SR.LEVELS[state.level - 1];
    $('lvName').textContent = (L.special ? '✦ ' : '') + L.name; $('lvName').classList.toggle('gold', !!L.special);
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
  function addHitAreas() {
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

  function newPiece(fresh) {
    pending = false;
    // 조성·작곡가가 그대로고 난이도만 바뀐 경우엔 코드진행을 유지하고 음표만 새로 만든다. '새 악보' 버튼은 코드진행도 새로 만든다
    const ks = JSON.stringify([state.key, state.style]);
    const keep = !fresh && state.prog && state.progSig === ks;
    if (play.on) stopPlay(false);
    state.piece = SR.generate(state.key, SR.LEVELS[state.level - 1].eng, null, state.style, keep ? state.prog : null);
    state.prog = { degs: state.piece.bars.map(b => b.deg), tpl: state.piece.tpl }; state.progSig = ks; genSig = sigNow();
    const lvName = (state.level === 4 && !state.style) ? SR.LEVELS[2].name : SR.LEVELS[state.level - 1].name; // 작곡가 없이 Virtuoso면 Player 수준
    state.piece.titleParts = (state.style ? [{ t: COMPOSER[state.style], p: 'style' }, { t: ' - ' }] : []).concat([{ t: lvName, p: 'level' }, { t: ' in ' }, { t: germanName(state.key), p: 'scale' }]);
    state.piece.title = state.piece.titleParts.map(x => x.t).join('');
    // 마에스트로: 참고한 원곡의 템포를 자동으로 설정 (같은 구간이면 사용자가 바꾼 템포를 유지)
    if (state.piece.bpm) {
      const tk = JSON.stringify([state.key, state.style, state.piece.tpl]);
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
      SR.LEVELS.map((l, i) => `<div class="lcell${l.special ? ' special' : ''}" role="option" data-i="${i}" aria-label="${l.name}" style="left:${i * 25}%"><img class="sil" src="evo/sil${i + 1}.png" alt="" draggable="false"><img class="fig" src="evo/fig${i + 1}.png" alt="${l.name}" draggable="false"></div>`).join('');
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
    let ldDown = false;
    ldial.addEventListener('pointerdown', e => { ldDown = true; ldial.setPointerCapture(e.pointerId); ldPick(ldIndexAt(e.clientX), true); });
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
    wrap.innerHTML = ids.map(id => `<div class="cs" role="option" data-style="${id}" aria-label="${COMPOSER[id]}" title="${COMPOSER[id]}"><div class="fl"><div class="face off"><img src="faces/${id}.png" alt="" draggable="false"></div><div class="face on"><img src="faces/${id}_on.png" alt="" draggable="false"></div></div><div class="refl"><img class="off" src="faces/${id}.png" alt=""><img class="on" src="faces/${id}_on.png" alt=""></div></div>`).join('');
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
    let cfLast = mod(Math.round(cf.pos), NC);
    function cfRender(user) {
      const sz = cf.size, front = mod(Math.round(cf.pos), NC);
      if (front !== cfLast) { cfLast = front; if (user) tickSound('lp'); }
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
      const t = e.target.closest('.hit');
      if (t) { toggleHand(t.dataset.hand); return; }
      const pp = e.target.closest('[data-p]'); // 악보 위 제목 조각이나 템포를 누르면 그 설정이 열린다
      if (pp) { setDrawer(true, pp.dataset.p); return; }
      if (!(play.on && play.paused) || !layout) return; // 일시정지 중에만: 누른 마디로 빨간 바를 옮긴다
      const r = $('score').getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const { n, W, headerW, padX, sysH, pad, N } = layout;
      const si = Math.floor((y - pad + 30) / sysH), c = Math.floor((x - padX - headerW) / W);
      if (si < 0 || c < 0 || c >= n) return;
      const bar = si * n + c;
      if (bar >= SR.BARS) return;
      play.seekBar = bar; play.gb = bar * N;
      setCursor(bar * N, false);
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
    tdSyncHook = () => { cancelAnimationFrame(td.raf); td.barMode = false; td.pos = td.target = nearestTempo(state.bpm); tdRender(true); };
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
      td.barMode = false;
      cancelAnimationFrame(td.raf);
      td.drag = { x: e.clientY, pos: td.pos, moved: false, lx: e.clientY, lt: performance.now(), v: 0, card: e.target.closest('.tc') };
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
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !drawer.hidden) setDrawer(false); });

    $('playBtn').addEventListener('click', () => { if (play.paused) resumePlay(); else if (play.on) pausePlay(); else startPlay(); });
    $('newBtn').addEventListener('click', () => newPiece(true));

    let resizeTimer = 0;
    const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 120); };
    if (window.ResizeObserver) new ResizeObserver(onResize).observe($('sheet'));
    else window.addEventListener('resize', onResize);

    refreshKeyUI(); refreshStyleUI(); refreshLevelUI(); refreshHandsUI(); refreshTempoUI();
    setPlayButton(false);
    newPiece(true);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(render);
    // 앱을 켤 때마다: 작곡가 설정창을 열어 두어, 악보 위의 글자가 눌러서 바꾸는 컨트롤임을 알려 준다
    // (저장소·캐시를 쓰지 않는다. 열림이 확인될 때까지 몇 번 다시 시도)
    {
      // 첫 화면의 제목·템포 글자가 자리 잡는 즉시(보통 첫 몇 프레임 안에) 연다. 글꼴이 늦게 로드돼 위치가 달라지면 다시 맞춘다
      let tries = 0, frames = 0;
      const laidOut = () => { const e = document.querySelector('#score text:not(.tsh)'), g = document.querySelector('#score g.tempo:not(.tsh)'); return !!e && !!g && e.getBoundingClientRect().bottom > 0 && g.getBoundingClientRect().bottom > 0; };
      const showIntro = () => {
        setDrawer(true, 'style');
        if ($('drawer').hidden && ++tries < 6) setTimeout(showIntro, 200);
      };
      const wait = () => { if (laidOut() || ++frames > 60) showIntro(); else requestAnimationFrame(wait); };
      wait();
      const refit = () => { if (!$('drawer').hidden && $('drawer').dataset.open === 'style') setDrawer(true, 'style'); };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => setTimeout(refit, 150));
    }
  }

  window.SRApp = { state, render, toggleHand };
  init();
  loadSamples();
})();
