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
    { id: 1, name: 'Beginner', eng: 2, desc: '오른손 화음 + 한 음, 왼손 화음' },
    { id: 2, name: 'Reader', eng: 4, desc: '오른손 4분음표 선율, 왼손 왈츠 반주' },
    { id: 3, name: 'Player', eng: 6, desc: '오른손 8분음표, 왼손 8분음표 분산화음' },
    { id: 4, name: 'Maestro', eng: 7, desc: '작곡가 스타일: 7화음, 16분음표, 당김음, 스타일별 반주형과 박자', special: true }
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
  const STYLES = {
    bach: { name: '바흐', bias: { '0>3': 2, '3>1': 4, '1>4': 3, '5>1': 5, '2>5': 5, '0>5': 2, '3>4': 0.6, '0>4': 0.5, '5>3': 0.5, '4>5': 0.5 } },
    mozart: { name: '모차르트', bias: { '0>3': 2, '3>0': 3, '0>4': 3, '4>0': 2, '1>4': 3, '0>2': 0.2, '5>3': 0.3, '2>5': 0.3, '0>5': 0.4 } },
    beethoven: { name: '베토벤', bias: { '0>4': 4, '3>4': 3, '4>0': 2, '0>3': 1.5, '4>5': 0.3, '0>5': 0.3, '2>5': 0.3, '5>1': 0.4, '0>1': 0.4 } },
    schubert: { name: '슈베르트', bias: { '0>5': 3, '5>3': 2.5, '3>0': 2, '0>3': 2, '5>4': 2, '2>5': 2, '4>0': 1.5, '0>1': 0.5, '1>4': 1.5, '0>4': 0.6 }, add: { major: { 0: [[2, 2]] }, minor: { 0: [[2, 2]] } } },
    chopin: { name: '쇼팽', bias: { '0>5': 4, '5>3': 3, '2>5': 4, '0>2': 3, '5>1': 2, '0>4': 0.4, '3>0': 0.5 }, add: { major: { 0: [[2, 2]], 3: [[5, 2]] } } },
    evans: { name: '빌 에반스', bias: { '1>4': 6, '4>0': 3, '2>5': 5, '5>1': 5, '0>2': 3, '0>5': 2, '0>3': 0.4, '3>4': 0.4, '0>4': 0.2, '5>3': 0.4 }, add: { major: { 0: [[2, 3]] }, minor: { 0: [[2, 2]] } } }
  };

  function styledMap(mode, styleId) {
    const base = NEXT[mode], st = STYLES[styleId];
    if (!st) return base;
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
    const idx = Object.keys(ANCHORS).map(Number).sort((a, b) => a - b);
    const prog = new Array(BARS).fill(0);
    idx.forEach(i => { prog[i] = ANCHORS[i]; });
    for (let k = 0; k < idx.length - 1; k++) {
      const i0 = idx[k], i1 = idx[k + 1];
      const steps = i1 - i0;
      if (steps === 1) continue;
      const cands = pathsBetween(map, ANCHORS[i0], ANCHORS[i1], steps);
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
  const BEAT_PATTERNS_L5 = [['q', 'e'], ['e', 'q'], ['e', 'e']];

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
  const STYLE_SEV = { bach: [4, 1], mozart: [4], beethoven: [4], schubert: [4], chopin: [0, 1, 2, 3, 4, 5], evans: [0, 1, 2, 3, 4, 5] };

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

  const RH7 = [60, 84];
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
      const sj = pick(BACH_SUBJECTS, rng);
      st.subj = N === 4 ? { dur: sj.dur.concat([0.5, 0.5]), off: sj.off.concat([2, 1]) } : sj; // 4/4는 한 박 더 이어 붙인다
      st.prevPair = null;
    }
    const use = useFor(d, [4, 1]);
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
      return lineEvents(new Array(N * 2).fill(0.5), { ...c, st: st.v[h] }, use, lo, hi, 0);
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
      let tex = ['state', 'answer', null, 'cadence'][k];
      if (tex === null) tex = pick(['contrary', 'stretto', 'sequence'], rng);
      if (idx === BARS - 2) tex = 'cadence';
      if (tex === 'state') { out[leader] = subjectIn(leader, false); out[other] = counter(other); }
      else if (tex === 'answer') { out[other] = subjectIn(other, rng() < 0.3); out[leader] = counter(leader); }
      else if (tex === 'sequence') { out[leader] = subjectIn(leader, false); out[other] = counter(other); }
      else if (tex === 'contrary') { out[leader] = subjectIn(leader, false); out[other] = subjectIn(other, true); }
      else if (tex === 'stretto') {
        out[leader] = subjectIn(leader, false);
        const f = subjectIn(other, false).filter(x => x.beat < 2).map(x => ({ ...x, beat: x.beat + (N - 2) }));
        out[other] = [rest(0, N - 2)].concat(f);
      } else { out[leader] = cadence(leader); out[other] = pedalOrWalk(other); }
      return out;
    };

    let best = null;
    for (let tries = 0; tries < 40; tries++) {
      const saved = JSON.stringify(st.v);
      const cand = build();
      const { cost, last } = counterpointCost(cand.rh, cand.lh, st.prevPair, N);
      if (!best || cost < best.cost) best = { cand, cost, last, v: JSON.stringify(st.v) };
      if (cost === 0) break;
      st.v = JSON.parse(saved); // 실패한 시도는 성부 상태를 되돌리고 다시
    }
    st.v = JSON.parse(best.v);
    st.prevPair = best.last;
    const lastLh = best.cand.lh.filter(x => !x.rest && x.notes.length).pop();
    if (lastLh) st.lhRoot = lastLh.notes[0].midi;
    return best.cand;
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
    if (chrom) {
      const start = (() => { const ps = kit.posIn(70, 84, kit.lisFor(d, 'tri'), d); return ps.length ? ps[Math.floor(rng() * ps.length)] : nearCt(); })();
      const opts = [];
      (rng() < 0.25 ? [0.25] : [0.5]).forEach(du => { for (let k = 3; k <= (du === 0.25 ? 6 : 9); k++) { const rem = N - k * du; if (rem >= 1 && OKDUR.includes(rem)) opts.push({ du, k }); } });
      const o = pick(opts, rng) || { du: 0.5, k: 2 };
      const line = chromDown(kit, d, start, o.k);
      rh = line.map((p, i) => evn(i * o.du, o.du, [p]));
      const fin = settle(line);
      rh.push(evn(o.k * o.du, N - o.k * o.du, [fin]));
      st.rhPos = start - 3;
    } else {
      const kind = pickWeighted([{ k: 'cell', w: 5 }, { k: 'run', w: idx % 4 === 3 ? 3 : 1 }, { k: 'arp', w: 2 }, { k: 'turn', w: 1.5 }, { k: 'trill', w: d === 4 ? 2 : 0 }, { k: 'sigh', w: 2 }], rng).k;
      const ps = kit.posIn(lo, hi, [0, 1, 2, 3, 4, 5, 6], d);
      const p0 = nearCt();
      const clampP = p => Math.max(ps[0], Math.min(ps[ps.length - 1], p));
      if (kind === 'run' && N >= 2) { // 16분음표 음계 질주 후 안착
        const dir = (st.dir || 1) * (rng() < 0.6 ? 1 : -1);
        const k = N >= 3 ? 8 : 4, rem = N - k * 0.25;
        const seq = Array.from({ length: k }, (_, i) => kit.pit(clampP(p0 + dir * i), d));
        rh = seq.map((p, i) => evn(i * 0.25, 0.25, [p]));
        if (OKDUR.includes(rem)) rh.push(evn(k * 0.25, rem, [settle(seq)]));
        else rh = null;
        st.rhPos = p0 + dir * k;
      } else if (kind === 'arp') { // 분산화음 상행/하행 (도미솔도)
        const chordPs = kit.posIn(lo, hi, kit.lisFor(d, 'tri'), d);
        const i0 = Math.max(0, chordPs.indexOf(p0));
        const up = rng() < 0.6, seq = [];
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
      if (!rh) {
        const CELLS = comp ? null : N === 4
          ? [[1.5, 0.5, 1, 1], [1, 0.5, 0.5, 1, 1], [0.5, 0.5, 0.5, 0.5, 1, 1], [0.75, 0.25, 1, 2], [1, 1, 0.5, 0.5, 1],
            [0.5, 0.5, 0.25, 0.25, 0.25, 0.25, 2], [2, 0.5, 0.5, 1], [1, 1, 1, 1], [1.5, 0.25, 0.25, 1, 1], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [-0.5, 0.5, 1, 0.5, 0.5, 1], [1, 0.75, 0.25, 2]]
          : N === 3 ? [[1.5, 0.5, 1], [1, 0.5, 0.5, 1], [0.5, 0.5, 0.5, 0.5, 1], [0.75, 0.25, 1, 1], [1, 1, 0.5, 0.5], [0.5, 0.5, 0.25, 0.25, 0.25, 0.25, 1], [2, 0.5, 0.5], [1, 1, 1], [1.5, 0.25, 0.25, 1], [-0.5, 0.5, 1, 1]]
          : null;
        const cell = (st.cell && rng() < 0.3) ? st.cell : (CELLS ? pick(CELLS, rng) : genCell(N, comp, { dot: 1, six: 0.8, rest: 0.2, merge: 0.3 }, rng));
        st.cell = cell;
        rh = lineEvents(cell, c, useFor(d, [4]), lo, hi, ov ? 0.1 : 0.05);
      }
    }
    // ---- 왼손 ----
    const r = kit.rootNear(d, 38, 52, st.lhRoot || 46);
    st.lhRoot = r.midi;
    const t3 = kit.above(kit.tone(l.t, d), r.midi);
    const f5 = kit.above(kit.tone(l.f, d), t3.midi);
    const R = makePitch(kit.tone(l.r, d), r.midi + 12);
    const ch = kit.voice([kit.tone(l.t, d), kit.tone(l.f, d), kit.tone(l.r, d)], 55, 48, 66, true);
    const n8 = N * 2;
    const E8 = a => Array.from({ length: n8 }, (_, i) => evn(i * 0.5, 0.5, [a[i % a.length]]));
    const TX = {
      alberti: () => E8(comp ? [r, f5, t3, f5, t3, f5] : [r, f5, t3, f5]),
      alberti2: () => E8(comp ? [r, t3, f5, t3, f5, t3] : [r, t3, f5, t3]),
      murmur: () => E8(comp ? [r, t3, r, t3, r, t3] : [r, t3, r, t3]),           // 속삭이는 반복 저음
      octave: () => E8(comp ? [r, R, r, R, r, R] : [r, R, r, R]),                  // 부서진 옥타브
      sixteen: () => Array.from({ length: N * 4 }, (_, i) => evn(i * 0.25, 0.25, [[r, f5, t3, f5][i % 4]])), // 16분음표 알베르티
      chordsEv: () => comp ? [evn(0, 1.5, [r]), evn(1.5, 1.5, ch)] : Array.from({ length: N }, (_, i) => i === 0 ? evn(0, 1, [r]) : evn(i, 1, ch)),
      sustained: () => [evn(0, 1, [r]), evn(1, N - 1, ch)],
      walking: () => {
        const nr = kit.rootNear(dn, 38, 52, r.midi);
        const base = comp ? [r, t3, f5, R, f5, kit.approach(nr, dn)] : N === 4 ? [r, t3, f5, t3, R, f5, t3, kit.approach(nr, dn)] : N === 3 ? [r, t3, f5, t3, f5, kit.approach(nr, dn)] : [r, f5, t3, kit.approach(nr, dn)];
        return E8(base).map((x, i) => (i === n8 - 1 ? { ...x, notes: [base[n8 - 1]] } : x));
      }
    };
    const W = idx % 4 === 3 ? { alberti: 2, sustained: 2, walking: 3, chordsEv: 1 }
      : { alberti: 4, alberti2: 2, murmur: 2, octave: 1.5, sixteen: 1.5, chordsEv: 1, sustained: 0.7, walking: 1 };
    let tx, tries = 0;
    do { tx = pickWeighted(Object.keys(W).map(x => ({ x, w: W[x] })), rng).x; tries++; } while (tx === st.tx && tries < 6);
    st.tx = tx;
    const lh = TX[tx]();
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

  function barBeethoven(c) {
    const { d, dn, idx, kit, st, rng, N, comp } = c;
    const k = idx % 4;
    const l = kit.L(d);
    const lis = kit.lisFor(d, useFor(d, [4]));
    if (!st.bm) {
      const names = comp ? ['leap', 'turn', 'scale', 'rocket', 'lilt', 'drive'] : ['leap', 'stepwise', 'rocket', 'fanfare', 'sync', 'turn', 'scale'];
      const first = pick(names, rng);
      st.bm = { a: first, b: pick(names.filter(x => x !== first), rng), start: null, tex: null };
    }
    const bm = st.bm;
    const motif = name => BEE_MOTIFS[name](N);
    const near = target => { const ps = kit.posIn(62, 82, lis, d); return ps.reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a); };
    const dbl = ev => ev.map(x => {
      if (x.rest || x.notes.length !== 1 || x.notes[0].midi - 12 < 58) return x;
      const n = x.notes[0];
      return { ...x, notes: [makePitch({ li: n.li, alter: n.alter }, n.midi - 12), n] };
    });
    const triCh = (center, lo, hi) => kit.voice([kit.tone(l.r, d), kit.tone(l.t, d), kit.tone(l.f, d)], center, lo, hi, true);
    const dV = d === 4;
    let rh, name = k === 3 ? (dV ? pick(['scale', 'rocket'], rng) : 'stab') : (k === 1 && rng() < 0.3 ? bm.b : bm.a);
    const prevStart = bm.start === null ? 72 : bm.start;
    const target = k === 0 ? 72 : k === 1 ? prevStart + (rng() < 0.5 ? 2 : -2) : k === 2 ? prevStart + (rng() < 0.5 ? 3 : -3) : 72;
    const startPos = near(Math.max(54, Math.min(75, target)));
    if (name === 'stab') { // 악구 끝 화음 타격
      const ch = triCh(70, 58, 82);
      rh = comp ? [evn(0, 1.5, ch), evn(1.5, 1.5, ch)] : N === 2 ? [evn(0, 1, ch), evn(1, 1, ch)] : N === 3 ? [evn(0, 2, ch), evn(2, 1, ch)] : [evn(0, 2, ch), evn(2, 2, ch)];
    } else {
      rh = motifEvents(motif(name), startPos, k === 2 && rng() < 0.3, d, kit, lis, 60, 84);
      bm.start = startPos;
      if (k === 1 && rng() < 0.4 || k === 2 && rng() < 0.5) rh = dbl(rh); // 옥타브로 힘을 준다
    }
    // 총휴지: 한 번 치고 멈춘다
    const pause = idx > 3 && k === 2 && rng() < 0.12;
    if (pause) rh = [evn(0, 1, triCh(70, 58, 82)), rest(1, N - 1)];
    // ---- 왼손 ----
    const r = kit.rootNear(d, 36, 47, st.lhRoot || 43);
    st.lhRoot = r.midi;
    const R = makePitch(kit.tone(l.r, d), r.midi + 12);
    const per = comp ? [0, 1.5] : Array.from({ length: N }, (_, i) => i);
    const unit = comp ? 1.5 : 1;
    const ch = kit.voice([kit.tone(l.t, d), kit.tone(l.f, d), kit.tone(l.r, d)], 54, 46, 66, true);
    const TEX = {
      oct: () => per.map(b => evn(b, unit, [r, R])),
      drum: () => Array.from({ length: N * 2 }, (_, i) => evn(i * 0.5, 0.5, [r])),
      broken: () => Array.from({ length: N * 2 }, (_, i) => evn(i * 0.5, 0.5, [i % 2 ? R : r])),
      tremolo: () => Array.from({ length: N * 4 }, (_, i) => evn(i * 0.25, 0.25, [i % 2 ? R : r])),
      offbeat: () => per.flatMap(b => comp ? [rest(b, 0.5), evn(b + 0.5, 1, ch)] : [rest(b, 0.5), evn(b + 0.5, 0.5, ch)]),
      pedal: () => [evn(0, N, [r, R])],
      unison: () => rh.map(x => {
        if (x.rest) return x;
        const sh = Math.min(...x.notes.map(n => n.midi)) >= 62 ? 24 : 12;
        return { ...x, notes: x.notes.map(n => makePitch({ li: n.li, alter: n.alter }, n.midi - sh)).filter(n => n.midi >= 34) };
      })
    };
    const W = k === 0 ? { oct: 3, drum: 2, broken: 2, pedal: 1 }
      : k === 1 ? { oct: 2, drum: 2, broken: 2, offbeat: 2 }
      : k === 2 ? { tremolo: 3, broken: 2, unison: 2, offbeat: 1, oct: 1 }
      : dV ? { tremolo: 3, pedal: 1, oct: 1 } : { oct: 3, pedal: 1, drum: 1 };
    let tex, tries = 0;
    do { tex = pickWeighted(Object.keys(W).map(x => ({ x, w: W[x] })), rng).x; tries++; } while (tex === bm.tex && tries < 5);
    if (pause) tex = 'pause';
    bm.tex = tex;
    const lh = tex === 'pause' ? [evn(0, 1, [r, R]), rest(1, N - 1)] : TEX[tex]();
    return { rh, lh };
  }


  // 슈베르트: 노래(리트)처럼 흐르는 선율 + 장조/단조를 오가는 화성(동주음 교차) + 반주형이 흐르는 물결.
  // 장조의 IV는 가끔 단조 iv(♭6음)로, 단조의 IV는 가끔 장3화음(도리아풍)으로 빌려 온다.
  function barSchubert(c) {
    const { d, kit, st, rng, N, comp, idx } = c;
    const l = kit.L(d);
    const minor = kit.minor;
    // 차용화음
    let ov = null, chord = null;
    if (d === 3 && (st.mixAt === undefined ? (st.mixAt = rng() < 0.7 ? 1 : 0) : st.mixAt) && !minor && idx >= 4) {
      ov = {}; ov[l.t] = kit.alterOf(l.t, d) - 1; chord = rootSym(kit, d) + 'm';
    } else if (d === 3 && minor && idx >= 4 && rng() < 0.5) {
      ov = {}; ov[l.t] = kit.alterOf(l.t, d) + 1; chord = rootSym(kit, d);
    }
    if (ov) kit.setOv(ov, [l.r, l.t, l.f, l.t]);
    const fl = { dot: 1.4, six: 0.3, rest: 0.1, merge: 0.5 };
    const LY = comp
      ? [[1.5, 1.5], [1, 0.5, 1.5], [1.5, 1, 0.5], [0.5, 0.5, 0.5, 1.5], [1, 0.5, 1, 0.5]]
      : N === 4 ? [[2, 1, 1], [1.5, 0.5, 1, 1], [1, 1, 2], [1, 0.5, 0.5, 2], [1.5, 0.5, 2], [0.5, 0.5, 1, 2], [2, 1.5, 0.5], [1, 1, 1, 1], [1, 1, 0.5, 0.5, 1], [3, 1]]
      : N === 3 ? [[2, 1], [1, 2], [1.5, 0.5, 1], [1, 0.5, 0.5, 1], [1, 1, 1], [3], [0.5, 0.5, 2]]
      : [[2], [1, 1], [1.5, 0.5], [1, 0.5, 0.5], [0.5, 0.5, 1]];
    const cell = (st.cell && rng() < 0.35) ? st.cell : (rng() < 0.75 ? pick(LY, rng) : genCell(N, comp, fl, rng));
    st.cell = cell;
    // 다섯째 마디마다 ‘한숨’ 같은 반음 접근음 없이 가는 선율, 악구 끝은 길게
    const rh = lineEvents((idx % 4 === 3) ? (comp ? [1.5, 1.5] : N === 4 ? pick([[2, 2], [3, 1], [1, 1, 2]], rng) : N === 3 ? [3] : [2]) : cell, c, ov ? 'tri' : 'sev', 62, 84, ov ? 0.2 : 0.15);
    const r = kit.rootNear(d, 36, 50, st.lhRoot || 43);
    st.lhRoot = r.midi;
    const t = kit.above(kit.tone(l.t, d), r.midi), f = kit.above(kit.tone(l.f, d), t.midi);
    const R = makePitch(kit.tone(l.r, d), r.midi + 12);
    const t2 = kit.above(kit.tone(l.t, d), R.midi);
    const chd = kit.voice([kit.tone(l.t, d), kit.tone(l.f, d), kit.tone(l.r, d)], 55, 48, 66, true);
    const n8 = N * 2, ev8 = (arr) => Array.from({ length: n8 }, (_, i) => evn(i * 0.5, 0.5, [arr[i % arr.length]]));
    const TX = {
      water: () => ev8(comp ? [r, t, f, t2, f, t] : [r, f, t2, f]),           // 흐르는 물: 근음에서 위로 올라갔다 내려오는 파도
      wave: () => ev8(comp ? [r, f, t2, R, t2, f] : [r, t, f, R, f, t, f, t]),  // 넓은 분산화음
      rep: () => [evn(0, 0.5, [r])].concat(Array.from({ length: n8 - 1 }, (_, i) => evn((i + 1) * 0.5, 0.5, chd))), // 반복 화음 + 베이스
      guitar: () => comp ? [evn(0, 0.5, [r]), evn(0.5, 0.5, [t]), evn(1, 0.5, [f]), evn(1.5, 1.5, chd)] : N === 4 ? [evn(0, 1, [r]), evn(1, 1, chd), evn(2, 1, [t]), evn(3, 1, chd)] : N === 3 ? [evn(0, 1, [r]), evn(1, 1, chd), evn(2, 1, chd)] : [evn(0, 1, [r]), evn(1, 1, chd)],
      march: () => N === 4 ? [evn(0, 1, [r]), evn(1, 1, chd), evn(2, 1, [t]), evn(3, 1, chd)] : N === 2 ? [evn(0, 1, [r]), evn(1, 1, chd)] : null,
      pedal: () => [evn(0, 1, [r]), evn(1, N - 1, chd)]
    };
    const W = idx % 4 === 3 ? { guitar: 3, pedal: 2, water: 1 } : { water: 3, wave: 3, rep: 2, guitar: 2, march: N === 3 ? 0 : 1 };
    let tx, tries = 0;
    do { tx = pickWeighted(Object.keys(W).map(x => ({ x, w: W[x] })), rng).x; tries++; } while ((tx === st.tx || !TX[tx]() ) && tries < 8);
    if (!TX[tx]()) tx = 'water';
    st.tx = tx;
    const lh = TX[tx]();
    if (ov) kit.setOv(null, null);
    return chord ? { rh, lh, chord } : { rh, lh };
  }

  // 쇼팽: 녹턴(칸타빌레 + 넓은 아르페지오), 왈츠(저음-화음-화음), 에튀드(16분음표 질주),
  // 전주곡(반복 화음), 마주르카(점음표 리듬)를 마디/악구마다 바꿔 가며 섞는다.
  const CHOPIN_CELLS = {
    cantabile: [[1.5, 0.5, 0.5, 0.25, 0.25], [2, 0.5, 0.5], [1.5, 0.75, 0.25, 0.5], [2, 1], [1.5, 0.25, 0.25, 0.5, 0.5], [1, 2]],
    mazurka: [[0.75, 0.25, 1, 1], [0.75, 0.25, 0.75, 0.25, 1], [1, 0.75, 0.25, 1], [0.75, 0.25, 1, 0.5, 0.5]],
    fiorit: [[1, 0.5, 0.5, 0.25, 0.25, 0.25, 0.25], [1, 1, 0.25, 0.25, 0.25, 0.25], [1, 0.5, 0.25, 0.25, 0.5, 0.5], [0.5, 0.5, 0.5, 0.25, 0.25, 0.5, 0.5]],
    breath: [[-0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [-1, 0.5, 0.5, 1], [-0.5, 0.5, 1, 0.5, 0.5]],
    run: [[0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 1], [1, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25]]
  };

  function barChopin(c) {
    const { d, dn, idx, kit, st, rng } = c;
    const N = c.N;
    const k = idx % 4;
    const l = kit.L(d);
    // ---- 오른손 ----
    const kindW = k === 0 ? { cantabile: 4, mazurka: 2, breath: 2, fiorit: 1 }
      : k === 1 ? { cantabile: 2, mazurka: 2, fiorit: 3, breath: 1, turn: 2 }
      : k === 2 ? { fiorit: 3, run: 3, turn: 2, mazurka: 1, cantabile: 1 }
      : { cantabile: 3, turn: 3, breath: 1, mazurka: 1 };
    let kind, cell, tries = 0;
    do {
      kind = pickWeighted(Object.keys(kindW).map(x => ({ x, w: kindW[x] })), rng).x;
      cell = kind === 'turn' ? 'turn' : pick(CHOPIN_CELLS[kind], rng);
      if (N === 4 && cell !== 'turn') cell = cell.concat(pick(kind === 'run' ? [[1], [0.5, 0.5]] : [[1], [0.5, 0.5], [0.75, 0.25], [0.25, 0.25, 0.25, 0.25]], rng)); // 4/4는 한 박 더
      tries++;
    } while (tries < 6 && JSON.stringify(cell) === JSON.stringify(st.cell));
    st.cell = cell;
    let rh;
    if (cell === 'turn') {
      const lead = lineEvents([1, N - 1], c, 'sev', 62, 86, 0);
      const p = lead[0].notes[0], pos = p.oct * 7 + p.li;
      const u = kit.pit(pos + 1, d), lo = kit.pit(pos - 1, d);
      rh = [evn(0, 0.25, [u]), evn(0.25, 0.25, [p]), evn(0.5, 0.25, [lo]), evn(0.75, 0.25, [p]), lead[1] && { ...lead[1], beat: 1 }];
    } else {
      rh = lineEvents(cell, c, 'sev', 62, 86, kind === 'run' ? 0.5 : 0.3);
    }
    // 겹음: 옥타브 선율(칸타빌레) 또는 3도 병행(질주)
    const dbl = kind === 'cantabile' || kind === 'mazurka' ? (rng() < 0.22 ? 'oct' : null) : kind === 'run' || kind === 'fiorit' ? (rng() < 0.2 ? 'third' : null) : null;
    if (dbl) {
      rh = rh.map(ev => {
        if (ev.rest || ev.notes.length !== 1 || ev.dur < (dbl === 'oct' ? 0.5 : 0.25)) return ev;
        const n = ev.notes[0], pos = n.oct * 7 + n.li;
        const low = dbl === 'oct' ? makePitch({ li: n.li, alter: n.alter }, n.midi - 12) : kit.pit(pos - 2, d);
        if (low.midi < 58) return ev; // 오른손 아랫쪽 한계
        return { ...ev, notes: [low, n] };
      });
    }
    // ---- 왼손: 악구 단위로 반주형을 정하고 가끔 바꾼다 ----
    if (!st.lhTex || (k === 0 && rng() < 0.6) || rng() < 0.2) {
      st.lhTex = pickWeighted([{ x: 'nocturne', w: 3 }, { x: 'waltz', w: 3 }, { x: 'sweep', w: 2 }, { x: 'chords', w: 2 }], rng).x;
    }
    let tex = st.lhTex;
    if (k === 3 && tex === 'sweep') tex = 'chords';
    const sevOn = [4, 1].includes(d);
    const r = kit.rootNear(d, 36, 47, st.lhRoot || 42);
    st.lhRoot = r.midi;
    const f = kit.above(kit.tone(l.f, d), r.midi);
    const R = makePitch(kit.tone(l.r, d), r.midi + 12);
    let lh;
    if (tex === 'nocturne') {
      // 아르페지오 사다리: 화음 구성음을 아래에서 위로 쌓고(전위 가능), 마디마다 다른 윤곽으로 오르내린다
      const cyc = [l.r, l.t, l.f].concat(sevOn && rng() < 0.5 ? [l.s] : []);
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
      lh = pat.map((ix, i) => { const ev0 = evn(b, durs[i], [lad[ix]]); b += durs[i]; return ev0; });
    } else if (tex === 'waltz') {
      const tones = [kit.tone(l.t, d), kit.tone(l.f, d)].concat(sevOn && rng() < 0.5 ? [kit.tone(l.s, d)] : [kit.tone(l.r, d)]);
      const ch = kit.voice(tones, 60, 53, 68);
      const m = rng();
      if (N === 4) { // 4/4: 스트라이드 (저음 - 화음 - 5도 저음 - 화음)
        lh = m < 0.75 ? [evn(0, 1, [r]), evn(1, 1, ch), evn(2, 1, [f]), evn(3, 1, ch)]
          : [evn(0, 1, [r]), evn(1, 1, ch), evn(2, 2, ch)];
      } else lh = m < 0.7 ? [evn(0, 1, [r]), evn(1, 1, ch), evn(2, 1, ch)]
        : m < 0.85 ? [evn(0, 1, [r]), evn(1, 2, ch)]
        : [evn(0, 1, [r]), evn(1, 1, ch), rest(2, 1)];
    } else if (tex === 'sweep') {
      const rootsUp = [r, f, R, kit.above(kit.tone(l.t, d), R.midi)];
      const t2 = kit.above(kit.tone(l.f, d), rootsUp[3].midi);
      const R2 = makePitch(kit.tone(l.r, d), R.midi + 12 + 12 > 69 ? R.midi + 12 : R.midi + 24);
      let up = [r, f, R, rootsUp[3], t2, R2].filter(p => p.midi <= 76);
      while (up.length < 8) up.push(up[up.length - 2]);
      up = up.slice(0, 8);
      if (N === 4) { // 올라갔다 내려오는 16분음표 16개
        const seq = up.concat(up.slice().reverse());
        lh = seq.map((p, i) => evn(i * 0.25, 0.25, [p]));
      } else {
        const seq = idx % 2 ? up.slice().reverse() : up;
        const endP = idx % 2 ? r : up[up.length - 1];
        lh = seq.map((p, i) => evn(i * 0.25, 0.25, [p])).concat([evn(2, 1, [idx % 2 ? seq[seq.length - 1] : endP])]);
      }
    } else { // chords: 점음표 리듬의 반복 화음 + 저음
      const tones = [kit.tone(l.r, d), kit.tone(l.t, d), kit.tone(l.f, d)];
      const ch = kit.voice(tones, 52, 40, 62, true);
      const m = rng();
      lh = m < 0.5 ? [evn(0, 1.5, ch), evn(1.5, 0.5, ch), evn(2, 1, ch)]
        : m < 0.8 ? [evn(0, 1, ch), evn(1, 0.5, ch), evn(1.5, 0.5, ch), evn(2, 1, ch)]
        : [evn(0, 2, ch), evn(2, 0.5, ch), evn(2.5, 0.5, ch)];
      if (N === 4) lh.push(evn(3, 1, ch));
    }
    return { rh: rh.filter(Boolean), lh };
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

  const STYLE_BAR = { bach: barBach, mozart: barMozart, beethoven: barBeethoven, schubert: barSchubert, chopin: barChopin, evans: barEvans };

  function generateStyled(key, rng, styleId) {
    const kit = styleKit(key);
    const prog = makeProgression(key.mode, rng, styleId);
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
      evans: { '4/4': 5, '3/4': 2.5, '6/8': 2.5 }
    }[styleId];
    const mname = pickWeighted(Object.keys(MW).map(x => ({ x, w: MW[x] })), rng).x;
    const mt = METERS[mname];
    const N = mt.N, comp = !!mt.comp;
    const st = { rhPos: 7 * 5 + 4, dir: 1, lhRoot: 46, rngRef: rng, N }; // 처음에는 가운데 도~솔 근처
    const useGeneric = (N === 2 || comp) && styleId === 'chopin';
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
  function generateRaw(key, level, rng, styleId) {
    rng = rng || Math.random;
    key = normalizeKey(key);
    if (level === 7 && STYLE_BAR[styleId]) return generateStyled(key, rng, styleId);
    if (level === 7) level = 6; // 스타일을 고르지 않으면 레벨 6으로
    // 작곡가를 고르면 마에스트로와 같은 코드진행(도수 + 코드 기호)을 그대로 가져온다.
    // 음표는 그 코드의 3화음(단조 차용 등 성질 변화는 반영) 위주로 쉽게 만든다.
    const sty = STYLE_BAR[styleId] ? generateStyled(key, rng, styleId) : null;
    const prog = sty ? sty.bars.map(b => b.deg) : makeProgression(key.mode, rng, styleId);
    const state = { lhChord: null, lhRoot: 48 };
    let prevRh = null;
    const bars = prog.map((deg, bi) => {
      const label = sty ? sty.bars[bi].chord : null;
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
    return { key, level, beats: 3, tsTop: 3, tsBot: 4, clicks: [0, 1, 2], sig: keySignature(key), bars };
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
  function generate(key, level, rng, styleId) {
    const p = generateRaw(key, level, rng, styleId);
    p.bars.forEach(b => {
      b.chord = respellSym(b.chord);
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
