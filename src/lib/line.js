'use strict';

/** 한 줄로 적은 할 일 읽기: "1/7 협의록 확인", "내일 책 반납". 맨 앞에 날짜가 없으면 고른 날짜(day)로 넣는다. */

const { addDays } = require('./agenda');
const pad = (n) => String(n).padStart(2, '0');
const WORDS = { 오늘: 0, 내일: 1, 모레: 2 };
const MAX = 200;

/** 올해의 그 날짜. 이미 지났으면 내년. 없는 날짜면 '' */
function nextDate(month, day, today) {
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    const d = new Date(y, month - 1, day);
    const date = `${y}-${pad(month)}-${pad(day)}`;
    if (d.getMonth() === month - 1 && d.getDate() === day && date >= today) return date;
  }
  return '';
}

/** @returns {{title: string, due: string} | null} */
function parseLine(input, day, today) {
  const text = String(input || '').replace(/\s+/g, ' ').trim().slice(0, MAX);
  if (!text) return null;
  const word = /^(오늘|내일|모레)(?:까지)? (.+)$/.exec(text);
  if (word) return { title: word[2], due: addDays(today, WORDS[word[1]]) };
  const at = /^(\d{1,2})(?:\/|월 ?)(\d{1,2})일?(?: ?\([일월화수목금토]\))?(?:까지)? (.+)$/.exec(text);
  const date = at && nextDate(Number(at[1]), Number(at[2]), today);
  return date ? { title: at[3], due: date } : { title: text, due: day };
}

module.exports = { parseLine };
