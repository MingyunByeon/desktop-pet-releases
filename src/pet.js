'use strict';

/**
 * pet.js — 펫의 마우스를 받는 창. 그림은 같은 자리의 stage.html 창이 그린다.
 *  - 클릭(짧게 누름) → 둘레에 단추 펼치기. 대화창이 열려 있으면 닫기
 *  - 드래그(6px 이상 이동) → IPC 로 창 이동 (드래그가 끝나도 아무것도 열지 않음)
 *  - 누르지 않고 좌우로 문지르기 → 쓰다듬기
 *  - 우클릭 → 컨텍스트 메뉴
 */

(() => {
  const api = window.claudePet;
  const pet = document.getElementById('pet');

  const DRAG_THRESHOLD = 6; // px — 이 이상 움직이면 클릭이 아니라 드래그

  let pointerDown = false;
  let activePointerId = null;
  let dragging = false;
  let movedDistance = 0;
  let pendingX = 0;
  let pendingY = 0;
  let lastX = 0;
  let lastY = 0;

  function endPointer(event) {
    if (!pointerDown) return;
    if (event && event.pointerId !== undefined && event.pointerId !== activePointerId) return;

    pointerDown = false;
    try {
      if (activePointerId !== null && pet.hasPointerCapture(activePointerId)) {
        pet.releasePointerCapture(activePointerId);
      }
    } catch (_) {
      /* 무시 */
    }
    activePointerId = null;

    const wasDragging = dragging;
    dragging = false;
    pendingX = 0;
    pendingY = 0;

    if (wasDragging) api.petDrop();
    if (event && event.type === 'pointercancel') return;

    // 드래그가 아니고 거의 제자리에서 눌렀을 때만 클릭으로 처리
    if (!wasDragging && movedDistance < DRAG_THRESHOLD) {
      api.petClick();
    }
  }

  pet.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return; // 왼쪽 버튼만 드래그/클릭
    pointerDown = true;
    activePointerId = event.pointerId;
    dragging = false;
    movedDistance = 0;
    pendingX = 0;
    pendingY = 0;
    lastX = event.screenX;
    lastY = event.screenY;
    try {
      pet.setPointerCapture(event.pointerId);
    } catch (_) {
      /* 무시 */
    }
    api.petDragStart();
  });

  pet.addEventListener('pointermove', (event) => {
    if (!pointerDown || event.pointerId !== activePointerId) return;

    const dx = event.screenX - lastX;
    const dy = event.screenY - lastY;
    if (!dx && !dy) return;
    lastX = event.screenX;
    lastY = event.screenY;

    pendingX += dx;
    pendingY += dy;
    movedDistance += Math.abs(dx) + Math.abs(dy);

    if (!dragging && movedDistance >= DRAG_THRESHOLD) {
      dragging = true;
    }
    if (dragging) {
      api.petDragStep(pendingX, pendingY);
      pendingX = 0;
      pendingY = 0;
    }
  });

  // 쓰다듬기: 누르지 않고 펫 위에서 좌우로 왔다 갔다
  let strokeX = null;
  let strokeDir = 0;
  let strokeRun = 0;
  let turns = [];
  pet.addEventListener('pointermove', (event) => {
    if (pointerDown) return void (turns = []);
    const dx = strokeX === null ? 0 : event.screenX - strokeX;
    strokeX = event.screenX;
    const dir = Math.sign(dx);
    if (!dir) return;
    if (dir === strokeDir) strokeRun += Math.abs(dx);
    else {
      if (strokeRun >= 14) turns.push(event.timeStamp);
      strokeDir = dir;
      strokeRun = Math.abs(dx);
    }
    turns = turns.filter((t) => event.timeStamp - t < 1300);
    if (turns.length >= 3) {
      turns = turns.slice(-2);
      api.petStroke();
    }
  });
  pet.addEventListener('pointerleave', () => { strokeX = null; strokeDir = strokeRun = 0; turns = []; });

  pet.addEventListener('pointerenter', () => { if (!pointerDown) api.petHover(); });
  pet.addEventListener('pointerup', (event) => endPointer(event));
  pet.addEventListener('pointercancel', (event) => endPointer(event));

  // 이미지 기본 드래그(고스트 이미지) 방지
  window.addEventListener('dragstart', (event) => event.preventDefault());

  // 우클릭 컨텍스트 메뉴
  window.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    api.petContextMenu();
  });
})();
