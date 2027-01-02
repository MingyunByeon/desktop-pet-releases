'use strict';

/**
 * 펫의 동작 모음. 그림과 무관한 숫자뿐이라 캐릭터를 바꿔도 그대로 쓴다.
 *
 * 자세(pose) 값
 *  x y r      : 온몸 옮기기·돌리기          sx sy : 찌그러짐 (발바닥 기준)
 *  tr         : 윗몸 기울기                 hx hy hr : 머리 옮기기·기울기
 *  lx ly      : 눈동자 방향                 lid 눈 뜬 정도, joy 눈웃음, wide 놀란 눈, by 눈썹, mo 입
 *  Lx Ly Lex Ley Lf La / Rx … : 왼손·오른손의 손, 팔꿈치, 편 손가락(0~1)과 방향
 *  fl fr      : 발 들기                     wk : 걷기 세기
 *  sign th bulb bang zz sweat dust note book watch pillow heart cup pen : 곁들이는 그림 (0~1)
 *  ink        : 책 오른쪽에 글이 적힌 만큼 (0~1)
 */
(function (root) {
  const REST = {
    x: 0, y: 0, r: 0, sx: 1, sy: 1, tr: 0, hx: 0, hy: 0, hr: 0, lx: 0, ly: 0, lid: 1, joy: 0, wide: 0, by: 0, mo: 0,
    Lx: 41, Ly: 113, Lex: 39, Ley: 103, Lf: 0, La: 0, Rx: 99, Ry: 113, Rex: 101, Rey: 103, Rf: 0, Ra: 0,
    fl: 0, fr: 0, wk: 0, sign: 0, th: 0, bulb: 0, bang: 0, zz: 0, sweat: 0, dust: 0, note: 0, book: 0, watch: 0, pillow: 0, heart: 0, cup: 0, pen: 0, ink: 1,
  };

  // 자주 쓰는 손 자세
  const UP = { Lx: 21, Ly: 40, Lex: 24, Ley: 84, Rx: 119, Ry: 40, Rex: 116, Rey: 84 };
  const TADA = { Lx: 20, Ly: 70, Lex: 32, Ley: 98, Rx: 120, Ry: 70, Rex: 108, Rey: 98 };
  const TUCK = { Lx: 57, Ly: 113, Lex: 40, Ley: 110, Rx: 83, Ry: 113, Rex: 100, Rey: 110 };
  const DOWN = { Lx: 41, Ly: 113, Lex: 39, Ley: 103, Rx: 99, Ry: 113, Rex: 101, Rey: 103 };
  const CHIN = { Rx: 83, Ry: 90, Rex: 106, Rey: 114 };
  const POINT = { Rx: 113, Ry: 80, Rex: 113, Rey: 102, Rf: 1, Ra: 5 };
  const HOLD = { Lx: 53, Ly: 110, Lex: 38, Ley: 114, Rx: 87, Ry: 110, Rex: 102, Rey: 114 };
  const CHEST = { Lx: 62, Ly: 104, Lex: 34, Ley: 112 };
  const CUP = { Rx: 90, Ry: 104, Rex: 104, Rey: 114 };
  const SIP = { Rx: 87, Ry: 84, Rex: 108, Rey: 108 };
  const LIE = { x: 2, y: 8, r: -75 };
  const HEAD = { Rx: 103, Ry: 42, Rex: 121, Rey: 82 };
  /** 오른쪽 면에 세 줄을 적는다. 펜 끝이 줄을 따라가고, 그만큼 글이 나타난다 */
  const LINES = [0, 1, 2].flatMap((row) => Array.from({ length: 7 }, (_, i) => [650 + row * 800 + i * 95, { Rx: 80 + i * 2, Ry: 94 + row * 5 + (i % 2 ? -1.6 : 1.2), hr: 6 + (i % 2), lx: 0.4 + i * 0.25, ink: (row + i / 6) / 3 }, 'lin']));

  /** d: 길이(ms), fps, k: [시각, 자세, 움직임 느낌] 목록. 적지 않은 값은 기본 자세로 돌아온다. */
  const MOTIONS = {
    look: { label: '두리번거리기', d: 3000, quiet: true, mirror: true, k: [
      [350, { lx: -3, hr: -5, hx: -2.5 }], [1150, { lx: -3, hr: -5, hx: -2.5 }], [1350, { lid: 0.1 }], [1500, { lid: 1 }],
      [1600, { lx: 3, hr: 5, hx: 2.5 }], [2500, { lx: 3, hr: 5, hx: 2.5 }], [3000, {}]] },

    stretch: { label: '기지개 켜기', d: 3000, quiet: true, k: [
      [350, { sy: 0.93, sx: 1.04, hr: 3 }], [950, { ...UP, sy: 1.07, sx: 0.96, lid: 0, mo: 1, by: -2.5, hr: -5 }],
      [1900, { ...UP, sy: 1.08, sx: 0.95, lid: 0, mo: 1, by: -2.5, hr: 5 }], [2250, { sy: 0.96, sx: 1.03, lid: 0, mo: 0 }], [2600, { lid: 1 }], [3000, {}]] },

    ponder: { label: '고민하기', d: 6200, quiet: true, k: [
      [450, { ...CHIN, hr: 7, lx: 2.4, ly: -2.6, by: -1 }], [800, { th: 1 }, 'back'], [2100, { hr: 7 }], [2700, { hr: -5, lx: -2.4 }], [3900, { hr: -5, lx: -2.4, ...CHIN, by: -1, ly: -2.6, bulb: 0 }],
      [4150, { bulb: 1, wide: 1, by: -4, y: -9, hr: 0, lx: 0, ly: 0, mo: 0.8 }, 'out'], [4400, { y: 0 }, 'in'], [4500, { sy: 0.94, sx: 1.04 }], [4700, { sy: 1, ...POINT, wide: 0, joy: 0 }],
      [5400, { th: 1, bulb: 1, joy: 1, ...POINT }], [5750, { th: 0 }], [6200, {}]] },

    backflip: { label: '백덤블링', d: 2700, fps: 60, high: true, k: [
      [300, { sy: 0.82, sx: 1.1, Lx: 30, Ly: 116, Rx: 110, Ry: 116, by: 1.5, y: 0, r: 0 }, 'out'],
      [420, { sy: 1.1, sx: 0.94, ...UP, y: -14, r: 0 }, 'in'], [560, { ...TUCK, sy: 0.95, sx: 1, y: -40, r: -58 }, 'lin'], [740, { y: -60, r: -180, lid: 0 }, 'lin'],
      [920, { ...TUCK, y: -40, r: -302, lid: 0 }, 'lin'], [1070, { ...TADA, y: 0, r: -360, sy: 1.06, sx: 0.97, lid: 1, dust: 0 }, 'in'],
      [1170, { sy: 0.8, sx: 1.14, y: 0, dust: 0.35 }, 'out'], [1380, { sy: 1.05, sx: 0.98 }], [1520, { sy: 1, sx: 1, ...UP, joy: 1, mo: 0.7, dust: 1 }], [2300, { ...UP, joy: 1, mo: 0.7, r: -360 }], [2700, { r: -360, joy: 0 }]] },

    hop: { label: '폴짝폴짝 뛰기', d: 1900, fps: 60, k: [
      [160, { sy: 0.86, sx: 1.08 }, 'out'], [400, { y: -24, sy: 1.05, sx: 0.97, ...TADA, joy: 1 }, 'out'], [640, { y: 0, sy: 1.02 }, 'in'], [740, { sy: 0.84, sx: 1.1, ...DOWN }, 'out'],
      [980, { y: -30, sy: 1.06, sx: 0.96, ...TADA, tr: 5 }, 'out'], [1240, { y: 0, sy: 1.02, tr: 0, dust: 0 }, 'in'], [1350, { sy: 0.84, sx: 1.1, dust: 0.4 }, 'out'], [1560, { sy: 1.03, sx: 0.99, joy: 1, dust: 1 }], [1900, {}]] },

    wave: { label: '손 흔들기', d: 2300, quiet: true, k: [
      [320, { Rx: 116, Ry: 70, Rex: 112, Rey: 100, joy: 1, mo: 0.6, hr: -6 }], [520, { Rx: 107, Ry: 68 }], [720, { Rx: 121, Ry: 73 }], [920, { Rx: 107, Ry: 68 }], [1120, { Rx: 121, Ry: 73 }],
      [1320, { Rx: 107, Ry: 68 }], [1520, { Rx: 121, Ry: 73, Rex: 112, Rey: 100, joy: 1, mo: 0.6, hr: -6 }], [1800, { joy: 1, mo: 0 }], [2300, {}]] },

    dance: { label: '춤추기', d: 4400, k: [
      [200, { note: 1, joy: 1 }],
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const s = i % 2 ? 1 : -1; return [450 + i * 440, {
        tr: 8 * s, hx: 3 * s, hr: 5 * s, x: 5 * s, y: -5, sy: 1.03, fl: s > 0 ? 6 : 0, fr: s > 0 ? 0 : 6,
        Lx: s > 0 ? 22 : 34, Ly: s > 0 ? 66 : 112, Lex: s > 0 ? 32 : 28, Ley: s > 0 ? 98 : 108, Rx: s > 0 ? 106 : 118, Ry: s > 0 ? 112 : 66, Rex: s > 0 ? 112 : 108, Rey: s > 0 ? 108 : 98 }]; }),
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => [670 + i * 440, { y: 0, sy: 0.96 }]),
      [3800, { note: 1, joy: 1 }], [4100, { note: 0 }], [4400, {}]].sort((a, b) => a[0] - b[0]) },

    read: { label: '책 읽기', d: 8600, quiet: true, hands: true, k: [
      [500, { ...HOLD, book: 1, hr: 4, hy: 1, ly: 3, lx: -2.6 }], [1700, { lx: 2.6 }], [1900, { lx: -2.6 }], [3100, { lx: 2.6 }], [3300, { lx: -2.6 }],
      [3500, { Rx: 87, Ry: 110 }], [3700, { Rx: 78, Ry: 100 }], [3950, { Rx: 64, Ry: 106 }], [4250, { Rx: 87, Ry: 110 }], [4500, { lx: 2.6 }], [4700, { lx: -2.6 }], [5900, { lx: 2.6 }], [6100, { lx: 0, hr: 4, hy: 1, ly: 3, joy: 0 }],
      [6400, { hr: -4, hy: 0, joy: 1, ly: 0 }], [6600, { hy: 2 }], [6800, { hy: 0 }], [7000, { hy: 2 }], [7200, { hy: 0 }], [7900, { ...HOLD, book: 1, joy: 1, hr: -4 }], [8250, { book: 0 }], [8600, {}]] },

    sneeze: { label: '재채기', d: 2700, k: [
      [450, { hr: -5, lid: 0.5, mo: 0.4, by: -2 }], [750, { hr: -3, lid: 0.8 }], [1150, { hr: -11, hy: -3, lid: 0, mo: 1, by: -4, sy: 1.04 }, 'in'],
      [1240, { hr: 14, hy: 4, lid: 0, mo: 0.2, sy: 0.88, sx: 1.07, y: 0, dust: 0 }, 'in'], [1360, { y: -7, dust: 0.4, by: 0 }, 'out'], [1500, { y: 0, sy: 0.96, hr: 6 }, 'in'], [1700, { wide: 1, lid: 1, sweat: 1, sy: 1, hr: 0, dust: 1, mo: 0 }],
      [2300, { wide: 1, sweat: 1 }], [2700, {}]] },

    nap: { label: '낮잠 자기', d: 26000, quiet: true, sleep: [2700, 25000], k: [
      [500, { lid: 0.45, hr: 5 }], [1000, { hr: 13, hy: 3, lid: 0 }], [1250, { hr: 2, hy: 0, lid: 0.6, by: -2 }], [1500, { lid: 0.4 }], [1900, { hr: 12, hy: 3, lid: 0, by: 0, r: 0, x: 0, y: 0, pillow: 0 }],
      [2400, { ...LIE, hr: 6, hy: 0, pillow: 1 }, 'in'], [2520, { sy: 0.97, y: 9.5 }], [2700, { sy: 1, ...LIE, zz: 0 }], [3200, { zz: 1 }],
      [24600, { zz: 1 }], [25000, { ...LIE, zz: 0, lid: 0, hr: 6, pillow: 1 }], [25250, { bang: 0 }], [25500, { x: 0, y: -10, r: 0, hr: 0, pillow: 0 }, 'out'], [25700, { y: 0, sy: 1.03 }, 'in'], [25800, { sy: 0.9 }], [26000, {}]] },

    // ---- 철학자마다 다른 동작 ----
    ask: { label: '질문하기', d: 4800, hands: true, k: [
      [380, { ...POINT, hr: -5, by: -3 }], [560, { sign: 1 }, 'back'], [700, { mo: 0.9 }], [850, { mo: 0.1 }], [1000, { mo: 0.9 }], [1150, { mo: 0.1 }], [1300, { mo: 0.8 }], [1450, { mo: 0 }],
      [1700, { hr: -5 }], [2000, { hr: 5, Ra: -8 }], [2600, { hr: 5, Ra: 10 }], [3300, { hr: 5, Ra: 5, by: -3 }], [3500, { joy: 1, sign: 1, by: 0 }], [4200, { ...POINT, joy: 1, sign: 1, hr: 0 }], [4450, { sign: 0 }], [4800, {}]] },

    beard: { label: '수염 쓰다듬기', d: 4800, quiet: true, hands: true, k: [
      [450, { Rx: 84, Ry: 82, Rex: 108, Rey: 110, hr: 5, lid: 0, by: -1 }], [950, { Rx: 73, Ry: 99 }], [1150, { Rx: 86, Ry: 84 }], [1750, { Rx: 72, Ry: 100 }], [1950, { Rx: 86, Ry: 84 }], [2550, { Rx: 72, Ry: 100 }],
      [2800, { lid: 0 }], [3000, { lid: 1, lx: 2.5, ly: -2.5, Rx: 80, Ry: 96 }], [4200, { lid: 1, lx: 2.5, ly: -2.5, Rx: 80, Ry: 96, Rex: 108, Rey: 110, hr: 5, by: -1 }], [4800, {}]] },

    star: { label: '별 가리키기', d: 5200, hands: true, k: [
      [420, { ...POINT, hr: 4, lx: 2.5, ly: -3, by: -2 }], [650, { sign: 1, wide: 0.6 }, 'back'], [1500, { sign: 1, Lx: 41, Ly: 113, Lex: 39, Ley: 103 }], [2000, { ...CHEST }], [2400, { lid: 1, joy: 0, wide: 0.6, lx: 2.5, ly: -3 }],
      [2700, { joy: 1, wide: 0, lx: 0, ly: 0, hr: -4 }], [4400, { ...POINT, ...CHEST, joy: 1, sign: 1, hr: -4, by: -2 }], [4800, { sign: 0 }], [5200, {}]] },

    walk: { label: '시간 맞춰 산책하기', d: 9400, hands: true, k: [
      [350, { Lx: 34, Ly: 96, Lex: 34, Ley: 110, watch: 1, lx: -3, ly: 2.6, hr: -5 }], [1300, { Lx: 34, Ly: 96, Lex: 34, Ley: 110, watch: 1, lx: -3, ly: 2.6, hr: -5, by: 0, wk: 0 }], [1500, { by: -3 }], [1650, { watch: 0, by: 0, ...DOWN, lx: 0, ly: 0, hr: 0 }],
      [1800, { wk: 1, x: 0 }], [3100, { x: -24, lx: -2.5 }, 'lin'], [3300, { lx: 2.5 }], [5800, { x: 24, lx: 2.5 }, 'lin'], [6000, { lx: -2.5 }], [7300, { x: 0, lx: -2.5, wk: 1, ...DOWN }, 'lin'], [7450, { wk: 0, lx: 0, watch: 0 }],
      [7800, { Lx: 34, Ly: 96, Lex: 34, Ley: 110, watch: 1, lx: -3, ly: 2.6, hr: -5 }], [8300, { joy: 0 }], [8500, { joy: 1 }], [9000, { Lx: 34, Ly: 96, Lex: 34, Ley: 110, watch: 1, joy: 1, hr: -5 }], [9400, {}]] },

    tea: { label: '차 마시기', d: 7600, quiet: true, hands: true, k: [
      [450, { ...CUP, cup: 1, ly: 2 }], [1300, { ...CUP, ly: 2 }], [1800, { ...SIP, lid: 0, ly: 0 }], [2900, { ...SIP, lid: 0, hr: -5 }], [3400, { ...CUP, lid: 1, joy: 1, hr: 4 }], [4700, { ...CUP, joy: 1, hr: -3 }],
      [5100, { ...SIP, joy: 0, lid: 0, hr: -5 }], [5900, { ...SIP, lid: 0 }], [6400, { ...CUP, lid: 1, joy: 1, hr: 0 }], [7100, { ...CUP, cup: 1, joy: 1 }], [7350, { cup: 0 }], [7600, {}]] },

    write: { label: '받아 적기', d: 9000, quiet: true, hands: true, k: [
      [500, { ...HOLD, book: 1, hr: 5, hy: 2, ly: 3 }], [700, { pen: 1, Rx: 74, Ry: 101, Rex: 100, Rey: 112, lx: -1 }],
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => [1000 + i * 230, { Rx: 75 + (i % 6) * 2.6, Ry: i % 2 ? 98 : 102, lx: -1 + (i % 6) * 0.5 }]),
      [3900, { Rx: 96, Ry: 92, Rex: 106, Rey: 110, hr: -6, hy: 0, lx: 2.2, ly: -2.4, by: -1 }], [5000, { Rx: 96, Ry: 92, Rex: 106, Rey: 110, hr: -6, hy: 0, lx: 2.2, ly: -2.4, by: -1 }],
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => [5400 + i * 230, { Rx: 75 + (i % 6) * 2.6, Ry: i % 2 ? 98 : 102, Rex: 100, Rey: 112, hr: 5, hy: 2, lx: -1 + (i % 6) * 0.5, ly: 3, by: 0 }]),
      [8200, { ...HOLD, book: 1, pen: 1, joy: 1, hr: 0, hy: 0, ly: 0 }], [8600, { book: 0, pen: 0 }], [9000, {}]] },

    // ---- 사용자에게 보이는 반응 (메뉴에는 없다) ----
    stroke: { d: 1900, fps: 60, k: [[160, { joy: 1, heart: 1, hr: -6, tr: -2, sy: 0.97 }], [520, { hr: 7, tr: 3, hy: 1 }], [900, { hr: -7, tr: -3 }], [1280, { hr: 6, tr: 2, sy: 0.97 }], [1550, { joy: 1, heart: 1, hr: 0, tr: 0 }], [1900, {}]] },
    // 클로드에 물으면 질문을 받아 적고(jot), 답이 올 때까지 여러 모습으로 고민한다(wait, muse, stroll, puzzle)
    jot: { d: 4200, hands: true, k: [
      [300, { ...HOLD, book: 1, ink: 0, hr: 6, hy: 2, ly: 3 }], [500, { pen: 1, Rx: 80, Ry: 94, Rex: 102, Rey: 112, lx: 0.4 }], ...LINES,
      [3150, { Rx: 99, Ry: 90, Rex: 108, Rey: 110, hr: -6, hy: 0, lx: 2.2, ly: -2.6, by: -2 }], [3900, { ...HOLD, Rx: 99, Ry: 90, Rex: 108, Rey: 110, book: 1, pen: 1, ink: 1, hr: -6, hy: 0, lx: 2.2, ly: -2.6, by: -2 }], [4200, {}]] },
    muse: { d: 4700, hands: true, k: [
      [420, { Rx: 84, Ry: 82, Rex: 108, Rey: 110, hr: 6, lid: 0, by: -1, th: 1 }], [900, { Rx: 73, Ry: 99 }], [1100, { Rx: 86, Ry: 84 }], [1700, { Rx: 72, Ry: 100 }], [1900, { Rx: 86, Ry: 84, hr: 6 }], [2500, { Rx: 72, Ry: 100, hr: -5 }],
      [2700, { lid: 0 }], [2900, { lid: 1, lx: -2.4, ly: -2.6, Rx: 86, Ry: 84 }], [3500, { Rx: 72, Ry: 100 }], [3700, { Rx: 86, Ry: 84 }], [4300, { Rx: 72, Ry: 100, Rex: 108, Rey: 110, lid: 1, lx: -2.4, ly: -2.6, hr: -5, by: -1, th: 1 }], [4700, {}]] },
    stroll: { d: 6400, hands: true, k: [
      [400, { ...CHIN, ...CHEST, th: 1, by: -1, ly: 1.6, wk: 0, x: 0 }], [600, { wk: 0.8, lx: -2.4 }], [1900, { x: -15 }, 'lin'], [2100, { lx: 2.4 }], [4500, { x: 15 }, 'lin'], [4700, { lx: -2.4 }],
      [5900, { ...CHIN, ...CHEST, x: 0, wk: 0.8, lx: -2.4, ly: 1.6, by: -1, th: 1 }, 'lin'], [6100, { wk: 0 }], [6400, {}]] },
    puzzle: { d: 4600, hands: true, k: [
      [400, { ...HEAD, hr: -8, lx: -2, ly: -2.4, by: -2, th: 1 }], ...Array.from({ length: 9 }, (_, i) => [800 + i * 170, { Rx: i % 2 ? 99 : 106, Ry: i % 2 ? 40 : 44 }]),
      [2500, { ...HEAD, hr: -8, lid: 1 }], [2700, { lid: 0, hr: 6 }], [3100, { lid: 1, lx: 2.4 }], ...Array.from({ length: 5 }, (_, i) => [3200 + i * 170, { Rx: i % 2 ? 99 : 106, Ry: i % 2 ? 40 : 44 }]),
      [4200, { ...HEAD, hr: 6, lx: 2.4, ly: -2.4, by: -2, th: 1 }], [4600, {}]] },
    wait: { d: Infinity, k: [[380, { ...CHIN, hr: 6, lx: 2.2, ly: -2.6, by: -1 }], [700, { th: 1 }, 'back']] },
    idea: { d: 2600, fps: 60, k: [[120, { th: 1, bulb: 0 }], [300, { bulb: 1, wide: 1, by: -4, y: -9, mo: 0.8 }, 'out'], [520, { y: 0, sy: 0.95 }, 'in'], [700, { sy: 1, ...POINT, wide: 0, joy: 1 }], [1900, { th: 1, bulb: 1, joy: 1, ...POINT, mo: 0.3, by: 0 }], [2200, { th: 0 }], [2600, {}]] },
    glance: { d: 1900, hands: true, k: [[300, { Lx: 34, Ly: 96, Lex: 34, Ley: 110, watch: 1, lx: -3, ly: 2.6, hr: -5 }], [1400, { Lx: 34, Ly: 96, Lex: 34, Ley: 110, watch: 1, lx: -3, ly: 2.6, hr: -5 }], [1900, {}]] },
    browse: { d: 2100, hands: true, k: [[300, { ...HOLD, book: 1, hr: 4, ly: 3, lx: -2.6 }], [900, { lx: 2.6 }], [1100, { lx: -2.6 }], [1600, { ...HOLD, book: 1, lx: 2.6, ly: 3, hr: 4 }], [2100, {}]] },
    hi: { d: 1100, fps: 60, k: [[130, { sy: 0.93, sx: 1.04, joy: 1 }], [330, { y: -10, sy: 1.03, joy: 1, hr: -5 }, 'out'], [540, { y: 0 }, 'in'], [640, { sy: 0.95, sx: 1.03 }], [800, { sy: 1, joy: 1, hr: -5 }], [1100, {}]] },
    press: { d: 420, fps: 60, k: [[90, { sy: 0.86, sx: 1.08, joy: 1 }, 'out'], [230, { sy: 1.05, sx: 0.97, joy: 1 }], [420, {}]] },
    wake: { d: 1500, fps: 60, k: [[60, { wide: 1, bang: 1, by: -4 }], [240, { y: -16, sy: 1.05, ...TADA, wide: 1, bang: 1 }, 'out'], [440, { y: 0 }, 'in'], [540, { sy: 0.88, sx: 1.07, ...DOWN }], [720, { sy: 1 }], [1000, { wide: 1, bang: 1, by: -4 }], [1250, { bang: 0 }], [1500, {}]] },
    land: { d: 900, fps: 60, k: [[90, { sy: 0.8, sx: 1.14, y: 0, dust: 0.3, ...DOWN, lid: 0 }, 'out'], [270, { sy: 1.06, sx: 0.96, y: -5 }], [420, { sy: 0.94, sx: 1.04, y: 0, dust: 0.8, lid: 0 }], [560, { sy: 1.02, lid: 1, dust: 1 }], [900, {}]] },
    held: { d: Infinity, fps: 60, k: [[120, { Lx: 24, Ly: 74, Lex: 32, Ley: 98, Rx: 116, Ry: 74, Rex: 108, Rey: 98, wide: 1, mo: 0.6, by: -3, y: 3, sy: 1.05, sx: 0.96 }]] },
  };

  const EASE = {
    lin: (p) => p,
    in: (p) => p * p,
    out: (p) => 1 - (1 - p) * (1 - p),
    io: (p) => p * p * (3 - 2 * p),
    back: (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2,
  };

  // 값마다 시간표를 미리 만들어 둔다
  function compile(m) {
    const tracks = {};
    let before = 0; // 바로 앞 장면의 시각. 처음 나오는 값은 그때까지 가만히 있다가 움직인다.
    for (const [t, pose, ease] of m.k) {
      for (const key of Object.keys(pose)) (tracks[key] = tracks[key] || [[before, REST[key], 'io']]).push([t, pose[key], ease || 'io']);
      if (Object.keys(pose).length) before = t;
    }
    if (Number.isFinite(m.d)) for (const key of Object.keys(tracks)) {
      const last = tracks[key][tracks[key].length - 1];
      if (last[0] < before) tracks[key].push([before, last[1], 'io']);
      if (last[0] < m.d) tracks[key].push([m.d, key === 'r' && Math.abs(last[1]) === 360 ? last[1] : key === 'dust' ? last[1] : REST[key], 'io']);
    }
    m.tracks = tracks;
  }
  for (const id of Object.keys(MOTIONS)) { MOTIONS[id].id = id; compile(MOTIONS[id]); }

  function sample(id, t, mirrored) {
    const m = MOTIONS[id];
    const pose = { ...REST };
    for (const key of Object.keys(m.tracks)) {
      const tr = m.tracks[key];
      if (t <= tr[0][0]) continue;
      let i = 1;
      while (i < tr.length && tr[i][0] < t) i++;
      if (i >= tr.length) { pose[key] = tr[tr.length - 1][1]; continue; }
      const [t0, v0] = tr[i - 1];
      const [t1, v1, ease] = tr[i];
      pose[key] = v0 + (v1 - v0) * EASE[ease](t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 1);
    }
    if (mirrored) for (const key of ['lx', 'hr', 'hx', 'tr', 'x']) pose[key] = -pose[key];
    return pose;
  }

  /** 두 자세 사이. 동작이 바뀔 때 툭 끊기지 않게 잇는다. */
  function mix(a, b, p) {
    const out = {};
    for (const key of Object.keys(REST)) out[key] = a[key] + (b[key] - a[key]) * p;
    return out;
  }

  const api = { REST, MOTIONS, sample, mix, ease: EASE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PetMotions = api;
})(typeof window !== 'undefined' ? window : globalThis);
