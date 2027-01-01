'use strict';

/** 소크에서 받은 자료를 화면에 보일 모양으로 바꾼다. 정렬 규칙은 소크의 구글 시트 탭·일정 탭과 같다. */

const { isDue, dueTitle } = require('./alerts');

const DAYS = 14; // 날짜 줄
const AHEAD = 28; // 마감은 이만큼 앞까지 모은다
const SHAPE = 2; // pick 이 남기는 모양이 바뀌면 올린다. 받아 둔 것이 옛 모양이면 새로 받는다
const pad = (n) => String(n).padStart(2, '0');
const toDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (date) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (date, n) => { const d = parse(date); d.setDate(d.getDate() + n); return toDate(d); };
const between = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);

const inOrder = (list) => list.filter((r) => !r.deleted).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

/** 맨 위 폴더 > 폴더 > 시트 */
function shelf(folders, links) {
  const all = inOrder(folders);
  const sheets = inOrder(links);
  return all.filter((f) => !f.parentId).map((top) => ({
    id: top.id,
    name: top.name,
    folders: all.filter((f) => f.parentId === top.id).map((f) => ({
      id: f.id,
      name: f.name,
      sheets: sheets.filter((l) => l.folderId === f.id).map((l) => ({ id: l.id, title: l.title })),
    })),
  }));
}

/** 소크 data.json 에서 쓸 것만 고른다. 학생 자료 등 나머지는 남기지 않는다. */
function pick(data, today) {
  const list = (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r.id === 'string') : []);
  const text = (v) => (typeof v === 'string' ? v : '');
  const last = addDays(today, DAYS);
  const marks = {};
  for (const m of list(data.eventMarks)) {
    const order = Object.entries(m.order || {}).filter(([date]) => date >= today && date < last);
    if (!m.deleted && order.length) marks[m.id] = Object.fromEntries(order);
  }
  const ids = data.settings && data.settings.calendarIds;
  const periods = data.settings && Array.isArray(data.settings.periods) ? data.settings.periods : [];
  return {
    shape: SHAPE,
    periods: periods.filter((p) => p && Number.isInteger(p.no) && /^\d{2}:\d{2}$/.test(p.start)).map((p) => ({ no: p.no, start: p.start })),
    folders: list(data.sheetFolders).filter((f) => !f.deleted).map((f) => ({ id: f.id, name: text(f.name), order: Number(f.order) || 0, ...(f.parentId ? { parentId: text(f.parentId) } : {}) })),
    links: list(data.sheetLinks).filter((l) => !l.deleted).map((l) => ({ id: l.id, folderId: text(l.folderId), title: text(l.title), url: text(l.url), order: Number(l.order) || 0 })),
    todos: list(data.todos).filter((t) => !t.deleted && !t.done).map((t) => ({ title: text(t.title), updatedAt: Number(t.updatedAt) || 0, ...(/^\d{4}-\d{2}-\d{2}$/.test(t.dueDate) ? { due: t.dueDate } : {}) })),
    calendarIds: Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [],
    marks,
  };
}

/** 구글 캘린더의 일정 하나 */
function toEvent(calendar, e) {
  const allDay = !!(e.start && e.start.date);
  const local = (t) => { const d = new Date(t); return `${toDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  return {
    id: `${calendar.id}/${e.id}`,
    title: e.summary || '(제목 없음)',
    start: allDay ? e.start.date : local(e.start.dateTime),
    end: allDay ? e.end.date : local(e.end.dateTime),
    allDay,
    color: /^#[0-9a-f]{6}$/i.test(calendar.color || '') ? calendar.color : '#a3a3a3',
  };
}

function eventsOn(events, marks, date) {
  const rank = (e) => { const o = e.allDay && marks[e.id] ? marks[e.id][date] : undefined; return o === undefined ? Infinity : o; };
  return events
    .filter((e) => (e.allDay ? e.start <= date && date < e.end : e.start.slice(0, 10) <= date && date <= e.end.slice(0, 10)))
    .sort((a, b) => b.allDay - a.allDay || (a.allDay ? (rank(a) === rank(b) ? 0 : rank(a) - rank(b)) : a.start.localeCompare(b.start)));
}

const weekday = (date) => '일월화수목금토'[parse(date).getDay()];
const short = (date) => { const d = parse(date); return `${d.getMonth() + 1}/${d.getDate()}`; };

const lastDay = (e) => (e.allDay ? addDays(e.end, -1) : e.end.slice(0, 10));

/** 물결표로 시작하는 마감. 가까운 것부터이고, 날짜가 지나면 사라진다(끝냈는지 알 수 없어서) */
function dueList(events, today) {
  return events
    .filter((e) => isDue(e.title) && lastDay(e) >= today)
    .sort((a, b) => lastDay(a).localeCompare(lastDay(b)) || a.title.localeCompare(b.title, 'ko'))
    .map((e) => {
      const left = between(today, lastDay(e));
      return { title: dueTitle(e.title), left: left === 0 ? '오늘' : left === 1 ? '내일' : `D-${left}`, date: short(lastDay(e)) };
    });
}

/**
 * dues: 마감 모음. days: 오늘부터 두 주의 날짜와 그날의 일정·할 일. 날짜가 지난 할 일과 날짜 없는 할 일은 오늘에 모은다.
 * 마감은 모음에 있으므로 오늘에는 다시 적지 않고, 다른 날에는 마감일에만 적는다.
 * num 은 날짜 숫자(달이 바뀌는 날만 2/1), note 는 오른쪽 작은 글자, color 가 없으면 할 일이다.
 */
function agenda(events, todos, marks, today) {
  const by = (a, b) => a.due.localeCompare(b.due);
  const late = todos.filter((t) => t.due && t.due < today).sort(by).map((t) => ({ title: t.title, note: `${between(t.due, today)}일 지남` }));
  const later = todos.filter((t) => t.due && t.due >= addDays(today, DAYS)).sort(by).map((t) => ({ title: t.title, note: `${short(t.due)} (${weekday(t.due)})` }));
  const open = todos.filter((t) => !t.due).sort((a, b) => b.updatedAt - a.updatedAt).map((t) => ({ title: t.title, note: '' }));
  const plain = events.filter((e) => !isDue(e.title));
  const ends = events.filter((e) => isDue(e.title));
  const days = Array.from({ length: DAYS }, (_, i) => {
    const date = addDays(today, i);
    const closing = i ? ends.filter((e) => lastDay(e) === date).map((e) => ({ title: dueTitle(e.title), color: e.color, note: '마감' })) : [];
    const items = eventsOn(plain, marks, date).map((e) => ({ title: e.title, color: e.color, note: e.allDay ? '종일' : e.start.slice(0, 10) === date ? e.start.slice(11) : '' }));
    const due = todos.filter((t) => t.due === date).map((t) => ({ title: t.title, note: '' }));
    return {
      date,
      num: i && date.endsWith('-01') ? short(date) : String(parse(date).getDate()),
      name: i ? weekday(date) : '오늘',
      items: i ? [...closing, ...items, ...due] : [...items, ...late, ...due, ...later, ...open],
    };
  });
  return { days, dues: dueList(events, today) };
}

module.exports = { DAYS, AHEAD, SHAPE, toDate, addDays, shelf, pick, toEvent, agenda };
