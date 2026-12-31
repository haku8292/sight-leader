/* 초견 트레이너: 음악 로직 (조성, 화음 진행, 보이싱, 리듬). DOM 의존 없음. */
(function (root) {
  'use strict';

  const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const MINOR = [0, 2, 3, 5, 7, 8, 10];
  const BARS = 16;
  const BEATS = 3;

  // 쇼팽 전주곡 Op.28 24개 조성: 알파벳별로 붙일 수 있는 변화음
  const VALID_ACC = {
    major: { C: [], D: ['flat'], E: ['flat'], F: ['sharp'], G: [], A: ['flat'], B: ['flat'] },
    minor: { C: ['sharp'], D: [], E: ['flat'], F: ['sharp'], G: ['sharp'], A: [], B: ['flat'] }
  };

  // 검은 건반(흰 건반 사이 경계 j) → 모드별 조성
  const BLACK_KEYS = {
    major: { 0: ['D', 'flat'], 1: ['E', 'flat'], 3: ['F', 'sharp'], 4: ['A', 'flat'], 5: ['B', 'flat'] },
    minor: { 0: ['C', 'sharp'], 1: ['E', 'flat'], 3: ['F', 'sharp'], 4: ['G', 'sharp'], 5: ['B', 'flat'] }
  };

  // 화면에 보이는 4단계. eng는 내부 생성 규칙 번호(1~6: 3/4 기본 패턴, 7: 작곡가 스타일).
  const LEVELS = [
    { id: 1, name: 'Beginner', eng: 2, desc: '3화음 + 단음, 바뀌는 리듬' },
    { id: 2, name: 'Reader', eng: 4, desc: '4분음표 선율, 7화음 / 왼손 왈츠 반주' },
    { id: 3, name: 'Player', eng: 6, desc: '8분음표, 재즈 화음 / 왼손 분산화음' },
    { id: 4, name: 'Virtuoso', eng: 7, desc: '각 작곡가의 코드진행 / 연주 테크닉 및 다양한 박자', special: true }
  ];

  function accToAlter(a) { return a === 'sharp' ? 1 : a === 'flat' ? -1 : 0; }
  function mod(n, m) { return ((n % m) + m) % m; }

  function normalizeKey(key) {
    const allowed = VALID_ACC[key.mode][key.letter] || [];
    const acc = key.accidental !== 'none' && allowed.includes(key.accidental) ? key.accidental : 'none';
    return { letter: key.letter, accidental: acc, mode: key.mode };
  }

  function allKeys() {
    const out = [];
    ['major', 'minor'].forEach(mode => {
      LETTERS.forEach(letter => {
        out.push({ letter, accidental: 'none', mode });
        VALID_ACC[mode][letter].forEach(acc => out.push({ letter, accidental: acc, mode }));
      });
    });
    return out;
  }

  function spellScale(key) {
    const li0 = LETTERS.indexOf(key.letter);
    const tonicPc = mod(LETTER_PC[li0] + accToAlter(key.accidental), 12);
    const pat = key.mode === 'major' ? MAJOR : MINOR;
    const out = [];
    for (let d = 0; d < 7; d++) {
      const li = (li0 + d) % 7;
      const target = (tonicPc + pat[d]) % 12;
      let alter = mod(target - LETTER_PC[li], 12);
      if (alter > 6) alter -= 12;
      out.push({ li, alter });
    }
    return out;
  }

  function keySignature(key) {
    const sc = spellScale(key);
    const alters = new Array(7).fill(0);
    sc.forEach(n => { alters[n.li] = n.alter; });
    let sharps = 0, flats = 0;
    alters.forEach(a => { if (a > 0) sharps += a; if (a < 0) flats -= a; });
    return { alters, sharps, flats, type: sharps ? 'sharp' : flats ? 'flat' : 'none', count: sharps || flats };
  }

  function keyName(key) {
    const sym = key.accidental === 'sharp' ? '♯' : key.accidental === 'flat' ? '♭' : '';
    const l = key.mode === 'minor' ? key.letter.toLowerCase() : key.letter;
    return l + sym + (key.mode === 'major' ? ' 장조' : ' 단조');
  }

  // 3화음의 구성음 (근음, 3음, 5음). 단조의 V는 이끎음을 올린다.
  function triad(key, deg) {
    const sc = spellScale(key);
    const pick = d => ({ li: sc[d % 7].li, alter: sc[d % 7].alter });
    const root = pick(deg);
    let third = pick(deg + 2);
    const fifth = pick(deg + 4);
    if (key.mode === 'minor' && deg === 4) third = { li: third.li, alter: third.alter + 1 };
    return [root, third, fifth];
  }

  function pcOf(n) { return mod(LETTER_PC[n.li] + n.alter, 12); }

  function makePitch(n, midi) {
    const oct = (midi - n.alter - LETTER_PC[n.li]) / 12 - 1;
    return { li: n.li, alter: n.alter, oct, midi };
  }

  // ---- 화음 진행 -------------------------------------------------------
  // 도수는 0부터 (I=0, ii=1, iii=2, IV=3, V=4, vi=5). 감화음(vii°, ii°)은 쓰지 않는다.
  const NEXT = {
    major: {
      0: [[1, 2], [3, 3], [4, 3], [5, 2]],
      1: [[4, 5], [3, 1]],
      2: [[5, 3], [3, 2]],
      3: [[4, 4], [0, 2], [1, 2]],
      4: [[0, 5], [5, 1]],
      5: [[1, 3], [3, 3], [4, 1]]
    },
    minor: {
      0: [[3, 3], [4, 3], [5, 3], [2, 2]],
      2: [[5, 3], [3, 3]],
      3: [[4, 5], [0, 2]],
      4: [[0, 5], [5, 1]],
      5: [[3, 3], [4, 2], [2, 2]]
    }
  };

  // 16마디 = 8마디 문장 둘 = 4마디 악구 넷.
  // 첫 문장: 3마디 반종지(V) → 4마디부터 되풀이 → 7마디 완전종지. 둘째 문장은 IV에서 시작해 11마디 반종지 → 15마디 완전종지.
  const ANCHORS = { 0: 0, 3: 4, 4: 0, 6: 4, 7: 0, 8: 3, 11: 4, 12: 0, 14: 4, 15: 0 };

  function pathsBetween(map, a, b, steps) {
    const out = [];
    (function rec(cur, path, w) {
      if (path.length === steps + 1) {
        if (cur === b) out.push({ path: path.slice(), w });
        return;
      }
      (map[cur] || []).forEach(([nx, wt]) => {
        path.push(nx);
        rec(nx, path, w * wt);
        path.pop();
      });
    })(a, [a], 1);
    return out;
  }

  function pickWeighted(items, rng) {
    const total = items.reduce((s, it) => s + it.w, 0);
    let r = rng() * total;
    for (const it of items) { r -= it.w; if (r <= 0) return it; }
    return items[items.length - 1];
  }

  // ---- 작곡가 스타일 (근사치) ---------------------------------------------
  // 기본 전이표의 가중치를 곱해서 그 시대/작곡가가 즐겨 쓴 화성 진행 쪽으로 기울인다.
  // 실제 작품을 분석한 값이 아니라 일반적인 화성 어법을 3화음 안에서 흉내 낸 것이다.
  // 키 "a>b" = 도수 a 다음에 b가 오는 진행. add = 기본 표에 없던 진행 추가.
  const ANCHORS_FREE = { 0: 0, 3: 4, 7: 0, 8: 3, 11: 4, 12: 0, 14: 4, 15: 0 }; // 실측 진행을 쓰는 작곡가: 종지 위치만 고정
  const STYLES = {
    bach: { name: '바흐', table: 'bach', anchors: ANCHORS_FREE, bias: {} },
    mozart: { name: '모차르트', table: 'moz', anchors: ANCHORS_FREE, bias: {} },
    beethoven: { name: '베토벤', table: 'bee', anchors: ANCHORS_FREE, bias: {} },
    schubert: { name: '슈베르트', table: 'sch', anchors: ANCHORS_FREE, bias: {} },
    chopin: { name: '쇼팽', table: 'cho', anchors: ANCHORS_FREE, bias: {} },
    liszt: { name: '리스트', table: 'cho', anchors: ANCHORS_FREE, bias: {} },  // 리스트 곡 풀(keywin.js)을 쓰고, 풀에서 못 만들 때만 쇼팽 생성기로 대신한다
    evans: { name: '빌 에반스', bias: { '1>4': 6, '4>0': 3, '2>5': 5, '5>1': 5, '0>2': 3, '0>5': 2, '0>3': 0.4, '3>4': 0.4, '0>4': 0.2, '5>3': 0.4 }, add: { major: { 0: [[2, 3]] }, minor: { 0: [[2, 2]] } } }
  };

  function styledMap(mode, styleId) {
    const base = NEXT[mode], st = STYLES[styleId];
    if (!st) return base;
    if (st.table) { // 베토벤 소나타 29곡 / 모차르트 소나타 21악장에서 잰 마디 간 도수 전이(%). 같은 화음 반복은 단조로워서 40%로 줄인다
      const tb = ({ bee: BEE_DATA, moz: MOZ_DATA, sch: SCH_DATA, cho: CHO_DATA, bach: BACH_DATA })[st.table].tr[mode], out = {};
      Object.keys(base).forEach(a => {
        out[a] = Object.keys(tb[a] || {}).map(Number).filter(b => b in base).map(b => [b, tb[a][b] * (b === +a ? 0.4 : 1)]);
      });
      return out;
    }
    const out = {};
    Object.keys(base).forEach(a => { out[a] = base[a].map(([b, w]) => [b, w * (st.bias[a + '>' + b] || 1)]); });
    const add = st.add && st.add[mode];
    if (add) Object.keys(add).forEach(a => {
      add[a].forEach(([b, w]) => { if (!out[a].some(x => x[0] === b)) out[a].push([b, w * (st.bias[a + '>' + b] || 1)]); });
    });
    return out;
  }

  function makeProgression(mode, rng, styleId) {
    const map = styledMap(mode, styleId);
    const AN = (STYLES[styleId] && STYLES[styleId].anchors) || ANCHORS;
    const idx = Object.keys(AN).map(Number).sort((a, b) => a - b);
    const prog = new Array(BARS).fill(0);
    idx.forEach(i => { prog[i] = AN[i]; });
    for (let k = 0; k < idx.length - 1; k++) {
      const i0 = idx[k], i1 = idx[k + 1];
      const steps = i1 - i0;
      if (steps === 1) continue;
      const cands = pathsBetween(map, AN[i0], AN[i1], steps);
      if (!cands.length) continue;
      const chosen = pickWeighted(cands, rng).path;
      for (let j = 0; j <= steps; j++) prog[i0 + j] = chosen[j];
    }
    return prog;
  }

  // ---- 보이싱 ----------------------------------------------------------
  // 닫힌 위치 3화음(근음/1전위/2전위) 후보. 최저음~최고음이 한 옥타브 안에 들어간다.
  function closedVoicings(tri, lo, hi) {
    const res = [];
    for (let inv = 0; inv < 3; inv++) {
      const order = [0, 1, 2].map(k => tri[(inv + k) % 3]);
      for (let o = 0; o <= 8; o++) {
        const bass = (o + 1) * 12 + LETTER_PC[order[0].li] + order[0].alter;
        const midis = [bass];
        for (let k = 1; k < 3; k++) {
          const prev = midis[k - 1];
          let m = prev + mod(pcOf(order[k]) - prev, 12);
          if (m === prev) m += 12;
          midis.push(m);
        }
        if (midis[0] >= lo && midis[2] <= hi) {
          res.push(order.map((n, k) => makePitch(n, midis[k])));
        }
      }
    }
    return res;
  }

  function chooseVoicing(cands, prev, center) {
    let best = null, bestCost = Infinity;
    cands.forEach(v => {
      let cost;
      if (prev) {
        cost = 0;
        for (let k = 0; k < 3; k++) cost += Math.abs(v[k].midi - prev[k].midi);
        cost += 2 * Math.abs(v[2].midi - prev[2].midi);
      } else {
        cost = Math.abs((v[0].midi + v[2].midi) / 2 - center);
      }
      if (cost < bestCost) { bestCost = cost; best = v; }
    });
    return best;
  }

  function pitchesInRange(tri, lo, hi) {
    const out = [];
    tri.forEach(n => {
      for (let m = lo; m <= hi; m++) {
        if (mod(m, 12) === pcOf(n)) out.push(makePitch(n, m));
      }
    });
    return out.sort((a, b) => a.midi - b.midi);
  }

  const RH_LO = 60, RH_HI = 84;
  const LH_LO = 40, LH_HI = 64;
  const LH_ROOT_LO = 40, LH_ROOT_HI = 55;

  // 오른손 선율: 같은 화음의 구성음 사이를 가까운 음으로 이동
  function makeMelody(chord, count, rng) {
    const top = chord[2];
    const ladder = pitchesInRange(
      chord.map(p => ({ li: p.li, alter: p.alter })),
      Math.max(RH_LO, chord[0].midi - 5),
      Math.min(RH_HI, top.midi + 9)
    );
    let idx = ladder.findIndex(p => p.midi === top.midi);
    if (idx < 0) idx = ladder.length - 1;
    let dir = rng() < 0.5 ? -1 : 1;
    const out = [];
    for (let i = 0; i < count; i++) {
      const opts = [];
      [-2, -1, 1, 2].forEach(d => {
        const t = idx + d;
        if (t < 0 || t >= ladder.length) return;
        let w = Math.abs(d) === 1 ? 3 : 1;
        if (Math.sign(d) === dir) w *= 2;
        opts.push({ d, w });
      });
      const pick = pickWeighted(opts, rng);
      dir = Math.sign(pick.d);
      idx += pick.d;
      out.push(ladder[idx]);
    }
    return out;
  }

  // ---- 악보 생성 -------------------------------------------------------

  function rightHandEvents(level, chord, rng) {
    const ev = (beat, dur, notes) => ({ beat, dur, notes });
    if (level === 1) return [ev(0, 3, chord)];
    if (level === 2) {
      const m = makeMelody(chord, 1, rng);
      return [ev(0, 2, chord), ev(2, 1, [m[0]])];
    }
    if (level === 3 || level === 4) {
      const m = makeMelody(chord, 2, rng);
      return [ev(0, 1, chord), ev(1, 1, [m[0]]), ev(2, 1, [m[1]])];
    }
    // 레벨 5: 첫 박은 4분음표 화음, 둘째·셋째 박은 4분음표 또는 8분음표 둘
    // 레벨 6: 첫 박도 8분음표 둘(첫 음이 화음)일 수 있다
    const eighths = [false, false, false];
    if (level === 5) {
      const opts = [[1], [2], [1, 2]];
      opts[Math.floor(rng() * opts.length)].forEach(b => { eighths[b] = true; });
    } else {
      let n;
      do {
        for (let b = 0; b < 3; b++) eighths[b] = rng() < 0.6;
        n = eighths.filter(Boolean).length;
      } while (n < 2);
    }
    let singles = 0;
    eighths.forEach((e, b) => { singles += b === 0 ? (e ? 1 : 0) : (e ? 2 : 1); });
    const mel = makeMelody(chord, singles, rng);
    let mi = 0;
    const evs = [];
    for (let b = 0; b < 3; b++) {
      if (!eighths[b]) {
        evs.push(ev(b, 1, b === 0 ? chord : [mel[mi++]]));
      } else {
        evs.push(ev(b, 0.5, b === 0 ? chord : [mel[mi++]]));
        evs.push(ev(b + 0.5, 0.5, [mel[mi++]]));
      }
    }
    return evs;
  }

  function leftHandEvents(level, tri, state, rng) {
    const ev = (beat, dur, notes) => ({ beat, dur, notes });
    if (level <= 3) {
      const v = chooseVoicing(closedVoicings(tri, LH_LO, LH_HI), state.lhChord, 52);
      state.lhChord = v;
      return [ev(0, 3, v)];
    }
    // 왈츠 반주: 근음 → 3음+5음 두 번. 근음은 직전 근음과 가까운 옥타브
    const rootPc = pcOf(tri[0]);
    let best = null;
    for (let m = LH_ROOT_LO; m <= LH_ROOT_HI; m++) {
      if (mod(m, 12) !== rootPc) continue;
      if (best === null || Math.abs(m - state.lhRoot) < Math.abs(best - state.lhRoot)) best = m;
    }
    state.lhRoot = best;
    const place = (n, below) => {
      let m = below + mod(pcOf(n) - below, 12);
      if (m === below) m += 12;
      return m;
    };
    const root = makePitch(tri[0], best);
    const third = makePitch(tri[1], place(tri[1], best));
    const fifth = makePitch(tri[2], place(tri[2], third.midi));
    if (level <= 5) {
      return [ev(0, 1, [root]), ev(1, 1, [third, fifth]), ev(2, 1, [third, fifth])];
    }
    const seq = [root, third, fifth, third, fifth, third];
    return seq.map((p, i) => ev(i * 0.5, 0.5, [p]));
  }



  // 코드 이름 (C, Dm, G7, Bdim, Fmaj7 ...). 7화음은 seventh=true일 때만 붙인다.
  function chordName(key, d, seventh) {
    const tri = triad(key, d);
    const sc = spellScale(key);
    const iv = x => mod(pcOf(x) - pcOf(tri[0]), 12);
    const third = iv(tri[1]), fifth = iv(tri[2]);
    const root = LETTERS[tri[0].li] + (tri[0].alter === 1 ? '♯' : tri[0].alter === -1 ? '♭' : tri[0].alter === 2 ? '𝄪' : tri[0].alter === -2 ? '♭♭' : '');
    const sev = seventh ? mod(pcOf(sc[(d + 6) % 7]) - pcOf(tri[0]), 12) : null;
    if (third === 4 && fifth === 7) return root + (sev === null ? '' : sev === 11 ? 'maj7' : '7');
    if (third === 3 && fifth === 7) return root + 'm' + (sev === null ? '' : sev === 11 ? '(maj7)' : '7');
    return root + (sev === null ? 'dim' : sev === 10 ? 'm7♭5' : 'dim7');
  }
  const STYLE_SEV = { bach: [], mozart: [4], beethoven: [4], schubert: [], chopin: [], liszt: [], evans: [0, 1, 2, 3, 4, 5] };

  // ---- 레벨 7: 작곡가 스타일 -----------------------------------------------
  // 3화음과 단순한 리듬을 벗어나, 작곡가별 대표적인 반주형·리듬·장식음을 흉내 낸다.
  // 실제 작품을 분석해서 옮긴 것이 아니라 그 어법을 규칙으로 만든 근사치다.
  const rest = (beat, dur) => ({ beat, dur, notes: [], rest: true });
  const evn = (beat, dur, notes) => ({ beat, dur, notes });
  // 셀: 양수 = 음표 길이, 음수 = 쉼표 길이
  function cellEvents(cell) {
    let b = 0;
    return cell.map(x => { const o = { beat: b, dur: Math.abs(x), rest: x < 0 }; b += Math.abs(x); return o; });
  }
  const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];

  function styleKit(key) {
    const sc = spellScale(key), sig = keySignature(key), minor = key.mode === 'minor';
    const ltLi = sc[6].li;
    // 단조의 V는 이끎음(7음)을 올린다
    let ov = null, extLis = null; // 마디 단위 임시 변화음(텐션)과 선율 후보 글자
    const alterOf = (li, d) => (ov && li in ov) ? ov[li] : (minor && d === 4 && li === ltLi) ? sig.alters[li] + 1 : sig.alters[li];
    const setOv = (o, lis) => { ov = o; extLis = lis; };
    const midiAt = (pos, alter) => (Math.floor(pos / 7) + 1) * 12 + LETTER_PC[mod(pos, 7)] + alter;
    const pit = (pos, d) => { const li = mod(pos, 7), alter = alterOf(li, d); return { li, alter, oct: Math.floor(pos / 7), midi: midiAt(pos, alter) }; };
    const tone = (li, d) => ({ li, alter: alterOf(li, d) });
    const L = d => ({ r: sc[d].li, t: sc[(d + 2) % 7].li, f: sc[(d + 4) % 7].li, s: sc[(d + 6) % 7].li, n: sc[(d + 1) % 7].li });
    const ninthOk = d => { const l = L(d); return mod(pcOf(tone(l.n, d)) - pcOf(tone(l.r, d)), 12) !== 1; };
    const posIn = (lo, hi, lis, d) => {
      const out = [];
      for (let p = 14; p < 70; p++) {
        if (!lis.includes(mod(p, 7))) continue;
        const m = midiAt(p, alterOf(mod(p, 7), d));
        if (m >= lo && m <= hi) out.push(p);
      }
      return out;
    };
    const posOf = pp => pp.oct * 7 + pp.li;
    // 화음 구성음 글자 집합. use: tri(3화음) / sev(7화음) / ext(7화음+9음)
    const lisFor = (d, use) => {
      const l = L(d);
      if (use === 'tri') return [l.r, l.t, l.f];
      if (use === 'sev') return [l.r, l.t, l.f, l.s];
      if (extLis) return extLis;
      return [l.t, l.f, l.s].concat(ninthOk(d) ? [l.n] : [l.r], [l.r]);
    };
    // 아래부터 쌓아 올리는 보이싱 (tones[0]이 최저음). 손 길이 때문에 최저음~최고음은 9도(14반음) 이내.
    const MAX_SPAN = 14;
    const stack = (tones, center, lo, hi) => {
      let best = null, bc = Infinity;
      for (let m = lo; m <= hi; m++) {
        if (mod(m, 12) !== pcOf(tones[0])) continue;
        const mids = [m];
        for (let k = 1; k < tones.length; k++) {
          const prev = mids[k - 1];
          let x = prev + mod(pcOf(tones[k]) - prev, 12);
          if (x === prev) x += 12;
          mids.push(x);
        }
        if (mids[mids.length - 1] > hi || mids[mids.length - 1] - mids[0] > MAX_SPAN) continue;
        const cost = Math.abs(mids.reduce((a, b) => a + b, 0) / mids.length - center);
        if (cost < bc) { bc = cost; best = mids; }
      }
      return best ? tones.map((n, k) => makePitch(n, best[k])) : null;
    };
    const perms = a => a.length <= 1 ? [a] : a.flatMap((x, i) => perms(a.slice(0, i).concat(a.slice(i + 1))).map(p => [x].concat(p)));
    const voice = (tones, center, lo, hi, permute) => {
      let r = stack(tones, center, lo, hi);
      if (r) return r;
      if (permute) { // 쌓는 순서를 바꿔서 9도 안에 들어가는 배치를 찾는다
        let bestR = null, bc = Infinity;
        perms(tones).forEach(p => {
          const v = stack(p, center, lo, hi);
          if (v) { const c = Math.abs(v.reduce((a, x) => a + x.midi, 0) / v.length - center); if (c < bc) { bc = c; bestR = v; } }
        });
        if (bestR) return bestR;
      }
      r = stack(tones, center, lo - 5, hi + 3);
      if (r) return r;
      return tones.length > 2 ? voice(tones.slice(0, -1), center, lo, hi, permute) : null; // 안 들어가면 맨 위 음을 뺀다
    };
    // 근음: 범위 안에서 near에 가장 가까운 곳
    const rootNear = (d, lo, hi, near) => {
      const t = tone(L(d).r, d);
      let best = null;
      for (let m = lo; m <= hi; m++) {
        if (mod(m, 12) !== pcOf(t)) continue;
        if (best === null || Math.abs(m - near) < Math.abs(best - near)) best = m;
      }
      return makePitch(t, best);
    };
    // 어떤 음 위(아래)에서 가장 가까운 화음 구성음
    const above = (t, below) => { let m = below + mod(pcOf(t) - below, 12); if (m === below) m += 12; return makePitch(t, m); };
    // 반음 아래 접근음 (겹임시표가 생기면 온음계 아래음으로 대체)
    const approach = (target, d) => {
      const li = mod(target.li - 1, 7), m = target.midi - 1;
      let a = mod(m - LETTER_PC[li], 12); if (a > 6) a -= 12;
      if (Math.abs(a) <= 1) return makePitch({ li, alter: a }, m);
      return pit(posOf(target) - 1, d);
    };
    return { setOv, sc, sig, minor, alterOf, pit, tone, L, ninthOk, posIn, posOf, lisFor, voice, rootNear, above, approach, midiAt };
  }

  // 한 줄 선율: 박 위의 소리는 화음 구성음, 사이 소리는 음계 경과음/이웃음 (선택적으로 반음 접근음)
  function melodyLine(slots, d, lis, lo, hi, st, rng, kit, chroma) {
    const cand = kit.posIn(lo, hi, lis, d);
    const all = kit.posIn(lo, hi, [0, 1, 2, 3, 4, 5, 6], d);
    const loP = all[0], hiP = all[all.length - 1];
    let cur = st.rhPos, dir = st.dir || (rng() < 0.5 ? -1 : 1);
    const pos = new Array(slots.length).fill(null);
    slots.forEach((s, i) => {
      if (!s.strong) return;
      const target = cur + dir * (rng() < 0.55 ? 1 : 2);
      let opts = cand.filter(p => Math.abs(p - cur) <= 5).map(p => ({ p, w: Math.exp(-Math.abs(p - target) / 1.4) * (p === cur ? 0.35 : 1) }));
      if (!opts.length) opts = [{ p: cand.reduce((a, b) => Math.abs(b - cur) < Math.abs(a - cur) ? b : a), w: 1 }];
      const p = pickWeighted(opts, rng).p;
      if (p > cur) dir = 1; else if (p < cur) dir = -1;
      if (p >= hiP - 2) dir = -1;
      if (p <= loP + 2) dir = 1;
      if (rng() < 0.22) dir = -dir;
      pos[i] = p; cur = p;
    });
    let prev = st.rhPos;
    for (let i = 0; i < slots.length; i++) {
      if (pos[i] !== null) { prev = pos[i]; continue; }
      let j = i; while (j < slots.length && pos[j] === null) j++;
      const m = j - i;
      let B = j < slots.length ? pos[j] : Math.max(loP, Math.min(hiP, prev + (dir || 1) * (m + 1)));
      for (let k = 1; k <= m; k++) {
        let t = Math.round(prev + (B - prev) * k / (m + 1));
        if (t === (k === 1 ? prev : pos[i + k - 2])) t = (k === 1 ? prev : pos[i + k - 2]) + (k % 2 ? 1 : -1);
        t = Math.max(loP, Math.min(hiP, t));
        pos[i + k - 1] = t;
      }
      i = j - 1;
      prev = pos[j - 1];
    }
    const out = pos.map(p => kit.pit(p, d));
    if (chroma) {
      for (let i = 0; i < slots.length - 1; i++) {
        if (!slots[i].strong && slots[i + 1].strong && rng() < chroma) {
          const a = kit.approach(out[i + 1], d);
          if (a.midi !== out[i + 1].midi && (i === 0 || a.midi !== out[i - 1].midi)) out[i] = a;
        }
      }
    }
    st.rhPos = pos[pos.length - 1]; st.dir = dir;
    return out;
  }

  function lineEvents(cell, c, use, lo, hi, chroma) {
    const items = cellEvents(cell);
    const nn = items.filter(it => !it.rest);
    const slots = nn.map((it, k) => ({ strong: it.beat % 1 === 0 || k === 0 }));
    const pits = melodyLine(slots, c.d, c.kit.lisFor(c.d, use), lo, hi, c.st, c.rng, c.kit, chroma);
    let k = 0;
    return items.map(it => it.rest ? rest(it.beat, it.dur) : evn(it.beat, it.dur, [pits[k++]]));
  }

  const useFor = (d, sevDegs) => sevDegs.includes(d) ? 'sev' : 'tri';

  // ---- 바흐: 푸가식 2성 대위법 ------------------------------------------------
  // 주제(subject)는 화음 구성음에서 시작하는 음계 위 윤곽(음계 단계 오프셋)으로 정의하고,
  // 마디마다 그 마디의 화음에 맞춰 옮긴다(= 시퀀스). 한 곡에서 주제는 하나이며,
  // 두 성부가 번갈아 주제를 제시하고(제시부/응답), 반진행(전위)·스트레토(1박 뒤 모방)·종지 질주로 이어진다.
  const BACH_SUBJECTS = [
    { dur: [0.5, 0.5, 0.5, 0.5, 0.25, 0.25, 0.25, 0.25], off: [0, 1, 2, 1, 0, -1, 0, 2] },
    { dur: [0.5, 0.25, 0.25, 0.5, 0.5, 0.25, 0.25, 0.25, 0.25], off: [0, 1, 2, 4, 3, 2, 3, 4, 3] },
    { dur: [0.25, 0.25, 0.25, 0.25, 0.5, 0.5, 0.5, 0.5], off: [0, 2, 4, 2, 4, 3, 2, 1] },
    { dur: [1, 0.5, 0.5, 0.5, 0.25, 0.25], off: [0, 2, 1, 0, -1, 0] }
  ];

  function subjectEvents(subj, inv, startPos, d, kit, use, lo, hi) {
    const lis = kit.lisFor(d, use);
    const ctPos = kit.posIn(lo, hi, lis, d);
    const all = kit.posIn(lo, hi, [0, 1, 2, 3, 4, 5, 6], d);
    let t = 0;
    return subj.dur.map((du, i) => {
      const beat = t; t += du;
      let p = startPos + (inv ? -1 : 1) * subj.off[i];
      if (beat % 1 === 0) { // 박 위에서는 화음 구성음으로 맞춘다
        const near = ctPos.filter(x => Math.abs(x - p) <= 1).sort((a, b) => Math.abs(a - p) - Math.abs(b - p))[0];
        if (near !== undefined) p = near;
      }
      p = Math.max(all[0], Math.min(all[all.length - 1], p));
      return evn(beat, du, [kit.pit(p, d)]);
    });
  }

  function soundAt(evs, t) {
    const e = evs.find(x => !x.rest && x.notes.length && x.beat <= t + 1e-9 && t < x.beat + x.dur - 1e-9);
    return e ? e.notes[0].midi : null;
  }

  function counterpointCost(rh, lh, prev, N) {
    let cost = 0, last = prev;
    for (let t = 0; t < N; t += 0.25) {
      const a = soundAt(rh, t), b = soundAt(lh, t);
      if (a === null || b === null) continue;
      if (b >= a) cost += 100;
      if (a - b > 31) cost += 4;
      if (t % 1 === 0) {
        const ic = mod(a - b, 12);
        if ([1, 2, 6, 10, 11].includes(ic)) cost += 10;
        if (ic === 5) cost += 5;
        if (a === b) cost += 30;
        if (last && (ic === 0 || ic === 7) && mod(last.a - last.b, 12) === ic && (a - last.a) * (b - last.b) > 0) cost += 40;
        last = { a, b };
      }
    }
    return { cost, last };
  }

  function barBach(c) {
    const { d, idx, kit, rng, N } = c;
    const st = c.st;
    if (!st.v) {
      st.v = { rh: { rhPos: 7 * 5 + 4, dir: 1 }, lh: { rhPos: 7 * 3 + 3, dir: -1 } };
      const pool = BACH_DATA.subj && BACH_DATA.subj[N];
      if (pool && pool.length && rng() < 0.8) st.subj = pick(pool, rng); // 평균율 푸가·인벤션 첫 주제에서 뽑은 것
      else { const sj = pick(BACH_SUBJECTS, rng); st.subj = N === 4 ? { dur: sj.dur.concat([0.5, 0.5]), off: sj.off.concat([2, 1]) } : sj; }
      st.prevPair = null;
    }
    const cc = colorChord(c, BACH_DATA.cq);
    const ii7 = !cc.ov && d === 1 && !kit.minor && rng() < 0.5; // ii는 m7로 (Bach의 ii–V)
    const use = cc.use === 'tri' && ii7 ? 'sev' : cc.use;
    const isPedal = idx >= BARS - 5 && idx <= BARS - 2;
    let barChord = cc.chord || (ii7 ? rootSym(kit, d) + 'm7' : null);
    if (isPedal && d !== 4) barChord = (barChord || triLabel(kit, d)) + '/' + rootSym(kit, 4); // 딸림음 페달 위의 화음: 예) C/G
    const RH = [64, 86], LH = [38, 64];
    const phrase = Math.floor(idx / 4), k = idx % 4;
    const leader = phrase % 2 === 0 ? 'rh' : 'lh';
    const other = leader === 'rh' ? 'lh' : 'rh';
    const rangeOf = h => h === 'rh' ? RH : LH;
    const centerOf = h => h === 'rh' ? 72 : 50;
    const startFor = h => { // 주제 시작음: 이 마디 화음의 근음 또는 3음 (그 성부의 중심 근처)
      const l = kit.L(d), [lo, hi] = rangeOf(h);
      const ps = kit.posIn(lo + 2, hi - 9, [rng() < 0.7 ? l.r : l.t], d);
      return ps.reduce((a, b) => Math.abs(kit.midiAt(b, 0) - centerOf(h)) < Math.abs(kit.midiAt(a, 0) - centerOf(h)) ? b : a);
    };
    const counter = h => { // 반대 성부: 8분음표 자유 대위선율
      const [lo, hi] = rangeOf(h);
      // 실측한 성부 리듬·음정(오른손 성부/왼손 성부 따로)으로 자유 대위선율을 만든다
      return dataRH({ ...c, st: st.v[h] }, BACH_DATA, kit.lisFor(d, use), false, 0, 0,
        { vs: st.v[h], lo, hi, cen: h === 'rh' ? 72 : 50, rc: h === 'rh' ? 'rc' : 'lrc', iv: h === 'rh' ? 'iv' : 'liv' });
    };
    const subjectIn = (h, inv) => {
      const [lo, hi] = rangeOf(h);
      return subjectEvents(st.subj, inv, startFor(h), d, kit, use, lo, hi);
    };
    const cadence = (h) => { // 종지 질주: 16분음표 음계/아르페지오 + 긴 음
      const [lo, hi] = rangeOf(h);
      return lineEvents([0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, N - 2], { ...c, st: st.v[h] }, use, lo, hi, 0);
    };
    const pedalOrWalk = h => {
      const [lo, hi] = rangeOf(h);
      if (rng() < 0.5) {
        const r = h === 'lh' ? kit.rootNear(d, 36, 52, st.lhRoot || 46) : kit.rootNear(d, 64, 75, 70);
        if (h === 'lh') st.lhRoot = r.midi;
        return [evn(0, N, [r])];
      }
      return lineEvents(new Array(N).fill(1), { ...c, st: st.v[h] }, use, lo, hi, 0);
    };

    const build = () => {
      const out = { rh: null, lh: null };
      if (idx === 0) {
        out[leader] = subjectIn(leader, false);
        out[other] = [rest(0, N)];
        return out;
      }
      if (isPedal) { // 끝나기 전 4마디: 으뜸음 대신 딸림음(V)을 왼손 저음에 붙들고 위에서 화음이 바뀌며 긴장을 쌓는다
        const pr = kit.rootNear(4, 36, 50, st.pedalMidi || 43);
        st.pedalMidi = pr.midi;
        const pk = idx - (BARS - 5); // 0..3
        out.lh = pk < 2 ? (N === 4 ? [evn(0, 2, [pr]), evn(2, 2, [pr])] : Array.from({ length: N }, (_, i) => evn(i, 1, [pr])))
          : Array.from({ length: N * 2 }, (_, i) => evn(i * 0.5, 0.5, [pr])); // 뒤 두 마디는 8분음표로 두드려 긴장을 높인다
        out.rh = pk === 3 ? cadence('rh') : (pk % 2 === 0 ? subjectIn('rh', false) : counter('rh'));
        return out;
      }
      let tex = ['state', 'answer', null, 'cadence'][k];
      if (tex === null) tex = pick(['contrary', 'stretto', 'sequence'], rng);
      if (idx === BARS - 2) tex = 'cadence';
      if (tex === 'state') { out[leader] = subjectIn(leader, false); out[other] = counter(other); }
      else if (tex === 'answer') { out[other] = subjectIn(other, rng() < 0.3); out[leader] = counter(leader); }
      else if (tex === 'sequence') { out[leader] = subjectIn(leader, false); out[other] = counter(other); }
      else if (tex === 'contrary') { out[leader] = subjectIn(leader, false); out[other] = subjectIn(other, true); }
      else if (tex === 'stretto') {
        out[leader] = subjectIn(leader, false);
        const f = subjectIn(other, false).filter(x => x.beat < 2).map(x => ({ ...x, beat: x.beat + (N - 2), dur: Math.min(x.dur, 2 - x.beat) }));
        out[other] = [rest(0, N - 2)].concat(f);
      } else { out[leader] = cadence(leader); out[other] = pedalOrWalk(other); }
      return out;
    };

    let best = null;
    for (let tries = 0; tries < 40; tries++) {
      const saved = JSON.stringify(st.v);
      const cand = build();
      let { cost, last } = counterpointCost(cand.rh, cand.lh, st.prevPair, N);
      for (const h of ['rh', 'lh']) {
        const ev = cand[h].filter(e => !e.rest && e.notes && e.notes.length);
        for (let j = 0; j + 2 < ev.length; j++) {
          const m = ev[j].notes[ev[j].notes.length - 1].midi;
          if (m === ev[j + 1].notes[ev[j + 1].notes.length - 1].midi && m === ev[j + 2].notes[ev[j + 2].notes.length - 1].midi) { cost += 1; break; }
        }
      }
      if (!best || cost < best.cost) best = { cand, cost, last, v: JSON.stringify(st.v) };
      if (cost === 0) break;
      st.v = JSON.parse(saved); // 실패한 시도는 성부 상태를 되돌리고 다시
    }
    st.v = JSON.parse(best.v);
    st.prevPair = best.last;
    const lastLh = best.cand.lh.filter(x => !x.rest && x.notes.length).pop();
    if (lastLh) st.lhRoot = lastLh.notes[0].midi;
    kit.setOv(null, null);
    return barChord ? { ...best.cand, chord: barChord } : best.cand;
  }

  // 모차르트: 우아한 질문-대답 악구 + 다양한 반주형. 장조 곡이라도 곳곳에서 병행 단조(♭3·♭6)의 그늘과
  // 반음계로 미끄러지는 선율(‘구렁이 담 넘어가듯’)이 살짝 끼어들었다가 다시 밝게 풀린다.
  function triLabel(kit, d) {
    const l = kit.L(d), r = kit.tone(l.r, d), t = kit.tone(l.t, d), f = kit.tone(l.f, d);
    const iv = x => mod(pcOf(x) - pcOf(r), 12);
    return rootSym(kit, d) + (iv(t) === 4 && iv(f) === 7 ? '' : iv(t) === 3 && iv(f) === 7 ? 'm' : 'dim');
  }
  // 반음계 하행: 온음 간격 사이에는 올린 아랫음(예: D–C♯–C)을 끼워 넣는다
  function chromDown(kit, d, p0, count) {
    const out = [];
    let p = p0;
    while (out.length < count) {
      const top = kit.pit(p, d), lo = kit.pit(p - 1, d);
      out.push(top);
      if (out.length >= count) break;
      if (top.midi - lo.midi === 2) {
        out.push(top.alter > 0 ? { li: top.li, alter: top.alter - 1, oct: top.oct, midi: top.midi - 1 }
          : { li: lo.li, alter: lo.alter + 1, oct: lo.oct, midi: lo.midi + 1 });
      }
      p--;
    }
    return out.slice(0, count);
  }
  const OKDUR = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

  function barMozart(c) {
    const { d, dn, idx, kit, st, rng, N, comp } = c;
    const l = kit.L(d);
    const minorKey = kit.minor;
    // 곡 전체에서 어두워지는 마디를 미리 고른다 (딸림화음·끝 부분은 제외)
    if (!st.shade) {
      st.shade = {};
      const cand = [2, 3, 5, 6, 9, 10, 11, 13];
      cand.forEach(i => { if (rng() < 0.32) st.shade[i] = true; });
      if (Object.keys(st.shade).length < 2) { st.shade[pick([2, 3, 5], rng)] = true; st.shade[pick([9, 10, 11], rng)] = true; }
    }
    const shaded = !!st.shade[idx] && idx <= 13;
    let ov = null, label = null;
    if (shaded && !minorKey && d !== 4 && [2, 5].every(k => kit.sig.alters[kit.sc[k].li] > -1)) {
      ov = {};
      [2, 5].forEach(k => { const li = kit.sc[k].li; ov[li] = kit.sig.alters[li] - 1; });
      kit.setOv(ov, [l.r, l.t, l.f, l.t]);
      label = triLabel(kit, d);
    }
    const chrom = shaded && (d === 4 ? rng() < 0.35 : rng() < 0.7);
    // 실측: 모차르트의 V는 장조에서 약 55%만 7화음, 단조에서는 약 30%. 그 밖의 화음은 거의 3화음
    const sevV = d === 4 && rng() < (dn === 0 ? MOZ_DATA.cq[minorKey ? 'm' : 'M'].VI : MOZ_DATA.cq[minorKey ? 'm' : 'M'].V * 0.85);
    if (d === 4 && !label) label = rootSym(kit, d) + (sevV ? '7' : '');
    // ---- 오른손 ----
    let rh;
    const lo = 60, hi = 84;
    const nearCt = () => {
      const ps = kit.posIn(lo, hi, kit.lisFor(d, 'tri'), d);
      return ps.reduce((a, b) => Math.abs(b - st.rhPos) < Math.abs(a - st.rhPos) ? b : a);
    };
    const settle = (arr, nBeat) => { // 마지막 음을 화음 구성음에 길게 얹는다
      const ps = kit.posIn(lo, hi, kit.lisFor(d, 'tri'), d);
      const lastMidi = arr[arr.length - 1].midi;
      const tgt = ps.reduce((a, b) => Math.abs(kit.pit(b, d).midi - lastMidi) < Math.abs(kit.pit(a, d).midi - lastMidi) ? b : a);
      return kit.pit(tgt, d);
    };
    const chromRh = !chrom ? null : (() => {
      const start = (() => { const ps = kit.posIn(70, 84, kit.lisFor(d, 'tri'), d); return ps.length ? ps[Math.floor(rng() * ps.length)] : nearCt(); })();
      const opts = [];
      (rng() < 0.25 ? [0.25] : [0.5]).forEach(du => { for (let k = 3; k <= (du === 0.25 ? 6 : 9); k++) { const rem = N - k * du; if (rem >= 1 && OKDUR.includes(rem)) opts.push({ du, k }); } });
      const o = pick(opts, rng) || { du: 0.5, k: 2 };
      const line = chromDown(kit, d, start, o.k);
      if (line.some((p, i) => i && p.midi === line[i - 1].midi)) return null; // 같은 음이 겹치면 이 방식은 접는다
      const rh2 = line.map((p, i) => evn(i * o.du, o.du, [p]));
      const fin = settle(line);
      if (fin.midi === line[line.length - 1].midi) return null;
      rh2.push(evn(o.k * o.du, N - o.k * o.du, [fin]));
      st.rhPos = start - 3;
      return rh2;
    })();
    if (chromRh) { rh = chromRh; st.rhP = st.rhPos; st.rhIv = 0; st.rhRep = 0; } else {
      const kind = pickWeighted([{ k: 'data', w: 7 }, { k: 'run', w: idx % 4 === 3 ? 2 : 0.7 }, { k: 'arp', w: 1 }, { k: 'turn', w: 0.8 }, { k: 'trill', w: d === 4 ? 1.5 : 0 }, { k: 'sigh', w: 1 }], rng).k;
      const ps = kit.posIn(lo, hi, [0, 1, 2, 3, 4, 5, 6], d);
      const p0 = nearCt();
      const clampP = p => Math.max(ps[0], Math.min(ps[ps.length - 1], p));
      if (kind === 'run' && N >= 2) { // 16분음표 음계 질주 후 안착
        const dir = (st.dir || 1) * (rng() < 0.6 ? 1 : -1);
        const k = N >= 3 ? 8 : 4, rem = N - k * 0.25;
        const pS = dir > 0 ? Math.min(p0, ps[ps.length - 1] - (k - 1)) : Math.max(p0, ps[0] + (k - 1)); // 끝에 닿아 같은 음이 반복되지 않게 시작점을 당긴다
        const seq = Array.from({ length: k }, (_, i) => kit.pit(clampP(pS + dir * i), d));
        rh = seq.map((p, i) => evn(i * 0.25, 0.25, [p]));
        if (OKDUR.includes(rem)) rh.push(evn(k * 0.25, rem, [settle(seq)]));
        else rh = null;
        st.rhPos = p0 + dir * k;
      } else if (kind === 'arp') { // 분산화음 상행/하행 (도미솔도)
        const chordPs = kit.posIn(lo, hi, kit.lisFor(d, 'tri'), d);
        const up = rng() < 0.6, seq = [];
        const j0 = Math.max(0, chordPs.indexOf(p0));
        const i0 = up ? Math.min(j0, chordPs.length - 4) : Math.max(j0, 3);
        for (let i = 0; i < 4; i++) seq.push(chordPs[Math.max(0, Math.min(chordPs.length - 1, i0 + (up ? i : -i)))]);
        rh = seq.map((p, i) => evn(i * 0.5, 0.5, [kit.pit(p, d)]));
        const rem = N - 2;
        if (rem >= 1 && OKDUR.includes(rem)) rh.push(evn(2, rem, [kit.pit(seq[3], d)])); else rh = null;
        st.rhPos = seq[3];
      } else if (kind === 'turn') { // 꾸밈음(턴) + 긴 음
        const seq = [p0, p0 + 1, p0, p0 - 1, p0].map(clampP);
        rh = seq.map((p, i) => evn(i * 0.25 + (i === 4 ? 0 : 0), i === 4 ? N - 1 : 0.25, [kit.pit(p, d)]));
        rh = [evn(0, 0.75, [kit.pit(p0, d)])].concat(seq.slice(1).map((p, i) => evn(0.75 + i * 0.25, i === 3 ? N - 1.5 : 0.25, [kit.pit(p, d)])));
        if (!OKDUR.includes(N - 1.5)) rh = null;
        st.rhPos = p0;
      } else if (kind === 'trill' && d === 4) {
        const a = kit.pit(p0, d), u = kit.pit(p0 + 1, d);
        rh = [0, 1, 2, 3].map(i => evn(i * 0.25, 0.25, [i % 2 ? u : a])).concat([evn(1, N - 1, [a])]);
        st.rhPos = p0;
      } else if (kind === 'sigh') { // 한숨(앞꾸밈음식 하행 2도) 악구
        const hiP = clampP(p0 + 1);
        const a = kit.pit(hiP, d), b = kit.pit(clampP(p0), d);
        const sig = comp ? [evn(0, 1, [a]), evn(1, 0.5, [b])] : [evn(0, 1.5, [a]), evn(1.5, 0.5, [b])];
        const used = comp ? 1.5 : 2, rem = N - used;
        rh = rem >= 0.5 && OKDUR.includes(rem) ? sig.concat([evn(used, rem, [kit.pit(clampP(p0 - 1), d)])]) : null;
        st.rhPos = p0 - 1;
      }
      if (!rh) rh = dataRH(c, MOZ_DATA, kit.lisFor(d, d === 4 && sevV ? 'sev' : 'tri'), idx % 4 === 3, 0.02, 0.25);
      else { st.rhP = st.rhPos; st.rhIv = 0; st.rhRep = 0; } // 장식음형 뒤에도 선율이 끊기지 않게 이어 준다
    }
    // ---- 왼손 ---- (실측 반주형 비율)
    const lh = dataLH(c, MOZ_DATA, { lo: 38, hi: 52, phraseEnd: idx % 4 === 3, force: null });
    kit.setOv(null, null);
    return label ? { rh, lh, chord: label } : { rh, lh };
  }

  // 베토벤: 짧은 동기(motif)를 만들어 시퀀스로 발전시킨다. 마디마다 반주 질감(옥타브, 북소리 베이스,
  // 트레몰로, 당김음 화음, 양손 유니즌, 총휴지)을 바꾸고, 악구 끝은 질주/화음 타격으로 맺는다.
  const BEE_MOTIFS = {
    leap: N => ({ dur: N >= 3 ? [1, 0.5, 0.5, N - 2] : [1, 0.5, 0.5], off: N >= 3 ? [0, 4, 3, 2] : [0, 4, 3] }),
    stepwise: N => ({ dur: N >= 3 ? [1, 1, N - 2] : [1, 1], off: N >= 3 ? [0, 1, 2] : [0, 1] }),
    rocket: N => ({ dur: [0.25, 0.25, 0.25, 0.25, N - 1], off: [0, 2, 4, 7, 7] }),
    fanfare: N => ({ dur: N >= 3 ? [0.75, 0.25, 0.75, 0.25, N - 2] : [0.75, 0.25, 0.75, 0.25], off: N >= 3 ? [0, 2, 1, 3, 4] : [0, 2, 1, 3] }),
    sync: N => ({ dur: [-0.5].concat(new Array(N - 1).fill(1), [0.5]), off: [null].concat(new Array(N - 1).fill(0).map((_, i) => 2 * i), [N === 2 ? 2 : 2 * (N - 1)]) }),
    turn: N => ({ dur: N >= 3 ? [0.5, 0.5, 0.5, 0.5, N - 2] : [0.5, 0.5, 0.5, 0.5], off: N >= 3 ? [0, 1, 0, -1, 0] : [0, 1, 0, -1] }),
    scale: N => ({ dur: N >= 3 ? [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, N - 2] : [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25], off: N >= 3 ? [0, 1, 2, 3, 4, 5, 6, 7, 7] : [0, 1, 2, 3, 4, 5, 6, 7] }),
    lilt: () => ({ dur: [1, 0.5, 1, 0.5], off: [0, 1, 2, 1] }),
    drive: () => ({ dur: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5], off: [0, 2, 1, 3, 2, 4] })
  };

  function motifEvents(m, startPos, inv, d, kit, lis, lo, hi) {
    const ct = kit.posIn(lo, hi, lis, d);
    const all = kit.posIn(lo, hi, [0, 1, 2, 3, 4, 5, 6], d);
    let b = 0, prevP = null, prevOff = null;
    return m.dur.map((du, i) => {
      const beat = b; b += Math.abs(du);
      if (du < 0) return rest(beat, -du);
      let p = startPos + (inv ? -1 : 1) * m.off[i];
      if (beat % 1 === 0) {
        const cand = ct.filter(x => Math.abs(x - p) <= 1).sort((a, b2) => Math.abs(a - p) - Math.abs(b2 - p));
        // 동기가 다른 음을 가리키는데 화음음에 맞추다 같은 음이 되면, 다른 후보로 비켜 간다
        const near = (prevP !== null && m.off[i] !== prevOff ? cand.find(x => x !== prevP) : null) || cand[0];
        if (near !== undefined) p = near;
      }
      if (prevP !== null && p === prevP && m.off[i] !== prevOff) p += (m.off[i] > prevOff ? 1 : -1) * (inv ? -1 : 1);
      prevP = p; prevOff = m.off[i];
      const top = all[all.length - 1], bot = all[0]; // 범위를 넘으면 접어서 되돌린다 (같은 음이 반복되지 않도록)
      if (p > top) p = Math.max(bot, top - (p - top));
      if (p < bot) p = Math.min(top, bot + (bot - p));
      return evn(beat, du, [kit.pit(p, d)]);
    });
  }

  // ---- 베토벤 피아노 소나타 MIDI 29개(연주 시퀀스)에서 측정한 통계 -----------------------------------
  // tr: 마디 단위 도수 전이 확률(%), lh: 박자 그룹별 왼손 반주형 비율(%), rc: 한 박(맥박) 안의 오른손 리듬 셀 전이,
  // iv: 오른손 선율의 음계 도수 이동 확률(직전 음 길이·직전 방향별). 조성은 상대 도수로 환산해서 쟀다.
  const BEE_DATA = { stay: 2.2,"cq":{"M":{"V":0.58,"VI":0.64,"I4":0.48,"ii5":0.45,"ivm":0.26},"m":{"V":0.48,"VI":0.53,"iv":0.09}},"tr":{"major":{"0":{"0":51.4,"1":7.0,"2":3.6,"3":17.8,"4":15.2,"5":5.0},"1":{"0":41.4,"1":18.5,"2":3.6,"3":7.9,"4":23.2,"5":5.3},"2":{"0":32.1,"1":10.3,"2":6.1,"3":18.8,"4":24.8,"5":7.9},"3":{"0":52.5,"1":8.5,"2":3.1,"3":18.2,"4":12.8,"5":4.9},"4":{"0":49.6,"1":5.9,"2":6.9,"3":12.7,"4":18.8,"5":6.1},"5":{"0":25.9,"1":12.7,"2":8.8,"3":11.4,"4":26.3,"5":14.9}},"minor":{"0":{"0":52.6,"1":4.8,"2":5.0,"3":11.3,"4":19.0,"5":7.3},"1":{"0":31.2,"1":14.6,"2":5.2,"3":8.3,"4":34.4,"5":6.2},"2":{"0":24.0,"1":4.7,"2":20.9,"3":15.5,"4":11.6,"5":23.3},"3":{"0":30.3,"1":6.4,"2":10.8,"3":27.5,"4":17.1,"5":8.0},"4":{"0":50.5,"1":3.2,"2":3.5,"3":12.4,"4":20.7,"5":9.7},"5":{"0":21.8,"1":2.7,"2":11.1,"3":12.0,"4":13.3,"5":39.1}}},"lh":{"g24":{"pedal_note":12.8,"pedal_oct":3.5,"pedal_chord":5.1,"pedal_dyad":5.7,"broken_chord":17.3,"alberti":2.9,"wide_broken":10.7,"scalar":10.9,"dyads_rep":9.9,"chord_rep":3.7,"oct_rep":2.6,"oct_broken":4.6,"tremolo":2.3,"repeat":1.4,"bass_chord":2.9,"rest":3.8},"g68":{"pedal_note":7.1,"pedal_oct":1.4,"pedal_chord":5.1,"pedal_dyad":1.7,"broken_chord":12.7,"wide_broken":16.1,"scalar":7.1,"dyads_rep":6.7,"chord_rep":24.6,"oct_rep":6.5,"tremolo":0.7,"repeat":9.1,"bass_chord":0.1,"rest":1.0},"g34":{"pedal_note":17.6,"pedal_oct":8.5,"pedal_chord":6.8,"pedal_dyad":9.8,"broken_chord":3.8,"alberti":10.7,"wide_broken":4.1,"scalar":19.2,"dyads_rep":5.2,"chord_rep":1.2,"oct_rep":3.0,"oct_broken":0.3,"tremolo":2.4,"repeat":1.4,"bass_chord":0.3,"rest":5.7},"g44":{"pedal_note":9.5,"pedal_oct":5.4,"pedal_chord":7.8,"pedal_dyad":2.6,"broken_chord":11.5,"alberti":5.6,"wide_broken":11.5,"scalar":9.4,"dyads_rep":11.4,"chord_rep":5.9,"oct_rep":4.2,"oct_broken":3.9,"tremolo":6.2,"repeat":1.4,"bass_chord":0.1,"rest":3.7}},"rc":{"q":{"1":{"START":{"0":0.3827,"0.1.2.3":0.2315,"0.2":0.1694,"t-":0.0511,"t2":0.0239,"r-":0.0374,"t1.2.3":0.054,"0.2.3":0.0305,"0.3":0.0168,"t2.3":0.0027},"0":{"0":0.3827,"0.1.2.3":0.2315,"0.2":0.1694,"t-":0.0511,"t2":0.0239,"r-":0.0374,"t1.2.3":0.054,"0.2.3":0.0305,"0.3":0.0168,"t2.3":0.0027},"0.1.2.3":{"0":0.3827,"0.1.2.3":0.2315,"0.2":0.1694,"t-":0.0511,"t2":0.0239,"r-":0.0374,"t1.2.3":0.054,"0.2.3":0.0305,"0.3":0.0168,"t2.3":0.0027},"0.2":{"0":0.3827,"0.1.2.3":0.2315,"0.2":0.1694,"t-":0.0511,"t2":0.0239,"r-":0.0374,"t1.2.3":0.054,"0.2.3":0.0305,"0.3":0.0168,"t2.3":0.0027},"t-":{"0":0.3827,"0.1.2.3":0.2315,"0.2":0.1694,"t-":0.0511,"t2":0.0239,"r-":0.0374,"t1.2.3":0.054,"0.2.3":0.0305,"0.3":0.0168,"t2.3":0.0027},"t2":{"0":0.3827,"0.1.2.3":0.2315,"0.2":0.1694,"t-":0.0511,"t2":0.0239,"r-":0.0374,"t1.2.3":0.054,"0.2.3":0.0305,"0.3":0.0168,"t2.3":0.0027},"r-":{"0":0.3827,"0.1.2.3":0.2315,"0.2":0.1694,"t-":0.0511,"t2":0.0239,"r-":0.0374,"t1.2.3":0.054,"0.2.3":0.0305,"0.3":0.0168,"t2.3":0.0027},"t1.2.3":{"0":0.3827,"0.1.2.3":0.2315,"0.2":0.1694,"t-":0.0511,"t2":0.0239,"r-":0.0374,"t1.2.3":0.054,"0.2.3":0.0305,"0.3":0.0168,"t2.3":0.0027},"0.2.3":{"0":0.3827,"0.1.2.3":0.2315,"0.2":0.1694,"t-":0.0511,"t2":0.0239,"r-":0.0374,"t1.2.3":0.054,"0.2.3":0.0305,"0.3":0.0168,"t2.3":0.0027},"0.3":{"0":0.3827,"0.1.2.3":0.2315,"0.2":0.1694,"t-":0.0511,"t2":0.0239,"r-":0.0374,"t1.2.3":0.054,"0.2.3":0.0305,"0.3":0.0168,"t2.3":0.0027},"t2.3":{"0":0.3827,"0.1.2.3":0.2315,"0.2":0.1694,"t-":0.0511,"t2":0.0239,"r-":0.0374,"t1.2.3":0.054,"0.2.3":0.0305,"0.3":0.0168,"t2.3":0.0027}},"o":{"START":{"0":0.3126,"0.1.2.3":0.2812,"0.2":0.2616,"t-":0.0552,"t2":0.0273,"r-":0.0159,"t1.2.3":0.0054,"0.2.3":0.0112,"0.3":0.0268,"t2.3":0.0027},"0":{"0":0.346,"0.1.2.3":0.098,"0.2":0.0901,"t-":0.247,"t2":0.1005,"r-":0.0674,"t1.2.3":0.0162,"0.2.3":0.0081,"0.3":0.0083,"t2.3":0.0185},"0.1.2.3":{"0":0.0929,"0.1.2.3":0.7233,"0.2":0.0784,"t-":0.0377,"t2":0.021,"r-":0.0159,"t1.2.3":0.0074,"0.2.3":0.0117,"0.3":0.0065,"t2.3":0.0051},"0.2":{"0":0.125,"0.1.2.3":0.0931,"0.2":0.5792,"t-":0.05,"t2":0.0862,"r-":0.0159,"t1.2.3":0.0155,"0.2.3":0.0216,"0.3":0.0058,"t2.3":0.0078},"t-":{"0":0.4048,"0.1.2.3":0.1042,"0.2":0.0876,"t-":0.2128,"t2":0.0583,"r-":0.1037,"t1.2.3":0.0079,"0.2.3":0.0049,"0.3":0.0131,"t2.3":0.0027},"t2":{"0":0.1919,"0.1.2.3":0.0921,"0.2":0.3621,"t-":0.0381,"t2":0.2457,"r-":0.0159,"t1.2.3":0.0054,"0.2.3":0.0067,"0.3":0.0394,"t2.3":0.0027},"r-":{"0":0.3689,"0.1.2.3":0.1223,"0.2":0.0728,"t-":0.0364,"t2":0.021,"r-":0.3486,"t1.2.3":0.0054,"0.2.3":0.0049,"0.3":0.0171,"t2.3":0.0027},"t1.2.3":{"0":0.133,"0.1.2.3":0.548,"0.2":0.0544,"t-":0.0364,"t2":0.021,"r-":0.0159,"t1.2.3":0.1766,"0.2.3":0.0071,"0.3":0.0048,"t2.3":0.0027},"0.2.3":{"0":0.1546,"0.1.2.3":0.4335,"0.2":0.1305,"t-":0.0364,"t2":0.021,"r-":0.0159,"t1.2.3":0.0054,"0.2.3":0.1875,"0.3":0.0124,"t2.3":0.0027},"0.3":{"0":0.3484,"0.1.2.3":0.1024,"0.2":0.0733,"t-":0.0553,"t2":0.021,"r-":0.0159,"t1.2.3":0.0054,"0.2.3":0.0617,"0.3":0.3138,"t2.3":0.0027},"t2.3":{"0":0.318,"0.1.2.3":0.4952,"0.2":0.0681,"t-":0.0638,"t2":0.021,"r-":0.0159,"t1.2.3":0.0054,"0.2.3":0.0049,"0.3":0.0048,"t2.3":0.0027}}},"c":{"1":{"START":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"0.1.2.3.4.5":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"0":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"0.2.4":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"0.4":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"r-":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"t-":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"t2.4":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"0.5":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"0.3.4.5":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"t4":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"t1.2.3.4.5":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"t2":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"t3.4.5":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"r1.2.3":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"0.2":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"t2.3.4":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"0.4.5":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"r4":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061},"0.2.4.5":{"0.1.2.3.4.5":0.1903,"0":0.2909,"0.2.4":0.1127,"0.4":0.1261,"r-":0.0291,"t-":0.0085,"t2.4":0.0521,"0.3.4.5":0.08,"t4":0.023,"t1.2.3.4.5":0.0194,"t2":0.0145,"t3.4.5":0.0073,"r1.2.3":0.0048,"0.2":0.0218,"t2.3.4":0.0048,"0.4.5":0.0085,"0.2.4.5":0.0061}},"o":{"START":{"0.1.2.3.4.5":0.3184,"0":0.3081,"0.2.4":0.0275,"0.4":0.1021,"r-":0.0548,"t-":0.0275,"t2.4":0.0536,"0.5":0.0643,"t4":0.0099,"t1.2.3.4.5":0.0065,"t2":0.0047,"t3.4.5":0.0052,"r1.2.3":0.0049,"t2.3.4":0.0031,"0.4.5":0.0021,"r4":0.0036,"0.2.4.5":0.0021},"0.1.2.3.4.5":{"0.1.2.3.4.5":0.7475,"0":0.0404,"0.2.4":0.0275,"0.4":0.0197,"r-":0.0342,"t-":0.0334,"t2.4":0.0124,"0.5":0.0231,"t4":0.0099,"t1.2.3.4.5":0.0214,"t2":0.0047,"t3.4.5":0.0052,"r1.2.3":0.0049,"0.2":0.004,"t2.3.4":0.0031,"0.4.5":0.0021,"r4":0.0036,"0.2.4.5":0.0021},"0":{"0.1.2.3.4.5":0.0785,"0":0.2459,"0.2.4":0.0418,"0.4":0.0484,"r-":0.1393,"t-":0.1876,"t2.4":0.0339,"0.5":0.1258,"t4":0.0385,"t1.2.3.4.5":0.016,"t2":0.0047,"t3.4.5":0.0052,"r1.2.3":0.0049,"t2.3.4":0.0031,"0.4.5":0.0021,"r4":0.0204,"0.2.4.5":0.0021},"0.2.4":{"0.1.2.3.4.5":0.0793,"0":0.0723,"0.2.4":0.5604,"0.4":0.0595,"r-":0.0342,"t-":0.0513,"t2.4":0.0363,"0.5":0.0231,"0.3.4.5":0.0087,"t4":0.0099,"t1.2.3.4.5":0.0065,"t2":0.0047,"t3.4.5":0.0052,"r1.2.3":0.0049,"t2.3.4":0.0031,"0.4.5":0.0021,"r4":0.0036,"0.2.4.5":0.0339},"0.4":{"0.1.2.3.4.5":0.0907,"0":0.0404,"0.2.4":0.115,"0.4":0.2822,"r-":0.0342,"t-":0.0275,"t2.4":0.0416,"0.5":0.0231,"0.3.4.5":0.0105,"t4":0.0682,"t1.2.3.4.5":0.0065,"t2":0.1699,"t3.4.5":0.0052,"r1.2.3":0.0049,"0.2":0.0205,"t2.3.4":0.0031,"0.4.5":0.0118,"r4":0.0036,"0.2.4.5":0.041},"r-":{"0.1.2.3.4.5":0.0893,"0":0.0883,"0.2.4":0.0873,"0.4":0.0317,"r-":0.4889,"t-":0.0275,"t2.4":0.0124,"0.5":0.1068,"t4":0.0099,"t1.2.3.4.5":0.0065,"t2":0.0047,"t3.4.5":0.0052,"r1.2.3":0.0049,"t2.3.4":0.0031,"0.4.5":0.014,"r4":0.0156,"0.2.4.5":0.0021},"t-":{"0.1.2.3.4.5":0.1046,"0":0.0988,"0.2.4":0.0275,"0.4":0.028,"r-":0.0926,"t-":0.3108,"t2.4":0.0124,"0.5":0.2731,"t4":0.0099,"t1.2.3.4.5":0.0065,"t2":0.0047,"t3.4.5":0.0052,"r1.2.3":0.0049,"t2.3.4":0.0031,"0.4.5":0.0021,"r4":0.012,"0.2.4.5":0.0021},"t2.4":{"0.1.2.3.4.5":0.0713,"0":0.1616,"0.2.4":0.2025,"0.4":0.0332,"r-":0.0342,"t-":0.0275,"t2.4":0.4028,"0.5":0.0231,"t4":0.0099,"t1.2.3.4.5":0.0065,"t2":0.0047,"t3.4.5":0.0052,"r1.2.3":0.0049,"t2.3.4":0.0031,"0.4.5":0.0021,"r4":0.0036,"0.2.4.5":0.0021},"0.5":{"0.1.2.3.4.5":0.0713,"0":0.7404,"0.2.4":0.0275,"0.4":0.0197,"r-":0.0342,"t-":0.0275,"t2.4":0.0124,"0.5":0.0231,"t4":0.0099,"t1.2.3.4.5":0.0065,"t2":0.0047,"t3.4.5":0.0052,"r1.2.3":0.0049,"t2.3.4":0.0031,"0.4.5":0.0021,"r4":0.0036,"0.2.4.5":0.0021},"0.3.4.5":{"0.1.2.3.4.5":0.231,"0":0.1311,"0.2.4":0.0891,"0.4":0.0638,"r-":0.1109,"t-":0.0891,"t2.4":0.0403,"0.5":0.0748,"0.3.4.5":0.0305,"t4":0.0319,"t1.2.3.4.5":0.021,"t2":0.0151,"t3.4.5":0.0168,"r1.2.3":0.016,"0.2":0.0034,"t2.3.4":0.0101,"0.4.5":0.0067,"r4":0.0118,"0.2.4.5":0.0067},"t4":{"0.1.2.3.4.5":0.1753,"0":0.0518,"0.2.4":0.0352,"0.4":0.0252,"r-":0.0438,"t-":0.0352,"t2.4":0.0159,"0.5":0.0295,"t4":0.5446,"t1.2.3.4.5":0.0083,"t2":0.006,"t3.4.5":0.0066,"r1.2.3":0.0063,"t2.3.4":0.004,"0.4.5":0.0027,"r4":0.0046,"0.2.4.5":0.0027},"t1.2.3.4.5":{"0.1.2.3.4.5":0.1521,"0":0.0404,"0.2.4":0.0275,"0.4":0.0197,"r-":0.0342,"t-":0.0275,"t2.4":0.0124,"0.5":0.0231,"t4":0.0099,"t1.2.3.4.5":0.4373,"t2":0.0047,"t3.4.5":0.1667,"r1.2.3":0.0049,"0.2":0.028,"t2.3.4":0.0031,"0.4.5":0.0021,"r4":0.0036,"0.2.4.5":0.0021},"t2":{"0.1.2.3.4.5":0.1245,"0":0.0707,"0.2.4":0.048,"0.4":0.4824,"r-":0.0598,"t-":0.048,"t2.4":0.0217,"0.5":0.0403,"t4":0.0452,"t1.2.3.4.5":0.0113,"t2":0.0082,"t3.4.5":0.0091,"r1.2.3":0.0086,"t2.3.4":0.0054,"0.4.5":0.0036,"r4":0.0063,"0.2.4.5":0.0036},"t3.4.5":{"0.1.2.3.4.5":0.2792,"0":0.0631,"0.2.4":0.0429,"0.4":0.0307,"r-":0.0534,"t-":0.0429,"t2.4":0.0194,"0.5":0.036,"t4":0.0154,"t1.2.3.4.5":0.0101,"t2":0.0073,"t3.4.5":0.3721,"r1.2.3":0.0077,"t2.3.4":0.0049,"0.4.5":0.0032,"r4":0.0057,"0.2.4.5":0.0032},"r1.2.3":{"0.1.2.3.4.5":0.1312,"0":0.0744,"0.2.4":0.0506,"0.4":0.0363,"r-":0.063,"t-":0.0506,"t2.4":0.0229,"0.5":0.0425,"t4":0.0181,"t1.2.3.4.5":0.0119,"t2":0.0086,"t3.4.5":0.0095,"r1.2.3":0.4571,"t2.3.4":0.0057,"0.4.5":0.0038,"r4":0.0067,"0.2.4.5":0.0038},"0.2":{"0.1.2.3.4.5":0.1179,"0":0.0669,"0.2.4":0.0454,"0.4":0.2566,"r-":0.1126,"t-":0.0454,"t2.4":0.0766,"0.5":0.0382,"t4":0.0163,"t1.2.3.4.5":0.0107,"t2":0.0357,"t3.4.5":0.0086,"r1.2.3":0.0081,"t2.3.4":0.0051,"0.4.5":0.0314,"r4":0.118,"0.2.4.5":0.0034},"t2.3.4":{"0.1.2.3.4.5":0.1578,"0":0.0895,"0.2.4":0.0608,"0.4":0.0436,"r-":0.0758,"t-":0.0608,"t2.4":0.0275,"0.5":0.0511,"t4":0.0218,"t1.2.3.4.5":0.0143,"t2":0.0103,"t3.4.5":0.0115,"r1.2.3":0.0109,"0.2":0.0023,"t2.3.4":0.3429,"0.4.5":0.0046,"r4":0.008,"0.2.4.5":0.0046},"0.4.5":{"0.1.2.3.4.5":0.3017,"0":0.1235,"0.2.4":0.0839,"0.4":0.0602,"r-":0.1045,"t-":0.0839,"t2.4":0.038,"0.5":0.0705,"0.3.4.5":0.0024,"t4":0.0301,"t1.2.3.4.5":0.0198,"t2":0.0143,"t3.4.5":0.0158,"r1.2.3":0.015,"0.2":0.0032,"t2.3.4":0.0095,"0.4.5":0.0063,"r4":0.0111,"0.2.4.5":0.0063},"r4":{"0.1.2.3.4.5":0.2377,"0":0.1348,"0.2.4":0.0916,"0.4":0.0657,"r-":0.1141,"t-":0.0916,"t2.4":0.0415,"0.5":0.0769,"0.3.4.5":0.0026,"t4":0.0328,"t1.2.3.4.5":0.0216,"t2":0.0156,"t3.4.5":0.0173,"r1.2.3":0.0164,"0.2":0.0035,"t2.3.4":0.0104,"0.4.5":0.0069,"r4":0.0121,"0.2.4.5":0.0069},"0.2.4.5":{"0.1.2.3.4.5":0.2111,"0":0.1197,"0.2.4":0.0814,"0.4":0.0583,"r-":0.1013,"t-":0.0814,"t2.4":0.0368,"0.5":0.0683,"0.3.4.5":0.0023,"t4":0.0292,"t1.2.3.4.5":0.0192,"t2":0.0138,"t3.4.5":0.0154,"r1.2.3":0.0146,"0.2":0.0031,"t2.3.4":0.0092,"0.4.5":0.1181,"r4":0.0107,"0.2.4.5":0.0061}}}},"iv":{"s|0":{"-7":0.071,"-6":0.008,"-5":0.005,"-4":0.039,"-3":0.035,"-2":0.041,"-1":0.18,"0":0.13,"1":0.236,"2":0.075,"3":0.039,"4":0.033,"5":0.028,"6":0.006,"7":0.075},"q|1":{"-7":0.069,"-6":0.01,"-5":0.052,"-4":0.064,"-3":0.05,"-2":0.147,"-1":0.177,"0":0.16,"1":0.117,"2":0.064,"3":0.023,"4":0.021,"5":0.011,"6":0.006,"7":0.03},"s|1":{"-7":0.066,"-6":0.016,"-5":0.039,"-4":0.046,"-3":0.052,"-2":0.12,"-1":0.248,"0":0.022,"1":0.215,"2":0.114,"3":0.037,"4":0.014,"5":0.007},"l|0":{"-7":0.101,"-5":0.009,"-4":0.02,"-3":0.012,"-2":0.084,"-1":0.274,"0":0.205,"1":0.055,"2":0.052,"3":0.061,"4":0.029,"5":0.04,"6":0.009,"7":0.049},"l|-1":{"-7":0.074,"-6":0.007,"-5":0.021,"-4":0.029,"-3":0.035,"-2":0.091,"-1":0.18,"0":0.122,"1":0.12,"2":0.108,"3":0.038,"4":0.037,"5":0.023,"6":0.018,"7":0.097},"l|1":{"-7":0.15,"-6":0.009,"-5":0.031,"-4":0.044,"-3":0.042,"-2":0.115,"-1":0.187,"0":0.127,"1":0.107,"2":0.09,"3":0.019,"4":0.018,"5":0.025,"6":0.01,"7":0.027},"q|-1":{"-7":0.023,"-6":0.018,"-5":0.029,"-4":0.029,"-3":0.029,"-2":0.081,"-1":0.247,"0":0.134,"1":0.101,"2":0.078,"3":0.048,"4":0.03,"5":0.051,"6":0.02,"7":0.083},"s|-1":{"-7":0.004,"-4":0.01,"-3":0.016,"-2":0.086,"-1":0.286,"0":0.015,"1":0.229,"2":0.105,"3":0.045,"4":0.053,"5":0.053,"6":0.013,"7":0.08},"q|0":{"-7":0.076,"-6":0.009,"-5":0.027,"-4":0.019,"-3":0.018,"-2":0.06,"-1":0.182,"0":0.376,"1":0.08,"2":0.064,"3":0.028,"4":0.005,"5":0.019,"7":0.035},"e|-1":{"-7":0.011,"-6":0.004,"-5":0.006,"-4":0.011,"-3":0.027,"-2":0.117,"-1":0.272,"0":0.091,"1":0.135,"2":0.12,"3":0.058,"4":0.042,"5":0.036,"6":0.014,"7":0.055},"e|0":{"-7":0.012,"-5":0.007,"-4":0.021,"-3":0.026,"-2":0.109,"-1":0.129,"0":0.482,"1":0.098,"2":0.034,"3":0.028,"4":0.011,"5":0.024,"6":0.006,"7":0.014},"e|1":{"-7":0.061,"-6":0.022,"-5":0.053,"-4":0.058,"-3":0.04,"-2":0.085,"-1":0.151,"0":0.093,"1":0.231,"2":0.119,"3":0.041,"4":0.013,"5":0.012,"6":0.005,"7":0.016}}};


  // 모차르트 피아노 소나타 MIDI 21악장(K.311·330·331·332·333·545·570)에서 같은 방식으로 잰 값.
  const MOZ_DATA = { stay: 1.9,"cq":{"M":{"V":0.54,"VI":0.55,"I4":0.13,"ii5":0.41,"ivm":0.06},"m":{"V":0.28,"VI":0.4,"iv":0.05}},"tr":{"major":{"0":{"0":45.2,"1":10.7,"2":3.8,"3":16.5,"4":17.8,"5":6.0},"1":{"0":51.5,"1":11.0,"2":4.6,"3":11.9,"4":13.7,"5":7.3},"2":{"0":50.0,"1":14.9,"2":6.0,"3":8.9,"4":15.5,"5":4.8},"3":{"0":49.7,"1":6.9,"2":4.6,"3":14.3,"4":14.7,"5":9.7},"4":{"0":52.4,"1":5.2,"2":3.9,"3":12.2,"4":18.9,"5":7.5},"5":{"0":32.9,"1":15.8,"2":8.1,"3":7.7,"4":25.2,"5":10.3}},"minor":{"0":{"0":48.5,"1":8.3,"2":4.9,"3":9.1,"4":17.4,"5":11.7},"1":{"0":60.0,"1":28.6,"3":2.9,"4":5.7,"5":2.9},"2":{"0":23.6,"1":3.6,"2":14.5,"3":20.0,"4":16.4,"5":21.8},"3":{"0":39.1,"1":5.8,"2":7.2,"3":27.5,"4":10.1,"5":10.1},"4":{"0":48.0,"1":1.0,"2":10.0,"3":20.0,"4":15.0,"5":6.0},"5":{"0":17.9,"2":19.2,"3":9.0,"4":24.4,"5":29.5}}},"lh":{"g44":{"pedal_note":9.7,"pedal_oct":2.4,"pedal_chord":1.5,"pedal_dyad":6.6,"broken_chord":13.9,"alberti":17.4,"wide_broken":16.7,"scalar":10.2,"dyads_rep":9.1,"chord_rep":2.7,"oct_rep":1.4,"oct_broken":0.9,"tremolo":2.0,"repeat":1.7,"bass_chord":2.5,"rest":1.4},"g24":{"pedal_note":9.0,"pedal_oct":1.1,"pedal_chord":2.9,"pedal_dyad":7.1,"broken_chord":22.9,"alberti":11.6,"wide_broken":13.8,"scalar":3.7,"dyads_rep":15.2,"chord_rep":3.5,"oct_rep":1.1,"tremolo":3.4,"repeat":0.1,"bass_chord":3.9,"rest":0.9},"g68":{"pedal_note":13.2,"pedal_oct":7.7,"pedal_chord":5.8,"pedal_dyad":8.2,"broken_chord":19.5,"alberti":1.3,"wide_broken":17.9,"scalar":7.3,"dyads_rep":7.8,"chord_rep":0.9,"oct_rep":2.4,"tremolo":1.8,"repeat":1.0,"rest":5.3},"g34":{"pedal_note":22.8,"pedal_oct":2.8,"pedal_chord":4.8,"pedal_dyad":6.2,"broken_chord":13.7,"alberti":10.3,"wide_broken":5.5,"scalar":6.5,"dyads_rep":8.4,"chord_rep":1.4,"oct_rep":3.2,"tremolo":8.9,"repeat":2.1,"rest":3.4}},"rc":{"q":{"1":{"START":{"0.2":0.3016,"0":0.42,"0.1.2.3":0.1764,"t2":0.0158,"t-":0.0023,"r-":0.0106,"t1.2.3":0.0154,"0.3":0.0325,"0.2.3":0.0241},"0.2":{"0.2":0.3016,"0":0.42,"0.1.2.3":0.1764,"t2":0.0158,"t-":0.0023,"r-":0.0106,"t1.2.3":0.0154,"0.3":0.0325,"0.2.3":0.0241},"0":{"0.2":0.3016,"0":0.42,"0.1.2.3":0.1764,"t2":0.0158,"t-":0.0023,"r-":0.0106,"t1.2.3":0.0154,"0.3":0.0325,"0.2.3":0.0241},"0.1.2.3":{"0.2":0.3016,"0":0.42,"0.1.2.3":0.1764,"t2":0.0158,"t-":0.0023,"r-":0.0106,"t1.2.3":0.0154,"0.3":0.0325,"0.2.3":0.0241},"t2":{"0.2":0.3016,"0":0.42,"0.1.2.3":0.1764,"t2":0.0158,"t-":0.0023,"r-":0.0106,"t1.2.3":0.0154,"0.3":0.0325,"0.2.3":0.0241},"t-":{"0.2":0.3016,"0":0.42,"0.1.2.3":0.1764,"t2":0.0158,"t-":0.0023,"r-":0.0106,"t1.2.3":0.0154,"0.3":0.0325,"0.2.3":0.0241},"r-":{"0.2":0.3016,"0":0.42,"0.1.2.3":0.1764,"t2":0.0158,"t-":0.0023,"r-":0.0106,"t1.2.3":0.0154,"0.3":0.0325,"0.2.3":0.0241},"t1.2.3":{"0.2":0.3016,"0":0.42,"0.1.2.3":0.1764,"t2":0.0158,"t-":0.0023,"r-":0.0106,"t1.2.3":0.0154,"0.3":0.0325,"0.2.3":0.0241},"0.3":{"0.2":0.3016,"0":0.42,"0.1.2.3":0.1764,"t2":0.0158,"t-":0.0023,"r-":0.0106,"t1.2.3":0.0154,"0.3":0.0325,"0.2.3":0.0241},"t2.3":{"0.2":0.3016,"0":0.42,"0.1.2.3":0.1764,"t2":0.0158,"t-":0.0023,"r-":0.0106,"t1.2.3":0.0154,"0.3":0.0325,"0.2.3":0.0241},"0.2.3":{"0.2":0.3016,"0":0.42,"0.1.2.3":0.1764,"t2":0.0158,"t-":0.0023,"r-":0.0106,"t1.2.3":0.0154,"0.3":0.0325,"0.2.3":0.0241}},"o":{"START":{"0.2":0.4323,"0":0.311,"0.1.2.3":0.1314,"t2":0.0273,"t-":0.0354,"r-":0.0097,"t1.2.3":0.0088,"0.3":0.0204,"t2.3":0.0102,"0.2.3":0.0135},"0.2":{"0.2":0.5723,"0":0.1074,"0.1.2.3":0.0911,"t2":0.1376,"t-":0.0379,"r-":0.0112,"t1.2.3":0.0144,"0.3":0.0103,"t2.3":0.0147,"0.2.3":0.0032},"0":{"0.2":0.1426,"0":0.2989,"0.1.2.3":0.113,"t2":0.1125,"t-":0.1818,"r-":0.0324,"t1.2.3":0.0505,"0.3":0.0099,"t2.3":0.0537,"0.2.3":0.0047},"0.1.2.3":{"0.2":0.1401,"0":0.1279,"0.1.2.3":0.6289,"t2":0.0273,"t-":0.026,"r-":0.0097,"t1.2.3":0.0164,"0.3":0.0094,"t2.3":0.0069,"0.2.3":0.0075},"t2":{"0.2":0.5402,"0":0.1213,"0.1.2.3":0.0997,"t2":0.1756,"t-":0.0219,"r-":0.0097,"t1.2.3":0.0164,"0.3":0.0066,"t2.3":0.0069},"t-":{"0.2":0.1371,"0":0.3721,"0.1.2.3":0.1611,"t2":0.0273,"t-":0.0549,"r-":0.2076,"t1.2.3":0.0112,"0.3":0.013,"t2.3":0.014},"r-":{"0.2":0.1002,"0":0.1294,"0.1.2.3":0.1163,"t2":0.0273,"t-":0.0219,"r-":0.5838,"t1.2.3":0.0088,"0.3":0.0036,"t2.3":0.0069},"t1.2.3":{"0.2":0.1207,"0":0.1557,"0.1.2.3":0.4616,"t2":0.0273,"t-":0.0219,"r-":0.0097,"t1.2.3":0.1909,"0.3":0.0036,"t2.3":0.0069},"0.3":{"0.2":0.1431,"0":0.3985,"0.1.2.3":0.2822,"t2":0.0273,"t-":0.0219,"r-":0.0097,"t1.2.3":0.0088,"0.3":0.0999,"t2.3":0.0069},"t2.3":{"0.2":0.3257,"0":0.1183,"0.1.2.3":0.411,"t2":0.0273,"t-":0.0219,"r-":0.0097,"t1.2.3":0.0088,"0.3":0.0036,"t2.3":0.0177,"0.2.3":0.056},"0.2.3":{"0.2":0.1676,"0":0.1565,"0.1.2.3":0.596,"t2":0.0273,"t-":0.0219,"r-":0.0097,"t1.2.3":0.0088,"0.3":0.0036,"t2.3":0.0069}}},"c":{"1":{"START":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"0.1.2.3.4.5":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"0":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"0.2.4":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"0.4":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"t2.4":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"0.4.5":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"r-":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"0.1.3.4.5":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"0.5":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"t4":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"0.3.4":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"0.1.2.3.4":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"0.2":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"0.1":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"t3.4.5":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"t-":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134},"r1.2.3.4.5":{"0.1.2.3.4.5":0.3581,"0":0.2168,"0.2.4":0.1315,"0.4":0.0633,"t2.4":0.0499,"0.4.5":0.0426,"r-":0.0097,"0.1.3.4.5":0.0195,"0.5":0.0305,"t4":0.0073,"0.3.4":0.0195,"0.1.2.3.4":0.0097,"0.2":0.0049,"0.1":0.0097,"t3.4.5":0.0073,"t-":0.0061,"r1.2.3.4.5":0.0134}},"o":{"START":{"0.1.2.3.4.5":0.1079,"0":0.2061,"0.2.4":0.1777,"0.4":0.362,"t2.4":0.0285,"0.4.5":0.0335,"r-":0.0091,"0.1.3.4.5":0.0059,"0.5":0.0531,"t4":0.0051,"0.2":0.0029,"t3.4.5":0.0022,"t-":0.0022},"0.1.2.3.4.5":{"0.1.2.3.4.5":0.7516,"0":0.0852,"0.2.4":0.0377,"0.4":0.0409,"t2.4":0.0285,"0.4.5":0.008,"r-":0.0091,"0.1.3.4.5":0.0107,"0.5":0.0022,"t4":0.0051,"0.1.2.3.4":0.0113,"0.2":0.0029,"t3.4.5":0.0022,"t-":0.0022},"0":{"0.1.2.3.4.5":0.1124,"0":0.4256,"0.2.4":0.0643,"0.4":0.0577,"t2.4":0.1792,"0.4.5":0.008,"r-":0.0712,"0.1.3.4.5":0.0059,"0.5":0.0111,"t4":0.0317,"0.2":0.0029,"t3.4.5":0.0022,"t-":0.0243},"0.2.4":{"0.1.2.3.4.5":0.1079,"0":0.1117,"0.2.4":0.5189,"0.4":0.104,"t2.4":0.0577,"0.4.5":0.008,"r-":0.0091,"0.1.3.4.5":0.0059,"0.5":0.0022,"t4":0.0051,"0.2":0.0613,"t3.4.5":0.0022,"t-":0.0022},"0.4":{"0.1.2.3.4.5":0.1079,"0":0.3159,"0.2.4":0.1543,"0.4":0.2936,"t2.4":0.0285,"0.4.5":0.008,"r-":0.0091,"0.1.3.4.5":0.0059,"0.5":0.0022,"t4":0.0635,"0.2":0.0029,"t3.4.5":0.0022,"t-":0.0022},"t2.4":{"0.1.2.3.4.5":0.1079,"0":0.0534,"0.2.4":0.106,"0.4":0.0311,"t2.4":0.6432,"0.4.5":0.008,"r-":0.0091,"0.1.3.4.5":0.0059,"0.5":0.0022,"t4":0.0051,"0.2":0.0029,"t3.4.5":0.0022,"t-":0.0193},"0.4.5":{"0.1.2.3.4.5":0.1079,"0":0.2034,"0.2.4":0.0377,"0.4":0.0811,"t2.4":0.0285,"0.4.5":0.508,"r-":0.0091,"0.1.3.4.5":0.0059,"0.5":0.0022,"t4":0.0051,"0.2":0.0029,"t3.4.5":0.0022,"t-":0.0022},"r-":{"0.1.2.3.4.5":0.2993,"0":0.1481,"0.2.4":0.1045,"0.4":0.0862,"t2.4":0.0791,"0.4.5":0.0223,"r-":0.1934,"0.1.3.4.5":0.0162,"0.5":0.0061,"t4":0.0142,"0.3.4":0.002,"0.1.2.3.4":0.0041,"0.2":0.0081,"0.1":0.0041,"t3.4.5":0.0061,"t-":0.0061},"0.1.3.4.5":{"0.1.2.3.4.5":0.1986,"0":0.0983,"0.2.4":0.0693,"0.4":0.0572,"t2.4":0.0525,"0.4.5":0.0148,"r-":0.0168,"0.1.3.4.5":0.4028,"0.5":0.004,"t4":0.0094,"0.3.4":0.0573,"0.1.2.3.4":0.0027,"0.2":0.0054,"0.1":0.0027,"t3.4.5":0.004,"t-":0.004},"0.5":{"0.1.2.3.4.5":0.4024,"0":0.2283,"0.2.4":0.0623,"0.4":0.1914,"t2.4":0.0472,"0.4.5":0.0133,"r-":0.0151,"0.1.3.4.5":0.0097,"0.5":0.0036,"t4":0.0085,"0.1.2.3.4":0.0024,"0.2":0.0048,"0.1":0.0024,"t3.4.5":0.0036,"t-":0.0036},"t4":{"0.1.2.3.4.5":0.2993,"0":0.1481,"0.2.4":0.1045,"0.4":0.1422,"t2.4":0.0791,"0.4.5":0.0223,"r-":0.0254,"0.1.3.4.5":0.0162,"0.5":0.0061,"t4":0.1262,"0.3.4":0.002,"0.1.2.3.4":0.0041,"0.2":0.0081,"0.1":0.0041,"t3.4.5":0.0061,"t-":0.0061},"0.3.4":{"0.1.2.3.4.5":0.2187,"0":0.1083,"0.2.4":0.1324,"0.4":0.399,"t2.4":0.0578,"0.4.5":0.0163,"r-":0.0185,"0.1.3.4.5":0.0119,"0.5":0.0044,"t4":0.0104,"0.1.2.3.4":0.003,"0.2":0.0059,"0.1":0.003,"t3.4.5":0.0044,"t-":0.0044},"0.1.2.3.4":{"0.1.2.3.4.5":0.5032,"0":0.1382,"0.2.4":0.0975,"0.4":0.0804,"t2.4":0.0738,"0.4.5":0.0208,"r-":0.0237,"0.1.3.4.5":0.0151,"0.5":0.0057,"t4":0.0132,"0.1.2.3.4":0.0038,"0.2":0.0076,"0.1":0.0038,"t3.4.5":0.0057,"t-":0.0057},"0.2":{"0.1.2.3.4.5":0.3598,"0":0.178,"0.2.4":0.1256,"0.4":0.1037,"t2.4":0.0951,"0.4.5":0.0268,"r-":0.0305,"0.1.3.4.5":0.0195,"0.5":0.0073,"t4":0.0171,"0.3.4":0.0024,"0.1.2.3.4":0.0049,"0.2":0.0098,"0.1":0.0049,"t3.4.5":0.0073,"t-":0.0073},"0.1":{"0.1.2.3.4.5":0.3195,"0":0.1581,"0.2.4":0.1115,"0.4":0.092,"t2.4":0.0845,"0.4.5":0.0238,"r-":0.0271,"0.1.3.4.5":0.0173,"0.5":0.0065,"t4":0.0152,"0.3.4":0.0022,"0.1.2.3.4":0.0043,"0.2":0.0087,"0.1":0.1163,"t3.4.5":0.0065,"t-":0.0065},"t3.4.5":{"0.1.2.3.4.5":0.2993,"0":0.1481,"0.2.4":0.1045,"0.4":0.0862,"t2.4":0.0791,"0.4.5":0.0223,"r-":0.0254,"0.1.3.4.5":0.0162,"0.5":0.0061,"t4":0.0142,"0.3.4":0.002,"0.1.2.3.4":0.0041,"0.2":0.0081,"0.1":0.0041,"t3.4.5":0.1741,"t-":0.0061},"t-":{"0.1.2.3.4.5":0.3094,"0":0.1531,"0.2.4":0.108,"0.4":0.0891,"t2.4":0.0818,"0.4.5":0.0231,"r-":0.1662,"0.1.3.4.5":0.0168,"0.5":0.0063,"t4":0.0147,"0.3.4":0.0021,"0.1.2.3.4":0.0042,"0.2":0.0084,"0.1":0.0042,"t3.4.5":0.0063,"t-":0.0063},"r1.2.3.4.5":{"0.1.2.3.4.5":0.557,"0":0.1232,"0.2.4":0.0869,"0.4":0.0717,"t2.4":0.0658,"0.4.5":0.0186,"r-":0.0211,"0.1.3.4.5":0.0135,"0.5":0.0051,"t4":0.0118,"0.1.2.3.4":0.0034,"0.2":0.0068,"0.1":0.0034,"t3.4.5":0.0051,"t-":0.0051}}}},"iv":{"s|1":{"-7":0.023,"-6":0.03,"-5":0.035,"-4":0.023,"-3":0.034,"-2":0.098,"-1":0.344,"0":0.028,"1":0.281,"2":0.067,"3":0.02,"4":0.009},"s|-1":{"-3":0.013,"-2":0.054,"-1":0.433,"0":0.03,"1":0.223,"2":0.081,"3":0.033,"4":0.031,"5":0.049,"6":0.017,"7":0.03},"l|1":{"-7":0.063,"-6":0.022,"-5":0.056,"-4":0.052,"-3":0.027,"-2":0.062,"-1":0.266,"0":0.095,"1":0.166,"2":0.097,"3":0.026,"4":0.025,"5":0.014,"6":0.006,"7":0.023},"e|0":{"-7":0.01,"-6":0.011,"-5":0.015,"-4":0.015,"-3":0.031,"-2":0.042,"-1":0.187,"0":0.378,"1":0.185,"2":0.032,"3":0.042,"4":0.015,"5":0.023,"6":0.007,"7":0.007},"e|1":{"-7":0.011,"-6":0.013,"-5":0.034,"-4":0.03,"-3":0.035,"-2":0.073,"-1":0.255,"0":0.134,"1":0.28,"2":0.08,"3":0.02,"4":0.01,"5":0.014,"7":0.01},"q|-1":{"-7":0.01,"-5":0.014,"-4":0.009,"-3":0.041,"-2":0.068,"-1":0.27,"0":0.139,"1":0.193,"2":0.073,"3":0.054,"4":0.042,"5":0.03,"6":0.009,"7":0.049},"e|-1":{"-5":0.005,"-4":0.012,"-3":0.013,"-2":0.06,"-1":0.396,"0":0.126,"1":0.182,"2":0.078,"3":0.043,"4":0.023,"5":0.031,"6":0.007,"7":0.02},"q|0":{"-7":0.006,"-5":0.01,"-4":0.018,"-3":0.01,"-2":0.077,"-1":0.152,"0":0.478,"1":0.161,"2":0.045,"3":0.029,"4":0.01,"5":0.006},"s|0":{"-5":0.006,"-3":0.018,"-2":0.087,"-1":0.348,"0":0.156,"1":0.197,"2":0.088,"3":0.03,"4":0.007,"5":0.03,"6":0.014,"7":0.013},"q|1":{"-7":0.047,"-6":0.039,"-5":0.033,"-4":0.04,"-3":0.017,"-2":0.131,"-1":0.193,"0":0.111,"1":0.24,"2":0.1,"3":0.03,"4":0.009,"7":0.009},"l|-1":{"-7":0.02,"-4":0.033,"-3":0.026,"-2":0.071,"-1":0.139,"0":0.136,"1":0.169,"2":0.135,"3":0.046,"4":0.069,"5":0.057,"6":0.015,"7":0.075},"l|0":{"-7":0.006,"-5":0.012,"-2":0.037,"-1":0.323,"0":0.073,"1":0.335,"2":0.037,"3":0.006,"4":0.024,"5":0.061,"7":0.085}}};

  // 슈베르트(피아노 소나타·즉흥곡·악흥의 한때 29곡), 쇼팽(전주곡·연습곡·왈츠·녹턴 등 48곡), 바흐(평균율 전주곡·푸가, 인벤션, 무곡 75곡)에서 같은 방식으로 잰 값.
  const SCH_DATA = {"stay":2.2,"tr":{"major":{"0":{"0":52.8,"1":5.3,"2":2.0,"3":19.0,"4":16.5,"5":4.4},"1":{"0":36.5,"1":14.8,"2":3.0,"3":6.5,"4":34.8,"5":4.3},"2":{"0":38.3,"1":7.0,"2":14.1,"3":18.0,"4":10.2,"5":12.5},"3":{"0":43.0,"1":5.5,"2":1.4,"3":26.2,"4":18.8,"5":5.2},"4":{"0":59.5,"1":4.0,"2":5.0,"3":10.6,"4":17.4,"5":3.4},"5":{"0":39.9,"1":11.4,"2":6.7,"3":10.4,"4":19.7,"5":11.9}},"minor":{"0":{"0":47.1,"1":4.9,"2":6.4,"3":13.8,"4":16.0,"5":11.8},"1":{"0":39.1,"1":23.6,"2":6.4,"3":10.0,"4":12.7,"5":8.2},"2":{"0":23.7,"1":2.3,"2":24.9,"3":9.2,"4":17.3,"5":22.5},"3":{"0":32.8,"1":2.1,"2":5.5,"3":27.0,"4":16.9,"5":15.6},"4":{"0":40.1,"1":3.3,"2":8.4,"3":17.4,"4":20.1,"5":10.7},"5":{"0":25.1,"1":5.8,"2":10.9,"3":10.9,"4":6.1,"5":41.2}}},"cq":{"M":{"V":0.64,"VI":0.7,"I4":0.3,"ii5":0.28,"ivm":0.13},"m":{"V":0.41,"VI":0.57,"iv":0.1}},"lh":{"g24":{"pedal_note":20.7,"pedal_oct":4.7,"pedal_chord":1.5,"pedal_dyad":1.4,"broken_chord":17.8,"alberti":3.8,"wide_broken":5.6,"scalar":5.1,"dyads_rep":5.6,"chord_rep":5.8,"oct_rep":5.0,"oct_broken":4.4,"tremolo":0.2,"repeat":0.6,"bass_chord":15.0,"rest":2.8},"g34":{"pedal_note":26.6,"pedal_oct":5.2,"pedal_chord":9.1,"pedal_dyad":4.1,"broken_chord":5.9,"wide_broken":6.3,"scalar":6.9,"dyads_rep":5.1,"chord_rep":12.7,"oct_rep":4.7,"oct_broken":1.4,"tremolo":1.0,"repeat":0.8,"bass_chord":3.0,"rest":7.1},"g44":{"pedal_note":6.5,"pedal_oct":3.4,"pedal_chord":4.8,"pedal_dyad":2.9,"broken_chord":9.0,"alberti":4.1,"wide_broken":16.7,"scalar":7.7,"dyads_rep":11.7,"chord_rep":11.9,"oct_rep":9.1,"oct_broken":0.7,"tremolo":2.5,"repeat":4.4,"bass_chord":2.2,"rest":2.6},"g68":{"pedal_note":2.5,"pedal_oct":4.9,"pedal_chord":1.2,"pedal_dyad":1.2,"broken_chord":21.0,"wide_broken":28.4,"dyads_rep":27.2,"chord_rep":3.7,"oct_rep":8.6,"bass_chord":1.2}},"rc":{"q":{"1":{"START":{"0":0.5397,"0.2":0.1474,"0.1.2.3":0.1539,"t-":0.0223,"0.3":0.0509,"r-":0.0286,"t2":0.0086,"t3":0.0255,"0.2.3":0.0232},"0":{"0":0.5397,"0.2":0.1474,"0.1.2.3":0.1539,"t-":0.0223,"0.3":0.0509,"r-":0.0286,"t2":0.0086,"t3":0.0255,"0.2.3":0.0232},"0.2":{"0":0.5397,"0.2":0.1474,"0.1.2.3":0.1539,"t-":0.0223,"0.3":0.0509,"r-":0.0286,"t2":0.0086,"t3":0.0255,"0.2.3":0.0232},"0.1.2.3":{"0":0.5397,"0.2":0.1474,"0.1.2.3":0.1539,"t-":0.0223,"0.3":0.0509,"r-":0.0286,"t2":0.0086,"t3":0.0255,"0.2.3":0.0232},"t-":{"0":0.5397,"0.2":0.1474,"0.1.2.3":0.1539,"t-":0.0223,"0.3":0.0509,"r-":0.0286,"t2":0.0086,"t3":0.0255,"0.2.3":0.0232},"0.3":{"0":0.5397,"0.2":0.1474,"0.1.2.3":0.1539,"t-":0.0223,"0.3":0.0509,"r-":0.0286,"t2":0.0086,"t3":0.0255,"0.2.3":0.0232},"r-":{"0":0.5397,"0.2":0.1474,"0.1.2.3":0.1539,"t-":0.0223,"0.3":0.0509,"r-":0.0286,"t2":0.0086,"t3":0.0255,"0.2.3":0.0232},"t2":{"0":0.5397,"0.2":0.1474,"0.1.2.3":0.1539,"t-":0.0223,"0.3":0.0509,"r-":0.0286,"t2":0.0086,"t3":0.0255,"0.2.3":0.0232},"t3":{"0":0.5397,"0.2":0.1474,"0.1.2.3":0.1539,"t-":0.0223,"0.3":0.0509,"r-":0.0286,"t2":0.0086,"t3":0.0255,"0.2.3":0.0232},"0.2.3":{"0":0.5397,"0.2":0.1474,"0.1.2.3":0.1539,"t-":0.0223,"0.3":0.0509,"r-":0.0286,"t2":0.0086,"t3":0.0255,"0.2.3":0.0232}},"o":{"START":{"0":0.5441,"0.2":0.1312,"0.1.2.3":0.0755,"t-":0.0694,"0.3":0.1058,"r-":0.0146,"t2":0.0322,"t3":0.0109,"0.2.3":0.0164},"0":{"0":0.3597,"0.2":0.132,"0.1.2.3":0.0503,"t-":0.282,"0.3":0.0497,"r-":0.0463,"t2":0.0649,"t3":0.0113,"0.2.3":0.0037},"0.2":{"0":0.1916,"0.2":0.5899,"0.1.2.3":0.0598,"t-":0.0604,"0.3":0.0285,"r-":0.0146,"t2":0.0422,"t3":0.0046,"0.2.3":0.0083},"0.1.2.3":{"0":0.1526,"0.2":0.0803,"0.1.2.3":0.645,"t-":0.0573,"0.3":0.0248,"r-":0.0146,"t2":0.0142,"0.2.3":0.0093},"t-":{"0":0.4494,"0.2":0.1227,"0.1.2.3":0.0534,"t-":0.2327,"0.3":0.0514,"r-":0.0544,"t2":0.0291,"0.2.3":0.005},"0.3":{"0":0.2189,"0.2":0.1018,"0.1.2.3":0.0662,"t-":0.0496,"0.3":0.5286,"r-":0.0146,"t2":0.0142,"0.2.3":0.0044},"r-":{"0":0.1843,"0.2":0.1268,"0.1.2.3":0.0547,"t-":0.0496,"0.3":0.031,"r-":0.5357,"t2":0.0142,"0.2.3":0.002},"t2":{"0":0.2604,"0.2":0.4078,"0.1.2.3":0.0605,"t-":0.0496,"0.3":0.0452,"r-":0.0146,"t2":0.1442,"t3":0.0046,"0.2.3":0.013},"t3":{"0":0.2545,"0.2":0.0592,"0.1.2.3":0.0716,"t-":0.0496,"0.3":0.5325,"r-":0.0146,"t2":0.0142,"0.2.3":0.002},"0.2.3":{"0":0.103,"0.2":0.2342,"0.1.2.3":0.5386,"t-":0.0496,"0.3":0.023,"r-":0.0146,"t2":0.0142,"0.2.3":0.0209}}},"c":{"1":{"START":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"0.2.4":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"0.1.2.3.4.5":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"0":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"0.1.2.3.4":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"0.3.4":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"t-":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"0.2.3.4.5":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"0.4":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"r-":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"0.2":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"0.5":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"t2.4":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"0.2.3.4":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"t1.2.3.4.5":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105},"t5":{"0.2.4":0.2583,"0.1.2.3.4.5":0.185,"0":0.1012,"0.1.2.3.4":0.1248,"0.3.4":0.089,"t-":0.0244,"0.2.3.4.5":0.0497,"0.4":0.0375,"r-":0.0358,"0.2":0.034,"0.5":0.0061,"t2.4":0.0201,"0.2.3.4":0.0236,"t1.2.3.4.5":0.0105}},"o":{"START":{"0.2.4":0.0787,"0":0.1685,"0.3.4":0.1966,"t-":0.2079,"0.4":0.073,"r-":0.0169,"0.5":0.1798,"t2.4":0.0225,"t5":0.0562},"0.2.4":{"0.2.4":0.1516,"0":0.1449,"0.3.4":0.1691,"t-":0.1788,"0.4":0.0628,"r-":0.0145,"0.5":0.2106,"t2.4":0.0193,"t5":0.0483},"0.1.2.3.4.5":{"0.2.4":0.0787,"0":0.1685,"0.3.4":0.1966,"t-":0.2079,"0.4":0.073,"r-":0.0169,"0.5":0.1798,"t2.4":0.0225,"t5":0.0562},"0":{"0.2.4":0.0322,"0":0.2234,"0.3.4":0.1195,"t-":0.3389,"0.4":0.0306,"r-":0.0051,"0.5":0.1231,"t2.4":0.0413,"t5":0.086},"0.1.2.3.4":{"0.2.4":0.0787,"0":0.1685,"0.3.4":0.1966,"t-":0.2079,"0.4":0.073,"r-":0.0169,"0.5":0.1798,"t2.4":0.0225,"t5":0.0562},"0.3.4":{"0.2.4":0.0522,"0":0.3359,"0.3.4":0.1306,"t-":0.138,"0.4":0.0485,"r-":0.0112,"0.5":0.2314,"t2.4":0.0149,"t5":0.0373},"t-":{"0.2.4":0.0673,"0":0.0506,"0.3.4":0.3871,"t-":0.1717,"0.4":0.1094,"r-":0.0488,"0.5":0.0977,"t2.4":0.0067,"t5":0.0606},"0.2.3.4.5":{"0.2.4":0.0787,"0":0.1685,"0.3.4":0.1966,"t-":0.2079,"0.4":0.073,"r-":0.0169,"0.5":0.1798,"t2.4":0.0225,"t5":0.0562},"0.4":{"0.2.4":0.1642,"0":0.1679,"0.3.4":0.1306,"t-":0.138,"0.4":0.2165,"r-":0.0112,"0.5":0.1194,"t2.4":0.0149,"t5":0.0373},"r-":{"0.2.4":0.0742,"0":0.1591,"0.3.4":0.2136,"t-":0.1962,"0.4":0.0689,"r-":0.0439,"0.5":0.1697,"t2.4":0.0212,"t5":0.053},"0.2":{"0.2.4":0.0787,"0":0.1685,"0.3.4":0.1966,"t-":0.2079,"0.4":0.073,"r-":0.0169,"0.5":0.1798,"t2.4":0.0225,"t5":0.0562},"0.5":{"0.2.4":0.0346,"0":0.0742,"0.3.4":0.2545,"t-":0.0915,"0.4":0.0321,"r-":0.0074,"0.5":0.4711,"t2.4":0.0099,"t5":0.0247},"t2.4":{"0.2.4":0.1818,"0":0.1497,"0.3.4":0.1746,"t-":0.1846,"0.4":0.0649,"r-":0.015,"0.5":0.1596,"t2.4":0.02,"t5":0.0499},"0.2.3.4":{"0.2.4":0.0787,"0":0.1685,"0.3.4":0.1966,"t-":0.2079,"0.4":0.073,"r-":0.0169,"0.5":0.1798,"t2.4":0.0225,"t5":0.0562},"t1.2.3.4.5":{"0.2.4":0.0787,"0":0.1685,"0.3.4":0.1966,"t-":0.2079,"0.4":0.073,"r-":0.0169,"0.5":0.1798,"t2.4":0.0225,"t5":0.0562},"t5":{"0.2.4":0.061,"0":0.1308,"0.3.4":0.3206,"t-":0.1613,"0.4":0.1127,"r-":0.0131,"0.5":0.1395,"t2.4":0.0174,"t5":0.0436}}}},"iv":{"l|1":{"-7":0.132,"-6":0.011,"-5":0.053,"-4":0.039,"-3":0.038,"-2":0.095,"-1":0.21,"0":0.194,"1":0.072,"2":0.053,"3":0.044,"4":0.022,"5":0.006,"7":0.032},"l|-1":{"-7":0.077,"-6":0.007,"-5":0.02,"-4":0.034,"-3":0.016,"-2":0.075,"-1":0.111,"0":0.191,"1":0.142,"2":0.097,"3":0.045,"4":0.04,"5":0.025,"6":0.016,"7":0.105},"q|1":{"-7":0.089,"-6":0.011,"-5":0.024,"-4":0.026,"-3":0.027,"-2":0.092,"-1":0.181,"0":0.222,"1":0.18,"2":0.063,"3":0.045,"4":0.011,"5":0.012,"7":0.017},"q|-1":{"-7":0.019,"-5":0.015,"-3":0.022,"-2":0.04,"-1":0.264,"0":0.208,"1":0.188,"2":0.07,"3":0.036,"4":0.021,"5":0.041,"6":0.018,"7":0.054},"s|-1":{"-5":0.012,"-4":0.016,"-3":0.039,"-2":0.133,"-1":0.231,"0":0.071,"1":0.12,"2":0.171,"3":0.046,"4":0.047,"5":0.039,"6":0.008,"7":0.064},"l|0":{"-7":0.087,"-6":0.005,"-5":0.02,"-4":0.02,"-3":0.034,"-2":0.074,"-1":0.214,"0":0.237,"1":0.106,"2":0.052,"3":0.043,"4":0.016,"5":0.026,"6":0.011,"7":0.054},"s|1":{"-7":0.055,"-6":0.01,"-5":0.039,"-4":0.057,"-3":0.06,"-2":0.152,"-1":0.174,"0":0.029,"1":0.188,"2":0.142,"3":0.05,"4":0.025,"5":0.013,"7":0.006},"q|0":{"-7":0.013,"-5":0.005,"-4":0.009,"-3":0.02,"-2":0.023,"-1":0.179,"0":0.504,"1":0.143,"2":0.037,"3":0.035,"4":0.007,"5":0.011,"6":0.007,"7":0.006},"e|0":{"-7":0.017,"-5":0.005,"-4":0.013,"-3":0.028,"-2":0.034,"-1":0.075,"0":0.563,"1":0.099,"2":0.046,"3":0.045,"4":0.021,"5":0.023,"6":0.005,"7":0.022},"e|-1":{"-7":0.008,"-5":0.004,"-4":0.01,"-3":0.036,"-2":0.114,"-1":0.238,"0":0.107,"1":0.128,"2":0.141,"3":0.064,"4":0.043,"5":0.042,"6":0.014,"7":0.048},"s|0":{"-7":0.018,"-5":0.009,"-4":0.035,"-3":0.016,"-2":0.094,"-1":0.122,"0":0.207,"1":0.134,"2":0.209,"3":0.096,"4":0.012,"5":0.011,"6":0.004,"7":0.03},"e|1":{"-7":0.053,"-6":0.015,"-5":0.048,"-4":0.049,"-3":0.063,"-2":0.142,"-1":0.159,"0":0.083,"1":0.186,"2":0.127,"3":0.04,"4":0.014,"5":0.01,"7":0.007}}};
  const CHO_DATA = {"stay":2.2,"tr":{"major":{"0":{"0":50.9,"1":5.3,"2":1.9,"3":14.4,"4":23.6,"5":4.0},"1":{"0":33.1,"1":12.1,"2":4.0,"3":6.5,"4":32.3,"5":12.1},"2":{"0":31.9,"1":8.7,"2":10.1,"3":13.0,"4":21.7,"5":14.5},"3":{"0":44.4,"1":5.1,"2":4.0,"3":26.3,"4":17.8,"5":2.4},"4":{"0":60.5,"1":4.3,"2":2.1,"3":7.0,"4":22.4,"5":3.7},"5":{"0":36.7,"1":16.5,"2":5.5,"3":11.0,"4":15.6,"5":14.7}},"minor":{"0":{"0":48.5,"1":8.8,"2":4.0,"3":14.8,"4":14.8,"5":9.1},"1":{"0":30.1,"1":29.4,"2":7.0,"3":13.3,"4":17.5,"5":2.8},"2":{"0":16.0,"1":4.9,"2":20.1,"3":11.8,"4":14.6,"5":32.6},"3":{"0":38.3,"1":0.4,"2":9.8,"3":20.4,"4":23.8,"5":7.2},"4":{"0":47.6,"1":3.8,"2":7.6,"3":11.7,"4":22.4,"5":6.9},"5":{"0":28.0,"1":5.6,"2":10.3,"3":5.6,"4":11.2,"5":39.3}}},"cq":{"M":{"V":0.73,"VI":0.79,"I4":0.44,"ii5":0.25,"ivm":0.21},"m":{"V":0.45,"VI":0.58,"iv":0.14}},"lh":{"g24":{"pedal_note":8.8,"pedal_oct":3.9,"pedal_chord":2.7,"pedal_dyad":0.6,"broken_chord":12.1,"wide_broken":27.5,"scalar":4.1,"dyads_rep":6.4,"chord_rep":13.3,"oct_rep":11.9,"tremolo":2.1,"bass_chord":4.7,"rest":1.8},"g34":{"pedal_note":7.9,"pedal_oct":4.1,"pedal_chord":7.5,"pedal_dyad":1.3,"broken_chord":7.5,"alberti":0.4,"wide_broken":8.5,"scalar":5.4,"dyads_rep":14.2,"chord_rep":26.1,"oct_rep":8.5,"oct_broken":0.3,"tremolo":0.9,"bass_chord":0.5,"rest":7.0},"g44":{"pedal_note":4.0,"pedal_oct":2.1,"pedal_chord":0.7,"pedal_dyad":1.1,"broken_chord":7.5,"alberti":0.2,"wide_broken":47.5,"scalar":10.1,"dyads_rep":4.9,"chord_rep":7.1,"oct_rep":4.0,"oct_broken":0.1,"tremolo":0.3,"repeat":2.4,"bass_chord":6.5,"rest":1.3},"g68":{"pedal_note":4.2,"pedal_oct":1.7,"pedal_chord":2.2,"pedal_dyad":1.9,"broken_chord":3.6,"alberti":0.3,"wide_broken":42.9,"scalar":0.3,"dyads_rep":1.7,"chord_rep":24.2,"oct_rep":13.1,"tremolo":1.1,"bass_chord":0.3,"rest":2.5}},"rc":{"q":{"1":{"START":{"0":0.4625,"0.2":0.1516,"0.1.2.3":0.1207,"t-":0.0356,"r-":0.0499,"0.3":0.0888,"t2":0.0298,"0.1.2":0.0212,"0.1":0.0047,"0.1.3":0.0266,"0.2.3":0.0086},"0":{"0":0.4625,"0.2":0.1516,"0.1.2.3":0.1207,"t-":0.0356,"r-":0.0499,"0.3":0.0888,"t2":0.0298,"0.1.2":0.0212,"0.1":0.0047,"0.1.3":0.0266,"0.2.3":0.0086},"0.2":{"0":0.4625,"0.2":0.1516,"0.1.2.3":0.1207,"t-":0.0356,"r-":0.0499,"0.3":0.0888,"t2":0.0298,"0.1.2":0.0212,"0.1":0.0047,"0.1.3":0.0266,"0.2.3":0.0086},"0.1.2.3":{"0":0.4625,"0.2":0.1516,"0.1.2.3":0.1207,"t-":0.0356,"r-":0.0499,"0.3":0.0888,"t2":0.0298,"0.1.2":0.0212,"0.1":0.0047,"0.1.3":0.0266,"0.2.3":0.0086},"t-":{"0":0.4625,"0.2":0.1516,"0.1.2.3":0.1207,"t-":0.0356,"r-":0.0499,"0.3":0.0888,"t2":0.0298,"0.1.2":0.0212,"0.1":0.0047,"0.1.3":0.0266,"0.2.3":0.0086},"r-":{"0":0.4625,"0.2":0.1516,"0.1.2.3":0.1207,"t-":0.0356,"r-":0.0499,"0.3":0.0888,"t2":0.0298,"0.1.2":0.0212,"0.1":0.0047,"0.1.3":0.0266,"0.2.3":0.0086},"0.3":{"0":0.4625,"0.2":0.1516,"0.1.2.3":0.1207,"t-":0.0356,"r-":0.0499,"0.3":0.0888,"t2":0.0298,"0.1.2":0.0212,"0.1":0.0047,"0.1.3":0.0266,"0.2.3":0.0086},"t2":{"0":0.4625,"0.2":0.1516,"0.1.2.3":0.1207,"t-":0.0356,"r-":0.0499,"0.3":0.0888,"t2":0.0298,"0.1.2":0.0212,"0.1":0.0047,"0.1.3":0.0266,"0.2.3":0.0086},"0.1.2":{"0":0.4625,"0.2":0.1516,"0.1.2.3":0.1207,"t-":0.0356,"r-":0.0499,"0.3":0.0888,"t2":0.0298,"0.1.2":0.0212,"0.1":0.0047,"0.1.3":0.0266,"0.2.3":0.0086},"0.1":{"0":0.4625,"0.2":0.1516,"0.1.2.3":0.1207,"t-":0.0356,"r-":0.0499,"0.3":0.0888,"t2":0.0298,"0.1.2":0.0212,"0.1":0.0047,"0.1.3":0.0266,"0.2.3":0.0086},"0.1.3":{"0":0.4625,"0.2":0.1516,"0.1.2.3":0.1207,"t-":0.0356,"r-":0.0499,"0.3":0.0888,"t2":0.0298,"0.1.2":0.0212,"0.1":0.0047,"0.1.3":0.0266,"0.2.3":0.0086},"0.2.3":{"0":0.4625,"0.2":0.1516,"0.1.2.3":0.1207,"t-":0.0356,"r-":0.0499,"0.3":0.0888,"t2":0.0298,"0.1.2":0.0212,"0.1":0.0047,"0.1.3":0.0266,"0.2.3":0.0086}},"o":{"START":{"0":0.4224,"0.2":0.3094,"0.1.2.3":0.0528,"t-":0.0607,"r-":0.0168,"0.3":0.0806,"t2":0.0171,"0.1.2":0.0057,"0.1":0.0043,"0.2.3":0.0297},"0":{"0":0.444,"0.2":0.1097,"0.1.2.3":0.0516,"t-":0.2517,"r-":0.0318,"0.3":0.0459,"t2":0.0531,"0.1.2":0.0057,"0.1":0.0046},"0.2":{"0":0.2431,"0.2":0.5592,"0.1.2.3":0.0537,"t-":0.0785,"r-":0.0168,"0.3":0.0165,"t2":0.0165,"0.1.2":0.0057,"0.1":0.0043,"0.2.3":0.0053},"0.1.2.3":{"0":0.109,"0.2":0.057,"0.1.2.3":0.7088,"t-":0.0477,"r-":0.0168,"0.3":0.0133,"t2":0.015,"0.1.2":0.0098,"0.1":0.018,"0.2.3":0.0036},"t-":{"0":0.3589,"0.2":0.1017,"0.1.2.3":0.0493,"t-":0.3506,"r-":0.0732,"0.3":0.0262,"t2":0.0264,"0.1.2":0.0074,"0.1":0.0043},"r-":{"0":0.1744,"0.2":0.064,"0.1.2.3":0.113,"t-":0.0477,"r-":0.5523,"0.3":0.0217,"t2":0.015,"0.1.2":0.0057,"0.1":0.0043},"0.3":{"0":0.6347,"0.2":0.0906,"0.1.2.3":0.0484,"t-":0.0477,"r-":0.0168,"0.3":0.1307,"t2":0.017,"0.1.2":0.0057,"0.1":0.0064},"t2":{"0":0.1577,"0.2":0.1613,"0.1.2.3":0.0484,"t-":0.0504,"r-":0.0168,"0.3":0.0195,"t2":0.5338,"0.1.2":0.0057,"0.1":0.0043},"0.1.2":{"0":0.0973,"0.2":0.0629,"0.1.2.3":0.0484,"t-":0.0761,"r-":0.0168,"0.3":0.0113,"t2":0.015,"0.1.2":0.6658,"0.1":0.0043},"0.1":{"0":0.3282,"0.2":0.0996,"0.1.2.3":0.0937,"t-":0.1482,"r-":0.0325,"0.3":0.0218,"t2":0.0289,"0.1.2":0.011,"0.1":0.0923,"0.1.3":0.1409,"0.2.3":0.003},"0.1.3":{"0":0.0973,"0.2":0.0515,"0.1.2.3":0.0484,"t-":0.0477,"r-":0.0168,"0.3":0.0113,"t2":0.015,"0.1.2":0.0057,"0.1":0.6654,"0.1.3":0.0393},"0.2.3":{"0":0.144,"0.2":0.2148,"0.1.2.3":0.2818,"t-":0.0477,"r-":0.0168,"0.3":0.0113,"t2":0.015,"0.1.2":0.0057,"0.1":0.0043,"0.2.3":0.2582}}},"c":{"1":{"START":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"0.1.2.3.4.5":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"0":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"0.2.4":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"t2.4":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"0.4":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"r-":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"t-":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"0.2.3.4.5":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"0.2.5":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"0.3.4":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"0.2.3.4":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"r2.4":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"0.1.2.3.4":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"t2.3.4.5":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"t2.5":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"t1.2.3.4.5":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036},"0.2":{"0.1.2.3.4.5":0.2677,"0":0.2578,"0.2.4":0.1477,"t2.4":0.0492,"0.4":0.0662,"r-":0.0412,"t-":0.0331,"0.2.3.4.5":0.034,"0.2.5":0.0161,"0.3.4":0.0242,"0.2.3.4":0.0179,"r2.4":0.0152,"0.1.2.3.4":0.0081,"t2.3.4.5":0.0081,"t2.5":0.0081,"0.2":0.0036}},"o":{"START":{"0.1.2.3.4.5":0.1982,"0":0.1165,"0.2.4":0.3841,"t2.4":0.075,"0.4":0.0364,"r-":0.0252,"t-":0.0616,"0.2.3.4.5":0.0034,"0.2.5":0.0235,"t1.2.3.4.5":0.0118,"0.2":0.0644},"0.1.2.3.4.5":{"0.1.2.3.4.5":0.7654,"0":0.0346,"0.2.4":0.1077,"t2.4":0.0269,"0.4":0.0048,"r-":0.0144,"t-":0.0192,"0.2.5":0.0135,"t1.2.3.4.5":0.0067,"0.2":0.0048},"0":{"0.1.2.3.4.5":0.0791,"0":0.1444,"0.2.4":0.1214,"t2.4":0.0681,"0.4":0.0323,"r-":0.1105,"t-":0.28,"0.2.5":0.0546,"t1.2.3.4.5":0.0891,"0.2":0.0185},"0.2.4":{"0.1.2.3.4.5":0.0654,"0":0.0346,"0.2.4":0.7897,"t2.4":0.0359,"0.4":0.0048,"r-":0.0144,"t-":0.0192,"0.2.5":0.0224,"t1.2.3.4.5":0.0067,"0.2":0.0048},"t2.4":{"0.1.2.3.4.5":0.0654,"0":0.0517,"0.2.4":0.4321,"t2.4":0.3513,"0.4":0.0048,"r-":0.0144,"t-":0.0192,"0.2.5":0.0305,"t1.2.3.4.5":0.0238,"0.2":0.0048},"0.4":{"0.1.2.3.4.5":0.1325,"0":0.3222,"0.2.4":0.2463,"t2.4":0.0826,"0.4":0.0657,"r-":0.0292,"t-":0.039,"0.2.3.4.5":0.0039,"0.2.5":0.0553,"t1.2.3.4.5":0.0136,"0.2":0.0097},"r-":{"0.1.2.3.4.5":0.1813,"0":0.096,"0.2.4":0.2987,"t2.4":0.0747,"0.4":0.0133,"r-":0.208,"t-":0.0533,"0.2.3.4.5":0.0053,"0.2.5":0.0373,"t1.2.3.4.5":0.0187,"0.2":0.0133},"t-":{"0.1.2.3.4.5":0.1935,"0":0.1305,"0.2.4":0.3188,"t2.4":0.0797,"0.4":0.0142,"r-":0.0427,"t-":0.0569,"0.2.3.4.5":0.0057,"0.2.5":0.1238,"t1.2.3.4.5":0.0199,"0.2":0.0142},"0.2.3.4.5":{"0.1.2.3.4.5":0.3371,"0":0.0895,"0.2.4":0.2786,"t2.4":0.0696,"0.4":0.0124,"r-":0.0373,"t-":0.0497,"0.2.3.4.5":0.061,"0.2.5":0.0348,"t1.2.3.4.5":0.0174,"0.2":0.0124},"0.2.5":{"0.1.2.3.4.5":0.2118,"0":0.1122,"0.2.4":0.3769,"t2.4":0.0872,"0.4":0.0156,"r-":0.0467,"t-":0.0623,"0.2.3.4.5":0.0062,"0.2.5":0.0436,"t1.2.3.4.5":0.0218,"0.2":0.0156},"0.3.4":{"0.1.2.3.4.5":0.2118,"0":0.1122,"0.2.4":0.3489,"t2.4":0.1152,"0.4":0.0156,"r-":0.0467,"t-":0.0623,"0.2.3.4.5":0.0062,"0.2.5":0.0436,"t1.2.3.4.5":0.0218,"0.2":0.0156},"0.2.3.4":{"0.1.2.3.4.5":0.1813,"0":0.096,"0.2.4":0.4667,"t2.4":0.0747,"0.4":0.0133,"r-":0.04,"t-":0.0533,"0.2.3.4.5":0.0053,"0.2.5":0.0373,"t1.2.3.4.5":0.0187,"0.2":0.0133},"r2.4":{"0.1.2.3.4.5":0.1203,"0":0.4557,"0.2.4":0.1982,"t2.4":0.1055,"0.4":0.0088,"r-":0.0265,"t-":0.0354,"0.2.3.4.5":0.0035,"0.2.5":0.0248,"t1.2.3.4.5":0.0124,"0.2":0.0088},"0.1.2.3.4":{"0.1.2.3.4.5":0.2179,"0":0.1154,"0.2.4":0.359,"t2.4":0.0897,"0.4":0.016,"r-":0.0481,"t-":0.0641,"0.2.3.4.5":0.0064,"0.2.5":0.0449,"t1.2.3.4.5":0.0224,"0.2":0.016},"t2.3.4.5":{"0.1.2.3.4.5":0.2179,"0":0.1154,"0.2.4":0.359,"t2.4":0.0897,"0.4":0.016,"r-":0.0481,"t-":0.0641,"0.2.3.4.5":0.0064,"0.2.5":0.0449,"t1.2.3.4.5":0.0224,"0.2":0.016},"t2.5":{"0.1.2.3.4.5":0.2398,"0":0.1122,"0.2.4":0.3489,"t2.4":0.0872,"0.4":0.0156,"r-":0.0467,"t-":0.0623,"0.2.3.4.5":0.0062,"0.2.5":0.0436,"t1.2.3.4.5":0.0218,"0.2":0.0156},"t1.2.3.4.5":{"0.1.2.3.4.5":0.2179,"0":0.1154,"0.2.4":0.359,"t2.4":0.0897,"0.4":0.016,"r-":0.0481,"t-":0.0641,"0.2.3.4.5":0.0064,"0.2.5":0.0449,"t1.2.3.4.5":0.0224,"0.2":0.016},"0.2":{"0.1.2.3.4.5":0.1996,"0":0.1057,"0.2.4":0.3288,"t2.4":0.0822,"0.4":0.0147,"r-":0.072,"t-":0.0587,"0.2.3.4.5":0.0059,"0.2.5":0.0411,"t1.2.3.4.5":0.0206,"0.2":0.0707}}}},"iv":{"e|0":{"-7":0.033,"-5":0.005,"-4":0.005,"-2":0.006,"-1":0.09,"0":0.662,"1":0.083,"2":0.033,"3":0.008,"4":0.021,"5":0.015,"6":0.012,"7":0.024},"l|0":{"-7":0.051,"-6":0.01,"-5":0.096,"-4":0.051,"-3":0.02,"-2":0.102,"-1":0.239,"0":0.173,"1":0.112,"2":0.036,"3":0.061,"4":0.01,"5":0.02,"7":0.02},"q|0":{"-7":0.01,"-6":0.006,"-5":0.007,"-4":0.035,"-3":0.033,"-2":0.058,"-1":0.104,"0":0.377,"1":0.171,"2":0.055,"3":0.061,"4":0.017,"5":0.008,"6":0.018,"7":0.04},"e|1":{"-7":0.127,"-6":0.017,"-5":0.045,"-4":0.051,"-3":0.047,"-2":0.063,"-1":0.189,"0":0.056,"1":0.206,"2":0.098,"3":0.036,"4":0.024,"5":0.024,"6":0.005,"7":0.012},"q|1":{"-7":0.047,"-6":0.013,"-5":0.047,"-4":0.074,"-3":0.049,"-2":0.085,"-1":0.211,"0":0.118,"1":0.219,"2":0.057,"3":0.025,"5":0.011,"6":0.005,"7":0.034},"q|-1":{"-7":0.013,"-5":0.023,"-4":0.025,"-3":0.026,"-2":0.06,"-1":0.219,"0":0.191,"1":0.151,"2":0.061,"3":0.046,"4":0.067,"5":0.03,"6":0.024,"7":0.062},"l|1":{"-7":0.077,"-6":0.01,"-5":0.044,"-4":0.061,"-3":0.049,"-2":0.089,"-1":0.244,"0":0.198,"1":0.106,"2":0.044,"3":0.025,"4":0.005,"5":0.005,"7":0.04},"e|-1":{"-7":0.008,"-5":0.013,"-4":0.025,"-3":0.028,"-2":0.047,"-1":0.278,"0":0.1,"1":0.153,"2":0.08,"3":0.055,"4":0.072,"5":0.074,"6":0.025,"7":0.038},"s|-1":{"-5":0.013,"-4":0.022,"-3":0.04,"-2":0.1,"-1":0.218,"0":0.049,"1":0.154,"2":0.126,"3":0.063,"4":0.075,"5":0.045,"6":0.013,"7":0.075},"s|1":{"-7":0.052,"-6":0.021,"-5":0.075,"-4":0.089,"-3":0.063,"-2":0.073,"-1":0.201,"0":0.04,"1":0.163,"2":0.108,"3":0.039,"4":0.035,"5":0.028,"6":0.007,"7":0.007},"l|-1":{"-7":0.077,"-6":0.016,"-5":0.033,"-4":0.023,"-3":0.02,"-2":0.055,"-1":0.155,"0":0.083,"1":0.233,"2":0.057,"3":0.077,"4":0.02,"5":0.031,"6":0.018,"7":0.103},"s|0":{"-7":0.028,"-6":0.02,"-5":0.058,"-4":0.082,"-3":0.022,"-2":0.031,"-1":0.185,"0":0.161,"1":0.181,"2":0.079,"3":0.045,"4":0.043,"5":0.022,"7":0.043}}};
  const BACH_DATA = {"stay":2.2,"tr":{"major":{"0":{"0":40.1,"1":11.6,"2":4.6,"3":16.0,"4":16.2,"5":11.6},"1":{"0":29.5,"1":9.2,"2":7.5,"3":9.2,"4":38.2,"5":6.4},"2":{"0":43.2,"1":16.8,"2":5.3,"3":8.4,"4":16.8,"5":9.5},"3":{"0":31.7,"1":12.2,"2":5.4,"3":21.5,"4":23.4,"5":5.9},"4":{"0":40.3,"1":8.7,"2":9.0,"3":9.6,"4":21.4,"5":11.0},"5":{"0":23.8,"1":14.6,"2":7.3,"3":16.6,"4":29.1,"5":8.6}},"minor":{"0":{"0":33.0,"1":10.4,"2":3.5,"3":20.5,"4":26.3,"5":6.3},"1":{"0":33.1,"1":8.3,"2":4.1,"3":11.2,"4":35.5,"5":7.7},"2":{"0":27.4,"1":11.3,"2":8.1,"3":17.7,"4":21.0,"5":14.5},"3":{"0":24.1,"1":8.9,"2":7.6,"3":19.8,"4":33.7,"5":5.9},"4":{"0":31.3,"1":8.6,"2":9.4,"3":15.5,"4":23.7,"5":11.4},"5":{"0":23.1,"1":8.8,"2":11.9,"3":19.4,"4":26.2,"5":10.6}}},"cq":{"M":{"V":0.63,"VI":0.69,"I4":0.42,"ii5":0.31,"ivm":0.09},"m":{"V":0.61,"VI":0.7,"iv":0.07}},"lh":{"g24":{"pedal_note":28.0,"broken_chord":11.0,"alberti":2.4,"wide_broken":18.3,"scalar":37.8,"rest":2.4},"g34":{"pedal_note":16.9,"pedal_chord":0.7,"broken_chord":10.1,"alberti":3.0,"wide_broken":19.1,"scalar":38.4,"dyads_rep":1.3,"chord_rep":0.4,"oct_rep":0.1,"tremolo":2.8,"repeat":0.1,"bass_chord":0.1,"rest":6.8},"g44":{"pedal_note":10.2,"pedal_oct":0.2,"pedal_chord":0.6,"pedal_dyad":0.3,"broken_chord":8.3,"alberti":0.9,"wide_broken":20.2,"scalar":40.4,"dyads_rep":2.0,"chord_rep":0.2,"oct_broken":0.5,"tremolo":2.4,"repeat":0.2,"bass_chord":0.7,"rest":13.0},"g68":{"pedal_note":3.7,"pedal_chord":0.3,"pedal_dyad":0.3,"broken_chord":4.1,"alberti":0.3,"wide_broken":39.5,"scalar":39.1,"dyads_rep":0.3,"tremolo":1.0,"repeat":0.7,"rest":10.5}},"rc":{"q":{"1":{"START":{"0.1.2.3":0.3176,"0.2":0.2692,"0":0.1603,"t-":0.0585,"0.2.3":0.0854,"r-":0.0198,"t1.2.3":0.0257,"t2":0.0181,"t2.3":0.0269,"0.1.2":0.0088,"0.3":0.0097},"0.1.2.3":{"0.1.2.3":0.3176,"0.2":0.2692,"0":0.1603,"t-":0.0585,"0.2.3":0.0854,"r-":0.0198,"t1.2.3":0.0257,"t2":0.0181,"t2.3":0.0269,"0.1.2":0.0088,"0.3":0.0097},"0.2":{"0.1.2.3":0.3176,"0.2":0.2692,"0":0.1603,"t-":0.0585,"0.2.3":0.0854,"r-":0.0198,"t1.2.3":0.0257,"t2":0.0181,"t2.3":0.0269,"0.1.2":0.0088,"0.3":0.0097},"0":{"0.1.2.3":0.3176,"0.2":0.2692,"0":0.1603,"t-":0.0585,"0.2.3":0.0854,"r-":0.0198,"t1.2.3":0.0257,"t2":0.0181,"t2.3":0.0269,"0.1.2":0.0088,"0.3":0.0097},"t-":{"0.1.2.3":0.3176,"0.2":0.2692,"0":0.1603,"t-":0.0585,"0.2.3":0.0854,"r-":0.0198,"t1.2.3":0.0257,"t2":0.0181,"t2.3":0.0269,"0.1.2":0.0088,"0.3":0.0097},"0.2.3":{"0.1.2.3":0.3176,"0.2":0.2692,"0":0.1603,"t-":0.0585,"0.2.3":0.0854,"r-":0.0198,"t1.2.3":0.0257,"t2":0.0181,"t2.3":0.0269,"0.1.2":0.0088,"0.3":0.0097},"r-":{"0.1.2.3":0.3176,"0.2":0.2692,"0":0.1603,"t-":0.0585,"0.2.3":0.0854,"r-":0.0198,"t1.2.3":0.0257,"t2":0.0181,"t2.3":0.0269,"0.1.2":0.0088,"0.3":0.0097},"t1.2.3":{"0.1.2.3":0.3176,"0.2":0.2692,"0":0.1603,"t-":0.0585,"0.2.3":0.0854,"r-":0.0198,"t1.2.3":0.0257,"t2":0.0181,"t2.3":0.0269,"0.1.2":0.0088,"0.3":0.0097},"t2":{"0.1.2.3":0.3176,"0.2":0.2692,"0":0.1603,"t-":0.0585,"0.2.3":0.0854,"r-":0.0198,"t1.2.3":0.0257,"t2":0.0181,"t2.3":0.0269,"0.1.2":0.0088,"0.3":0.0097},"t2.3":{"0.1.2.3":0.3176,"0.2":0.2692,"0":0.1603,"t-":0.0585,"0.2.3":0.0854,"r-":0.0198,"t1.2.3":0.0257,"t2":0.0181,"t2.3":0.0269,"0.1.2":0.0088,"0.3":0.0097},"0.1.2":{"0.1.2.3":0.3176,"0.2":0.2692,"0":0.1603,"t-":0.0585,"0.2.3":0.0854,"r-":0.0198,"t1.2.3":0.0257,"t2":0.0181,"t2.3":0.0269,"0.1.2":0.0088,"0.3":0.0097},"0.3":{"0.1.2.3":0.3176,"0.2":0.2692,"0":0.1603,"t-":0.0585,"0.2.3":0.0854,"r-":0.0198,"t1.2.3":0.0257,"t2":0.0181,"t2.3":0.0269,"0.1.2":0.0088,"0.3":0.0097}},"o":{"START":{"0.1.2.3":0.1562,"0.2":0.2342,"0":0.1906,"t-":0.2233,"0.2.3":0.0475,"r-":0.0114,"t1.2.3":0.0224,"t2":0.0674,"t2.3":0.0052,"0.1.2":0.0086,"0.3":0.0332},"0.1.2.3":{"0.1.2.3":0.6273,"0.2":0.1714,"0":0.0754,"t-":0.0233,"0.2.3":0.0412,"r-":0.0097,"t1.2.3":0.0112,"t2":0.0071,"t2.3":0.015,"0.1.2":0.0123,"0.3":0.0061},"0.2":{"0.1.2.3":0.138,"0.2":0.5654,"0":0.1364,"t-":0.0271,"0.2.3":0.0629,"r-":0.0097,"t1.2.3":0.0221,"t2":0.0154,"t2.3":0.0085,"0.1.2":0.0116,"0.3":0.0029},"0":{"0.1.2.3":0.0969,"0.2":0.1649,"0":0.3842,"t-":0.1797,"0.2.3":0.0231,"r-":0.0137,"t1.2.3":0.0566,"t2":0.0521,"t2.3":0.0181,"0.1.2":0.0071,"0.3":0.0035},"t-":{"0.1.2.3":0.1031,"0.2":0.1565,"0":0.1853,"t-":0.3132,"0.2.3":0.0218,"r-":0.1052,"t1.2.3":0.0193,"t2":0.0707,"t2.3":0.0159,"0.1.2":0.0051,"0.3":0.0039},"0.2.3":{"0.1.2.3":0.2621,"0.2":0.352,"0":0.0893,"t-":0.0233,"0.2.3":0.1583,"r-":0.0097,"t1.2.3":0.0069,"t2":0.0071,"t2.3":0.005,"0.1.2":0.0842,"0.3":0.0021},"r-":{"0.1.2.3":0.0929,"0.2":0.1089,"0":0.0827,"t-":0.0233,"0.2.3":0.0165,"r-":0.6471,"t1.2.3":0.0069,"t2":0.0071,"t2.3":0.0035,"0.1.2":0.0051,"0.3":0.006},"t1.2.3":{"0.1.2.3":0.536,"0.2":0.2538,"0":0.0938,"t-":0.0275,"0.2.3":0.0376,"r-":0.0097,"t1.2.3":0.0111,"t2":0.0071,"t2.3":0.0035,"0.1.2":0.0136,"0.3":0.0063},"t2":{"0.1.2.3":0.1192,"0.2":0.4393,"0":0.2949,"t-":0.0233,"0.2.3":0.0768,"r-":0.0097,"t1.2.3":0.0069,"t2":0.0191,"t2.3":0.0035,"0.1.2":0.0051,"0.3":0.0021},"t2.3":{"0.1.2.3":0.4797,"0.2":0.1979,"0":0.118,"t-":0.0233,"0.2.3":0.0816,"r-":0.0097,"t1.2.3":0.0069,"t2":0.0071,"t2.3":0.0035,"0.1.2":0.0702,"0.3":0.0021},"0.1.2":{"0.1.2.3":0.1911,"0.2":0.2935,"0":0.0766,"t-":0.0233,"0.2.3":0.2644,"r-":0.0097,"t1.2.3":0.0871,"t2":0.0071,"t2.3":0.0327,"0.1.2":0.0124,"0.3":0.0021},"0.3":{"0.1.2.3":0.2653,"0.2":0.0977,"0":0.1639,"t-":0.0255,"0.2.3":0.046,"r-":0.0106,"t1.2.3":0.0075,"t2":0.0077,"t2.3":0.0038,"0.1.2":0.0056,"0.3":0.3663}}},"c":{"1":{"START":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.1.2.3.4.5":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.2.4":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.1.3.5":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"t-":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"t1.2.3.4.5":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"t2.4":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.2.3.4.5":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.4":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"t1.3.5":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.1.2.4":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"t4":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"t2.3.4.5":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"r-":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.1.2.3.4":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.1.2.5":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.1.2.3":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.3.4.5":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"t1.2.4":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.1":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"r4":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.1.2.3.5":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101},"0.2":{"0.1.2.3.4.5":0.3575,"0.2.4":0.1551,"0":0.0506,"0.1.3.5":0.059,"t-":0.0304,"t1.2.3.4.5":0.0287,"t2.4":0.0304,"0.2.3.4.5":0.0287,"0.4":0.0438,"t1.3.5":0.0354,"0.1.2.4":0.0202,"t4":0.0287,"t2.3.4.5":0.0135,"r-":0.0034,"0.1.2.3.4":0.0185,"0.1.2.5":0.0219,"0.1.2.3":0.0152,"0.3.4.5":0.0135,"t1.2.4":0.0051,"0.1":0.0084,"r4":0.0135,"0.1.2.3.5":0.0084,"0.2":0.0101}},"o":{"START":{"0.1.2.3.4.5":0.3767,"0.2.4":0.1891,"0":0.1484,"0.1.3.5":0.0084,"t-":0.0868,"t1.2.3.4.5":0.0518,"t2.4":0.0196,"0.2.3.4.5":0.014,"t1.3.5":0.0028,"0.1.2.4":0.0378,"t2.3.4.5":0.0098,"r-":0.0182,"0.1.2.3.4":0.0042,"0.1.2.3":0.0042,"0.3.4.5":0.0042,"t1.2.4":0.0112,"0.1":0.0056,"0.1.2.3.5":0.0028},"0.1.2.3.4.5":{"0.1.2.3.4.5":0.6844,"0.2.4":0.1297,"0":0.0394,"0.1.3.5":0.0198,"t-":0.0262,"t1.2.3.4.5":0.0123,"t2.4":0.0101,"0.2.3.4.5":0.0072,"0.1.2.4":0.0102,"t2.3.4.5":0.0154,"r-":0.0094,"0.1.2.3.4":0.0022,"0.1.2.3":0.0176,"0.3.4.5":0.0022,"t1.2.4":0.0058,"0.1":0.0029},"0.2.4":{"0.1.2.3.4.5":0.156,"0.2.4":0.6392,"0":0.0806,"0.1.3.5":0.0043,"t-":0.0159,"t1.2.3.4.5":0.0123,"t2.4":0.017,"0.2.3.4.5":0.0072,"0.1.2.4":0.0188,"t2.3.4.5":0.0051,"r-":0.0094,"0.1.2.3.4":0.009,"0.1.2.3":0.0022,"0.3.4.5":0.0022,"t1.2.4":0.0058,"0.1":0.0029,"0.2":0.0076},"0":{"0.1.2.3.4.5":0.1339,"0.2.4":0.1352,"0":0.0188,"0.1.3.5":0.0043,"t-":0.2233,"t1.2.3.4.5":0.2197,"t2.4":0.1657,"0.2.3.4.5":0.0072,"0.1.2.4":0.0051,"t2.3.4.5":0.031,"r-":0.0353,"0.1.2.3.4":0.0022,"0.1.2.3":0.0022,"0.3.4.5":0.0022,"t1.2.4":0.0058,"0.1":0.0029},"0.1.3.5":{"0.1.2.3.4.5":0.3196,"0.2.4":0.2467,"0":0.0558,"0.1.3.5":0.0129,"t-":0.0472,"t1.2.3.4.5":0.0645,"t2.4":0.03,"0.2.3.4.5":0.0214,"t1.3.5":0.0323,"0.1.2.4":0.015,"t4":0.0021,"t2.3.4.5":0.015,"r-":0.0279,"0.1.2.3.4":0.0344,"0.1.2.5":0.0021,"0.1.2.3":0.0064,"0.3.4.5":0.0064,"t1.2.4":0.0452,"0.1":0.0086,"0.1.2.3.5":0.0043,"0.2":0.0021},"t-":{"0.1.2.3.4.5":0.1785,"0.2.4":0.1378,"0":0.0311,"0.1.3.5":0.0072,"t-":0.2784,"t1.2.3.4.5":0.0204,"t2.4":0.0728,"0.2.3.4.5":0.012,"t1.3.5":0.0024,"0.1.2.4":0.0084,"t4":0.0292,"t2.3.4.5":0.0084,"r-":0.1836,"0.1.2.3.4":0.0036,"0.1.2.3":0.0036,"0.3.4.5":0.0036,"t1.2.4":0.0096,"0.1":0.0048,"0.1.2.3.5":0.0024},"t1.2.3.4.5":{"0.1.2.3.4.5":0.4607,"0.2.4":0.2171,"0":0.0364,"0.1.3.5":0.0364,"t-":0.0308,"t1.2.3.4.5":0.0238,"t2.4":0.0196,"0.2.3.4.5":0.042,"t1.3.5":0.0028,"0.1.2.4":0.0098,"t2.3.4.5":0.0098,"r-":0.0182,"0.1.2.3.4":0.0042,"0.1.2.3":0.0042,"0.3.4.5":0.0322,"t1.2.4":0.0112,"0.1":0.0336,"0.1.2.3.5":0.0028},"t2.4":{"0.1.2.3.4.5":0.2166,"0.2.4":0.4536,"0":0.0609,"0.1.3.5":0.0076,"t-":0.0278,"t1.2.3.4.5":0.0215,"t2.4":0.1017,"0.2.3.4.5":0.0127,"t1.3.5":0.0025,"0.1.2.4":0.0369,"t2.3.4.5":0.0089,"r-":0.0165,"0.1.2.3.4":0.0038,"0.1.2.3":0.0038,"0.3.4.5":0.0038,"t1.2.4":0.0101,"0.1":0.0051,"0.1.2.3.5":0.0025},"0.2.3.4.5":{"0.1.2.3.4.5":0.3891,"0.2.4":0.1922,"0":0.0715,"0.1.3.5":0.01,"t-":0.0368,"t1.2.3.4.5":0.0284,"t2.4":0.0234,"0.2.3.4.5":0.0727,"t1.3.5":0.0033,"0.1.2.4":0.0117,"t2.3.4.5":0.0117,"r-":0.0217,"0.1.2.3.4":0.033,"0.1.2.3":0.005,"0.3.4.5":0.033,"t1.2.4":0.0134,"0.1":0.0067,"0.1.2.3.5":0.0313},"0.4":{"0.1.2.3.4.5":0.3498,"0.2.4":0.27,"0":0.089,"0.1.3.5":0.0141,"t-":0.0517,"t1.2.3.4.5":0.0399,"t2.4":0.0329,"0.2.3.4.5":0.0235,"t1.3.5":0.0047,"0.1.2.4":0.0164,"t4":0.0023,"t2.3.4.5":0.0164,"r-":0.0305,"0.1.2.3.4":0.007,"0.1.2.5":0.0023,"0.1.2.3":0.007,"0.3.4.5":0.007,"t1.2.4":0.0188,"0.1":0.0094,"0.1.2.3.5":0.0047,"0.2":0.0023},"t1.3.5":{"0.1.2.3.4.5":0.3498,"0.2.4":0.27,"0":0.061,"0.1.3.5":0.0141,"t-":0.0517,"t1.2.3.4.5":0.0399,"t2.4":0.0329,"0.2.3.4.5":0.0235,"t1.3.5":0.0327,"0.1.2.4":0.0164,"t4":0.0023,"t2.3.4.5":0.0164,"r-":0.0305,"0.1.2.3.4":0.007,"0.1.2.5":0.0023,"0.1.2.3":0.007,"0.3.4.5":0.007,"t1.2.4":0.0188,"0.1":0.0094,"0.1.2.3.5":0.0047,"0.2":0.0023},"0.1.2.4":{"0.1.2.3.4.5":0.2188,"0.2.4":0.4209,"0":0.0942,"0.1.3.5":0.0088,"t-":0.0323,"t1.2.3.4.5":0.025,"t2.4":0.0206,"0.2.3.4.5":0.0427,"t1.3.5":0.0029,"0.1.2.4":0.0663,"t2.3.4.5":0.0103,"r-":0.0191,"0.1.2.3.4":0.0044,"0.1.2.3":0.0044,"0.3.4.5":0.0044,"t1.2.4":0.0117,"0.1":0.0059,"0.1.2.3.5":0.0029},"t4":{"0.1.2.3.4.5":0.3599,"0.2.4":0.2778,"0":0.0628,"0.1.3.5":0.0145,"t-":0.0531,"t1.2.3.4.5":0.0411,"t2.4":0.0338,"0.2.3.4.5":0.0242,"t1.3.5":0.0048,"0.1.2.4":0.0169,"t4":0.0024,"t2.3.4.5":0.0169,"r-":0.0314,"0.1.2.3.4":0.0072,"0.1.2.5":0.0024,"0.1.2.3":0.0072,"0.3.4.5":0.0072,"t1.2.4":0.0193,"0.1":0.0097,"0.1.2.3.5":0.0048,"0.2":0.0024},"t2.3.4.5":{"0.1.2.3.4.5":0.3353,"0.2.4":0.2156,"0":0.0487,"0.1.3.5":0.0672,"t-":0.0412,"t1.2.3.4.5":0.0319,"t2.4":0.0262,"0.2.3.4.5":0.0187,"t1.3.5":0.0037,"0.1.2.4":0.0131,"t2.3.4.5":0.0131,"r-":0.0244,"0.1.2.3.4":0.0056,"0.1.2.5":0.0299,"0.1.2.3":0.0056,"0.3.4.5":0.0056,"t1.2.4":0.071,"0.1":0.0355,"0.1.2.3.5":0.0037},"r-":{"0.1.2.3.4.5":0.3095,"0.2.4":0.2389,"0":0.054,"0.1.3.5":0.0125,"t-":0.0457,"t1.2.3.4.5":0.0353,"t2.4":0.0291,"0.2.3.4.5":0.0208,"t1.3.5":0.0042,"0.1.2.4":0.0145,"t4":0.0021,"t2.3.4.5":0.0145,"r-":0.167,"0.1.2.3.4":0.0062,"0.1.2.5":0.0021,"0.1.2.3":0.0062,"0.3.4.5":0.0062,"t1.2.4":0.0166,"0.1":0.0083,"0.1.2.3.5":0.0042,"0.2":0.0021},"0.1.2.3.4":{"0.1.2.3.4.5":0.3599,"0.2.4":0.2778,"0":0.0628,"0.1.3.5":0.0145,"t-":0.0531,"t1.2.3.4.5":0.0411,"t2.4":0.0338,"0.2.3.4.5":0.0242,"t1.3.5":0.0048,"0.1.2.4":0.0169,"t4":0.0024,"t2.3.4.5":0.0169,"r-":0.0314,"0.1.2.3.4":0.0072,"0.1.2.5":0.0024,"0.1.2.3":0.0072,"0.3.4.5":0.0072,"t1.2.4":0.0193,"0.1":0.0097,"0.1.2.3.5":0.0048,"0.2":0.0024},"0.1.2.5":{"0.1.2.3.4.5":0.3599,"0.2.4":0.2778,"0":0.0628,"0.1.3.5":0.0145,"t-":0.0531,"t1.2.3.4.5":0.0411,"t2.4":0.0338,"0.2.3.4.5":0.0242,"t1.3.5":0.0048,"0.1.2.4":0.0169,"t4":0.0024,"t2.3.4.5":0.0169,"r-":0.0314,"0.1.2.3.4":0.0072,"0.1.2.5":0.0024,"0.1.2.3":0.0072,"0.3.4.5":0.0072,"t1.2.4":0.0193,"0.1":0.0097,"0.1.2.3.5":0.0048,"0.2":0.0024},"0.1.2.3":{"0.1.2.3.4.5":0.3599,"0.2.4":0.2778,"0":0.0628,"0.1.3.5":0.0145,"t-":0.0531,"t1.2.3.4.5":0.0411,"t2.4":0.0338,"0.2.3.4.5":0.0242,"t1.3.5":0.0048,"0.1.2.4":0.0169,"t4":0.0024,"t2.3.4.5":0.0169,"r-":0.0314,"0.1.2.3.4":0.0072,"0.1.2.5":0.0024,"0.1.2.3":0.0072,"0.3.4.5":0.0072,"t1.2.4":0.0193,"0.1":0.0097,"0.1.2.3.5":0.0048,"0.2":0.0024},"0.3.4.5":{"0.1.2.3.4.5":0.3397,"0.2.4":0.2622,"0":0.0593,"0.1.3.5":0.0137,"t-":0.0502,"t1.2.3.4.5":0.0388,"t2.4":0.0319,"0.2.3.4.5":0.0228,"t1.3.5":0.0046,"0.1.2.4":0.016,"t4":0.0023,"t2.3.4.5":0.016,"r-":0.0296,"0.1.2.3.4":0.0068,"0.1.2.5":0.0023,"0.1.2.3":0.0068,"0.3.4.5":0.0068,"t1.2.4":0.0182,"0.1":0.0371,"0.1.2.3.5":0.0326,"0.2":0.0023},"t1.2.4":{"0.1.2.3.4.5":0.3274,"0.2.4":0.2311,"0":0.0523,"0.1.3.5":0.0121,"t-":0.0442,"t1.2.3.4.5":0.0902,"t2.4":0.0281,"0.2.3.4.5":0.0761,"t1.3.5":0.004,"0.1.2.4":0.0141,"t4":0.002,"t2.3.4.5":0.0421,"r-":0.0261,"0.1.2.3.4":0.006,"0.1.2.5":0.002,"0.1.2.3":0.006,"0.3.4.5":0.006,"t1.2.4":0.0161,"0.1":0.008,"0.1.2.3.5":0.004,"0.2":0.002},"0.1":{"0.1.2.3.4.5":0.3498,"0.2.4":0.27,"0":0.061,"0.1.3.5":0.0141,"t-":0.0517,"t1.2.3.4.5":0.0399,"t2.4":0.0609,"0.2.3.4.5":0.0235,"t1.3.5":0.0047,"0.1.2.4":0.0164,"t4":0.0023,"t2.3.4.5":0.0164,"r-":0.0305,"0.1.2.3.4":0.007,"0.1.2.5":0.0023,"0.1.2.3":0.007,"0.3.4.5":0.007,"t1.2.4":0.0188,"0.1":0.0094,"0.1.2.3.5":0.0047,"0.2":0.0023},"r4":{"0.1.2.3.4.5":0.3599,"0.2.4":0.2778,"0":0.0628,"0.1.3.5":0.0145,"t-":0.0531,"t1.2.3.4.5":0.0411,"t2.4":0.0338,"0.2.3.4.5":0.0242,"t1.3.5":0.0048,"0.1.2.4":0.0169,"t4":0.0024,"t2.3.4.5":0.0169,"r-":0.0314,"0.1.2.3.4":0.0072,"0.1.2.5":0.0024,"0.1.2.3":0.0072,"0.3.4.5":0.0072,"t1.2.4":0.0193,"0.1":0.0097,"0.1.2.3.5":0.0048,"0.2":0.0024},"0.1.2.3.5":{"0.1.2.3.4.5":0.3297,"0.2.4":0.2544,"0":0.0575,"0.1.3.5":0.0133,"t-":0.0487,"t1.2.3.4.5":0.0936,"t2.4":0.031,"0.2.3.4.5":0.0221,"t1.3.5":0.0044,"0.1.2.4":0.0155,"t4":0.0022,"t2.3.4.5":0.0435,"r-":0.0288,"0.1.2.3.4":0.0066,"0.1.2.5":0.0022,"0.1.2.3":0.0066,"0.3.4.5":0.0066,"t1.2.4":0.0177,"0.1":0.0089,"0.1.2.3.5":0.0044,"0.2":0.0022},"0.2":{"0.1.2.3.4.5":0.3599,"0.2.4":0.2778,"0":0.0628,"0.1.3.5":0.0145,"t-":0.0531,"t1.2.3.4.5":0.0411,"t2.4":0.0338,"0.2.3.4.5":0.0242,"t1.3.5":0.0048,"0.1.2.4":0.0169,"t4":0.0024,"t2.3.4.5":0.0169,"r-":0.0314,"0.1.2.3.4":0.0072,"0.1.2.5":0.0024,"0.1.2.3":0.0072,"0.3.4.5":0.0072,"t1.2.4":0.0193,"0.1":0.0097,"0.1.2.3.5":0.0048,"0.2":0.0024}}}},"iv":{"e|1":{"-7":0.079,"-6":0.035,"-5":0.066,"-4":0.093,"-3":0.063,"-2":0.098,"-1":0.136,"0":0.026,"1":0.184,"2":0.117,"3":0.041,"4":0.026,"5":0.021,"6":0.004,"7":0.011},"q|1":{"-7":0.058,"-6":0.084,"-5":0.069,"-4":0.098,"-3":0.027,"-2":0.116,"-1":0.178,"0":0.054,"1":0.205,"2":0.037,"3":0.031,"4":0.019,"5":0.012,"6":0.004,"7":0.009},"s|1":{"-7":0.033,"-6":0.022,"-5":0.047,"-4":0.063,"-3":0.037,"-2":0.11,"-1":0.268,"0":0.024,"1":0.268,"2":0.07,"3":0.022,"4":0.017,"5":0.01,"7":0.005},"s|-1":{"-4":0.008,"-3":0.009,"-2":0.054,"-1":0.344,"0":0.009,"1":0.296,"2":0.088,"3":0.039,"4":0.044,"5":0.04,"6":0.024,"7":0.037},"e|-1":{"-7":0.005,"-5":0.006,"-4":0.015,"-3":0.012,"-2":0.063,"-1":0.269,"0":0.038,"1":0.197,"2":0.116,"3":0.062,"4":0.051,"5":0.074,"6":0.032,"7":0.057},"l|1":{"-7":0.056,"-6":0.038,"-5":0.062,"-4":0.079,"-3":0.052,"-2":0.115,"-1":0.276,"0":0.083,"1":0.101,"2":0.071,"3":0.018,"4":0.014,"5":0.006,"6":0.012,"7":0.016},"q|-1":{"-7":0.006,"-6":0.006,"-4":0.02,"-3":0.013,"-2":0.057,"-1":0.225,"0":0.044,"1":0.178,"2":0.062,"3":0.091,"4":0.073,"5":0.112,"6":0.037,"7":0.073},"s|0":{"-6":0.005,"-5":0.007,"-4":0.015,"-3":0.023,"-2":0.058,"-1":0.463,"0":0.047,"1":0.198,"2":0.047,"3":0.04,"4":0.02,"5":0.048,"6":0.015,"7":0.013},"e|0":{"-7":0.032,"-6":0.007,"-5":0.036,"-4":0.021,"-3":0.032,"-2":0.046,"-1":0.253,"0":0.302,"1":0.157,"2":0.039,"3":0.025,"4":0.014,"5":0.018,"6":0.007,"7":0.011},"l|-1":{"-6":0.028,"-5":0.017,"-4":0.021,"-3":0.01,"-2":0.086,"-1":0.255,"0":0.079,"1":0.128,"2":0.072,"3":0.059,"4":0.045,"5":0.09,"6":0.024,"7":0.086},"q|0":{"-7":0.019,"-4":0.019,"-3":0.038,"-2":0.058,"-1":0.327,"0":0.154,"1":0.154,"2":0.096,"3":0.077,"5":0.038,"7":0.019},"l|0":{"-6":0.013,"-4":0.025,"-3":0.062,"-2":0.013,"-1":0.275,"0":0.212,"1":0.2,"2":0.087,"3":0.037,"4":0.05,"5":0.013,"7":0.013}},"lrc":{"q":{"1":{"START":{"0.2":0.2475,"0":0.2504,"0.1.2.3":0.1646,"r-":0.1194,"t-":0.0854,"0.2.3":0.0613,"t2":0.0219,"t1.2.3":0.0129,"0.3":0.0208,"0.1.2":0.0068,"t2.3":0.009},"0.2":{"0.2":0.2475,"0":0.2504,"0.1.2.3":0.1646,"r-":0.1194,"t-":0.0854,"0.2.3":0.0613,"t2":0.0219,"t1.2.3":0.0129,"0.3":0.0208,"0.1.2":0.0068,"t2.3":0.009},"0":{"0.2":0.2475,"0":0.2504,"0.1.2.3":0.1646,"r-":0.1194,"t-":0.0854,"0.2.3":0.0613,"t2":0.0219,"t1.2.3":0.0129,"0.3":0.0208,"0.1.2":0.0068,"t2.3":0.009},"0.1.2.3":{"0.2":0.2475,"0":0.2504,"0.1.2.3":0.1646,"r-":0.1194,"t-":0.0854,"0.2.3":0.0613,"t2":0.0219,"t1.2.3":0.0129,"0.3":0.0208,"0.1.2":0.0068,"t2.3":0.009},"r-":{"0.2":0.2475,"0":0.2504,"0.1.2.3":0.1646,"r-":0.1194,"t-":0.0854,"0.2.3":0.0613,"t2":0.0219,"t1.2.3":0.0129,"0.3":0.0208,"0.1.2":0.0068,"t2.3":0.009},"t-":{"0.2":0.2475,"0":0.2504,"0.1.2.3":0.1646,"r-":0.1194,"t-":0.0854,"0.2.3":0.0613,"t2":0.0219,"t1.2.3":0.0129,"0.3":0.0208,"0.1.2":0.0068,"t2.3":0.009},"0.2.3":{"0.2":0.2475,"0":0.2504,"0.1.2.3":0.1646,"r-":0.1194,"t-":0.0854,"0.2.3":0.0613,"t2":0.0219,"t1.2.3":0.0129,"0.3":0.0208,"0.1.2":0.0068,"t2.3":0.009},"t2":{"0.2":0.2475,"0":0.2504,"0.1.2.3":0.1646,"r-":0.1194,"t-":0.0854,"0.2.3":0.0613,"t2":0.0219,"t1.2.3":0.0129,"0.3":0.0208,"0.1.2":0.0068,"t2.3":0.009},"t1.2.3":{"0.2":0.2475,"0":0.2504,"0.1.2.3":0.1646,"r-":0.1194,"t-":0.0854,"0.2.3":0.0613,"t2":0.0219,"t1.2.3":0.0129,"0.3":0.0208,"0.1.2":0.0068,"t2.3":0.009},"0.3":{"0.2":0.2475,"0":0.2504,"0.1.2.3":0.1646,"r-":0.1194,"t-":0.0854,"0.2.3":0.0613,"t2":0.0219,"t1.2.3":0.0129,"0.3":0.0208,"0.1.2":0.0068,"t2.3":0.009},"0.1.2":{"0.2":0.2475,"0":0.2504,"0.1.2.3":0.1646,"r-":0.1194,"t-":0.0854,"0.2.3":0.0613,"t2":0.0219,"t1.2.3":0.0129,"0.3":0.0208,"0.1.2":0.0068,"t2.3":0.009},"t2.3":{"0.2":0.2475,"0":0.2504,"0.1.2.3":0.1646,"r-":0.1194,"t-":0.0854,"0.2.3":0.0613,"t2":0.0219,"t1.2.3":0.0129,"0.3":0.0208,"0.1.2":0.0068,"t2.3":0.009}},"o":{"START":{"0.2":0.1565,"0":0.2154,"0.1.2.3":0.0681,"r-":0.0403,"t-":0.392,"0.2.3":0.0115,"t2":0.0552,"t1.2.3":0.0086,"0.3":0.047,"0.1.2":0.0028,"t2.3":0.0025},"0.2":{"0.2":0.5846,"0":0.1654,"0.1.2.3":0.0741,"r-":0.0348,"t-":0.0428,"0.2.3":0.0368,"t2":0.0198,"t1.2.3":0.0233,"0.3":0.0042,"0.1.2":0.0063,"t2.3":0.0081},"0":{"0.2":0.113,"0":0.4467,"0.1.2.3":0.0526,"r-":0.0512,"t-":0.2213,"0.2.3":0.0117,"t2":0.0497,"t1.2.3":0.0316,"0.3":0.0049,"0.1.2":0.0028,"t2.3":0.0147},"0.1.2.3":{"0.2":0.1774,"0":0.1039,"0.1.2.3":0.5862,"r-":0.0348,"t-":0.0397,"0.2.3":0.0247,"t2":0.0086,"t1.2.3":0.007,"0.3":0.0055,"0.1.2":0.0099,"t2.3":0.0025},"r-":{"0.2":0.084,"0":0.1302,"0.1.2.3":0.0485,"r-":0.6662,"t-":0.0379,"0.2.3":0.0088,"t2":0.0086,"t1.2.3":0.0058,"0.3":0.0039,"0.1.2":0.0036,"t2.3":0.0025},"t-":{"0.2":0.0874,"0":0.3687,"0.1.2.3":0.0479,"r-":0.1191,"t-":0.3093,"0.2.3":0.0097,"t2":0.0226,"t1.2.3":0.0199,"0.3":0.0031,"0.1.2":0.0028,"t2.3":0.0095},"0.2.3":{"0.2":0.3673,"0":0.0909,"0.1.2.3":0.1753,"r-":0.0348,"t-":0.0379,"0.2.3":0.2025,"t2":0.0086,"t1.2.3":0.0058,"0.3":0.0031,"0.1.2":0.0714,"t2.3":0.0025},"t2":{"0.2":0.3255,"0":0.3082,"0.1.2.3":0.0822,"r-":0.0348,"t-":0.051,"0.2.3":0.0121,"t2":0.1656,"t1.2.3":0.0091,"0.3":0.0031,"0.1.2":0.0028,"t2.3":0.0058},"t1.2.3":{"0.2":0.1952,"0":0.1368,"0.1.2.3":0.5194,"r-":0.0348,"t-":0.0527,"0.2.3":0.0285,"t2":0.0086,"t1.2.3":0.0107,"0.3":0.0031,"0.1.2":0.0077,"t2.3":0.0025},"0.3":{"0.2":0.1141,"0":0.244,"0.1.2.3":0.0983,"r-":0.0348,"t-":0.0379,"0.2.3":0.0162,"t2":0.0086,"t1.2.3":0.0058,"0.3":0.4201,"0.1.2":0.0177,"t2.3":0.0025},"0.1.2":{"0.2":0.2686,"0":0.2165,"0.1.2.3":0.0462,"r-":0.0348,"t-":0.0858,"0.2.3":0.0855,"t2":0.0182,"t1.2.3":0.1496,"0.3":0.0031,"0.1.2":0.0028,"t2.3":0.0888},"t2.3":{"0.2":0.2545,"0":0.104,"0.1.2.3":0.1715,"r-":0.0348,"t-":0.1319,"0.2.3":0.1237,"t2":0.0295,"t1.2.3":0.0058,"0.3":0.0031,"0.1.2":0.1386,"t2.3":0.0025}}},"c":{"1":{"START":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"0.2.4":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"0.1.2.3.4.5":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"0":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"r-":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"0.4":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"t2.4":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"t-":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"0.2.3.4.5":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"0.2":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"0.1.2.4":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"t1.3.5":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"t1.2.3.4.5":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"0.1.2":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"0.1.2.3.4":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"0.3.4.5":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"r1.2.3.4.5":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053},"r2.4":{"0.2.4":0.348,"0.1.2.3.4.5":0.2333,"0":0.1107,"r-":0.0573,"0.4":0.0507,"t2.4":0.012,"t-":0.0227,"0.2.3.4.5":0.028,"0.2":0.0227,"0.1.2.4":0.0253,"t1.3.5":0.024,"t1.2.3.4.5":0.008,"0.1.2":0.02,"0.1.2.3.4":0.0173,"0.3.4.5":0.0133,"r1.2.3.4.5":0.0053}},"o":{"START":{"0.2.4":0.3322,"0.1.2.3.4.5":0.2948,"0":0.1147,"r-":0.0748,"0.4":0.0221,"t2.4":0.0561,"t-":0.0306,"0.2.3.4.5":0.0153,"0.2":0.0136,"0.1.2.4":0.0068,"t1.2.3.4.5":0.0153,"r1.2.3.4.5":0.0085,"r2.4":0.0136},"0.2.4":{"0.2.4":0.6255,"0.1.2.3.4.5":0.0871,"0":0.0844,"r-":0.0261,"0.4":0.0574,"t2.4":0.0467,"t-":0.0107,"0.2.3.4.5":0.0099,"0.2":0.0273,"0.1.2.4":0.0114,"t1.2.3.4.5":0.0053,"r1.2.3.4.5":0.003,"r2.4":0.0047},"0.1.2.3.4.5":{"0.2.4":0.2019,"0.1.2.3.4.5":0.6658,"0":0.0302,"r-":0.0261,"0.4":0.0077,"t2.4":0.0196,"t-":0.0107,"0.2.3.4.5":0.0053,"0.2":0.0047,"0.1.2.4":0.0143,"t1.2.3.4.5":0.0053,"r1.2.3.4.5":0.003,"r2.4":0.0047},"0":{"0.2.4":0.133,"0.1.2.3.4.5":0.1633,"0":0.1738,"r-":0.071,"0.4":0.0077,"t2.4":0.1542,"t-":0.1094,"0.2.3.4.5":0.0053,"0.2":0.0047,"0.1.2.4":0.0024,"t1.2.3.4.5":0.0592,"r1.2.3.4.5":0.0389,"r2.4":0.0765},"r-":{"0.2.4":0.1061,"0.1.2.3.4.5":0.0735,"0":0.0302,"r-":0.7061,"0.4":0.0077,"t2.4":0.0196,"t-":0.0107,"0.2.3.4.5":0.0053,"0.2":0.0047,"0.1.2.4":0.0024,"t1.2.3.4.5":0.0053,"r1.2.3.4.5":0.023,"r2.4":0.0047},"0.4":{"0.2.4":0.3831,"0.1.2.3.4.5":0.205,"0":0.1733,"r-":0.0529,"0.4":0.0436,"t2.4":0.0677,"t-":0.0216,"0.2.3.4.5":0.0108,"0.2":0.0096,"0.1.2.4":0.0048,"t1.2.3.4.5":0.0108,"r1.2.3.4.5":0.006,"r2.4":0.0096},"t2.4":{"0.2.4":0.5278,"0.1.2.3.4.5":0.1221,"0":0.1227,"r-":0.0334,"0.4":0.0379,"t2.4":0.025,"t-":0.0137,"0.2.3.4.5":0.0068,"0.2":0.0901,"0.1.2.4":0.003,"t1.2.3.4.5":0.0068,"r1.2.3.4.5":0.0038,"r2.4":0.0061},"t-":{"0.2.4":0.2151,"0.1.2.3.4.5":0.149,"0":0.0613,"r-":0.1929,"0.4":0.0156,"t2.4":0.0957,"t-":0.2176,"0.2.3.4.5":0.0108,"0.2":0.0096,"0.1.2.4":0.0048,"t1.2.3.4.5":0.0108,"r1.2.3.4.5":0.006,"r2.4":0.0096},"0.2.3.4.5":{"0.2.4":0.3025,"0.1.2.3.4.5":0.2182,"0":0.1062,"r-":0.0675,"0.4":0.0199,"t2.4":0.0506,"t-":0.0276,"0.2.3.4.5":0.1538,"0.2":0.0123,"0.1.2.4":0.0061,"t1.2.3.4.5":0.0138,"r1.2.3.4.5":0.0077,"r2.4":0.0123},"0.2":{"0.2.4":0.3602,"0.1.2.3.4.5":0.2108,"0":0.0867,"r-":0.0748,"0.4":0.0221,"t2.4":0.1121,"t-":0.0306,"0.2.3.4.5":0.0433,"0.2":0.0136,"0.1.2.4":0.0068,"t1.2.3.4.5":0.0153,"r1.2.3.4.5":0.0085,"r2.4":0.0136},"0.1.2.4":{"0.2.4":0.5149,"0.1.2.3.4.5":0.1627,"0":0.0949,"r-":0.0577,"0.4":0.0171,"t2.4":0.0433,"t-":0.0236,"0.2.3.4.5":0.0398,"0.2":0.0105,"0.1.2.4":0.0052,"t1.2.3.4.5":0.0118,"r1.2.3.4.5":0.0066,"r2.4":0.0105},"t1.3.5":{"0.2.4":0.3538,"0.1.2.3.4.5":0.2451,"0":0.1008,"r-":0.087,"0.4":0.0257,"t2.4":0.0652,"t-":0.0356,"0.2.3.4.5":0.0178,"0.2":0.0158,"0.1.2.4":0.0079,"t1.2.3.4.5":0.0178,"0.3.4.5":0.002,"r1.2.3.4.5":0.0099,"r2.4":0.0158},"t1.2.3.4.5":{"0.2.4":0.3783,"0.1.2.3.4.5":0.2599,"0":0.0839,"r-":0.0723,"0.4":0.0214,"t2.4":0.0543,"t-":0.0296,"0.2.3.4.5":0.0428,"0.2":0.0132,"0.1.2.4":0.0066,"t1.2.3.4.5":0.0148,"r1.2.3.4.5":0.0082,"r2.4":0.0132},"0.1.2":{"0.2.4":0.2349,"0.1.2.3.4.5":0.1627,"0":0.1229,"r-":0.0577,"0.4":0.0171,"t2.4":0.2393,"t-":0.0236,"0.2.3.4.5":0.0118,"0.2":0.0105,"0.1.2.4":0.0052,"t1.2.3.4.5":0.0958,"r1.2.3.4.5":0.0066,"r2.4":0.0105},"0.1.2.3.4":{"0.2.4":0.3538,"0.1.2.3.4.5":0.2451,"0":0.1008,"r-":0.087,"0.4":0.0257,"t2.4":0.0652,"t-":0.0356,"0.2.3.4.5":0.0178,"0.2":0.0158,"0.1.2.4":0.0079,"t1.2.3.4.5":0.0178,"0.3.4.5":0.002,"r1.2.3.4.5":0.0099,"r2.4":0.0158},"0.3.4.5":{"0.2.4":0.3339,"0.1.2.3.4.5":0.2873,"0":0.0951,"r-":0.0821,"0.4":0.0243,"t2.4":0.0616,"t-":0.0336,"0.2.3.4.5":0.0168,"0.2":0.0149,"0.1.2.4":0.0075,"t1.2.3.4.5":0.0168,"r1.2.3.4.5":0.0093,"r2.4":0.0149},"r1.2.3.4.5":{"0.2.4":0.2844,"0.1.2.3.4.5":0.225,"0":0.249,"r-":0.0699,"0.4":0.0207,"t2.4":0.0524,"t-":0.0286,"0.2.3.4.5":0.0143,"0.2":0.0127,"0.1.2.4":0.0064,"t1.2.3.4.5":0.0143,"r1.2.3.4.5":0.0079,"r2.4":0.0127},"r2.4":{"0.2.4":0.4804,"0.1.2.3.4.5":0.197,"0":0.081,"r-":0.0699,"0.4":0.0207,"t2.4":0.0524,"t-":0.0286,"0.2.3.4.5":0.0143,"0.2":0.0127,"0.1.2.4":0.0064,"t1.2.3.4.5":0.0143,"r1.2.3.4.5":0.0079,"r2.4":0.0127}}}},"liv":{"e|1":{"-7":0.069,"-6":0.033,"-5":0.037,"-4":0.081,"-3":0.034,"-2":0.109,"-1":0.133,"0":0.025,"1":0.298,"2":0.112,"3":0.039,"4":0.011,"5":0.008,"7":0.009},"q|1":{"-7":0.114,"-6":0.045,"-5":0.042,"-4":0.118,"-3":0.038,"-2":0.08,"-1":0.127,"0":0.032,"1":0.248,"2":0.046,"3":0.054,"4":0.022,"5":0.013,"7":0.018},"s|1":{"-7":0.015,"-6":0.021,"-5":0.022,"-4":0.039,"-3":0.024,"-2":0.11,"-1":0.337,"0":0.008,"1":0.343,"2":0.05,"3":0.017,"4":0.006,"5":0.004},"s|-1":{"-4":0.008,"-3":0.006,"-2":0.043,"-1":0.425,"0":0.008,"1":0.292,"2":0.08,"3":0.035,"4":0.035,"5":0.031,"6":0.016,"7":0.015},"e|-1":{"-7":0.011,"-5":0.005,"-4":0.018,"-3":0.015,"-2":0.083,"-1":0.288,"0":0.03,"1":0.216,"2":0.081,"3":0.104,"4":0.025,"5":0.044,"6":0.016,"7":0.061},"q|-1":{"-7":0.018,"-5":0.008,"-4":0.018,"-3":0.01,"-2":0.087,"-1":0.216,"0":0.019,"1":0.137,"2":0.115,"3":0.126,"4":0.046,"5":0.05,"6":0.039,"7":0.108},"l|-1":{"-7":0.012,"-6":0.012,"-5":0.007,"-4":0.015,"-3":0.018,"-2":0.065,"-1":0.168,"0":0.076,"1":0.148,"2":0.06,"3":0.098,"4":0.043,"5":0.037,"6":0.042,"7":0.201},"e|0":{"-7":0.017,"-6":0.004,"-5":0.008,"-4":0.093,"-3":0.008,"-2":0.008,"-1":0.253,"0":0.338,"1":0.19,"2":0.008,"3":0.034,"4":0.004,"5":0.004,"6":0.004,"7":0.025},"l|1":{"-7":0.097,"-6":0.049,"-5":0.038,"-4":0.099,"-3":0.02,"-2":0.113,"-1":0.218,"0":0.098,"1":0.112,"2":0.052,"3":0.034,"4":0.025,"5":0.014,"6":0.007,"7":0.025},"s|0":{"-5":0.021,"-2":0.138,"-1":0.332,"1":0.391,"2":0.045,"3":0.017,"4":0.021,"5":0.007,"6":0.007,"7":0.014},"l|0":{"-7":0.102,"-5":0.02,"-2":0.02,"-1":0.102,"0":0.327,"1":0.184,"2":0.041,"3":0.041,"4":0.061,"7":0.102},"q|0":{"-7":0.1,"-6":0.05,"-4":0.033,"-2":0.017,"-1":0.45,"0":0.217,"1":0.1,"5":0.033}},"subj":{"3":[{"dur":[0.5,0.5,0.5,0.5,0.5,0.5],"off":[0,1,0,3,-2,-3]},{"dur":[0.5,0.5,0.5,0.5,0.5,0.25,0.25],"off":[0,1,2,3,1,2,0]},{"dur":[0.5,0.5,0.5,0.5,0.5,0.5],"off":[0,2,0,4,0,7]},{"dur":[0.25,0.25,0.25,0.25,0.5,0.5,1.0],"off":[0,-1,-2,-3,-2,-4,1]}],"4":[{"dur":[0.5,0.5,0.5,1.0,1.5],"off":[0,1,-4,-5,-4]},{"dur":[0.25,0.25,0.5,0.5,0.5,0.25,0.25,0.5,0.5,0.5],"off":[0,-1,0,-3,-2,0,-1,0,1,-3]},{"dur":[0.25,0.25,0.5,0.5,0.5,0.25,0.25,0.5,0.5,0.25,0.25],"off":[0,-1,0,1,2,2,1,2,3,4,3]},{"dur":[0.5,0.5,0.5,1.0,0.5,0.25,0.25,0.5],"off":[0,-1,0,1,-3,-2,-1,0]},{"dur":[0.5,0.25,0.25,0.25,0.25,0.5,0.5,0.5,0.25,0.25,0.5],"off":[0,1,0,-1,0,5,3,0,-1,-2,-1]},{"dur":[1.5,0.5,0.25,0.25,0.25,0.25,0.5,0.5],"off":[0,7,6,7,8,7,6,6]},{"dur":[0.5,1.0,0.5,0.25,0.25,0.25,0.25,0.25,0.25,0.25,0.25],"off":[0,7,6,7,4,7,9,8,4,8,10]},{"dur":[1.0,1.0,1.0,1.0],"off":[0,-7,-5,-3]},{"dur":[1.0,1.0,1.0,1.0],"off":[0,2,3,2]},{"dur":[0.25,0.25,0.25,0.25,0.25,0.25,0.25,0.25,0.25,0.25,0.25,0.25,0.25,0.25,0.25,0.25],"off":[0,-1,0,1,2,-3,-2,-1,-2,-4,3,2,1,0,-1,5]}]}};
  
  function dataRhythm(D, N, comp, endLong, rng, rcKey) {
    const pt = comp ? 'c' : 'q', np = comp ? 2 : N, sl = comp ? 6 : 4;
    const tab = D[rcKey || 'rc'][pt];
    let prev = 'START', sounding = false;
    const toks = [];
    for (let i = 0; i < np; i++) {
      const t = tab[i === 0 ? '1' : 'o'], row = t[prev] || t.START;
      let items = Object.keys(row).map(x => ({ x, w: row[x] })).filter(it => !(it.x[0] === 't' && (i === 0 || !sounding)));
      if (endLong && i === np - 1) items = items.filter(it => it.x === '0');
      if (i === 0 && !items.length) items = [{ x: '0', w: 1 }];
      if (!items.length) items = [{ x: '0', w: 1 }];
      const cell = pickWeighted(items, rng).x;
      prev = cell;
      let hd = 'o', body = cell;
      if (cell[0] === 't' || cell[0] === 'r') { hd = cell[0]; body = cell.slice(1); }
      const ons = body === '-' ? [] : body.split('.').map(Number);
      for (let s = 0; s < sl; s++) {
        if (ons.includes(s)) toks.push('n');
        else if (ons.length && s > ons[0]) toks.push('h');
        else toks.push(hd === 't' ? 'h' : 'r');
      }
      sounding = toks[toks.length - 1] !== 'r';
    }
    if (!toks.includes('n')) toks[0] = 'n';
    return toks; // 'n' 새 음 · 'h' 이어짐 · 'r' 쉼 (1칸 = 16분음표)
  }

  // 데이터 기반 오른손 한 마디: 한 박의 리듬 셀을 이어 붙이고, 음은 도수 이동 확률로 고른다.
  // 박 머리·긴 음은 화음 구성음 ±1도로 맞추고, 같은 음은 두 번까지만 반복한다.
  function dataRH(c, D, lis, endLong, dblStart, dblStay, o) {
    o = o || {};
    const { d, kit, rng, N, comp } = c;
    const st = o.vs || c.st, LO = o.lo || 60, HI = o.hi || 84, CEN = o.cen || 73;
    const ALL = [0, 1, 2, 3, 4, 5, 6];
    const toks = dataRhythm(D, N, comp, endLong, rng, o.rc);
    const all = kit.posIn(LO, HI, ALL, d), ct = kit.posIn(LO, HI, lis, d);
    const bot = all[0], top = all[all.length - 1];
    const mid = p => kit.midiAt(p, kit.alterOf(((p % 7) + 7) % 7, d));
    const cen = all.reduce((a, b) => Math.abs(mid(b) - CEN) < Math.abs(mid(a) - CEN) ? b : a);
    const lens = []; const ons = [];
    toks.forEach((t, s) => {
      if (t === 'n') { ons.push({ s }); lens.push(1); }
      else if (t === 'h' && lens.length && toks[s - 1] !== 'r') lens[lens.length - 1]++;
    });
    const fresh = st.rhP === undefined;
    let cur = fresh ? cen : Math.max(bot, Math.min(top, st.rhP));
    let pIv = st.rhIv === undefined ? 0 : st.rhIv, rep = st.rhRep || 0, first = true;
    const dcOf = g => g <= 0.25 ? 's' : g <= 0.5 ? 'e' : g <= 1 ? 'q' : 'l';
    const evs = [];
    ons.forEach((on, i) => {
      let p = cur;
      const dc = first ? (st.rhDc || 'e') : dcOf((on.s - ons[i - 1].s) * 0.25);
      if (!(first && fresh)) {
        const IVT = D[o.iv || 'iv'], row = IVT[dc + '|' + pIv] || IVT[dc + '|0'];
        const items = [];
        Object.keys(row).forEach(sv => {
          const iv = +sv, np2 = cur + iv;
          if (np2 < bot || np2 > top) return;
          if (iv === 0 && rep >= 1) return;
          items.push({ x: iv, w: row[sv] * Math.exp(-Math.abs(np2 - cen) / 6) });
        });
        const iv = items.length ? pickWeighted(items, rng).x : (cur > cen ? -1 : 1);
        p = cur + iv;
        const strong = on.s % (comp ? 6 : 4) === 0;
        if (iv !== 0 && (strong || lens[i] >= 4)) {
          const cand = ct.filter(x => Math.abs(x - p) <= 1 && x !== cur).sort((a, b) => Math.abs(a - p) - Math.abs(b - p));
          if (cand.length) p = cand[0];
        }
      }
      rep = p === cur && !(first && fresh) ? rep + 1 : 0;
      pIv = Math.sign(p - cur);
      cur = p; first = false;
      evs.push({ s: on.s, n: lens[i], p });
    });
    st.rhP = cur; st.rhIv = pIv; st.rhRep = rep; st.rhPos = cur;
    st.rhDc = dcOf(lens[lens.length - 1] * 0.25);
    let rh = [], pos = 0;
    evs.forEach(e => {
      if (e.s > pos) rh.push(rest(pos * 0.25, (e.s - pos) * 0.25));
      rh.push(evn(e.s * 0.25, e.n * 0.25, [kit.pit(e.p, d)]));
      pos = e.s + e.n;
    });
    if (pos < toks.length) rh.push(rest(pos * 0.25, (toks.length - pos) * 0.25));
    st.dbl = dblStart > 0 && rng() < (st.dbl ? dblStay : dblStart); // 옥타브 겹치기
    if (st.dbl) rh = rh.map(x => {
      if (x.rest || x.notes.length !== 1 || x.notes[0].midi - 12 < 58) return x;
      const n = x.notes[0];
      return { ...x, notes: [makePitch({ li: n.li, alter: n.alter }, n.midi - 12), n] };
    });
    return rh;
  }

  // 데이터 기반 왼손 한 마디: 박자 그룹별 반주형 비율대로 고르고, 앞 마디와 같은 형태는 stay배 가중.
  function dataLH(c, D, o) {
    const { d, dn, idx, kit, st, rng, N, comp } = c;
    const l = kit.L(d), ALL = [0, 1, 2, 3, 4, 5, 6];
    const r = kit.rootNear(d, o.lo || 36, o.hi || 47, st.lhRoot || 43);
    st.lhRoot = r.midi;
    const R = makePitch(kit.tone(l.r, d), r.midi + 12);
    const t = kit.above(kit.tone(l.t, d), r.midi), f = kit.above(kit.tone(l.f, d), t.midi);
    const t2 = kit.above(kit.tone(l.t, d), R.midi);
    const chd = kit.voice([kit.tone(l.t, d), kit.tone(l.f, d), kit.tone(l.r, d)], 54, 46, 66, true);
    const n8 = N * 2;
    const ev8 = arr => Array.from({ length: n8 }, (_, i) => evn(i * 0.5, 0.5, [arr[i % arr.length]]));
    const per = comp ? [0, 1.5] : Array.from({ length: N }, (_, i) => i);
    const unit = comp ? 1.5 : 1;
    const dy = chd ? chd.slice().sort((a, b) => a.midi - b.midi).slice(0, 2) : [t, f];
    const walk = () => { // 음계를 따라 걷는 베이스: 다음 화음의 근음 쪽으로
      const cnt = rng() < 0.35 ? n8 : N * (comp ? 2 : 1);
      const unitW = N / cnt;
      const p0 = kit.posOf(r);
      let delta = mod(dn - d, 7); if (delta > 3) delta -= 7;
      const sg = delta === 0 ? (rng() < 0.5 ? 1 : -1) : Math.sign(delta);
      const lo = kit.posIn(36, 60, ALL, d); const bl = lo[0], bt = lo[lo.length - 1];
      return Array.from({ length: cnt }, (_, i) => {
        let q = p0 + sg * i;
        if (q > bt) q = bt - (q - bt); if (q < bl) q = bl + (bl - q);
        return evn(i * unitW, unitW, [kit.pit(q, d)]);
      });
    };
    const TEX = {
      pedal_note: () => [evn(0, N, [r])],
      pedal_oct: () => [evn(0, N, [r, R])],
      pedal_chord: () => chd ? [evn(0, N, chd)] : [evn(0, N, [r, R])],
      pedal_dyad: () => [evn(0, N, [r, f])],
      broken_chord: () => ev8(comp ? [r, t, f, R, f, t] : [r, t, f, t]),
      alberti: () => ev8(comp ? [r, f, t, f, t, f] : [r, f, t, f]),
      wide_broken: () => ev8(comp ? [r, f, t2, R, t2, f] : [r, t, f, R, f, t, f, t]),
      scalar: walk,
      dyads_rep: () => Array.from({ length: comp ? n8 : N }, (_, i) => evn(i * (comp ? 0.5 : 1), comp ? 0.5 : 1, dy)),
      chord_rep: () => chd ? Array.from({ length: n8 }, (_, i) => evn(i * 0.5, 0.5, chd)) : null,
      oct_rep: () => per.map(b => evn(b, unit, [r, R])),
      oct_broken: () => ev8([r, R]),
      tremolo: () => Array.from({ length: N * 4 }, (_, i) => evn(i * 0.25, 0.25, [i % 2 ? R : r])),
      repeat: () => ev8([r]),
      bass_chord: () => chd ? per.flatMap((b, i) => i === 0 ? [evn(b, unit, [r])] : [evn(b, unit, chd)]) : null,
      rest: () => [rest(0, N)]
    };
    if (o.ovr) Object.assign(TEX, o.ovr);
    if (o.force && TEX[o.force]()) { st.lhTex = o.force; return TEX[o.force](); }
    const grp = comp ? 'g68' : N === 2 ? 'g24' : N === 3 ? 'g34' : 'g44';
    const base = D.lh[grp];
    const W = {};
    Object.keys(base).forEach(x => {
      let w = base[x];
      if (x === 'rest') w = (idx === 0 || st.lhTex === 'rest') ? 0 : w * 0.6;
      if (o.phraseEnd && /^pedal/.test(x)) w *= 1.6;
      if (x === st.lhTex) w *= D.stay;
      W[x] = w;
    });
    let tex, tries = 0;
    do { tex = pickWeighted(Object.keys(W).filter(x => W[x] > 0).map(x => ({ x, w: W[x] })), rng).x; tries++; } while (!TEX[tex]() && tries < 8);
    if (!TEX[tex]()) tex = 'pedal_oct';
    st.lhTex = tex;
    if (o.pause) return [evn(0, 1, [r, R]), rest(1, N - 1)];
    return TEX[tex]();
  }

  // 화음의 색깔: V는 7화음 확률(실측), 장조 I는 IV 앞에서 I7, ii는 V 앞에서 V/V, 단조 IV는 가끔 장3화음.
  function colorChord(c, cq) {
    const { d, dn, idx, kit, rng } = c;
    const l = kit.L(d), q = cq[kit.minor ? 'm' : 'M'];
    let sev = false, ov = null, label = null;
    if (d === 4) sev = rng() < (dn === 0 ? q.VI : Math.max(0.15, q.V * 0.85));
    else if (!kit.minor && d === 0 && dn === 3 && rng() < q.I4) { ov = {}; ov[l.s] = kit.alterOf(l.s, d) - 1; label = 'I7'; }
    else if (!kit.minor && d === 1 && dn === 4 && rng() < q.ii5) { ov = {}; ov[l.t] = kit.alterOf(l.t, d) + 1; label = 'V/V'; }
    else if (kit.minor && d === 3 && idx >= 4 && rng() < q.iv) { ov = {}; ov[l.t] = kit.alterOf(l.t, d) + 1; label = 'IV'; }
    if (ov) kit.setOv(ov, label === 'IV' ? [l.r, l.t, l.f] : [l.r, l.t, l.f, l.s]);
    const lis = ov ? (label === 'IV' ? [l.r, l.t, l.f] : [l.r, l.t, l.f, l.s]) : kit.lisFor(d, sev ? 'sev' : 'tri');
    const rs = rootSym(kit, d);
    const chord = d === 4 ? rs + (sev ? '7' : '') : label === 'I7' || label === 'V/V' ? rs + '7' : label === 'IV' ? rs : null;
    return { sev, ov, label, lis, chord, use: ov ? 'ext' : sev ? 'sev' : 'tri' };
  }

  function barBeethoven(c) {
    const { d, dn, idx, kit, st, rng, N, comp } = c;
    const k = idx % 4;
    const l = kit.L(d);
    const minor = kit.minor;
    const dV = d === 4;
    const cc = colorChord(c, BEE_DATA.cq);
    const { ov, lis, chord } = cc;
    const triCh = (center, lo, hi) => kit.voice([kit.tone(l.r, d), kit.tone(l.t, d), kit.tone(l.f, d)], center, lo, hi, true);
    // ---- 오른손 ----
    let rh;
    const pause = idx > 3 && k === 2 && rng() < 0.06;
    const stab = k === 3 && !dV && rng() < 0.3;
    if (stab || pause) {
      const ch = triCh(70, 58, 82);
      rh = pause ? [evn(0, 1, ch), rest(1, N - 1)]
        : comp ? [evn(0, 1.5, ch), evn(1.5, 1.5, ch)] : N === 2 ? [evn(0, 1, ch), evn(1, 1, ch)] : N === 3 ? [evn(0, 2, ch), evn(2, 1, ch)] : [evn(0, 2, ch), evn(2, 2, ch)];
    } else if (k === 3 && dV && rng() < 0.5) { // V 위의 질주
      const name = pick(['scale', 'rocket'], rng);
      const ps = kit.posIn(62, 82, lis, d), mid = x => kit.pit(x, d).midi;
      const sp = ps.reduce((a, b) => Math.abs(mid(b) - 68) < Math.abs(mid(a) - 68) ? b : a);
      rh = motifEvents(BEE_MOTIFS[name](N), sp, false, d, kit, lis, 60, 84);
    } else {
      rh = dataRH(c, BEE_DATA, lis, k === 3, 0.09, 0.6);
    }
    // ---- 왼손 ----
    const lh = dataLH(c, BEE_DATA, { phraseEnd: k === 3 && !dV, pause });
    if (ov) kit.setOv(null, null);
    return chord ? { rh, lh, chord } : { rh, lh };
  }

  // 슈베르트: 노래(리트)처럼 흐르는 선율 + 장조/단조를 오가는 화성(동주음 교차) + 반주형이 흐르는 물결.
  // 장조의 IV는 가끔 단조 iv(♭6음)로, 단조의 IV는 가끔 장3화음(도리아풍)으로 빌려 온다.
  function barSchubert(c) {
    const { d, idx, kit, st, rng } = c;
    const l = kit.L(d);
    // 슈베르트의 장조 IV는 가끔 단조 iv(♭6음)로 빌려 온다 (실측 약 13%). 곡에 따라 자주/드물게.
    if (st.mix === undefined) st.mix = rng() < 0.5;
    let lis, chord;
    if (d === 3 && !kit.minor && idx >= 4 && rng() < SCH_DATA.cq.M.ivm * (st.mix ? 2.5 : 0.3)) {
      const ov = {}; ov[l.t] = kit.alterOf(l.t, d) - 1;
      kit.setOv(ov, [l.r, l.t, l.f]);
      lis = [l.r, l.t, l.f]; chord = rootSym(kit, d) + 'm';
    } else {
      const cc = colorChord(c, SCH_DATA.cq);
      lis = cc.lis; chord = cc.chord;
    }
    const rh = dataRH(c, SCH_DATA, lis, idx % 4 === 3, 0.11, 0.5);
    const lh = dataLH(c, SCH_DATA, { lo: 36, hi: 50, phraseEnd: idx % 4 === 3, force: null });
    kit.setOv(null, null);
    return chord ? { rh, lh, chord } : { rh, lh };
  }

  // 쇼팽: 녹턴(칸타빌레 + 넓은 아르페지오), 왈츠(저음-화음-화음), 에튀드(16분음표 질주),
  // 전주곡(반복 화음), 마주르카(점음표 리듬)를 마디/악구마다 바꿔 가며 섞는다.
  function barChopin(c) {
    const { d, idx, kit, st, rng, N, comp } = c;
    const k = idx % 4;
    const l = kit.L(d);
    const cc = colorChord(c, CHO_DATA.cq);
    const chord = cc.chord || triLabel(kit, d);
    const rh = dataRH(c, CHO_DATA, cc.lis, k === 3, 0.1, 0.5, { lo: 62, hi: 86, cen: 74 });
    // 쇼팽다운 왼손: 넓은 분산화음은 녹턴식 아르페지오 사다리, 반복 화음은 왈츠/스트라이드로
    const r0 = kit.rootNear(d, 36, 47, st.lhRoot || 42);
    const ovr = {};
    if (N >= 3) {
      ovr.wide_broken = () => {
        const cyc = [l.r, l.t, l.f].concat(cc.sev && rng() < 0.5 ? [l.s] : []);
        const startI = rng() < 0.7 ? 0 : (rng() < 0.5 ? 1 : 2);
        const ord = cyc.slice(startI).concat(cyc.slice(0, startI));
        const bt = kit.tone(ord[0], d);
        let bm = null;
        for (let m = 36; m <= 50; m++) if (mod(m, 12) === pcOf(bt) && (bm === null || Math.abs(m - (st.lhRoot || 42)) < Math.abs(bm - (st.lhRoot || 42)))) bm = m;
        const lad = [makePitch(bt, bm)];
        for (let i = 1; i < 6; i++) {
          const nx = kit.above(kit.tone(ord[i % ord.length], d), lad[i - 1].midi);
          if (nx.midi > 76) break;
          lad.push(nx);
        }
        st.lhRoot = lad[0].midi;
        const P6 = [[0, 1, 2, 3, 2, 1], [0, 1, 2, 4, 2, 1], [0, 2, 1, 3, 2, 1], [0, 1, 3, 2, 1, 2], [0, 2, 3, 2, 1, 2], [0, 1, 2, 3, 4, 3], [0, 3, 2, 1, 2, 1], [0, 1, 2, 1, 3, 2], [0, 2, 1, 2, 3, 1], [0, 1, 4, 3, 2, 1]];
        const P8 = [[0, 1, 2, 3, 4, 3, 2, 1], [0, 1, 2, 3, 2, 3, 2, 1], [0, 2, 1, 3, 2, 4, 3, 1], [0, 1, 3, 2, 4, 3, 2, 1], [0, 1, 2, 1, 3, 2, 4, 2], [0, 2, 3, 1, 2, 3, 4, 3], [0, 1, 2, 3, 1, 2, 3, 2], [0, 3, 1, 2, 4, 2, 3, 1], [0, 1, 2, 4, 3, 2, 1, 2]];
        const R4 = [[4, 3, 2, 1], [3, 2, 1, 2], [2, 3, 2, 1], [3, 4, 3, 2]];
        const R6 = [[4, 3, 2, 3, 2, 1], [3, 4, 3, 2, 1, 2], [2, 3, 4, 3, 2, 1]];
        const mx = lad.length - 1;
        const cl = a => a.map(x => Math.min(x, mx));
        let pat, durs;
        if (rng() < 0.3) { // 첫 박은 16분음표로 빠르게 훑어 올라가는 형태
          const tail = pick(N === 4 ? R6 : R4, rng);
          pat = cl([0, 1, 2, 3].concat(tail));
          durs = [0.25, 0.25, 0.25, 0.25].concat(tail.map(() => 0.5));
        } else {
          let tries2 = 0;
          do { pat = cl(pick(N === 4 ? P8 : P6, rng)); tries2++; } while (tries2 < 6 && JSON.stringify(pat) === JSON.stringify(st.lhPat));
          durs = pat.map(() => 0.5);
        }
        st.lhPat = pat;
        let b = 0;
        return pat.map((ix, i) => { const e0 = evn(b, durs[i], [lad[ix]]); b += durs[i]; return e0; });
      };
    }
    const waltz = () => {
      const f = kit.above(kit.tone(l.f, d), r0.midi);
      const tones = [kit.tone(l.t, d), kit.tone(l.f, d)].concat(cc.sev && rng() < 0.5 ? [kit.tone(l.s, d)] : [kit.tone(l.r, d)]);
      const ch = kit.voice(tones, 60, 53, 68);
      if (!ch) return null;
      const m = rng();
      if (N === 4) return m < 0.75 ? [evn(0, 1, [r0]), evn(1, 1, ch), evn(2, 1, [f]), evn(3, 1, ch)] : [evn(0, 1, [r0]), evn(1, 1, ch), evn(2, 2, ch)];
      return m < 0.7 ? [evn(0, 1, [r0]), evn(1, 1, ch), evn(2, 1, ch)] : m < 0.85 ? [evn(0, 1, [r0]), evn(1, 2, ch)] : [evn(0, 1, [r0]), evn(1, 1, ch), rest(2, 1)];
    };
    if (N >= 3 && !comp) { ovr.chord_rep = waltz; ovr.bass_chord = waltz; }
    const lh = dataLH(c, CHO_DATA, { lo: 36, hi: 47, phraseEnd: k === 3, ovr });
    kit.setOv(null, null);
    return { rh, lh, chord };
  }

  // 빌 에반스: 7화음에 9·11·13음과 변화 텐션(♭9 ♯9 ♯11 ♭13)을 적극적으로 쌓는다.
  function evansPick(kit, d, rng, natural) {
    const l = kit.L(d);
    const root = kit.tone(l.r, d), rpc = pcOf(root);
    const iv = x => mod(pcOf(kit.tone(x, d)) - rpc, 12);
    const third = iv(l.t), sev = iv(l.s), fifth = iv(l.f);
    const q = third === 4 ? (sev === 11 ? 'maj7' : '7') : (sev === 11 ? 'mmaj7' : fifth === 6 ? 'm7b5' : 'm7');
    const T = (steps, semis, name, w) => {
      const li = mod(root.li + steps, 7);
      let alter = mod(rpc + semis - LETTER_PC[li], 12); if (alter > 6) alter -= 12;
      return { li, alter, name, semis, w };
    };
    const dia = (steps, semis) => { const li = mod(root.li + steps, 7); return mod(pcOf(kit.tone(li, d)) - rpc, 12) === semis; };
    let pool, label;
    if (q === '7') {
      const alt = rng() < (natural ? 0 : (kit.minor ? 0.8 : 0.55));
      if (alt) {
        const pair = pick([[T(1, 1, '♭9'), T(5, 8, '♭13')], [T(1, 1, '♭9'), T(3, 6, '♯11')], [T(1, 3, '♯9'), T(5, 8, '♭13')], [T(1, 3, '♯9'), T(3, 6, '♯11')]], rng);
        return { q, tens: pair, label: '7(' + pair.map(x => x.name).join(',') + ')' };
      }
      const both = rng() < 0.6;
      const tens = both ? [T(1, 2, '9'), T(5, 9, '13')] : [T(1, 2, '9')];
      return { q, tens, label: both ? '13' : '9' };
    }
    pool = [];
    if (q === 'maj7') {
      pool = [T(1, 2, '9', 3), T(3, 6, '♯11', 2), T(5, 9, '13', 2)];
    } else if (q === 'm7') {
      if (dia(1, 2)) pool.push(T(1, 2, '9', 3));
      if (dia(3, 5)) pool.push(T(3, 5, '11', 2));
      if (dia(5, 9)) pool.push(T(5, 9, '13', 1.5));
    } else { // m7♭5, m(maj7): 기본 9음 정도
      pool = [T(1, 2, '9', 1)];
    }
    if (!pool.length) pool = [T(1, 2, '9', 1)];
    const tens = [];
    const first = pickWeighted(pool.map(p => ({ p, w: p.w })), rng).p; tens.push(first);
    if (pool.length > 1 && (natural ? rng() < 0.5 : rng() < 0.85)) {
      const rest2 = pool.filter(p => p !== first);
      tens.push(pickWeighted(rest2.map(p => ({ p, w: p.w })), rng).p);
    }
    tens.sort((a, b) => a.semis - b.semis);
    const nm = tens.map(x => x.name).join(',');
    const base = q === 'maj7' ? { '9': 'maj9', '9,13': 'maj13', '♯11': 'maj7(♯11)', '9,♯11': 'maj9(♯11)', '♯11,13': 'maj13(♯11)' }
      : { '9': 'm9', '11': 'm11', '9,11': 'm11', '13': 'm13', '9,13': 'm13', '11,13': 'm13' };
    label = base[nm] || (q === 'maj7' ? 'maj7(' + nm + ')' : 'm7(' + nm + ')');
    if (q === 'mmaj7') label = 'm(maj7)(' + nm + ')';
    if (q === 'm7b5') label = 'm7♭5(' + nm + ')';
    return { q, tens, label };
  }
  const rootSym = (kit, d) => { const t = kit.tone(kit.L(d).r, d); return LETTERS[t.li] + (t.alter === 1 ? '♯' : t.alter === -1 ? '♭' : t.alter === 2 ? '𝄪' : t.alter === -2 ? '♭♭' : ''); };

  function barEvans(c) {
    const { d, dn, kit, st, rng } = c;
    const N = c.N;
    const CELLS = c.comp
      ? [[-0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [1, 0.5, 1, 0.5], [1.5, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [1.5, 1.5], [-0.5, 0.5, 1, 0.5, 0.5]]
      : N === 4
      ? [[-0.5, 0.5, 0.5, 0.5, 1, 1], [1, 1, 0.5, 0.5, 1], [1.5, 0.5, 0.5, 0.5, 1], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [2, -0.5, 0.5, 1], [-0.5, 0.5, 1, 0.5, 0.5, 1], [1, 0.5, 0.5, 1, 0.5, 0.5]]
      : [[-0.5, 0.5, 0.5, 0.5, 1], [1, 1, 0.5, 0.5], [1.5, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [2, -0.5, 0.5], [-0.5, 0.5, 1, 0.5, 0.5]];
    const l = kit.L(d);
    const pk = evansPick(kit, d, rng, false);
    const ov = {};
    pk.tens.forEach(x => { ov[x.li] = x.alter; });
    const tl = pk.tens.map(x => x.li);
    // 선율 후보: 화음 구성음 + 텐션 (박 위에서 텐션을 적극적으로 밟는다)
    kit.setOv(ov, [l.t, l.f, l.s, l.r].concat(tl, tl));
    let rh;
    if (rng() < 0.3) {
      const blk = kit.voice([kit.tone(l.s, d), pk.tens[0], kit.tone(l.t, d)].concat(pk.tens[1] ? [pk.tens[1]] : []), 72, 62, 84, true);
      const lead = lineEvents([1], c, 'ext', 66, 84, 0);
      rh = [lead[0], rest(1, 0.5), evn(1.5, 1.5, blk)].concat(N === 4 ? [rest(3, 1)] : []);
    } else {
      const cell = (st.cell && rng() < 0.3) ? st.cell : pick(CELLS, rng);
      st.cell = cell;
      rh = lineEvents(cell, c, 'ext', 62, 84, 0.3);
    }
    // 왼손: 근음 + 근음 없는 보이싱 (3-7-텐션-텐션 / 7-3-텐션-텐션)
    const r = kit.rootNear(d, 36, 50, st.lhRoot || 43);
    st.lhRoot = r.midi;
    const t1 = pk.tens[0], t2 = pk.tens[1] || kit.tone(l.f, d);
    const A = kit.voice([kit.tone(l.t, d), kit.tone(l.s, d), t1, t2], 58, 50, 70, true);
    const B = kit.voice([kit.tone(l.s, d), kit.tone(l.t, d), t1, t2], 58, 50, 70, true);
    const dist = v => v ? Math.abs(v.reduce((a, p) => a + p.midi, 0) / v.length - (st.lhAvg || 58)) : 99;
    const vc = dist(A) <= dist(B) ? A : B;
    st.lhAvg = vc.reduce((a, p) => a + p.midi, 0) / vc.length;
    const kind = pickWeighted([{ k: 1, w: 3 }, { k: 2, w: 2 }, { k: 3, w: 2 }], rng).k;
    let lh;
    if (kind === 1) lh = [evn(0, 1, [r]), rest(1, 0.5), evn(1.5, 1, vc), rest(2.5, 0.5)].concat(N === 4 ? [evn(3, 1, vc)] : []);
    else if (kind === 2) lh = [evn(0, 1.5, [r]), evn(1.5, 1.5, vc)].concat(N === 4 ? [evn(3, 1, vc)] : []);
    else {
      kit.setOv(null, null);
      const nr = kit.rootNear(dn, 36, 50, r.midi);
      const f = kit.above(kit.tone(l.f, d), r.midi);
      const mid = rng() < 0.5 ? f : kit.above(kit.tone(l.t, d), r.midi);
      const mid2 = kit.above(kit.tone(l.s, d), r.midi);
      lh = N === 4 ? [evn(0, 1, [r]), evn(1, 1, [mid]), evn(2, 1, [mid2]), evn(3, 1, [kit.approach(nr, dn)])]
        : [evn(0, 1, [r]), evn(1, 1, [mid]), evn(2, 1, [kit.approach(nr, dn)])];
    }
    kit.setOv(null, null);
    return { rh, lh, chord: rootSym(kit, d) + pk.label };
  }


  // 박자에 상관없이 쓰는 리듬 셀 생성기 (2/4, 6/8 같은 박자용)
  function genCell(N, comp, fl, rng) {
    const units = comp ? 2 : N;
    const fills = comp
      ? [[[1.5], 3], [[0.5, 0.5, 0.5], 4], [[1, 0.5], 2], [[0.5, 1], 2], [[0.75, 0.25, 0.5], 1 + fl.dot * 2], [[0.5, 0.25, 0.25, 0.5], fl.six * 2], [[-0.5, 0.5, 0.5], fl.rest * 3]]
      : [[[1], 3], [[0.5, 0.5], 4], [[0.75, 0.25], fl.dot * 3], [[0.25, 0.25, 0.25, 0.25], fl.six * 3], [[0.5, 0.25, 0.25], fl.six * 1.5], [[0.25, 0.25, 0.5], fl.six * 1.5], [[-0.5, 0.5], fl.rest * 3], [[-1], fl.rest * 0.6]];
    let cell = [];
    for (let u = 0; u < units; u++) cell = cell.concat(pickWeighted(fills.map(([f, w]) => ({ f, w })), rng).f);
    if (!comp && rng() < fl.merge) { // 박자에 맞는 곳의 4분음표 두 개는 2분음표로
      let b = 0;
      for (let i = 0; i < cell.length - 1; i++) {
        if (cell[i] === 1 && cell[i + 1] === 1 && b % 2 === 0) { cell.splice(i, 2, 2); break; }
        b += Math.abs(cell[i]);
      }
    }
    if (!cell.some(x => x > 0)) cell = [N];
    return cell;
  }
  const contour = (len, mx, rng) => {
    const out = [0]; let cur = 0, dir = 1;
    for (let i = 1; i < len; i++) {
      if (cur >= mx) dir = -1; else if (cur <= 0) dir = 1; else if (rng() < 0.25) dir = -dir;
      cur = Math.max(0, Math.min(mx, cur + dir * (rng() < 0.65 ? 1 : 2)));
      out.push(cur);
    }
    return out;
  };

  // 모차르트/쇼팽의 2/4, 6/8
  function barGeneric(c, styleId) {
    const { d, kit, st, rng, N, comp } = c;
    const l = kit.L(d);
    const moz = styleId === 'mozart';
    const fl = moz ? { dot: 1, six: 0.8, rest: 0.1, merge: 0.3 } : { dot: 1.2, six: 1.2, rest: 0.5, merge: 0.3 };
    const cell = (st.cell && rng() < 0.3) ? st.cell : genCell(N, comp, fl, rng);
    st.cell = cell;
    const rh = lineEvents(cell, c, moz ? useFor(d, [4]) : 'sev', moz ? 60 : 62, moz ? 84 : 86, moz ? 0 : 0.3);
    const r = kit.rootNear(d, moz ? 38 : 36, moz ? 52 : 47, st.lhRoot || 44);
    st.lhRoot = r.midi;
    const n8 = N * 2;
    let lh;
    if (moz) {
      const t = kit.above(kit.tone(l.t, d), r.midi), f = kit.above(kit.tone(l.f, d), t.midi);
      const base = comp ? [r, f, t, f, t, f] : [r, f, t, f];
      lh = Array.from({ length: n8 }, (_, i) => evn(i * 0.5, 0.5, [base[i % base.length]]));
    } else {
      const cyc = [l.r, l.t, l.f];
      const lad = [r];
      for (let i = 1; i < 6; i++) { const nx = kit.above(kit.tone(cyc[i % 3], d), lad[i - 1].midi); if (nx.midi > 76) break; lad.push(nx); }
      const ct = contour(n8, lad.length - 1, rng);
      lh = ct.map((ix, i) => evn(i * 0.5, 0.5, [lad[ix]]));
    }
    return { rh, lh };
  }

  const STYLE_BAR = { bach: barBach, mozart: barMozart, beethoven: barBeethoven, schubert: barSchubert, chopin: barChopin, liszt: barChopin, evans: barEvans };


  // ---- 같은 조성의 실제 곡(MIDI)에서 뽑은 16마디 구간으로 마에스트로 만들기 ----------------
  const KW_METERS = {
    '2/4': { top: 2, bot: 4, N: 2, clicks: [0, 1] },
    '3/4': { top: 3, bot: 4, N: 3, clicks: [0, 1, 2] },
    '4/4': { top: 4, bot: 4, N: 4, clicks: [0, 1, 2, 3] },
    '2/2': { top: 2, bot: 2, N: 4, clicks: [0, 2] },
    '6/8': { top: 6, bot: 8, N: 3, comp: true, clicks: [0, 1.5] }
  };
  const KW_SUF = ['', 'm', 'dim', '7', 'maj7', 'm7', 'm7♭5', 'dim7'];
  // 작곡가의 장조/단조 풀 (모든 조성의 구간이 들어 있고, 쓸 때 목표 조성으로 전조한다)
  function kwPool(key, styleId) {
    const KW = root.SR_KEYWIN || (typeof globalThis !== "undefined" ? globalThis.SR_KEYWIN : null);
    if (!KW || !KW[styleId]) return null;
    const list = KW[styleId][key.mode === 'major' ? 'M' : 'm'];
    return list && list.length ? list : null;
  }
  let kwLastBpm = 0; // 바로 앞 페이지의 원곡 템포 (다음 페이지는 되도록 다른 템포대의 곡으로 구성한다)
  let kwLastPage = []; // 바로 앞 페이지에서 쓴 원곡 조각 (다음 페이지는 같은 마디를 최대한 쓰지 않는다)
  const kwRecent = {}; // 최근에 뽑은 구간(새 악보를 눌렀을 때 같은 게 연속으로 나오지 않게)
  function kwPick(pool, T, rng, memo, okFn) {
    const cls = [[], [], []]; // 같은 조성 / 가까운 조성(±2) / 먼 조성
    pool.forEach((w, i) => { if (okFn && !okFn(i)) return; const dd = Math.abs(((T - w.t + 6) % 12 + 12) % 12 - 6); cls[dd === 0 ? 0 : dd <= 2 ? 1 : 2].push(i); });
    const rec = kwRecent[memo] || (kwRecent[memo] = []);
    const wt = [0.4, 0.35, 0.25];
    const ok = cls.map(c => c.length ? c.filter(i => rec.indexOf(i) < 0) : c);
    const usable = ok.map((c, k) => c.length ? c : (cls[k].length > 1 ? cls[k].filter(i => i !== rec[rec.length - 1]) : cls[k]));
    const ew = usable.map((c, k) => wt[k] * Math.min(1, new Set(cls[k].map(i => pool[i].f)).size / 6)); // 곡이 몇 개 안 되는 분류는 비중도 줄인다(한 곡이 계속 나오지 않게)
    if (!usable.some(c => c.length)) return -1;
    let tot = 0; usable.forEach((c, k) => { if (c.length) tot += ew[k]; });
    let r = rng() * tot, k = 0;
    for (; k < 3; k++) { if (!usable[k].length) continue; if (r < ew[k]) break; r -= ew[k]; }
    if (k > 2) k = usable.findIndex(c => c.length);
    const c = usable[k];
    // 곡(파일)을 먼저 고르고(곡마다 같은 확률), 그 안에서 구간을 고른다. 으뜸화음으로 시작하는 구간은 더 자주
    const byF = {}; c.forEach(i => (byF[pool[i].f] || (byF[pool[i].f] = [])).push(i));
    const fs = Object.keys(byF);
    const f = fs[Math.min(fs.length - 1, Math.floor(rng() * fs.length))], g = byF[f];
    let sum = 0; const ws = g.map(i => { const v = pool[i].o ? 1 : 0.45; sum += v; return v; });
    let x = rng() * sum, j = 0; for (; j < g.length - 1; j++) { if (x < ws[j]) break; x -= ws[j]; }
    const idx = g[j];
    rec.push(idx); if (rec.length > 4) rec.shift();
    return idx;
  }
  // 파일 이름 → 알아보기 쉬운 곡 이름 (모르는 건 파일 이름 그대로)
  function kwLabel(f) {
    let m;
    const T = [
      [/^Prelude(\d+)$/, x => 'WTC1 전주곡 ' + x[1] + '번'], [/^Fugue(\d+)$/, x => 'WTC1 푸가 ' + x[1] + '번'], [/^invent(\d+)$/, x => '인벤션 ' + x[1] + '번'],
      [/^(all|cou|sar|ron|cap|sin|gig|men|pre)(\d)$/, x => ({ all: '알르망드', cou: '쿠랑트', sar: '사라방드', ron: '론도', cap: '카프리초', sin: '신포니아', gig: '지그', men: '미뉴에트', pre: '프렐류드' })[x[1]] + '(파르티타 ' + x[2] + '번)'],
      [/^appass_(\d)$/, x => '열정 ' + x[1] + '악장'], [/^mond_(\d)$/, x => '월광 ' + x[1] + '악장'], [/^pathetique_(\d)$/, x => '비창 ' + x[1] + '악장'], [/^waldstein_(\d)$/, x => '발트슈타인 ' + x[1] + '악장'],
      [/^beethoven_hammerklavier_(\d)$/, x => '함머클라비어 ' + x[1] + '악장'], [/^beethoven_les_adieux_(\d)$/, x => '고별 ' + x[1] + '악장'], [/^beethoven_opus(\d+)_(\d)$/, x => 'Op.' + x[1] + ' ' + x[2] + '악장'], [/^elise$/, () => '엘리제를 위하여'],
      [/^mz_(\d+)_(\d)$/, x => 'K.' + x[1] + ' ' + x[2] + '악장'],
      [/^schub_d(\d+)_(\d)$/, x => 'D.' + x[1] + ' ' + x[2] + '악장'], [/^schubert_D(\d+)_(\d)$/, x => 'D.' + x[1] + ' ' + x[2] + '악장'], [/^schu_143_(\d)$/, x => 'D.784 ' + x[1] + '악장'], [/^schuim-(\d)$/, x => '즉흥곡 D.899 ' + x[1] + '번'], [/^schumm-(\d)$/, x => '악흥의 순간 ' + x[1] + '번'],
      [/^chpn-p(\d+)$/, x => '쇼팽 전주곡 ' + x[1] + '번'], [/^chpn_op10_[en](\d+)$/, x => '에튀드 Op.10-' + +x[1]], [/^chpn_op25_e(\d+)$/, x => '에튀드 Op.25-' + +x[1]],
      [/^988-(aria|v(\d\d))$/, x => x[2] ? '골트베르크 변주곡 ' + +x[2] + '번' : '골트베르크 변주곡 아리아'],
      [/^liz_et(\d)$/, x => '파가니니 에튀드 ' + x[1] + '번'], [/^liz_et_trans(\d)$/, x => '초절기교 에튀드 ' + x[1] + '번'], [/^liz_rhap(\d+)$/, x => '헝가리 광시곡 ' + +x[1] + '번'], [/^liz_donjuan$/, () => '돈 조반니 환상곡'], [/^liz_liebestraum$/, () => '사랑의 꿈 3번'],
      [/^chp_op18$/, () => '대왈츠 Op.18'], [/^chp_op31$/, () => '스케르초 2번'], [/^chpn_op23$/, () => '발라드 1번'], [/^chpn_noc(\d+)_(\d+)$/, x => '녹턴 Op.' + +x[1] + '-' + +x[2]], [/^chpn_op27_(\d)$/, x => '녹턴 Op.27-' + x[1]], [/^chpn_op33_(\d)$/, x => '마주르카 Op.33-' + x[1]],
      [/^chpn_op35_(\d)$/, x => '소나타 2번 ' + x[1] + '악장'], [/^chpn_op53$/, () => '영웅 폴로네이즈'], [/^chpn_op66$/, () => '환상 즉흥곡'], [/^chpn_op7_(\d)$/, x => '마주르카 Op.7-' + x[1]]
    ];
    for (const [re, fn] of T) if ((m = re.exec(f))) return fn(m);
    return f;
  }
  // 악보 아래에 적는 영어 출처 표기. 소나타는 "Sonata No.8 - 2 Mov." 형식, 그 밖의 곡은 곡 종류 + 번호
  function kwTitle(f) {
    let m;
    const S = (n, mv) => 'Sonata No.' + n + ' - ' + mv + ' Mov.';
    const BS = { appass: 23, mond: 14, pathetique: 8, waldstein: 21, hammerklavier: 29, les_adieux: 26, opus10: 5, opus22: 11, opus90: 27 };
    const MZ = { 311: 9, 330: 10, 331: 11, 332: 12, 333: 13, 545: 16, 570: 17 };
    const WTC_KEY = ['C major', 'C minor', 'C♯ major', 'C♯ minor', 'D major', 'D minor', 'E♭ major', 'E♭ minor', 'E major', 'E minor', 'F major', 'F minor', 'F♯ major', 'F♯ minor', 'G major', 'G minor', 'A♭ major', 'G♯ minor', 'A major', 'A minor', 'B♭ major', 'B♭ minor', 'B major', 'B minor'];
    const INV_KEY = ['C major', 'C minor', 'D major', 'D minor', 'E♭ major', 'E major', 'E minor', 'F major', 'F minor', 'G major', 'G minor', 'A major', 'A minor', 'B♭ major', 'B minor'];
    const PAR_KEY = { 1: 'B♭ major', 2: 'C minor' };
    const PART = { all: 'Allemande', cou: 'Courante', sar: 'Sarabande', ron: 'Rondeaux', cap: 'Capriccio', sin: 'Sinfonia', gig: 'Gigue', men: 'Menuet', pre: 'Praeludium' };
    const ORD = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th');
    const T = [
      [/^(appass|mond|pathetique|waldstein)_(\d)$/, x => S(BS[x[1]], x[2])], [/^beethoven_(hammerklavier|les_adieux)_(\d)$/, x => S(BS[x[1]], x[2])],
      [/^beethoven_(opus10|opus22|opus90)_(\d)$/, x => S(BS[x[1]], x[2])], [/^elise$/, () => 'Fur Elise'],
      [/^mz_(\d+)_(\d)$/, x => S(MZ[x[1]], x[2])],
      [/^schub_d959_(\d)$/, x => 'Sonata D.959 - ' + x[1] + ' Mov.'], [/^schub_d960_(\d)$/, x => 'Sonata D.960 - ' + x[1] + ' Mov.'], [/^schubert_D850_(\d)$/, x => 'Sonata D.850 - ' + x[1] + ' Mov.'], [/^schub_d760_(\d)$/, x => 'Wanderer Fantasy D.760 - ' + x[1] + ' Mov.'],
      [/^schubert_D935_(\d)$/, x => 'Impromptu D.935 No.' + x[1]], [/^schuim-(\d)$/, x => 'Impromptu D.899 No.' + x[1]], [/^schumm-(\d)$/, x => 'Moment Musical D.780 No.' + x[1]],
      [/^schu_143_(\d)$/, x => 'Sonata D.784 - ' + x[1] + ' Mov.'],
      [/^chpn-p(\d+)$/, x => 'Prelude Op.28 No.' + x[1]], [/^chpn_op10_[en](\d+)$/, x => 'Etude Op.10 No.' + +x[1]], [/^chpn_op25_e(\d+)$/, x => 'Etude Op.25 No.' + +x[1]],
      [/^chp_op18$/, () => 'Grande Valse Brillante Op.18'], [/^chp_op31$/, () => 'Scherzo No.2 Op.31'], [/^chpn_op23$/, () => 'Ballade No.1 Op.23'],
      [/^chpn_noc(\d+)_(\d+)$/, x => 'Nocturne Op.' + +x[1] + ' No.' + +x[2]], [/^chpn_op27_(\d)$/, x => 'Nocturne Op.27 No.' + x[1]], [/^chpn_op33_(\d)$/, x => 'Mazurka Op.33 No.' + x[1]], [/^chpn_op7_(\d)$/, x => 'Mazurka Op.7 No.' + x[1]],
      [/^chpn_op35_(\d)$/, x => S(2, x[1])], [/^chpn_op53$/, () => 'Polonaise Op.53'], [/^chpn_op66$/, () => 'Fantaisie-Impromptu Op.66'],
      [/^988-(aria|v(\d\d))$/, x => 'Goldberg Variation - ' + (x[2] ? ORD(+x[2]) + ' Variatio' : 'Aria')],
      [/^liz_et(\d)$/, x => 'Paganini Etude No.' + x[1] + (x[1] === '3' ? ' La Campanella' : '')], [/^liz_et_trans(\d)$/, x => 'Transcendental Etude No.' + x[1] + ' ' + ({ 4: 'Mazeppa', 5: 'Feux follets', 8: 'Wilde Jagd' })[x[1]]],
      [/^liz_rhap(\d+)$/, x => 'Hungarian Rhapsody No.' + +x[1]], [/^liz_donjuan$/, () => 'Don Juan Fantasy'], [/^liz_liebestraum$/, () => 'Liebestraum No.3'],
      [/^Prelude(\d+)$/, x => 'WTC I in ' + WTC_KEY[x[1] - 1] + ' - Prelude'], [/^Fugue(\d+)$/, x => 'WTC I in ' + (x[1] === '8' ? 'D♯ minor' : WTC_KEY[x[1] - 1]) + ' - Fugue'], [/^invent(\d+)$/, x => 'Invention No.' + x[1] + ' in ' + INV_KEY[x[1] - 1]],
      [/^(all|cou|sar|ron|cap|sin|gig|men|pre)(\d)$/, x => 'Partita No.' + x[2] + ' in ' + PAR_KEY[x[2]] + ' - ' + PART[x[1]]]
    ];
    for (const [re, fn] of T) if ((m = re.exec(f))) return fn(m);
    return f;
  }
  // "박:길이:음.음 ..." (16분 단위) 문자열 → [beat, dur, [midi...]]
  function kwDecode(str, shift) {
    if (!str) return [];
    return str.split(' ').map(s => { const p = s.split(':'); return [p[0] / 12, p[1] / 12, p[2] ? p[2].split('.').map(m => +m + shift) : []]; });
  }
  // MIDI 번호를 이 조성에 맞는 음이름으로 (조표에 가까운 쪽, 같으면 조표가 #이면 올림 쪽)
  function kwSpeller(key) {
    const sig = keySignature(key), sharpKey = sig.sharps > 0 || (sig.flats === 0 && key.mode === 'major');
    const sc = spellScale(key), cache = {};
    const spellPc = pc => {
      if (cache[pc] !== undefined) return cache[pc];
      let best = null, bs = 1e9;
      for (let li = 0; li < 7; li++) for (let a = -1; a <= 1; a++) {
        if (mod(LETTER_PC[li] + a, 12) !== pc) continue;
        let s = Math.abs(a - sig.alters[li]) * 2 + (a !== 0 ? 0.5 : 0);
        if (key.mode === 'minor' && li === sc[6].li && a === sig.alters[li] + 1) s -= 1.2; // 단조의 이끎음
        if (a > 0 === sharpKey && a !== 0) s -= 0.1;
        if (s < bs) { bs = s; best = { li, alter: a }; }
      }
      return (cache[pc] = best);
    };
    return { note: m => makePitch(spellPc(mod(m, 12)), m), pcName: pc => { const n = spellPc(pc); return LETTERS[n.li] + (n.alter === 1 ? '♯' : n.alter === -1 ? '♭' : ''); } };
  }
  // 원곡 MIDI의 템포(4분음표 기준)를 따르되, 16분음표가 나오는 구간은 읽을 수 있는 속도로 상한을 둔다
  function kwTempo(w, bars) {
    let mn = 4;
    bars.forEach(b => ['rh', 'lh'].forEach(h => b[h].forEach(e => { if (!e.rest && e.dur < mn) mn = e.dur; })));
    const cap = mn <= 0.25 ? 120 : mn <= 0.5 ? 152 : 208;
    const raw = w.bpm || 96, v = raw <= cap ? raw : cap + Math.min(20, (raw - cap) * 0.25); // 상한을 넘으면 완전히 깎지 않고 순서만 살린다
    return Math.round(Math.max(40, v));
  }
  // 한 곡에서는 최대 4마디만 가져온다: 서로 다른 네 곡에서 4마디씩 이어 붙여 16마디를 만든다 (박 수가 같아야 한다). 곡이 모자란 조합에서만 한 곡 8마디(2조각), 12마디(3조각)까지 늘린다
  const SEG = 4, NSEG = BARS / SEG;
  const KW_SPREADS = [20, 30, 1e9];
  function templateStyled(key, rng, styleId, tplIdx) {
    const pool = kwPool(key, styleId);
    if (!pool) return null;
    const T = mod(LETTER_PC[LETTERS.indexOf(key.letter)] + accToAlter(key.accidental), 12);
    // 4마디 구간의 시작/끝 화음 선호: 시작은 으뜸(셋째·넷째는 으뜸 또는 버금딸림), 끝은 딸림이나 으뜸 (마지막 구간은 14번째 마디가 딸림)
    const startOk = (si, d) => (si < 2 ? d === 1 : d === 1 || d === 4);
    // 조각(4마디)이 선호에 맞는지: strict면 끝 화음까지 본다
    const segOk = (w, si, strict) => {
      if (!startOk(si, w.b[0][0]) || w.b[0][2] > 1 + (si > 0 ? 1 : 0)) return false;
      if (!strict) return true;
      const last = si === NSEG - 1 ? SEG - 2 : SEG - 1; // 마지막 구간은 마지막 마디가 종지로 바뀌므로 그 앞 마디
      const d = w.b[last][0];
      return si === NSEG - 1 || si === 1 ? d === 5 : d === 5 || d === 1;
    };
    let ids = null;
    if (Array.isArray(tplIdx) && tplIdx.length === NSEG && tplIdx.every(v => pool[v])) ids = tplIdx;
    else {
      const memo = styleId + key.mode + T;
      // 한 곡당 조각 수 상한: 처음엔 1(=4마디). 서로 다른 곡이 모자란 조합(얇은 풀)에서만 2(=8마디), 3(=12마디)로 늘린다
      // 이어 붙이는 조각들의 원곡 템포 차이는 20 이내로 맞춘다(곡마다 속도가 달라 분위기가 어색해지지 않게). 조건에 맞는 조합이 없을 때만 30, 그다음 제한 없음으로 넓힌다
      const bpOf = i => pool[i].bpm || 96;
      // 서로 다른 곡 4개를 못 모으는 박자·템포대(곡이 3개뿐이거나 느린 곡들)도 가끔 나오도록, 세 번에 한 번은 한 곡에서 2조각까지 허용하며 시작한다
      const mp0 = rng() < 1 / 3 ? 2 : 1;
      // 앞 페이지와 템포가 20 이상 다른 곡들로 먼저 시도하고, 안 되면(해당 템포대의 곡이 없을 때) 제한 없이 다시 한다
      for (let avoid = kwLastBpm ? 1 : 0; avoid >= 0 && !ids; avoid--) for (let spread = 0; spread < KW_SPREADS.length && !ids; spread++) for (let maxPer = mp0; maxPer <= 3 && !ids; maxPer++) {
        for (let tries = 0; tries < 40 && !ids; tries++) {
          const cnt = {}, picked = [], pick = [];
          let meter = null, fail = false, bmin = 1e9, bmax = -1e9;
          for (let si = 0; si < NSEG && !fail; si++) {
            const okBase = i => (!avoid || Math.abs(bpOf(i) - kwLastBpm) >= 20) && Math.max(bmax, bpOf(i)) - Math.min(bmin, bpOf(i)) <= KW_SPREADS[spread] && (cnt[pool[i].f] || 0) < maxPer && !picked.some(j => pool[j].f === pool[i].f && Math.abs(pool[j].s - pool[i].s) < SEG) && (meter === null || KW_METERS[pool[i].m].N === meter);
            // 직전 페이지에서 쓴 마디와 겹치는 조각은 먼저 빼고 고른다. 후보가 없을 때(원곡이 적은 작곡가)만 겹침을 허용한다
            const fresh = i => !kwLastPage.some(u => u.f === pool[i].f && Math.abs(u.s - pool[i].s) < SEG);
            let ix = kwPick(pool, T, rng, memo + si, i => okBase(i) && fresh(i) && segOk(pool[i], si, tries < 20));
            if (ix < 0) ix = kwPick(pool, T, rng, memo + si, i => okBase(i) && fresh(i) && segOk(pool[i], si, false));
            if (ix < 0) ix = kwPick(pool, T, rng, memo + si, i => okBase(i) && segOk(pool[i], si, tries < 20));
            if (ix < 0) ix = kwPick(pool, T, rng, memo + si, i => okBase(i) && segOk(pool[i], si, false));
            if (ix < 0) { fail = true; break; }
            cnt[pool[ix].f] = (cnt[pool[ix].f] || 0) + 1; picked.push(ix); bmin = Math.min(bmin, bpOf(ix)); bmax = Math.max(bmax, bpOf(ix)); meter = KW_METERS[pool[ix].m].N; pick.push(ix);
          }
          if (!fail) ids = pick;
        }
      }
      if (!ids) return null; // 조각을 못 모으면 기존 작법으로
    }
    const ws = ids.map(i => pool[i]), os = ids.map(() => 0);
    kwLastPage = ws.map(w => ({ f: w.f, s: w.s }));
    kwLastBpm = ws.reduce((a, w) => a + (w.bpm || 96), 0) / ws.length;
    // 박 수(N)가 같은 박자끼리 섞는다 (4/4와 2/2는 4박, 3/4와 6/8은 3박). 섞였으면 4/4 또는 3/4로 적는다
    const names = ws.map(w => w.m), mname = names.every(x => x === names[0]) ? names[0] : (KW_METERS[names[0]].N === 4 ? '4/4' : KW_METERS[names[0]].N === 3 ? '3/4' : names[0]);
    const A = Object.assign({}, ws[0], { m: mname }), mt = KW_METERS[mname], N = mt.N, kit = styleKit(key), sp = kwSpeller(key);
    const shiftOf = w => ((T - w.t + 6) % 12 + 12) % 12 - 6; // 원곡 조성 → 목표 조성 (가장 가까운 방향, -6..+5 반음)
    let recs = [];
    ws.forEach((w, si) => { recs = recs.concat(w.b.slice(os[si], os[si] + SEG).map(b => ({ b, sh: shiftOf(w) }))); });
    // 전조 뒤 음역을 벗어나면 한 손 전체를 옥타브 단위로 옮긴다
    const dec = recs.map(r => [kwDecode(r.b[4], r.sh), kwDecode(r.b[5], r.sh)]);
    const octFix = (hand, lo, hi) => {
      let best = 0, bs = 1e9;
      [-12, 0, 12].forEach(o => { let s = 0; dec.slice(0, BARS - 1).forEach(b => b[hand].forEach(ev => ev[2].forEach(m => { const v = m + o; s += v < lo ? lo - v : v > hi ? v - hi : 0; }))); if (s < bs - 1e-9 || (s === bs && o === 0)) { bs = s; best = o; } });
      const fold = m => { m += best; while (m < lo) m += 12; while (m > hi) m -= 12; return m; };
      dec.forEach(b => b[hand].forEach(ev => { ev[2] = ev[2].map(fold); }));
    };
    octFix(0, 52, 96); octFix(1, 28, 67);
    // 오른손: 옥타브 겹침(같은 음 위아래 동시)은 위 음만 남기고, 짧은 음(8분 이하)의 화음은 단음으로 줄인다
    const cleanRH = m => {
      let a = m.slice().sort((x, y) => x - y);
      a = a.filter((v, i) => !a.some((u, j) => j > i && (u - v) % 12 === 0));
      return a;
    };
    const mk = (e, rh) => {
      if (!e[2].length) return { beat: e[0], dur: e[1], notes: [], rest: true };
      let a = rh ? cleanRH(e[2]) : e[2].slice().sort((x, y) => x - y);
      if (rh && e[1] <= 0.5 && a.length > 1) a = [a[a.length - 1]];
      return { beat: e[0], dur: e[1], notes: a.map(sp.note) };
    };
    const toEv = e => mk(e, false), toRH = e => mk(e, true);
    const st = { rhPos: 7 * 5 + 4, dir: 1, lhRoot: 46, rngRef: rng, N };
    const bars = recs.map((r, i) => {
      const b = r.b, d = b[0] - 1;
      if (i === BARS - 1) { const fb = finalBar(kit, key, 0, styleId, st, N); return { deg: 0, chord: fb.chord || chordName(key, 0, false), rh: fb.rh, lh: fb.lh }; }
      const q = KW_SUF[b[2]], low = rootSym(kit, d) + q;
      const out = { deg: d, chord: b[3] ? sp.pcName(mod(b[1] + LETTER_PC[LETTERS.indexOf(key.letter)] + accToAlter(key.accidental), 12)) + q : low, rh: dec[i][0].map(toRH), lh: dec[i][1].map(toEv) };
      if (b[3]) out.lowChord = low; // 반음계 화음: 낮은 레벨에서는 가까운 3화음으로 단순화
      return out;
    });
    const refText = ws.map((w, si) => kwLabel(w.f) + ' ' + (w.s + os[si] + 1) + '~' + (w.s + os[si] + (si === NSEG - 1 ? SEG - 1 : SEG)) + '마디').join(' + ');
    return { key, level: 7, style: styleId, beats: N, meter: A.m, tsTop: mt.top, tsBot: mt.bot, comp: !!mt.comp, clicks: mt.clicks, sig: keySignature(key), bars, tpl: ids, ref: { file: A.f, from: A.s + os[0] + 1, text: refText, src: ws.map(w => ({ f: w.f, s: w.s })), segs: ws.map((w, si) => ({ bar: si * SEG, title: kwTitle(w.f), bpm: w.bpm || 96 })) }, bpm: kwTempo({ bpm: Math.round(ws.reduce((s, w) => s + (w.bpm || 96), 0) / ws.length) }, bars) };
  }
  function generateStyled(key, rng, styleId, givenProg) {
    const gp = Array.isArray(givenProg) ? { degs: givenProg } : (givenProg || {});
    const tp = templateStyled(key, rng, styleId, gp.tpl); // 같은 조성의 실제 곡이 있으면 그 곡에서 가져온다
    if (tp) return tp;
    const kit = styleKit(key);
    const prog = gp.degs && gp.degs.length === BARS ? gp.degs.slice() : makeProgression(key.mode, rng, styleId); // 이미 정해진 코드진행이 있으면 그대로
    const METERS = {
      '2/4': { top: 2, bot: 4, N: 2, clicks: [0, 1] },
      '3/4': { top: 3, bot: 4, N: 3, clicks: [0, 1, 2] },
      '4/4': { top: 4, bot: 4, N: 4, clicks: [0, 1, 2, 3] },
      '2/2': { top: 2, bot: 2, N: 4, clicks: [0, 2] },
      '6/8': { top: 6, bot: 8, N: 3, comp: true, clicks: [0, 1.5] }
    };
    const MW = {
      bach: { '4/4': 4, '2/2': 3, '3/4': 3 },
      mozart: { '4/4': 4, '3/4': 2, '2/4': 2, '6/8': 2 },
      beethoven: { '4/4': 3, '2/2': 2, '2/4': 2, '3/4': 1.5, '6/8': 1.5 },
      schubert: { '4/4': 3, '3/4': 2.5, '6/8': 3, '2/4': 1.5, '2/2': 0.7 },
      chopin: { '3/4': 3, '4/4': 2.5, '6/8': 2.5, '2/2': 1, '2/4': 1 },
      liszt: { '3/4': 3, '4/4': 2.5, '6/8': 2.5, '2/2': 1, '2/4': 1 },
      evans: { '4/4': 5, '3/4': 2.5, '6/8': 2.5 }
    }[styleId];
    const mname = pickWeighted(Object.keys(MW).map(x => ({ x, w: MW[x] })), rng).x;
    const mt = METERS[mname];
    const N = mt.N, comp = !!mt.comp;
    const st = { rhPos: 7 * 5 + 4, dir: 1, lhRoot: 46, rngRef: rng, N }; // 처음에는 가운데 도~솔 근처
    const useGeneric = false;
    const build = useGeneric ? (cc => barGeneric(cc, styleId)) : STYLE_BAR[styleId];
    const bars = prog.map((d, i) => {
      if (i === BARS - 1) { const fb = finalBar(kit, key, d, styleId, st, N); return { deg: d, chord: fb.chord || chordName(key, d, false), rh: fb.rh, lh: fb.lh }; }
      const out = build({ d, dn: prog[i + 1], idx: i, kit, st, rng, N, comp });
      return { deg: d, chord: out.chord || chordName(key, d, STYLE_SEV[styleId].includes(d)), rh: out.rh, lh: out.lh };
    });
    return { key, level: 7, style: styleId, beats: N, meter: mname, tsTop: mt.top, tsBot: mt.bot, comp, clicks: mt.clicks, sig: keySignature(key), bars };
  }

  // 마지막 마디: 으뜸화음을 길게 맺는다
  function finalBar(kit, key, d, styleId, st, N) {
    const l = kit.L(d);
    const tri = [kit.tone(l.r, d), kit.tone(l.t, d), kit.tone(l.f, d)];
    const r = kit.rootNear(d, 36, 52, st.lhRoot || 44);
    const R = makePitch(kit.tone(l.r, d), r.midi + 12);
    if (styleId === 'evans') {
      const pk = evansPick(kit, d, st.rngRef, true);
      const t1 = pk.tens[0], t2 = pk.tens[1] || kit.tone(l.f, d);
      const ch = kit.voice([kit.tone(l.t, d), kit.tone(l.s, d), t1, t2], 70, 60, 84, true);
      return { rh: [evn(0, N, ch)], lh: [evn(0, N, [r])], chord: rootSym(kit, d) + pk.label };
    }
    return { rh: [evn(0, N, kit.voice(tri, 72, 60, 84))], lh: [evn(0, N, [r, R])] };
  }

  // 코드 기호의 성질(장·단·감)에 맞게 3화음의 3음·5음을 반음 조정한다
  function adjustTriad(tri, label) {
    const m = label.replace(/^[A-G][♯♭]*/, '');
    const minor = /^m(?!aj)/.test(m), dim = /^dim|m7♭5|ø/.test(m);
    const r = tri[0];
    const third = mod(pcOf(tri[1]) - pcOf(r), 12), fifth = mod(pcOf(tri[2]) - pcOf(r), 12);
    const t3 = minor || dim ? 3 : 4, t5 = dim ? 6 : 7;
    return [r, { li: tri[1].li, alter: tri[1].alter + (t3 - third) }, { li: tri[2].li, alter: tri[2].alter + (t5 - fifth) }];
  }
  function generateRaw(key, level, rng, styleId, givenProg) {
    rng = rng || Math.random;
    key = normalizeKey(key);
    if (level === 7 && STYLE_BAR[styleId]) return generateStyled(key, rng, styleId, givenProg);
    if (level === 7) level = 6; // 스타일을 고르지 않으면 레벨 6으로
    // 작곡가를 고르면 마에스트로와 같은 코드진행(도수 + 코드 기호)을 그대로 가져온다.
    // 음표는 그 코드의 3화음(단조 차용 등 성질 변화는 반영) 위주로 쉽게 만든다.
    const sty = STYLE_BAR[styleId] ? generateStyled(key, rng, styleId, givenProg) : null;
    const gpd = Array.isArray(givenProg) ? givenProg : (givenProg && givenProg.degs);
    const prog = sty ? sty.bars.map(b => b.deg) : (gpd && gpd.length === BARS ? gpd.slice() : makeProgression(key.mode, rng, styleId));
    const state = { lhChord: null, lhRoot: 48 };
    let prevRh = null;
    const bars = prog.map((deg, bi) => {
      const label = sty ? String(sty.bars[bi].lowChord || sty.bars[bi].chord).replace(/\/[A-G][♯♭]*$/, '') : null; // 하위 레벨엔 딸림음 페달이 없으니 슬래시 베이스 표기는 뺀다
      const tri = label ? adjustTriad(triad(key, deg), label) : triad(key, deg);
      const rhChord = chooseVoicing(closedVoicings(tri, RH_LO, RH_HI), prevRh, 70);
      prevRh = rhChord;
      return {
        deg,
        chord: label || chordName(key, deg, false),
        rh: rightHandEvents(level, rhChord, rng),
        lh: leftHandEvents(level, tri, state, rng)
      };
    });
    return { key, level, beats: 3, tsTop: 3, tsBot: 4, clicks: [0, 1, 2], sig: keySignature(key), bars, tpl: sty ? sty.tpl : undefined };
  }



  // ======================================================================
  // 가벼운 재즈 화성 + 리듬 변화 (Beginner·Reader·Player). Virtuoso는 쓰지 않는다.
  // 코드진행의 도수(prog)는 그대로 두고, 마디마다 "재즈 화음" 표시(jz)를 따로 얹는다.
  //   sd  : 다음 화음의 딸림7(세컨더리 도미넌트)     ii  : V 앞에 ii(m7)
  //   bVII: 장조에서 IV 대신 ♭VII                    iv  : 장조에서 IV 대신 단3화음 iv(차용)
  //   tt  : V 대신 ♭II7 (트라이톤 대리)  — Player만
  // 같은 jz를 레벨마다 허용 범위만 달리해 그린다(Beginner는 3화음만, 7화음은 Reader부터).
  // ======================================================================
  const JZ_FREE = [1, 2, 5, 9, 10, 13];           // 종지 자리를 뺀 자유 마디
  const JZ_SUBST_SKIP = [3, 6, 7, 11, 14, 15];    // IV 대체를 하지 않는 마디(종지 근처)
  const JZ_ALLOW = { 2: ['sd', 'bVII', 'iv'], 4: ['sd', 'ii', 'bVII', 'iv'], 6: ['sd', 'ii', 'bVII', 'iv', 'tt'] };
  const SEMIS = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], maj7: [0, 4, 7, 11], dom7: [0, 4, 7, 10], min7: [0, 3, 7, 10], m7b5: [0, 3, 6, 10] };

  function spellChord(root, q) {
    return SEMIS[q].map((sm, k) => {
      const li = mod(root.li + [0, 2, 4, 6][k], 7), pc = mod(pcOf(root) + sm, 12);
      return { li, alter: mod(pc - LETTER_PC[li] + 6, 12) - 6 };
    });
  }
  function rootName(n) {
    return LETTERS[n.li] + (n.alter === 1 ? '♯' : n.alter === -1 ? '♭' : n.alter === 2 ? '𝄪' : n.alter === -2 ? '♭♭' : '');
  }
  function labelOf(tones) {
    const r = tones[0], iv = k => mod(pcOf(tones[k]) - pcOf(r), 12);
    const th = iv(1), fi = iv(2);
    if (tones.length === 3) return rootName(r) + (th === 4 ? '' : fi === 6 ? 'dim' : 'm');
    const sv = iv(3);
    if (th === 4) return rootName(r) + (sv === 11 ? 'maj7' : '7');
    return rootName(r) + (fi === 6 ? 'm7♭5' : 'm7');
  }

  function makeJazz(key, prog, rng) {
    const major = key.mode === 'major', jz = new Array(BARS).fill(null);
    const targets = major ? [1, 3, 4, 5] : [2, 3, 4, 5];
    for (let i = BARS - 2; i >= 0; i--) {
      if (jz[i + 1]) continue;
      const opts = [], d = prog[i], nx = prog[i + 1];
      if (JZ_FREE.includes(i)) {
        if (targets.includes(nx) && d !== 4) opts.push('sd');
        if (major && nx === 4 && d !== 1) opts.push('ii');
      }
      if (major && d === 3 && !JZ_SUBST_SKIP.includes(i)) { opts.push('bVII'); opts.push('iv'); }
      if (d === 4 && nx === 0 && [3, 6, 11, 14].includes(i)) opts.push('tt');
      if (!opts.length || rng() > (opts.length === 1 && opts[0] === 'tt' ? 0.3 : 0.65)) continue;
      jz[i] = pick(opts, rng);
    }
    return jz;
  }

  // 마디의 화음 구성음: 3화음 또는 7화음 (재즈 화음 표시와 레벨에 따라)
  function lightChord(key, deg, kind, nextDeg, level, rng) {
    const sc = spellScale(key), tri = triad(key, deg);
    const allow = JZ_ALLOW[level];
    const tonic = { li: sc[0].li, alter: sc[0].alter };
    const sevenOn = level >= 4;
    let tones = null, dom = false;
    const k = kind && allow.includes(kind) ? kind : null;
    if (k === 'sd') {
      const t = triad(key, nextDeg)[0];
      const root = { li: mod(t.li + 4, 7), alter: mod(pcOf(t) + 7 - LETTER_PC[mod(t.li + 4, 7)] + 6, 12) - 6 };
      tones = spellChord(root, sevenOn ? 'dom7' : 'maj'); dom = true;
    } else if (k === 'ii') {
      const root = { li: sc[1].li, alter: sc[1].alter };
      tones = spellChord(root, 'min7');
    } else if (k === 'bVII') {
      const li = mod(tonic.li + 6, 7), root = { li, alter: mod(pcOf(tonic) - 2 - LETTER_PC[li] + 6, 12) - 6 };
      tones = spellChord(root, level >= 6 && rng() < 0.5 ? 'dom7' : 'maj');
    } else if (k === 'iv') {
      const root = { li: sc[3].li, alter: sc[3].alter };
      tones = spellChord(root, sevenOn ? 'min7' : 'min');
    } else if (k === 'tt') {
      const li = mod(tonic.li + 1, 7), root = { li, alter: mod(pcOf(tonic) + 1 - LETTER_PC[li] + 6, 12) - 6 };
      tones = spellChord(root, 'dom7'); dom = true;
    }
    if (!tones) {
      tones = tri.slice();
      const wantSev = sevenOn && (deg === 4 || rng() < (level >= 6 ? 0.9 : 0.65));
      if (wantSev) tones.push({ li: sc[(deg + 6) % 7].li, alter: sc[(deg + 6) % 7].alter });
    }
    // 겹임시표가 나오면 같은 소리의 쉬운 이름으로
    return { tones, label: labelOf(tones), seventh: tones.length === 4, dom };
  }

  // 한 손의 위치: 근음은 직전 근음 가까이, 나머지는 위로 쌓는다
  function lhParts(tones, state) {
    const rootPc = pcOf(tones[0]);
    let best = null;
    const top = tones.length === 4 ? 53 : LH_ROOT_HI; // 7화음은 맨 위 음이 64를 넘지 않게
    for (let m = LH_ROOT_LO; m <= top; m++) {
      if (mod(m, 12) !== rootPc) continue;
      if (best === null || Math.abs(m - state.lhRoot) < Math.abs(best - state.lhRoot)) best = m;
    }
    state.lhRoot = best;
    const place = (n, below) => { let m = below + mod(pcOf(n) - below, 12); if (m === below) m += 12; return m; };
    const root = makePitch(tones[0], best), third = makePitch(tones[1], place(tones[1], best));
    const fifth = makePitch(tones[2], place(tones[2], third.midi));
    const seventh = tones.length === 4 ? makePitch(tones[3], place(tones[3], fifth.midi)) : null;
    return { root, third, fifth, seventh };
  }

  function weightedPick(list, avoid, rng) { // list: [id, w] — 직전 마디와 같은 패턴은 피한다
    const c = list.filter(x => x[0] !== avoid).map(x => ({ id: x[0], w: x[1] }));
    return pickWeighted(c, rng).id;
  }

  // Beginner: 오른손·왼손이 짝을 이룬 4가지 패턴 중 마디마다 무작위(직전과 같은 패턴은 피함)
  //  1) 오: 3화음 2박 + 단음 1박 / 왼: 3화음 3박     2) 오: 3화음 3박 / 왼: 3화음 2박 + 단음 1박
  //  3) 오: 단음 ×3 / 왼: 3화음 3박                  4) 오: 3화음 3박 / 왼: 단음 ×3
  function beginnerBar(tones, rhChord, state, rng, prevPat) {
    const ev = (beat, dur, notes) => ({ beat, dur, notes });
    const pat = weightedPick([[1, 1], [2, 1], [3, 1], [4, 1]], prevPat, rng);
    const p = lhParts(tones, state);
    const lhVoice = () => { const v = chooseVoicing(closedVoicings(tones, LH_LO, LH_HI), state.lhChord, 52); state.lhChord = v; return v; };
    let rh, lh;
    if (pat === 1) { const m = makeMelody(rhChord, 1, rng); rh = [ev(0, 2, rhChord), ev(2, 1, [m[0]])]; lh = [ev(0, 3, lhVoice())]; }
    else if (pat === 2) { rh = [ev(0, 3, rhChord)]; lh = [ev(0, 2, lhVoice()), ev(2, 1, [p.root])]; }
    else if (pat === 3) { const m = makeMelody(rhChord, 3, rng); rh = m.map((x, i) => ev(i, 1, [x])); lh = [ev(0, 3, lhVoice())]; }
    else { rh = [ev(0, 3, rhChord)]; const seq = rng() < 0.5 ? [p.root, p.third, p.fifth] : [p.root, p.fifth, p.third]; lh = seq.map((x, i) => ev(i, 1, [x])); }
    return { pat, rh, lh };
  }

  function lightRH(level, chord, rng, prevPat) {
    const ev = (beat, dur, notes) => ({ beat, dur, notes });
    if (level === 2) {
      const pat = weightedPick([['A', 1], ['B', 1]], null, rng); // 패턴1: 화음 2박 + 단음 / 패턴2: 단음 세 개
      const m = makeMelody(chord, 3, rng);
      const evs = ({
        A: () => [ev(0, 2, chord), ev(2, 1, [m[0]])],
        B: () => [ev(0, 1, [m[0]]), ev(1, 1, [m[1]]), ev(2, 1, [m[2]])]
      })[pat]();
      return { evs, pat };
    }
    if (level === 4) {
      const pat = weightedPick([['A', 1], ['B', 1]], null, rng);
      const m = makeMelody(chord, 2, rng);
      const evs = ({
        A: () => [ev(0, 1, chord), ev(1, 1, [m[0]]), ev(2, 1, [m[1]])],
        B: () => [ev(0, 2, chord), ev(2, 1, [m[0]])]
      })[pat]();
      return { evs, pat };
    }
    // 레벨 6: 8분음표 섞기 + 점4분 리듬
    const pat = 'E';
    if (pat === 'DA' || pat === 'DB') {
      const m = makeMelody(chord, 2, rng);
      return { pat, evs: pat === 'DA'
        ? [ev(0, 1.5, chord), ev(1.5, 0.5, [m[0]]), ev(2, 1, [m[1]])]
        : [ev(0, 1, chord), ev(1, 1.5, [m[0]]), ev(2.5, 0.5, [m[1]])] };
    }
    const eighths = [false, false, false];
    let n;
    do { for (let b = 0; b < 3; b++) eighths[b] = rng() < 0.6; n = eighths.filter(Boolean).length; } while (n < 2);
    let singles = 0;
    eighths.forEach((e, b) => { singles += b === 0 ? (e ? 1 : 0) : (e ? 2 : 1); });
    const mel = makeMelody(chord, singles, rng);
    let mi = 0; const evs = [];
    for (let b = 0; b < 3; b++) {
      if (!eighths[b]) evs.push(ev(b, 1, b === 0 ? chord : [mel[mi++]]));
      else { evs.push(ev(b, 0.5, b === 0 ? chord : [mel[mi++]])); evs.push(ev(b + 0.5, 0.5, [mel[mi++]])); }
    }
    return { pat: 'E', evs };
  }

  function lightLH(level, tones, state, rng, prevPat) {
    const ev = (beat, dur, notes) => ({ beat, dur, notes });
    if (level === 2) {
      const pat = 'A'; // 왼손은 3화음 3박
      if (pat === 'A') {
        const v = chooseVoicing(closedVoicings(tones.slice(0, 3), LH_LO, LH_HI), state.lhChord, 52);
        state.lhChord = v;
        return { pat, evs: [ev(0, 3, v)] };
      }
      const p = lhParts(tones.slice(0, 3), state);
      state.lhChord = null;
      return { pat, evs: [ev(0, 1, [p.root]), ev(1, 2, [p.third, p.fifth])] };
    }
    const p = lhParts(tones, state), pair = p.seventh ? [p.third, p.seventh] : [p.third, p.fifth];
    if (level === 4) {
      const pat = 'A'; // 왈츠 반주
      // 마지막 '짝'은 앞의 짝과 같지 않게: 같은 화음의 구성음으로 만든 두 음 중 앞의 짝과 가장 가까운 다른 짝
      const alt = (() => {
        const tn = [p.third, p.fifth].concat(p.seventh ? [p.seventh] : [], [makePitch(tones[0], p.root.midi + 12)]);
        const pool = [];
        tn.forEach(x => [-12, 0, 12].forEach(o => { const m = x.midi + o; if (m > p.root.midi + 2 && m <= LH_HI + 2) pool.push(makePitch(x, m)); }));
        let best = null, bc = Infinity;
        for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) {
          const a = pool[i], b = pool[j];
          if (a.midi === b.midi || pcOf(a) === pcOf(b) || Math.abs(a.midi - b.midi) > 9) continue;
          const lo = a.midi < b.midi ? a : b, hi = a.midi < b.midi ? b : a;
          if (lo.midi === pair[0].midi && hi.midi === pair[1].midi) continue;
          const cost = Math.abs(lo.midi - pair[0].midi) + Math.abs(hi.midi - pair[1].midi) + (Math.abs(a.midi - b.midi) > 7 ? 3 : 0);
          if (cost < bc) { bc = cost; best = [lo, hi]; }
        }
        return best || pair;
      })();
      return { pat, evs: pat === 'A' ? [ev(0, 1, [p.root]), ev(1, 1, pair), ev(2, 1, alt)]
        : pat === 'B' ? [ev(0, 2, [p.root]), ev(2, 1, pair)]
        : [ev(0, 1, [p.root]), ev(1, 2, pair)] };
    }
    const seq = p.seventh ? [p.root, p.third, p.fifth, p.seventh, p.fifth, p.third] : [p.root, p.third, p.fifth, p.third, p.fifth, p.third];
    const pat = 'A';
    if (pat === 'A') return { pat, evs: seq.map((x, i) => ev(i * 0.5, 0.5, [x])) };
    if (pat === 'B') {
      const up = p.seventh ? [p.third, p.fifth, p.seventh, p.fifth] : [p.third, p.fifth, p.third, p.fifth];
      return { pat, evs: [ev(0, 1, [p.root])].concat(up.map((x, i) => ev(1 + i * 0.5, 0.5, [x]))) };
    }
    return { pat, evs: [ev(0, 1, [p.root]), ev(1, 1, pair), ev(2, 1, pair)] };
  }

  function generateLight(key, level, rng, givenProg) {
    const gpd = Array.isArray(givenProg) ? givenProg : (givenProg && givenProg.degs);
    const prog = gpd && gpd.length === BARS ? gpd.slice() : makeProgression(key.mode, rng, null);
    const jz = givenProg && givenProg.jz && givenProg.jz.length === BARS ? givenProg.jz : makeJazz(key, prog, rng);
    const state = { lhChord: null, lhRoot: 48 };
    let prevRh = null, pr = null, pl = null;
    const bars = prog.map((deg, bi) => {
      const last = bi === BARS - 1;
      const c = lightChord(key, deg, last ? null : jz[bi], prog[Math.min(bi + 1, BARS - 1)], level, rng);
      const rhTones = c.tones.length === 4 ? c.tones.slice(1) : c.tones; // 7화음은 근음 없이 3-5-7 (근음은 왼손)
      const rhChord = chooseVoicing(closedVoicings(rhTones, RH_LO, RH_HI), prevRh, 70);
      prevRh = rhChord;
      let r, l;
      if (level === 2) { const b = beginnerBar(c.tones, rhChord, state, rng, pr); r = { pat: b.pat, evs: b.rh }; l = { evs: b.lh }; }
      else { r = lightRH(level, rhChord, rng, pr); l = lightLH(level, c.tones, state, rng, pl); pl = l.pat; }
      pr = r.pat;
      return { deg, chord: c.label, rh: r.evs, lh: l.evs, jz: !last && jz[bi] && JZ_ALLOW[level].includes(jz[bi]) ? jz[bi] : null };
    });
    return { key, level, beats: 3, tsTop: 3, tsBot: 4, clicks: [0, 1, 2], sig: keySignature(key), bars, jz, light: true };
  }

  // 겹올림표·겹내림표는 쓰지 않는다: 같은 소리의 가장 간단한 이름(F𝄪 → G)으로 바꿔 적는다.
  function respell(n) {
    if (Math.abs(n.alter) < 2) return n;
    const pc = mod(n.midi, 12);
    let best = null;
    for (let li = 0; li < 7; li++) {
      let a = mod(pc - LETTER_PC[li] + 6, 12) - 6;
      if (Math.abs(a) > 1) continue;
      const sc = Math.abs(a) * 10 + Math.min(mod(li - n.li, 7), mod(n.li - li, 7));
      if (!best || sc < best.sc) best = { li, a, sc };
    }
    return makePitch({ li: best.li, alter: best.a }, n.midi);
  }
  const respellSym = s => s.replace(/([A-G])(𝄪|♭♭)/g, (m, L, acc) => {
    const li = LETTERS.indexOf(L), a = acc === '𝄪' ? 2 : -2;
    const r = respell({ li, alter: a, midi: 60 + LETTER_PC[li] + a });
    return LETTERS[r.li] + (r.alter === 1 ? '♯' : r.alter === -1 ? '♭' : '');
  });
  function generate(key, level, rng, styleId, givenProg, opts) {
    const light = !!(opts && opts.light) && !styleId && JZ_ALLOW[level];
    const p = light ? generateLight(normalizeKey(key), level, rng || Math.random, givenProg) : generateRaw(key, level, rng, styleId, givenProg);
    // 한 손이 동시에 누르는 음의 폭: 모든 작곡가 8도(12반음) 이내, 빌 에반스만 9도(14반음)까지
    const maxSpan = styleId === 'evans' ? 14 : 12;
    p.bars.forEach(b => {
      b.chord = respellSym(b.chord);
      ['rh', 'lh'].forEach(h => b[h].forEach(ev => {
        if (!ev.notes || ev.notes.length < 2) return;
        const a = ev.notes.slice().sort((x, y) => x.midi - y.midi);
        // 오른손은 맨 위 음(멜로디)을, 왼손은 맨 아래 음(베이스)을 기준으로 폭 밖의 음을 뺀다
        ev.notes = (h === 'rh' ? a.filter(x => a[a.length - 1].midi - x.midi <= maxSpan) : a.filter(x => x.midi - a[0].midi <= maxSpan));
      }));
      ['rh', 'lh'].forEach(h => b[h].forEach(ev => { if (ev.notes) ev.notes = ev.notes.map(respell); }));
    });
    return p;
  }
  const api = {
    LETTERS, LETTER_PC, BARS, BEATS, VALID_ACC, BLACK_KEYS, LEVELS,
    normalizeKey, allKeys, spellScale, keySignature, keyName, triad, generate,
    STYLES, makeProgression, pcOf, accToAlter
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SR = api;
})(typeof window !== 'undefined' ? window : globalThis);
