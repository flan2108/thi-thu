// Grading and the text that gets pasted into the study chat. Pure functions, also used by the Node tests.

const pad = (n) => String(n).padStart(2, '0');
export const hhmm = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const dayMonth = (ts) => { const d = new Date(ts); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
export const num = (x) => String(Math.round(x * 100) / 100).replace('.', ',');

/** 0:59:07, the same shape as the exam platform's clock. */
export function countdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}
export function span(ms) {
  const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = s % 60;
  return [h && `${h} giờ`, m && `${m} phút`, (r || (!h && !m)) && !h && `${r} giây`].filter(Boolean).join(' ');
}

/** Typed answers: "0X38" is "0x0038", "12,5" is "12.50", "0 / 1" is "0/1"; anything else has to be the same text, capitals aside. */
export function sameText(a, b) {
  const [x, y] = [a, b].map((s) => s.normalize('NFC').toLowerCase().replace(/[−–]/g, '-').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim());
  const p = x.split('/'), r = y.split('/');
  if (p.length > 1 && p.length === r.length) return p.every((s, i) => sameText(s, r[i]));
  const number = /^[+-]?\d+(?:[.,]\d+)?$/, hex = /^0x0*([\da-f]+)$/;
  if (number.test(x) && number.test(y)) return Number(x.replace(',', '.')) === Number(y.replace(',', '.'));
  return x === y || (hex.test(x) && x.match(hex)[1] === y.match(hex)?.[1]);
}
const isRight = (q, given) => (q.fill ? q.fill.some((f) => sameText(given, f)) : given === q.answer);
const written = (q, given) => (q.fill ? `"${given.replace(/"/g, "'")}"` : given);

/** The answer that counts, letters or typed text: with a send button only what was sent counts. */
export const givenOf = (attempt, i) => { const a = attempt.answers[i]; return a ? (attempt.needSend ? a.sent : a.pick) || '' : ''; };
export const unsentOf = (attempt, i) => { const a = attempt.answers[i]; return attempt.needSend && a?.pick && a.pick !== a.sent ? a.pick : ''; };

export function grade(exam, attempt) {
  const rows = exam.questions.map((q, i) => {
    const given = givenOf(attempt, i);
    const status = !q.answer ? 'nokey' : !given ? 'blank' : isRight(q, given) ? 'right' : 'wrong';
    return { i, q, given, unsent: unsentOf(attempt, i), mark: attempt.answers[i]?.mark || '', status, points: status === 'right' ? q.points : 0 };
  });
  const keyed = rows.filter((r) => r.status !== 'nokey');
  const count = (list, s) => list.filter((r) => r.status === s).length;
  const group = (field, order) => {
    const map = new Map(), place = (t) => { const i = order.indexOf(t.name); return i < 0 ? order.length : i; };
    for (const r of keyed) { const k = r.q[field]; if (k) (map.get(k) ?? map.set(k, []).get(k)).push(r); }
    return [...map].map(([name, list]) => ({ name, total: list.length, right: count(list, 'right'), missed: list.filter((r) => r.status !== 'right') })).sort((a, b) => place(a) - place(b));
  };
  const marked = (m) => { const list = keyed.filter((r) => r.mark === m && r.given); return { total: list.length, right: count(list, 'right') }; };
  const known = marked('*');
  return {
    rows, graded: keyed.length, score: rows.reduce((s, r) => s + r.points, 0), max: keyed.reduce((s, r) => s + r.q.points, 0),
    right: count(rows, 'right'), wrong: count(rows, 'wrong'), blank: count(rows, 'blank'), nokey: count(rows, 'nokey'),
    topics: group('topic', exam.topicReview.map((t) => t.name)), kinds: group('kind', ['Nhớ', 'Hiểu', 'Vận dụng']), guessed: marked('?'), known,
    fresh: { total: keyed.length - known.total, right: count(rows, 'right') - known.right }, // without the ones remembered beforehand
  };
}

/** "chấm bài 1: 1A 2C? 3B* 4- … Bắt đầu 10:00, xong 10:55": ? is a guess, * was remembered beforehand, - is blank, a typed answer stands in quotes: 5"0x38". */
export function resultText(exam, attempt) {
  const tokens = exam.questions.map((q, i) => { const g = givenOf(attempt, i); return q.no + (g ? written(q, g) + (attempt.answers[i]?.mark || '') : '-'); });
  const blank = tokens.some((t) => t.endsWith('-'));
  const unsent = exam.questions.map((q, i) => (unsentOf(attempt, i) ? `${q.no}${written(q, unsentOf(attempt, i))}` : '')).filter(Boolean);
  return `chấm bài ${exam.paperNo || exam.title}: ${tokens.join(' ')} Bắt đầu ${hhmm(attempt.startedAt)}, xong ${hhmm(attempt.finishedAt)}`
    + (blank ? ' (dấu - là bỏ trống)' : '') + (unsent.length ? ` (đã chọn mà chưa gửi: ${unsent.join(' ')})` : '');
}
