'use strict';

/**
 * 일정 알림: 제목에 적힌 시각 읽기, 마감(~) 가르기, 지금 알릴 것 고르기. 화면과 무관한 계산뿐이다.
 *
 * 시각은 분명할 때만 읽는다. 제목의 시각이 캘린더에 잡힌 시간보다 앞선다
 * (제목에 1310 이라 적고 시간은 처음 값 09:00 으로 둔 일정이 있어서).
 */
const LEAD = 10; // 몇 분 전에 알리는지

const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** "~ 협의록 수합"처럼 물결로 시작하면 그날까지인 일이다 (소크의 대시보드와 같은 규칙) */
const DUE = /^\s*[~∼〜～]\s*/;
const isDue = (title) => DUE.test(title);
const dueTitle = (title) => title.replace(DUE, '') || title;

/**
 * 제목에 적힌 시각 "15:50". 없거나 분명하지 않으면 ''.
 * @param periods 소크에 적어 둔 교시 시각 [{ no, start }]
 */
function titleTime(title, periods = []) {
  const text = title.replace(DUE, '').trim();
  const clock = (h, m) => (h < 24 && m < 60 ? toTime(h * 60 + m) : '');
  // 15:50, 오후 3:50. 12:30~13:20 은 앞의 것
  let hit = /(?:^|[^\d:])(오전|오후)?\s*(\d{1,2}):(\d{2})(?![\d:])/.exec(text);
  if (!hit) {
    // 16시, 4시 30분, 오후 4시 반. '3시간', '2시기'는 시각이 아니다
    hit = /(?:^|[^\d~\-.,/])(오전|오후)?\s*(\d{1,2})시(?![간기차도군])(?:\s*(\d{1,2})분|\s*(반)(?![가-힣]))?/.exec(text);
  }
  if (hit) {
    let hour = Number(hit[2]);
    const minute = Number(hit[3] || (hit[4] ? 30 : 0));
    if (hit[1] === '오후' && hour < 12) hour += 12;
    else if (hit[1] === '오전') hour %= 12;
    else if (hour > 0 && hour < 7) hour += 12; // 4시 협의회는 오후로 본다
    return clock(hour, minute);
  }
  // 맨 앞의 1310. 학교에서 쓰는 08:00~18:55 의 5분 단위만 (2027 같은 해, 1234 같은 수는 아니다)
  hit = /^(0[89]|1[0-8])([0-5][05])\s+(?!원|명|부|개|점|장|권)\S/.exec(text);
  if (hit) return clock(Number(hit[1]), Number(hit[2]));
  // 맨 앞의 5교시. 교시 시각을 아는 때만
  hit = /^(\d)(?:\s*[-~∼,·]\s*\d)?\s*교시/.exec(text);
  const period = hit && periods.find((p) => p.no === Number(hit[1]));
  return period ? period.start : '';
}

/** 그 일정이 시작하는 때 { date, time } */
function startOf(event, periods) {
  const time = titleTime(event.title, periods) || (event.allDay ? '' : event.start.slice(11, 16));
  return { date: event.start.slice(0, 10), time };
}

const SURNAMES = '김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반라왕금옥육인맹제모탁국';
// 성으로 시작하지만 이름이 아닌, 일정에 흔한 세 글자
const WORDS = new Set('정보실 정보부 안내문 안내장 전입생 전출생 연구부 연구실 연수원 연수회 진로부 진로실 진학실 도서관 도서실 도덕과 고사장 고사실 방과후 방송실 방학식 개학식 강사비 기말고 기안문 기록부 국어과 금요일 명렬표 문서함 배부일 배정표 생활부 성과급 성적표 송별회 수요일 신입생 신청서 원안지 유인물 음악실 이수증 인쇄실 임원회 임시회 장학금 전교생 조회대 주간표 지도안 지도부 체육관 표창장 공개수 공문서 남학생 여학생 마감일 모의고 서류철 선도부 설문지 위원회 조퇴자 조리실 하반기 상반기 이월금 이동반 한글날 현충일 반배정 반편성 구글폼 성탄절 민방위 소방서 안전부 주무관 차시표 홍보물 오리엔 고입반 정기회 문화실 노트북 우수상'.split(' '));
const PRIVATE = /상담|면담|면접|징계|선도|생활교육위|학폭|학교폭력|위기|가정방문|병원|병가|조퇴|진단|치료|보호자|학부모/;

/** 사람 이름이나 사정이 드러날 수 있는 제목. 헷갈리면 가리는 쪽으로 정한다 */
function isPrivate(title) {
  if (PRIVATE.test(title)) return true;
  return title.split(/[^가-힣]+/).some((word) => {
    const name = word.replace(/(님|군|양|씨|이|과|와|은|는|의|학생)$/, '');
    return [word, name].some((w) => w.length === 3 && SURNAMES.includes(w[0]) && !WORDS.has(w));
  });
}

/** 앞에 적힌 시각은 따로 보이므로 뺀다 */
const withoutTime = (title) => title.replace(/^(오전|오후)?\s*(\d{1,2}:\d{2}|\d{1,2}시(\s*\d{1,2}분|\s*반(?![가-힣]))?|\d{4})\s+(?=\S)/, '');

/** 지금 알릴 일정. 10분 전부터 시작할 때까지. left 는 남은 분 */
function dueAlerts(events, periods, today, minutes) {
  const list = [];
  for (const event of events) {
    const { date, time } = startOf(event, periods);
    if (date !== today || !time) continue;
    const left = toMinutes(time) - minutes;
    if (left < 1 || left > LEAD) continue;
    const title = dueTitle(event.title);
    list.push({ id: `${event.id} ${date} ${time}`, time, title: titleTime(title, periods) ? withoutTime(title) : title, hidden: isPrivate(event.title), left });
  }
  return list.sort((a, b) => a.time.localeCompare(b.time) || a.title.localeCompare(b.title, 'ko'));
}

/**
 * 알림 말풍선의 자리. 머리 위가 좋고, 열린 창(avoid)과 겹치거나 화면 밖이면 옆이나 아래로 간다.
 */
function bubblePlace(pet, area, size, avoid) {
  const gap = 4;
  const cx = pet.x + pet.width / 2;
  const cy = pet.y + pet.height / 2;
  const slide = (v, lo, hi) => Math.round(Math.min(Math.max(v, lo), Math.max(lo, hi)));
  const x = slide(cx - size.width / 2, area.x, area.x + area.width - size.width);
  const y = slide(cy - size.height / 2, area.y, area.y + area.height - size.height);
  const spots = [
    { x, y: pet.y - size.height - gap },
    { x: pet.x - size.width - gap, y },
    { x: pet.x + pet.width + gap, y },
    { x, y: pet.y + pet.height + gap },
  ];
  const inside = (p) => p.x >= area.x && p.y >= area.y && p.x + size.width <= area.x + area.width && p.y + size.height <= area.y + area.height;
  const clear = (p) => !avoid || p.x >= avoid.x + avoid.width || p.x + size.width <= avoid.x || p.y >= avoid.y + avoid.height || p.y + size.height <= avoid.y;
  const spot = spots.find((p) => inside(p) && clear(p)) || spots.find(inside) || { x, y };
  return { x: Math.round(spot.x), y: Math.round(spot.y), ...size };
}

module.exports = { bubblePlace, LEAD, isDue, dueTitle, titleTime, startOf, isPrivate, dueAlerts };
