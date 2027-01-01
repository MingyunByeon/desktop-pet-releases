'use strict';

/**
 * 펫을 누르면 펼쳐지는 단추들의 자리. 화면과 무관한 계산뿐이라 따로 시험할 수 있다.
 *
 * 위쪽 반원에 왼쪽부터 놓는 것이 기본이고(일정 · 시트 · Claude), 화면 가장자리에서는
 * 모두 들어갈 때까지 통째로 돌린다. 딸린 단추(프로젝트 · 듀엣)는 같은 방향으로 한 겹 바깥에 놓는다.
 */
const BUTTON = 64; // fan.css 의 .item 크기와 같아야 함
const CHILD = 56; // fan.css 의 .item.child 크기와 같아야 함
const RING = 112;
const OUTER = 186;
const CHILD_TURN = 10.5; // 딸린 단추 둘이 벌어지는 각도의 반
const EDGE = 6; // 화면 끝에서 띄우는 거리
const SIZE = 2 * (OUTER + CHILD / 2 + 18); // 그림자까지 들어가는 창 크기

const at = (angle, radius) => ({ x: radius * Math.cos((angle * Math.PI) / 180), y: -radius * Math.sin((angle * Math.PI) / 180) });

/** center: 가운데 방향(도, 위가 90), spread: 단추 사이 각도 */
function arrange(items, center, spread) {
  const turn = Math.sin((center * Math.PI) / 180) >= -0.01 ? 1 : -1; // 아래로 펼칠 때도 왼쪽부터
  const spots = [];
  items.forEach((item, i) => {
    const angle = center + turn * spread * ((items.length - 1) / 2 - i);
    spots.push({ id: item.id, r: BUTTON / 2, ...at(angle, RING) });
    const children = item.children || [];
    if (!children.length) return;
    const places = children
      .map((_, k) => at(angle + 2 * CHILD_TURN * (k - (children.length - 1) / 2), OUTER))
      .sort((a, b) => (Math.abs(a.y - b.y) > 12 ? a.y - b.y : a.x - b.x));
    children.forEach((child, k) => spots.push({ id: child.id, parent: item.id, r: CHILD / 2, ...places[k] }));
  });
  return spots;
}

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * @param pet  펫 창의 자리 { x, y, width, height }
 * @param area 그 화면의 작업 영역
 * @returns {{ bounds, spots: {id, parent?, r, x, y}[] }} spots 는 창 한가운데에서 잰 자리
 */
function fanLayout(pet, area, items) {
  // 펫이 화면 밖에 걸쳐 있어도 펼칠 자리가 나오게 가운데를 안쪽으로 당긴다
  const cx = Math.round(clamp(pet.x + pet.width / 2, area.x + 44, area.x + area.width - 44));
  const cy = Math.round(clamp(pet.y + pet.height / 2, area.y + 44, area.y + area.height - 44));
  const box = { left: area.x - cx + EDGE, right: area.x + area.width - cx - EDGE, top: area.y - cy + EDGE, bottom: area.y + area.height - cy - EDGE };
  const fits = (s) => s.x - s.r >= box.left && s.x + s.r <= box.right && s.y - s.r >= box.top && s.y + s.r <= box.bottom;

  let best = null;
  for (let spread = 60; spread >= 42; spread -= 3) {
    for (let d = 0; d <= 180; d += 5) {
      const cost = d + (60 - spread) * 2;
      if (best && cost >= best.cost) break;
      for (const center of [90 + d, 90 - d]) {
        const spots = arrange(items, center, spread);
        if (spots.every(fits)) { best = { cost, spots }; break; }
      }
    }
  }
  const spots = (best ? best.spots : arrange(items, 90, 60)).map((s) => ({
    ...s,
    x: Math.round(clamp(s.x, box.left + s.r, box.right - s.r)),
    y: Math.round(clamp(s.y, box.top + s.r, box.bottom - s.r)),
  }));
  return { bounds: { x: cx - SIZE / 2, y: cy - SIZE / 2, width: SIZE, height: SIZE }, spots };
}

module.exports = { fanLayout, SIZE, BUTTON, CHILD };
