'use strict';

/**
 * stage.js — 펫을 그리고 움직인다.
 *  - 그리기: lib/motions.js 의 자세 값을 그림(characters.js)의 부위마다 적용한다.
 *  - 고르기: 불규칙한 간격으로 동작을 하나씩 고르고, 마우스 반응이 오면 먼저 한다.
 *  - 쉬는 동안에는 초당 몇 번만 그려 컴퓨터를 쓰지 않는다.
 */
(() => {
  const { REST, MOTIONS, sample, mix, ease } = window.PetMotions;
  const CHARACTERS = window.PetCharacters;
  const $ = (id) => document.getElementById(id);
  const SVG = 'http://www.w3.org/2000/svg';

  // ------------------------------------------------------------------ 그리기
  let char = null; // 지금 캐릭터 자료
  let part = {}; // 자주 바꾸는 부위
  const written = new Map();
  const set = (el, name, value) => {
    if (!el) return;
    let old = written.get(el);
    if (!old) written.set(el, (old = {}));
    if (old[name] === value) return;
    old[name] = value;
    el.setAttribute(name, value);
  };
  const n = (v) => Math.round(v * 100) / 100;
  const show = (el, v) => set(el, 'opacity', String(n(Math.min(1, Math.max(0, v)))));
  const place = (el, x, y, s, r = 0) => set(el, 'transform', `translate(${n(x)} ${n(y)}) scale(${n(s)}) rotate(${n(r)})`);
  /** 제자리(cx, cy)를 중심으로 커지고 작아진다 */
  const INK = 13; // 줄의 길이(넉넉히)
  const pop = (el, v, cx, cy, r = 0) => {
    show(el, v * 3);
    const s = Math.max(0.01, v);
    set(el, 'transform', `translate(${n(cx)} ${n(cy)}) rotate(${n(r)}) scale(${n(s)}) translate(${-cx} ${-cy})`);
  };

  function armSvg(side) {
    const a = char.arm;
    const line = char.line;
    return `<g class="arm${side}"><path class="a1" fill="none" stroke="${line}" stroke-width="${a.w + 4.6}" stroke-linecap="round"/><path class="a2" fill="none" stroke="${a.col}" stroke-width="${a.w}" stroke-linecap="round"/>`
      + (a.cuff ? `<g class="cuff"><path d="M-6 0 H6" stroke="${line}" stroke-width="8.6" stroke-linecap="round"/><path d="M-6 0 H6" stroke="${a.cuff}" stroke-width="4.4" stroke-linecap="round"/></g>` : '')
      + `<g class="hand"><path class="f1" d="M0 0 L0 -15" stroke="${line}" stroke-width="9" stroke-linecap="round"/><circle r="${a.hand}" fill="${char.skin}" stroke="${line}" stroke-width="2.4"/><path class="f2" d="M0 0 L0 -15" stroke="${char.skin}" stroke-width="4.8" stroke-linecap="round"/></g></g>`;
  }

  const BOOK = '<g class="book"><path d="M46 103 Q58 99 70 104 Q82 99 94 103 V121 Q82 117 70 122 Q58 117 46 121 Z" fill="#d9776a" stroke="#7a4f46" stroke-width="2.4" stroke-linejoin="round"/><path d="M49.5 101 Q60 97.4 70 102 Q80 97.4 90.5 101 V117 Q80 113.6 70 118 Q60 113.6 49.5 117 Z" fill="#fffaf0" stroke="#7a4f46" stroke-width="1.8"/><path d="M70 102 V118 M54.5 105 q5 -1.6 10 .8 M54.5 110 q5 -1.6 10 .8" fill="none" stroke="#c9b9a6" stroke-width="1.6" stroke-linecap="round"/><g class="ink" fill="none" stroke="#8a7463" stroke-width="1.7" stroke-linecap="round"><path d="M74.5 104.6 q5.5 -2.4 12 -1.2"/><path d="M74.5 109.2 q5.5 -2.4 12 -1.2"/><path d="M74.5 113.8 q5 -2.2 9 -1.4"/></g></g>';
  const WATCH = '<g class="watch"><path d="M0 0 q14 14 24 6" fill="none" stroke="#d9a53a" stroke-width="2" stroke-linecap="round"/><circle cx="-6" cy="-6" r="9.4" fill="#f2c14e" stroke="#6e5446" stroke-width="2.4"/><circle cx="-6" cy="-6" r="6" fill="#fff"/><path d="M-6 -9.6 V-6 L-3.2 -4.4" fill="none" stroke="#6e5446" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></g>';

  const CUP = '<g class="cup"><path d="M-17 -15 q-3 -4 0 -8 M-9 -15 q3 -4 0 -8" fill="none" stroke="#b4c0cc" stroke-width="2.2" stroke-linecap="round"/><path d="M-24 -10 H-3 V1 q0 9 -10.5 9 q-10.5 0 -10.5 -9 Z" fill="#fffdf8" stroke="#6e5446" stroke-width="2.4" stroke-linejoin="round"/><path d="M-23 -4 H-4" stroke="#9fc3b0" stroke-width="2.6"/></g>';
  const PEN = '<g class="pen"><path d="M-6 10 L3 -5" stroke="#6e5446" stroke-width="2.6" stroke-linecap="round"/><path d="M2 -3 Q3 -21 17 -30 Q21 -14 6 -2 Z" fill="#dbe7f6" stroke="#6e5446" stroke-width="2.2" stroke-linejoin="round"/><path d="M4 -5 Q9 -16 14 -23" fill="none" stroke="#9fb6d3" stroke-width="1.6" stroke-linecap="round"/></g>';

  function setCharacter(payload) {
    const isImage = payload && payload.type === 'image';
    char = isImage ? { svg: '', sign: '', arm: null, only: [] } : CHARACTERS[payload && payload.id] || CHARACTERS.socrates;
    const box = $('char');
    box.innerHTML = char.svg + char.sign;
    if (isImage) {
      const img = document.createElementNS(SVG, 'image');
      for (const [k, v] of Object.entries({ x: 8, y: 6, width: 124, height: 124, preserveAspectRatio: 'xMidYMax meet', href: payload.dataUrl })) img.setAttribute(k, v);
      const upper = document.createElementNS(SVG, 'g');
      upper.setAttribute('class', 'upper');
      upper.append(img);
      box.append(upper);
    }
    if (char.arm) box.querySelector('.upper').insertAdjacentHTML('beforeend', BOOK + WATCH + CUP + PEN + armSvg('L') + armSvg('R'));
    written.clear();
    const q = (sel, from = box) => from.querySelector(sel);
    part = {
      upper: q('.upper'), head: q('.head'), footL: q('.footL'), footR: q('.footR'), tail: q('.tail'), look: q('.look'), brow: q('.brow'), sign: q('.sign'), book: q('.book'), ink: [...box.querySelectorAll('.ink path')], watch: q('.watch'), cup: q('.cup'), pen: q('.pen'),
      open: q('.eyes-open'), eyes: [...box.querySelectorAll('.eye')], joy: q('.eyes-joy'), shut: q('.eyes-shut'), mouth: q('.mouth-open'), smile: q('.mouth-line'), mouthS: q('.mouth-s'),
      arm: char.arm ? Object.fromEntries(['L', 'R'].map((s) => { const g = q('.arm' + s); return [s, { a1: q('.a1', g), a2: q('.a2', g), cuff: q('.cuff', g), hand: q('.hand', g), f1: q('.f1', g), f2: q('.f2', g) }]; })) : null,
    };
    current = { ...REST };
    draw(current, 0);
  }

  function drawArm(side, p) {
    const g = part.arm[side];
    const [sx, sy] = char[side];
    const hx = p[side + 'x'], hy = p[side + 'y'], ex = p[side + 'ex'], ey = p[side + 'ey'];
    const d = `M${sx} ${sy} Q${n(ex)} ${n(ey)} ${n(hx)} ${n(hy)}`;
    set(g.a1, 'd', d);
    set(g.a2, 'd', d);
    const angle = (Math.atan2(hy - ey, hx - ex) * 180) / Math.PI;
    if (g.cuff) {
      const len = Math.hypot(hx - ex, hy - ey) || 1;
      place(g.cuff, hx - ((hx - ex) / len) * 6.4, hy - ((hy - ey) / len) * 6.4, 1, angle + 90);
    }
    set(g.hand, 'transform', `translate(${n(hx)} ${n(hy)}) rotate(${n(p[side + 'a'])})`);
    const f = Math.max(0.01, p[side + 'f']);
    set(g.f1, 'transform', `scale(${f > 0.3 ? 1 : n(f / 0.3)} ${n(f)})`);
    set(g.f2, 'transform', `scale(${f > 0.3 ? 1 : n(f / 0.3)} ${n(f)})`);
  }

  /** p: 자세, T: 흐른 시간(ms). 같은 값이면 언제나 같은 그림이 나온다. */
  function draw(p, T) {
    if (p.wk > 0.01) {
      // 걷기: 발을 번갈아 들고 몸을 흔든다
      const s = Math.sin((T / 260) * Math.PI);
      p = { ...p, fl: p.fl + p.wk * 7 * Math.max(0, s), fr: p.fr + p.wk * 7 * Math.max(0, -s), tr: p.tr + p.wk * 4 * s, hr: p.hr - p.wk * 2 * s, y: p.y - p.wk * 2.4 * Math.abs(s), Lx: p.Lx - p.wk * 6 * Math.max(0, -s), Ly: p.Ly - p.wk * 6 * Math.max(0, -s), Rx: p.Rx + p.wk * 6 * Math.max(0, s), Ry: p.Ry - p.wk * 6 * Math.max(0, s) };
    }
    const lying = Math.min(1, Math.abs(p.r % 360) / 80) * p.pillow;
    const high = Math.min(1, Math.max(0, -p.y) / 80);
    const gs = (1 - 0.45 * high) * (1 + 0.65 * lying);
    set($('ground'), 'transform', `translate(${n(p.x + 70 - 4 * lying)} 131) scale(${n(gs)} ${n(1 - 0.3 * high)}) translate(-70 -131)`);
    show($('ground'), 1 - 0.5 * high);
    set($('all'), 'transform', `translate(${n(p.x)} ${n(p.y)}) rotate(${n(p.r)} 70 74)`);
    set($('squash'), 'transform', `translate(70 130) scale(${n(p.sx * 1000) / 1000} ${n(p.sy * 1000) / 1000}) translate(-70 -130)`);
    set(part.upper, 'transform', `rotate(${n(p.tr)} 70 124)`);
    set(part.head, 'transform', `translate(${n(p.hx)} ${n(p.hy)}) rotate(${n(p.hr)} 70 88)`);
    set(part.tail, 'transform', `rotate(${n(p.tr + p.hr * 0.6)} 52 86)`);
    set(part.footL, 'transform', `translate(0 ${n(-p.fl)})`);
    set(part.footR, 'transform', `translate(0 ${n(-p.fr)})`);

    const lid = Math.max(0, p.lid);
    const joy = p.joy > 0.5;
    const shut = !joy && lid < 0.14;
    set(part.look, 'transform', `translate(${n(p.lx)} ${n(p.ly)})`);
    show(part.joy, joy ? 1 : 0);
    show(part.shut, shut ? 1 : 0);
    show(part.open, joy || shut ? 0 : 1);
    for (const eye of part.eyes) {
      const x = eye.dataset.x, y = eye.dataset.y;
      const w = 1 + 0.16 * p.wide;
      set(eye, 'transform', `translate(${x} ${y}) scale(${n(w)} ${n(w * lid)}) translate(${-x} ${-y})`);
    }
    set(part.brow, 'transform', `translate(0 ${n(p.by)})`);
    if (part.mouth) {
      const cy = part.mouth.getAttribute('cy');
      show(part.mouth, p.mo > 0.12 ? 1 : 0);
      set(part.mouth, 'transform', `translate(70 ${cy}) scale(${n(0.6 + 0.5 * p.mo)} ${n(0.25 + 0.85 * p.mo)}) translate(-70 ${-cy})`);
      show(part.smile, p.mo > 0.12 ? 0 : 1);
      show(part.mouthS, p.mo > 0.12 ? 0 : 1);
    }
    if (part.arm) {
      drawArm('L', p);
      drawArm('R', p);
      pop(part.book, p.book, 70, 112);
      part.ink.forEach((line, i) => {
        const v = Math.min(1, Math.max(0, p.ink * 3 - i));
        show(line, v > 0.02 ? 1 : 0);
        set(line, 'stroke-dasharray', `${n(INK * v)} ${INK * 2}`);
      });
      show(part.watch, p.watch * 3);
      place(part.watch, p.Lx, p.Ly, Math.max(0.01, p.watch));
      show(part.cup, p.cup * 3);
      place(part.cup, p.Rx, p.Ry, Math.max(0.01, p.cup));
      show(part.pen, p.pen * 3);
      place(part.pen, p.Rx, p.Ry, Math.max(0.01, p.pen));
    }

    // 곁들이는 그림
    pop(part.sign, p.sign, 115, 52, 5 * Math.sin(T / 260));
    pop($('think'), p.th, 108, 24);
    const dots = $('dots').children;
    for (let i = 0; i < 3; i++) show(dots[i], p.bulb > 0.4 ? 0 : 0.35 + 0.65 * Math.max(0, Math.sin(T / 260 - i * 0.9)));
    pop($('bulb'), p.bulb, 131, -12);
    pop($('bang'), p.bang, 113, 20, 4 * Math.sin(T / 60));
    show($('sweat'), p.sweat);
    set($('sweat'), 'transform', `translate(0 ${n(p.sweat * 5)})`);
    pop($('pillow'), p.pillow, 26, 130);
    show($('zz'), p.zz > 0 ? 1 : 0);
    if (p.zz > 0) [...$('zz').children].forEach((z, i) => {
      const u = (T / 3600 + i / 3) % 1;
      place(z, 2 + 26 * u + 5 * Math.sin(u * 7), 22 - 62 * u, 0.7 + 1.0 * u, -8);
      show(z, p.zz * Math.min(1, u * 6) * Math.min(1, (1 - u) * 3));
      set(z, 'stroke', '#6f8fbf');
      set(z, 'stroke-width', '2.6');
    });
    show($('dust'), p.dust > 0 && p.dust < 1 ? 1 - p.dust : 0);
    [...$('dust').children].forEach((c, i) => place(c, p.x + 70 + [-30, -38, 30, 38][i] * (0.75 + 0.55 * p.dust), 126 - [2, 9, 2, 9][i] * p.dust * 1.4, 0.5 + p.dust));
    show($('heart'), p.heart > 0 ? 1 : 0);
    if (p.heart > 0) [...$('heart').children].forEach((c, i) => {
      const u = (T / 1300 + i / 3) % 1;
      place(c, [24, 118, 104][i] + 6 * Math.sin(u * 6 + i), 24 - 44 * u, 0.6 + 0.5 * u, [-12, 10, 0][i]);
      show(c, p.heart * Math.min(1, u * 5) * Math.min(1, (1 - u) * 3));
    });
    show($('note'), p.note > 0 ? 1 : 0);
    if (p.note > 0) [...$('note').children].forEach((c, i) => {
      const u = (T / 1500 + i / 2) % 1;
      place(c, (i ? 118 : 8) + 8 * Math.sin(u * 6), 26 - 40 * u, 0.9, i ? 10 : -10);
      show(c, p.note * Math.min(1, u * 5) * Math.min(1, (1 - u) * 3));
    });
  }

  // ------------------------------------------------------------------ 동작 고르기
  const LEVELS = { lively: [5000, 14000], normal: [16000, 42000], calm: [50000, 120000] };
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let level = 'normal';
  let chatOpen = false; // 대화창이 열려 있으면 얌전히
  let away = false; // 자리를 비움
  let busy = false; // 사용자가 한참 일하는 중이면 함께 읽고 적는다
  let waiting = false; // 클로드가 답하는 중
  let guess = false; // 물은 것 같은데 답하는 중이라는 소식이 없다
  let after = ''; // 지금 동작을 마치면 이어서 할 것
  let turn = 0; // 기다리는 모습의 차례
  const gaze = { x: 0, y: 0, tx: 0, ty: 0, until: 0 }; // 쉬는 동안 눈이 마우스를 따라간다
  let headroom = 999; // 펫 위로 남은 화면 높이

  let current = { ...REST };
  let motion = null; // { m, start, mirrored, from, sleepUntil }
  let nextAt = 0;
  let blinkAt = 0;
  let recent = [];
  let timer = 0;
  let lastTouch = performance.now();
  let swing = 0, swingV = 0, pull = 0; // 끌려갈 때 흔들림

  const rand = (a, b) => a + Math.random() * (b - a);
  const schedule = (now, quick) => { const [a, b] = LEVELS[level]; nextAt = now + (quick ? rand(a, b) * 0.4 : rand(a, b)); };

  function canPlay(id) {
    const m = MOTIONS[id];
    if (!m || !m.label) return false;
    if ((id === 'ask' || id === 'beard' || id === 'star' || id === 'walk') && !char.only.includes(id)) return false;
    if (!char.arm && (m.hands || id === 'wave')) return false;
    return true;
  }

  function choose(now) {
    const quietOnly = level === 'calm' || chatOpen;
    const idle = now - lastTouch;
    const pool = Object.keys(MOTIONS).filter((id) => canPlay(id) && !recent.includes(id) && (!quietOnly || MOTIONS[id].quiet) && !(MOTIONS[id].high && headroom < 60) && !(chatOpen && id === 'nap'));
    const weight = (id) => (id === 'nap' ? (idle > 600000 ? 6 : idle > 90000 ? 1 : 0) : id === 'backflip' ? 1.4 : busy && (id === 'write' || id === 'read') ? 4 : id === 'write' ? 0.5 : char.only.includes(id) ? 2 : id === 'wave' ? 0.6 : 1);
    let at = Math.random() * pool.reduce((s, id) => s + weight(id), 0);
    for (const id of pool) { at -= weight(id); if (at <= 0) return id; }
    return pool[0];
  }

  function play(id, now = performance.now()) {
    const m = MOTIONS[id];
    if (!m) return;
    const from = { ...current, r: ((current.r + 540) % 360) - 180 };
    motion = { m, start: now, mirrored: !!m.mirror && Math.random() < 0.5, from, stretch: 0 };
    if (m.sleep) motion.stretch = away ? Infinity : rand(20000, 70000);
    if (m.label) { recent.push(id); recent = recent.slice(-3); }
    run();
  }

  /** 답을 기다리는 모습의 차례. 손이 없는 그림은 고개만 갸웃거린다 */
  function think(now) {
    const own = char.only.includes('beard') ? ['muse'] : char.only.includes('walk') ? ['stroll'] : [];
    const turns = char.arm ? ['jot', 'wait', ...own, 'jot', 'puzzle', 'wait', ...own] : ['wait'];
    play(turns[turn++ % turns.length], now);
  }
  const THINKING = ['wait', 'muse', 'stroll', 'puzzle'];
  const WAIT_MS = 5200;

  const asleep = () => !!motion && motion.m.id === 'nap';

  /** 지금 시각의 자세. 다 끝나면 다음 동작 시각을 정한다. */
  function step(now) {
    let pose = REST;
    if (motion) {
      const { m, start, mirrored, from, stretch } = motion;
      let t = now - start;
      if (m.sleep) { // 자는 동안은 가운데를 늘린다
        const [a, b] = m.sleep;
        t = t < a + 1500 ? t : t < a + 1500 + stretch ? a + 1500 : Math.max(b - 400, 0) + (t - a - 1500 - stretch);
      }
      if (t >= m.d || (m.id === 'wait' && char.arm && t >= WAIT_MS)) {
        motion = null;
        schedule(now);
        const next = after || (!waiting && guess ? 'ponder' : '');
        after = '';
        guess = false;
        if (next) play(next, now);
        else if (waiting) think(now); // 답이 올 때까지 이어서 기다린다
      } else {
        pose = sample(m.id, t, mirrored);
        const into = (now - start) / 170;
        if (into < 1) pose = mix(from, pose, ease.io(into));
      }
    }
    pose = { ...pose };

    if (motion && motion.m.id === 'held') { // 매달려 흔들리기
      swingV += (-0.02 * swing - 0.12 * swingV + 0.5 * pull);
      pull *= 0.6;
      swing = Math.max(-32, Math.min(32, swing + swingV));
      pose.r += swing;
      pose.x += -Math.sin((swing * Math.PI) / 180) * -50 * 0.6;
      pose.fl += 3 + 3 * Math.sin(now / 110);
      pose.fr += 3 - 3 * Math.sin(now / 110);
    }
    if (motion && motion.m.id === 'wait') { // 생각하며 고개를 갸웃갸웃
      const s = Math.sin((now - motion.start) / 900) * Math.min(1, (now - motion.start) / 900);
      pose.hr -= 6 * s;
      pose.lx *= 1 - 0.9 * Math.abs(s);
    }
    gaze.x += (gaze.tx - gaze.x) * 0.35;
    gaze.y += (gaze.ty - gaze.y) * 0.35;
    if (!motion) {
      pose.lx += gaze.x;
      pose.ly += gaze.y;
      pose.hr += gaze.x * 0.8;
    }
    if (!still.matches) { // 숨쉬기
      const slow = asleep() ? 2100 : 1500;
      const b = Math.sin((now / slow) * Math.PI);
      pose.sy *= 1 + (asleep() ? 0.018 : 0.011) * b;
      pose.hy += -0.5 * b;
    }
    if (now >= blinkAt) {
      const t = now - blinkAt;
      if (t < 150) pose.lid *= Math.abs(t - 75) / 75;
      else blinkAt = now + rand(2200, 6500);
    }
    return pose;
  }

  /** 얼마나 자주 그릴지. 움직일 때만 촘촘히 그린다. */
  function interval(now) {
    if (motion) {
      if (asleep()) {
        const t = now - motion.start;
        const [a] = motion.m.sleep;
        if (t > a + 1500 && t < a + 1300 + motion.stretch) return away ? 500 : 160;
      }
      return motion.m.fps === 60 || now - motion.start < 200 ? 16 : 33;
    }
    if (now < gaze.until) return 33;
    if (still.matches) return Math.max(40, Math.min(blinkAt - now, nextAt - now, 1000));
    if (now >= blinkAt - 5 && now < blinkAt + 160) return 33;
    return Math.max(16, Math.min(level === 'calm' ? 200 : 125, blinkAt - now));
  }

  function run() {
    clearTimeout(timer);
    const now = performance.now();
    if (!motion && now >= nextAt && nextAt) {
      if (still.matches || !level) schedule(now);
      else return play(away ? 'nap' : choose(now), now);
    }
    current = step(now);
    draw(current, now);
    timer = setTimeout(run, interval(now));
  }

  // ------------------------------------------------------------------ 마우스·대화창 소식
  // 윈도우의 애니메이션 효과를 꺼 두면 스스로 움직이지 않는다. 메뉴로 재운 낮잠에서는 깨어난다.
  const react = (id) => { if (!still.matches || id === 'wake') play(id); };
  const on = {
    hover: () => {
      lastTouch = performance.now();
      if (asleep()) react('wake');
      else if (!motion) react('hi');
    },
    stroke: () => { lastTouch = performance.now(); if (!motion || motion.m.id !== 'stroke' || performance.now() - motion.start > 1300) react('stroke'); },
    look: ({ x, y }) => {
      if (still.matches) return;
      gaze.tx = x * 3;
      gaze.ty = y * 2.4;
      gaze.until = performance.now() + 450;
      if (!motion) run();
    },
    // 물으면 받아 적고, 클로드가 답하는 동안 고민하고, 다 되면 알려 준다
    claude: ({ state }) => {
      const jotting = !!motion && motion.m.id === 'jot';
      if (state !== 'asked') waiting = state === 'busy';
      guess = state === 'asked' && !waiting;
      if (still.matches || (motion && motion.m.id === 'held')) return;
      if (state === 'asked' || waiting) { // 물음을 보낸 때와 답이 시작된 때에 모두 온다. 적던 것은 마저 적는다
        after = '';
        if (!jotting) { turn = 0; think(); }
      } else if (state === 'done') {
        if (jotting && performance.now() - motion.start < 3200) after = 'idea'; // 금세 답해도 적는 모습은 보인다
        else play('idea');
      } else if (motion && THINKING.includes(motion.m.id)) play('hi');
    },
    react: ({ id }) => { if ((char.arm || !MOTIONS[id].hands) && !asleep()) react(id); },
    click: () => { lastTouch = performance.now(); react(asleep() ? 'wake' : 'press'); },
    drag: ({ dx }) => {
      lastTouch = performance.now();
      if (still.matches) return;
      if (!motion || motion.m.id !== 'held') { swing = swingV = 0; play('held'); }
      pull = Math.max(-14, Math.min(14, pull + dx));
    },
    drop: () => { if (motion && motion.m.id === 'held') react('land'); },
    play: ({ id }) => { if (canPlay(id)) play(id); },
    settings: (s) => {
      if (LEVELS[s.level] && s.level !== level) { level = s.level; schedule(performance.now(), true); }
      if (typeof s.chatOpen === 'boolean') chatOpen = s.chatOpen;
      if (typeof s.busy === 'boolean') busy = s.busy;
      if (Number.isFinite(s.headroom)) headroom = s.headroom;
      if (typeof s.away === 'boolean' && s.away !== away) {
        away = s.away;
        if (still.matches) return;
        if (away) { if (!asleep()) play('nap'); else motion.stretch = Infinity; } else play(char.arm && !asleep() ? 'wave' : 'wake');
      }
    },
  };
  const api = window.claudePet;
  if (api) {
    api.onPetEvent((e) => { if (on[e && e.type]) on[e.type](e); });
    api.getCharacter().catch(() => ({ type: 'builtin', id: 'socrates' })).then((c) => {
      setCharacter(c);
      const now = performance.now();
      blinkAt = now + 1500;
      schedule(now, true);
      react(char.arm ? 'wave' : 'hi');
      run();
    });
    api.onCharacterChanged((c) => { setCharacter(c); react(char.arm ? 'wave' : 'hi'); });
  }
  // 시험과 미리보기 그림용: 원하는 순간의 그림을 그대로 그린다
  window.petStage = { setCharacter, draw, sample, mix, canPlay, MOTIONS, REST, stop: () => { clearTimeout(timer); motion = null; }, state: () => ({ motion: motion && motion.m.id, level, chatOpen, away, busy, waiting, gaze, headroom, current }), play };
})();
