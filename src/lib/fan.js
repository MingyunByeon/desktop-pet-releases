'use strict';

/**
 * 펫을 누르면 펼쳐지는 단추들의 자리. 화면과 무관한 계산뿐이라 따로 시험할 수 있다.
 *
 * 위쪽 반원에 왼쪽부터 놓는 것이 기본이고(일정 · 시트 · Claude), 화면 가장자리에서는
 * 모두 들어갈 때까지 통째로 돌린다. 단추가 늘면 겹치지 않을 만큼 둘레가 넓어진다.
 */
const BUTTON = 64; // fan.css 의 .item 크기와 같아야 함
const RING = 112;
const GAP = 4; // 단추 사이의 가장 좁은 틈
const EDGE = 6; // 화면 끝에서 띄우는 거리

const rad = (deg) => (deg * Math.PI) / 180;
const half = (BUTTON + GAP) / 2;
/** 화면 모서리(90도)에서도 나란히 들어가는 둘레 */
const ringFor = (count) => (count < 3 ? RING : Math.max(RING, half / Math.sin(rad(44 / (count - 1)))));
/** 그림자까지 들어가는 창 크기 */
const fanSize = (count) => 2 * Math.ceil(ringFor(count) + BUTTON / 2 + 30);

/** center: 가운데 방향(도, 위가 90), spread: 단추 사이 각도 */
function arrange(items, center, spread, ring) {
  const turn = Math.sin(rad(center)) >= -0.01 ? 1 : -1; // 아래로 펼칠 때도 왼쪽부터
  return items.map((item, i) => {
    const angle = rad(center + turn * spread * ((items.length - 1) / 2 - i));
    return { id: item.id, r: BUTTON / 2, x: ring * Math.cos(angle), y: -ring * Math.sin(angle) };
  });
}

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * @param pet  펫 창의 자리 { x, y, width, height }
 * @param area 그 화면의 작업 영역
 * @returns {{ bounds, spots: {id, r, x, y}[] }} spots 는 창 한가운데에서 잰 자리
 */
function fanLayout(pet, area, items) {
  const ring = ringFor(items.length);
  const size = fanSize(items.length);
  // 펫이 화면 밖에 걸쳐 있어도 펼칠 자리가 나오게 가운데를 안쪽으로 당긴다
  const cx = Math.round(clamp(pet.x + pet.width / 2, area.x + 44, area.x + area.width - 44));
  const cy = Math.round(clamp(pet.y + pet.height / 2, area.y + 44, area.y + area.height - 44));
  const box = { left: area.x - cx + EDGE, right: area.x + area.width - cx - EDGE, top: area.y - cy + EDGE, bottom: area.y + area.height - cy - EDGE };
  const fits = (s) => s.x - s.r >= box.left && s.x + s.r <= box.right && s.y - s.r >= box.top && s.y + s.r <= box.bottom;

  const wide = items.length < 2 ? 60 : Math.min(60, 160 / (items.length - 1));
  const tight = (2 * Math.asin(half / ring) * 180) / Math.PI;
  let best = null;
  for (let step = 0; step <= 6; step++) {
    const spread = wide + ((tight - wide) * step) / 6;
    for (let d = 0; d <= 180; d += 3) {
      const cost = d + (wide - spread) * 2;
      if (best && cost >= best.cost) break;
      for (const center of [90 + d, 90 - d]) {
        const spots = arrange(items, center, spread, ring);
        if (spots.every(fits)) { best = { cost, spots }; break; }
      }
    }
  }
  const spots = (best ? best.spots : arrange(items, 90, wide, ring)).map((s) => ({
    ...s,
    x: Math.round(clamp(s.x, box.left + s.r, box.right - s.r)),
    y: Math.round(clamp(s.y, box.top + s.r, box.bottom - s.r)),
  }));
  return { bounds: { x: cx - size / 2, y: cy - size / 2, width: size, height: size }, spots };
}

module.exports = { fanLayout, fanSize, BUTTON };
