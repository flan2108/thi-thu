// Mock exam site: router, views and the timer. All text on screen is Vietnamese.
import { parseExam, fingerprint, blocks, inline, esc, imageNames } from './format.js?v=3eacc5e88f';
import { grade, resultText, hhmm, dayMonth, num, countdown, span, givenOf, unsentOf } from './score.js?v=3eacc5e88f';
import { store, RUNNING_KEY } from './store.js?v=3eacc5e88f';
import { claudePrompt } from './prompt.js?v=3eacc5e88f';

// How the real exam works, unless an exam file says otherwise:
// every question on one page (0), each answer sent on its own, and a sent answer is final.
const DEFAULTS = { perPage: 0, needSend: true, allowResend: false };
const LOW = 0.2, CRITICAL = 0.05; // share of the time left at which the timer bar turns dark, then red

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const view = $('#view'), statusBar = $('#status');
const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${{
  pencil: '<path d="M12 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6"/><path d="M18.4 3.6a2 2 0 0 1 2.8 2.8L12.5 15 9 15.8l.8-3.5z"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', go: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.8M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  check: '<path d="M4 12.5l5.5 5.5L20 7"/>', calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>', plus: '<path d="M12 5v14M5 12h14"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
}[name]}</svg>`;

const state = { exams: [], dates: {}, find: '', show: 'all', loadError: '', filter: null, critical: false, low: false, unsaved: null };
let running = store.running();

/* ---------- Exams ---------- */

async function loadExams() {
  const list = [];
  try {
    const get = async (path) => { const r = await fetch(path, { cache: 'no-cache' }); if (!r.ok) throw new Error(path); return r; };
    const ids = await (await get('exams/index.json')).json();
    state.dates = await get('exams/lich-thi.json').then((r) => r.json()).catch(() => ({})); // optional: when each subject's real exam is
    const texts = await Promise.all(ids.map((id) => get(`exams/${id}.txt`).then((r) => r.text())));
    ids.forEach((id, i) => list.push({ id, text: texts[i], images: null, ...parseExam(texts[i]) }));
  } catch { state.loadError = 'Không tải được danh sách đề. Kiểm tra mạng rồi tải lại trang.'; }
  const own = store.exams().map((saved) => ({ id: saved.id, own: true, text: saved.text, images: saved.images || {}, ...parseExam(saved.text) })).reverse();
  state.exams = [...own, ...list];
}
const findExam = (id) => state.exams.find((e) => e.id === id);
const imageIn = (images, name) => images[name] ?? images[name.split('/').at(-1)] ?? null;
const pictureOf = (entry) => (name) => (/^(data:|https:)/i.test(name) ? name : entry.images ? imageIn(entry.images, name) : `exams/${name}`);
// While an exam runs, use the copy saved when it started, so an edited file cannot shift the questions.
let cachedRunning = null;
function current() {
  if (!running) return null;
  if (cachedRunning?.key !== running.id) cachedRunning = { key: running.id, exam: parseExam(running.text).exam, images: findExam(running.examId)?.images ?? null };
  return cachedRunning;
}

const settingsOf = (exam) => ({ perPage: exam.perPage ?? DEFAULTS.perPage, needSend: exam.needSend ?? DEFAULTS.needSend, allowResend: exam.allowResend ?? DEFAULTS.allowResend });

/* ---------- Attempt ---------- */

const left = () => running.endsAt - Date.now();
const save = () => { if (!store.saveRunning(running)) toast('Trình duyệt không cho lưu bài. Đừng tải lại hay đóng trang này.', 8000); };
const answer = (i) => (running.answers[i] ??= { pick: '', sent: '', mark: '' });
const locked = (a) => running.needSend && !running.allowResend && !!a?.sent;

function start(id, settings) {
  const entry = findExam(id); if (!entry || running) return;
  const now = Date.now();
  running = {
    id: now.toString(36), examId: id, title: entry.exam.title, subject: entry.exam.subject, text: entry.text,
    startedAt: now, endsAt: now + settings.minutes * 60000, minutes: settings.minutes, page: 0, perPage: settings.perPage,
    needSend: settings.needSend, allowResend: settings.allowResend, answers: {},
  };
  Object.assign(state, { low: false, critical: false });
  save(); go('#/thi');
}

function finish(timeout = false) {
  if (!running) return;
  const stored = store.running();
  if (stored && stored.id !== running.id) { running = stored; render(); return; }
  const { exam } = current(), id = running.id;
  if (stored || !store.history().some((a) => a.id === id)) {
    const { text, page, ...rest } = running;
    const done = { ...rest, finishedAt: Math.min(Date.now(), running.endsAt), timeout, print: fingerprint(exam), count: exam.questions.length };
    const g = grade(exam, done);
    Object.assign(done, { score: g.score, max: g.max, message: resultText(exam, done) });
    state.unsaved = store.addResult(done) ? null : done; // no room or storage blocked: show it from memory
  }
  store.saveRunning(null); running = null; state.filter = null;
  document.querySelector('dialog')?.remove(); $('#toast').innerHTML = '';
  go(`#/ket-qua/${id}`);
}

/* ---------- Timer bar ---------- */

function drawStatus() {
  if (!running) { statusBar.innerHTML = ''; return; }
  const hide = !!store.prefs().hideClock;
  statusBar.innerHTML = `<div class="exam-timer"><div class="text">Bạn đang làm “<a href="#/thi">${esc(running.title)}</a>”, bài thi có giới hạn thời gian. <button class="link" data-do="more" aria-expanded="false">Xem thêm</button>
    <p class="more" hidden>Đồng hồ bên phải là thời gian còn lại, bắt đầu từ ${hhmm(running.startedAt)}, hết giờ lúc ${hhmm(running.endsAt)}. ${running.needSend ? 'Câu nào muốn được tính điểm thì phải bấm “Gửi” ở câu đó trước khi kết thúc bài thi.' : 'Chọn đáp án là được lưu ngay.'}</p></div>
    <div class="right"><button class="turn-in" data-do="ask-finish">Kết thúc bài thi</button>
    <span class="clock"><b role="timer" class="${hide ? 'off' : ''}">${countdown(left())}</b><button data-do="toggle-clock" aria-label="${hide ? 'Hiện đồng hồ' : 'Ẩn đồng hồ'}" title="${hide ? 'Hiện đồng hồ' : 'Ẩn đồng hồ'}">${icon(hide ? 'eyeOff' : 'eye')}</button></span></div></div>`;
  tick();
}

function tick() {
  if (!running) return;
  const ms = left();
  if (ms <= 0) { finish(true); return; }
  const text = countdown(ms), bar = $('.exam-timer', statusBar), b = bar && $('.clock b', bar);
  if (b && b.textContent !== text) { b.textContent = text; document.title = `${text} · ${running.title}`; }
  const share = ms / (running.minutes * 60000);
  for (const [name, limit] of [['low', LOW], ['critical', CRITICAL]]) {
    if (share > limit) continue;
    bar?.classList.add(name);
    if (!state[name]) { state[name] = true; toast(`Còn ${span(Math.round(ms / 1000) * 1000)}.`, 5000); }
  }
}

/* ---------- Views ---------- */

const crumbs = (...parts) => `<nav class="crumbs" aria-label="Đường dẫn">${parts.map(([text, href], i) => (i < parts.length - 1 ? `<a href="${esc(href)}">${esc(text)}</a>${icon('right')}` : `<span aria-current="page">${esc(text)}</span>`)).join('')}</nav>`;
const examTabs = (id, on) => { const n = store.history().filter((a) => a.examId === id).length; return `<nav class="tabs" aria-label="Đề thi"><a href="#/de/${esc(id)}"${on === 'exam' ? ' aria-current="page"' : ''}>Đề thi</a><a href="#/ket-qua-de/${esc(id)}"${on === 'results' ? ' aria-current="page"' : ''}>Kết quả${n ? ` (${n})` : ''}</a></nav>`; };
// Results are graded again with the exam as it is now, so a corrected answer key shows up everywhere.
const gradeAgain = (a) => { const exam = findExam(a.examId)?.exam; return exam && exam.questions.length === a.count ? grade(exam, a) : null; };
const scoreOf = (a) => gradeAgain(a) ?? a;
const attemptLine = (a) => { const { score, max } = scoreOf(a); return `${num(score)}/${num(max)} điểm`; };
const outOfTen = ({ score, max }) => (max ? num((score / max) * 10) : '–');
const subjectCode = ({ subject }) => subject?.match(/\(([^)]{2,12})\)/)?.[1] ?? '';

// Exams are grouped by subject. The subject whose real exam comes next stands first; subjects already sat go to the end, folded.
const WEEKDAYS = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'];
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
function subjects() {
  const map = new Map(), nameOf = (exam) => exam.subject.replace(/\s*\([^)]*\)\s*$/, '') || 'Chưa ghi môn';
  const codes = new Map(state.exams.filter(({ exam }) => subjectCode(exam)).map(({ exam }) => [plain(nameOf(exam)), subjectCode(exam)])); // an own exam may give the name only
  for (const entry of state.exams) {
    const name = nameOf(entry.exam), code = subjectCode(entry.exam) || codes.get(plain(name)) || '', key = code || plain(name);
    const when = Date.parse(String(state.dates[code] ?? '').replace(' ', 'T')) || null;
    if (!map.has(key)) map.set(key, { code, name, when, past: !!when && when + 2 * 3600000 < Date.now(), sample: entry.id === 'mau', list: [] });
    map.get(key).list.push(entry);
  }
  const rank = (s) => (s.sample ? 3 : s.past ? 2 : s.when ? 0 : 1);
  return [...map.values()].sort((a, b) => rank(a) - rank(b) || (a.when ?? 0) - (b.when ?? 0));
}
const FILTER_HOME = { all: 'Tất cả', todo: 'Chưa thi', done: 'Đã thi' };
function homeList() {
  const history = store.history(), want = plain(state.find).split(/\s+/).filter(Boolean);
  const row = ({ id, exam, problems, own }) => {
    const past = history.filter((a) => a.examId === id), last = past.at(-1), on = running?.examId === id;
    const status = on ? `Đang làm, hết giờ lúc ${hhmm(running.endsAt)}` : last ? `Đã thi ${past.length} lần, gần nhất ${attemptLine(last)}` : 'Chưa thi';
    const button = on ? '<a class="btn small" href="#/thi">Làm tiếp</a>' : `<a class="btn small${last ? ' plain' : ''}" href="#/de/${esc(id)}">${last ? 'Thi lại' : 'Vào thi'}</a>`;
    return `<li class="exam-row"><div class="info"><h3><a href="#/de/${esc(id)}">${esc(exam.title)}</a>${own ? '<em class="own">Đề bạn thêm</em>' : ''}</h3>
      <p class="meta"><span>${icon('list')}${exam.questions.length} câu</span><span>${icon('clock')}${exam.minutes} phút</span><span class="${last && !on ? 'done' : ''}">${icon(last && !on ? 'check' : 'calendar')}${status}</span></p>${problems.some((p) => p.level === 'error') ? '<p class="missing">Đề này có chỗ chưa đọc được.</p>' : ''}</div>
      <div class="row">${last && !on ? `<a class="btn small plain" href="#/ket-qua/${esc(last.id)}">Xem kết quả</a>` : ''}${button}</div></li>`;
  };
  const html = subjects().map((s) => {
    const list = s.list.filter(({ id, exam }) => want.every((w) => plain(`${s.code} ${exam.subject} ${exam.title} ${id}`).includes(w)) && (state.show === 'all' || history.some((a) => a.examId === id) === (state.show === 'done')));
    if (!list.length) return '';
    const d = s.when && new Date(s.when), day = d && `${WEEKDAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
    const head = `${s.code ? `<b class="code">${esc(s.code)}</b>` : ''}<h2>${esc(s.name)}</h2><span class="count">${list.length} đề</span>${d ? `<span class="when">${icon('calendar')}${s.past ? `Đã thi ${day}` : `Thi ${hhmm(s.when)}, ${day}`}</span>` : ''}`;
    const folded = s.past && !want.length && state.show === 'all' && !list.some(({ id }) => id === running?.examId);
    return `<details class="subject"${folded ? '' : ' open'}><summary>${head}${icon('right')}</summary><ul>${list.map(row).join('')}</ul></details>`;
  }).join('');
  return html || `<p class="empty">${state.exams.length ? 'Không có đề nào khớp. Thử gõ mã môn, ví dụ IT3090.' : 'Chưa có đề nào.'}</p>`;
}
function viewHome() {
  const recent = store.history().slice(-6).reverse().map((a) => `<li><a href="#/ket-qua/${esc(a.id)}"><span>${esc([subjectCode(a), a.title].filter(Boolean).join(' '))}: ${attemptLine(a)}<small>${dayMonth(a.startedAt)}, ${hhmm(a.startedAt)}</small></span></a></li>`).join('');
  view.innerHTML = `<h1 class="home-title">Đề thi của tôi</h1><div class="columns"><div>${state.loadError ? `<p class="missing">${esc(state.loadError)}</p>` : ''}
      <div class="finder"><label class="search">${icon('search')}<span class="sr">Tìm đề</span><input type="search" id="find" placeholder="Tìm theo môn, mã môn hoặc tên đề" value="${esc(state.find)}"></label>
      <div class="filters" role="group" aria-label="Lọc đề">${Object.entries(FILTER_HOME).map(([k, t]) => `<button data-do="show" data-show="${k}" aria-pressed="${k === state.show}">${t}</button>`).join('')}</div></div>
      <div id="exams">${homeList()}</div></div>
    <aside class="side"><h2>Công cụ</h2><ul><li><a href="#/them-de">${icon('plus')} Thêm đề khác</a></li></ul><h2>Các lần thi gần đây</h2><ul>${recent || '<li class="muted">Chưa có lần nào.</li>'}</ul></aside></div>`;
}

function viewIntro(id) {
  const entry = findExam(id); if (!entry) return viewMissing('Không thấy đề này trên máy này.');
  const { exam, problems, own } = entry, s = settingsOf(exam), broken = problems.some((p) => p.level === 'error');
  const lost = own ? imageNames(exam).filter((n) => !imageIn(entry.images, n)) : [];
  const start = running
    ? `<p>${running.examId === id ? 'Bạn đang làm dở đề này.' : `Bạn đang làm dở đề “${esc(running.title)}”. Nộp bài đó xong mới bắt đầu đề khác được.`}</p><div class="row"><a class="btn" href="#/thi">Làm tiếp bài dở</a></div>`
    : `<div class="row"><button class="btn" data-do="start"${broken ? ' disabled' : ''}>Bắt đầu bài thi ${icon('go')}</button></div>`;
  view.innerHTML = `${examTabs(id, 'exam')}${crumbs(['Đề thi', '#/'], [exam.subject || 'Đề khác', '#/'], [exam.title])}
    <section class="timed"><h2>“${esc(exam.title)}” là bài thi có giới hạn thời gian (<span id="minutes-shown">${exam.minutes}</span> phút)</h2>
      <p>Đề có ${exam.questions.length} câu. Đồng hồ chạy ngay khi bạn bấm nút dưới đây và không dừng lại, kể cả khi bạn tải lại hay đóng trang. Hết giờ thì bài tự nộp.</p>
      <ul id="rules"></ul>${start}</section>
    ${exam.note ? `<p class="muted" style="margin-top:20px">${inline(exam.note)}</p>` : ''}
    ${problems.length || lost.length ? `<ul class="problems">${problemList(problems)}${lost.map((n) => `<li class="warn"><b>Thiếu hình</b> ${esc(n)}</li>`).join('')}</ul>` : ''}
    ${running ? '' : `<details class="options"><summary>Chỉnh cách thi cho lần này</summary><div class="fields">
      <label>Thời gian <input type="number" id="opt-minutes" min="1" max="600" value="${exam.minutes}"> phút</label>
      <label>Câu trên mỗi trang <select id="opt-page">${[...new Set([0, 1, 5, 10, 20, s.perPage])].sort((a, b) => a - b).map((n) => `<option value="${n}"${n === s.perPage ? ' selected' : ''}>${n ? `${n} câu` : 'Cả đề một trang'}</option>`).join('')}</select></label>
      <label><input type="checkbox" id="opt-send"${s.needSend ? ' checked' : ''}> Phải bấm “Gửi” ở từng câu thì câu đó mới tính</label>
      <label><input type="checkbox" id="opt-resend"${s.allowResend ? ' checked' : ''}> Gửi rồi vẫn đổi được đáp án</label></div></details>`}
    ${own ? `<div class="row" style="margin-top:28px"><button class="btn plain small" data-do="download-exam">Tải file đề về</button>${running?.examId === id ? '' : '<button class="btn danger small" data-do="remove-exam">Xóa đề này</button>'}</div>` : ''}`;
  drawRules(running ?? s);
}
function drawRules(s) {
  const el = $('#rules'); if (!el) return;
  el.innerHTML = [
    s.needSend ? (s.allowResend ? 'Chọn đáp án rồi bấm “Gửi” ở câu đó. Chưa bấm thì câu đó không được tính. Gửi rồi vẫn đổi và gửi lại được.' : 'Chọn đáp án rồi bấm “Gửi” ở câu đó. Chưa bấm thì câu đó không được tính, bấm rồi thì không đổi được nữa.') : 'Chọn đáp án là được lưu ngay, đổi lúc nào cũng được.',
    findExam(route().arg)?.exam.questions.some((q) => q.fill) && 'Câu điền đáp án thì gõ vào ô trống. Số lẻ gõ dấu chấm, ví dụ 2.5. Số hexa gõ cả 0x.',
    'Câu nào đoán thì bấm “? Đoán”. Câu nào nhớ sẵn đáp án vì đã xem đề rồi thì bấm “* Nhớ sẵn”. Hai dấu này không ảnh hưởng tới điểm.',
  ].filter(Boolean).map((t) => `<li>${t}</li>`).join('');
}
const readSettings = (exam) => { const s = settingsOf(exam), m = parseInt($('#opt-minutes')?.value, 10); return { minutes: m > 0 ? Math.min(m, 600) : exam.minutes, perPage: Number($('#opt-page')?.value ?? s.perPage), needSend: $('#opt-send')?.checked ?? s.needSend, allowResend: $('#opt-resend')?.checked ?? s.allowResend }; };

const pagesOf = (exam, per) => { const n = exam.questions.length, size = per || n || 1; return Array.from({ length: Math.max(1, Math.ceil(n / size)) }, (_, p) => ({ from: p * size, to: Math.min(n, (p + 1) * size) })); };
const sectionOf = (exam, i) => exam.sections.filter((s) => s.at <= i).at(-1)?.title || '';

function viewExam() {
  if (!running) return go('#/', true);
  const entry = current(), { exam } = entry, pages = pagesOf(exam, running.perPage);
  running.page = Math.min(running.page, pages.length - 1);
  const p = pages[running.page], pic = pictureOf(entry);
  const label = ({ from, to }) => (to - from === 1 ? `Câu ${exam.questions[from].no}` : `Câu ${exam.questions[from].no}–${exam.questions[to - 1].no}`);
  const pager = (cls) => (pages.length < 2 ? '' : `<div class="pager ${cls}"><button class="btn plain" data-do="page" data-page="${running.page - 1}"${running.page ? '' : ' disabled'}>${icon('left')} Trang trước</button><button class="btn plain" data-do="page" data-page="${running.page + 1}"${running.page < pages.length - 1 ? '' : ' disabled'}>Trang sau ${icon('right')}</button></div>`);
  let html = '', shown = null;
  for (let i = p.from; i < p.to; i++) {
    const section = sectionOf(exam, i);
    if (section && section !== shown) { html += `<h2 class="page-title"${shown === null ? '' : ' style="margin-top:48px"'}>${inline(section)}</h2>`; shown = section; }
    html += questionCard(exam.questions[i], i, pic);
  }
  view.innerHTML = `${crumbs(['Đề thi', '#/'], [exam.subject || 'Đề khác', '#/'], [exam.title])}
    <div class="sequence">${pages.length > 20 ? `<p>Trang ${running.page + 1}/${pages.length}</p>` : `<ol aria-label="Các trang của đề">${pages.map((x, k) => `<li><button data-do="page" data-page="${k}" title="${label(x)}" aria-label="${label(x)}"${k === running.page ? ' aria-current="page"' : ''}>${pages.length > 1 && x.to - x.from === 1 ? exam.questions[x.from].no : icon('pencil')}</button></li>`).join('')}</ol>`}${pager('')}</div>
    <div class="exam-body"><div>${shown ? '' : `<h2 class="page-title">${esc(exam.title)}</h2>`}${html}${pager('bottom')}
      ${running.page === pages.length - 1 ? '<div class="row" style="margin-top:44px"><button class="btn" data-do="ask-finish">Kết thúc bài thi</button></div>' : ''}</div>
      ${boardBox('', '', legend())}</div>`;
  drawBoard();
}

function questionCard(q, i, pic) {
  const a = running.answers[i] || {}, off = locked(a), many = !q.fill && q.answer.length > 1;
  return `<section class="problem" id="cau-${i}" data-i="${i}" aria-labelledby="t${i}"><h3 class="problem-header" id="t${i}">Câu ${q.no}</h3>
    <p class="problem-progress">(tối đa ${num(q.points)} điểm${many ? ', chọn nhiều phương án' : q.fill ? ', điền đáp án' : ''})</p><div class="stem">${blocks(q.stem, pic)}</div>
    ${q.fill ? `<div class="blank${a.sent && a.sent === a.pick ? ' sent' : ''}"><label for="c${i}">Đáp án</label><input type="text" id="c${i}" value="${esc(a.pick)}" maxlength="100" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"${off ? ' disabled' : ''}></div>` : `<fieldset><legend class="sr">Phương án câu ${q.no}</legend>${q.options.map((o) => `<div class="field${a.sent?.includes(o.key) && a.sent === a.pick ? ' sent' : ''}"><input type="${many ? 'checkbox' : 'radio'}" name="c${i}" id="c${i}${o.key}" value="${o.key}"${a.pick?.includes(o.key) ? ' checked' : ''}${off ? ' disabled' : ''}><label class="label" for="c${i}${o.key}"><b>${o.key}.</b><div>${blocks(o.text, pic)}</div></label></div>`).join('')}</fieldset>`}
    <div class="action">${running.needSend ? `<button class="btn" data-do="send"${!a.pick || a.pick === a.sent || off ? ' disabled' : ''}>Gửi</button>` : ''}
      <button class="link" data-do="clear"${a.pick && !off ? '' : ' hidden'}>${q.fill ? 'Xóa' : 'Bỏ chọn'}</button>
      <div class="marks"><button class="mark" data-do="mark" data-mark="?" aria-pressed="${a.mark === '?'}">? Đoán</button><button class="mark" data-do="mark" data-mark="*" aria-pressed="${a.mark === '*'}">* Nhớ sẵn</button></div></div>
    ${noteOf(a)}</section>`;
}
const noteOf = (a) => {
  if (!running.needSend || !a?.pick && !a?.sent) return '';
  if (a.sent && a.sent === a.pick) return `<p class="note">Đã gửi câu trả lời.${running.allowResend ? '' : ' Không đổi được nữa.'}</p>`;
  return `<p class="note warn">${a.sent ? `Đang tính ${esc(a.sent)}. Bấm “Gửi” để đổi${a.pick ? ` sang ${esc(a.pick)}` : ''}.` : 'Chưa gửi. Bấm “Gửi” thì câu này mới được tính.'}</p>`;
};
// On a narrow screen the board is folded under the timer bar and closes again after a jump.
const narrow = matchMedia('(max-width:1000px)');
const boardBox = (title, cells, notes) => `<aside class="board" aria-label="Bảng câu hỏi"><details${narrow.matches ? '' : ' open'}><summary id="board-count">${title}</summary><ol id="board">${cells}</ol>${notes}</details></aside>`;
const foldBoard = () => { const d = $('.board details'); if (d && narrow.matches) d.open = false; };
narrow.addEventListener('change', () => { const d = $('.board details'); if (d) d.open = !narrow.matches; });
const legend = () => `<ul class="legend"><li><span class="cell"></span>Chưa làm</li>${running.needSend ? '<li><span class="cell picked"></span>Đã chọn, chưa gửi</li>' : ''}<li><span class="cell done"></span>${running.needSend ? 'Đã gửi' : 'Đã chọn'}</li><li><span class="cell"><sup>?</sup></span>Đoán</li><li><span class="cell"><sup>*</sup></span>Nhớ sẵn đáp án</li></ul>`;

function drawBoard() {
  const { exam } = current(), done = exam.questions.filter((_, i) => givenOf(running, i)).length;
  $('#board-count').textContent = `${running.needSend ? 'Đã gửi' : 'Đã làm'} ${done}/${exam.questions.length} câu`;
  $('#board').innerHTML = exam.questions.map((q, i) => {
    const a = running.answers[i], cls = unsentOf(running, i) ? 'picked' : givenOf(running, i) ? 'done' : '';
    const say = [cls === 'picked' ? 'đã chọn, chưa gửi' : cls ? (running.needSend ? 'đã gửi' : 'đã chọn') : 'chưa làm', a?.mark === '?' ? 'đoán' : a?.mark === '*' ? 'nhớ sẵn' : ''].filter(Boolean).join(', ');
    return `<li><button class="cell ${cls}" data-do="jump" data-i="${i}" aria-label="Câu ${q.no}, ${say}">${q.no}${a?.mark ? `<sup>${a.mark}</sup>` : ''}</button></li>`;
  }).join('');
}

/** Redraw one question in place, keeping the keyboard focus where it was. */
function redraw(i) {
  const card = $(`#cau-${i}`), active = document.activeElement, focus = card?.contains(active) ? (active.id ? `#${active.id}` : active.dataset.mark ? `[data-mark="${CSS.escape(active.dataset.mark)}"]` : `[data-do="${active.dataset.do}"]`) : null;
  if (!card) return;
  const entry = current(); card.outerHTML = questionCard(entry.exam.questions[i], i, pictureOf(entry));
  if (focus) { const el = $(focus, $(`#cau-${i}`)); if (el && !el.disabled && !el.hidden) el.focus({ preventScroll: true }); }
  drawBoard();
}

/** While somebody types, only the buttons, the note and the board change: the box itself must stay under the cursor. */
function refreshTyped(i) {
  const card = $(`#cau-${i}`), entry = current(), fresh = document.createElement('template');
  fresh.innerHTML = questionCard(entry.exam.questions[i], i, pictureOf(entry));
  $('.action', card).replaceWith($('.action', fresh.content)); $('.note', card)?.remove();
  const note = $('.note', fresh.content); if (note) card.append(note);
  drawBoard();
}

function viewConfirm() {
  if (!running) return go('#/', true);
  const { exam } = current(), all = exam.questions.map((q, i) => ({ q, i }));
  const unsent = all.filter(({ i }) => unsentOf(running, i)), blank = all.filter(({ i }) => !givenOf(running, i) && !unsentOf(running, i));
  const links = (list) => list.map(({ q, i }) => `<a href="#/thi" data-do="jump" data-i="${i}">${q.no}</a>`).join(', ');
  view.innerHTML = `${crumbs(['Đề thi', '#/'], [exam.title, '#/thi'], ['Kết thúc bài thi'])}
    <section class="timed"><h2>Bạn có chắc muốn nộp bài thi này không?</h2>
      <p>${running.needSend ? 'Đã gửi' : 'Đã làm'} ${all.filter(({ i }) => givenOf(running, i)).length}/${all.length} câu.${running.needSend ? ' Kiểm tra lại là bạn đã bấm “Gửi” ở mọi câu muốn được tính điểm.' : ''}</p>
      ${unsent.length ? `<p class="late">Đã chọn mà chưa gửi (${unsent.length} câu): ${links(unsent)}</p>` : ''}${blank.length ? `<p>Chưa làm (${blank.length} câu): ${links(blank)}</p>` : ''}
      <p>Nộp rồi thì không làm tiếp được nữa. Điểm, đáp án và lời giải hiện ra ngay.</p>
      <div class="row"><button class="btn" data-do="finish">Có, nộp bài thi</button><a class="btn plain" href="#/thi">Không, tôi muốn làm tiếp</a></div></section>
    <p class="muted" style="margin-top:20px">Vào nhầm, hay muốn để lúc khác thi? <button class="link" data-do="discard">Hủy lần thi này</button>, không chấm điểm và không hiện đáp án.</p>`;
}

function viewResult(id) {
  const a = store.history().find((x) => x.id === id) ?? (state.unsaved?.id === id ? state.unsaved : null); if (!a) return viewMissing('Không thấy kết quả này trên máy này.');
  const entry = findExam(a.examId);
  const head = `${examTabs(a.examId, 'results')}${crumbs(['Đề thi', '#/'], [a.title, `#/de/${a.examId}`], [`Kết quả ${dayMonth(a.startedAt)}`])}`;
  const g = gradeAgain(a), { score, max } = g ?? a, message = g ? resultText(entry.exam, a) : a.message;
  const marks = g && [g.guessed.total && `Đoán ${g.guessed.total} câu, trúng ${g.guessed.right}.`, g.known.total && `Nhớ sẵn ${g.known.total} câu, đúng ${g.known.right}. Không tính các câu này thì đúng ${g.fresh.right}/${g.fresh.total}.`].filter(Boolean).join(' ');
  const late = g ? g.rows.filter((r) => r.unsent) : [];
  view.innerHTML = `${head}<section class="timed"><h2 class="${a.timeout ? 'late' : 'ok'}">${a.timeout ? `Hết giờ, bài tự nộp lúc ${hhmm(a.finishedAt)}` : `Bạn đã nộp bài thi lúc ${hhmm(a.finishedAt)}`}</h2>
      <p class="score"><strong>${num(score)}/${num(max)}</strong><span>${max ? `Quy ra thang 10: ${outOfTen({ score, max })}` : 'Đề chưa có đáp án nên chưa chấm được'}</span><span>Làm trong ${span(a.finishedAt - a.startedAt)}</span></p>
      ${g ? `<p>Đúng ${g.right}, sai ${g.wrong}, bỏ trống ${g.blank}${g.nokey ? `, chưa có đáp án ${g.nokey}` : ''}. ${marks}</p>` : ''}
      ${late.length ? `<p class="late">Có ${late.length} câu đã chọn mà chưa bấm “Gửi” nên không được tính: ${late.map((r) => `câu ${r.q.no} (${r.q.fill ? 'điền' : 'chọn'} ${esc(r.unsent)})`).join(', ')}.</p>` : ''}
      ${entry?.exam.keyNote ? `<p>${inline(entry.exam.keyNote)}</p>` : ''}${a === state.unsaved ? '<p class="late">Trình duyệt không lưu được kết quả này. Chép đoạn dưới đây trước khi đóng trang.</p>' : ''}</section>
    <section class="copy-box"><h2>Đoạn để dán sang Ôn thi</h2><pre id="message">${esc(message)}</pre><button class="btn small" data-do="copy" data-from="#message">${icon('copy')} Chép</button></section>
    ${g ? `${a.print !== fingerprint(entry.exam) ? '<p class="note warn">Nội dung đề đã được sửa sau lần thi này, điểm và lời giải ở đây tính theo bản mới.</p>' : ''}${stats(entry.exam, g)}${review(entry, g)}` : `<p class="empty">${entry ? 'Đề đã đổi số câu sau lần thi này' : 'Đề này không còn trên máy'} nên chỉ xem lại được điểm.</p>`}
    <div class="row" style="margin-top:44px">${entry ? `<a class="btn" href="#/de/${esc(a.examId)}">Thi lại đề này</a>` : ''}<a class="btn plain" href="#/">Về danh sách đề</a><button class="btn danger" data-do="remove-result" data-id="${esc(id)}">Xóa kết quả này</button></div>`;
}

function stats(exam, g) {
  const read = (t) => exam.topicReview.find((x) => x.name === t.name)?.text;
  const table = (name, list, more) => (list.length ? `<div><h2>Điểm theo ${name.toLowerCase()}</h2><div class="table-wrap"><table><thead><tr><th>${name}</th><th>Đúng</th><th>Câu chưa đúng</th>${more ? '<th>Sai thì đọc lại</th>' : ''}</tr></thead><tbody>${list.map((t) => `<tr><td>${esc(t.name)}</td><td>${t.right}/${t.total}</td><td>${t.missed.map((r) => `<a href="#cau" data-do="jump-review" data-i="${r.i}">${r.q.no}</a>`).join(', ') || 'không có'}</td>${more ? `<td>${t.missed.length ? inline(more(t) ?? '') : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div></div>` : '');
  return g.topics.length || g.kinds.length ? `<section class="stats${exam.topicReview.length ? ' long' : ''}">${table('Chủ đề', g.topics, exam.topicReview.length ? read : null)}${table('Loại câu', g.kinds)}</section>` : '';
}

const FILTERS = { missed: ['Sai và bỏ trống', (r) => r.status === 'wrong' || r.status === 'blank'], guessed: ['Đã đoán', (r) => r.mark === '?'], all: ['Tất cả', () => true] };
function review(entry, g) {
  const has = (f) => g.rows.filter(FILTERS[f][1]).length;
  const on = state.filter && FILTERS[state.filter] ? state.filter : has('missed') ? 'missed' : 'all', list = g.rows.filter(FILTERS[on][1]), pic = pictureOf(entry);
  return `<div class="filters" role="group" aria-label="Lọc câu">${Object.keys(FILTERS).filter((f) => f !== 'guessed' || has(f)).map((f) => `<button data-do="filter" data-filter="${f}" aria-pressed="${f === on}">${FILTERS[f][0]} (${has(f)})</button>`).join('')}</div>
    <div class="exam-body review"><div>${list.map((r) => reviewCard(r, pic)).join('') || '<p class="empty">Không có câu nào.</p>'}</div>
    ${boardBox(`Đúng ${g.right}/${g.graded} câu`, g.rows.map((r) => `<li><button class="cell ${r.status === 'right' || r.status === 'wrong' ? r.status : ''}" data-do="jump-review" data-i="${r.i}" aria-label="Câu ${r.q.no}, ${{ right: 'đúng', wrong: 'sai', blank: 'bỏ trống', nokey: 'chưa có đáp án' }[r.status]}">${r.q.no}${r.mark ? `<sup>${r.mark}</sup>` : ''}</button></li>`).join(''),
      '<ul class="legend"><li><span class="cell right"></span>Đúng</li><li><span class="cell wrong"></span>Sai</li><li><span class="cell"></span>Bỏ trống</li></ul>')}</div>`;
}
function reviewCard({ i, q, given, unsent, mark, status }, pic) {
  const did = q.fill ? 'Bạn điền' : 'Bạn chọn', own = esc(given || unsent), want = esc(q.answer);
  const typed = (cls, text, tag) => `<div class="field ${cls}"><div class="label"><div>${text}</div><em class="tag">${tag}</em></div></div>`;
  const verdict = { right: ['ok', 'Đúng.'], wrong: ['bad', `Sai. ${did} ${own}, đáp án là ${want}.`], blank: ['warn', unsent ? `${did} ${own} mà chưa bấm “Gửi” nên không được tính. Đáp án là ${want}.` : `Bỏ trống. Đáp án là ${want}.`], nokey: ['warn', `Đề chưa có đáp án câu này.${given ? ` ${did} ${own}.` : ''}`] }[status];
  return `<section class="problem" id="xem-${i}" aria-labelledby="x${i}"><h3 class="problem-header" id="x${i}">Câu ${q.no}</h3><p class="problem-progress">(${num(status === 'right' ? q.points : 0)}/${num(q.points)} điểm${mark ? `, ${mark === '?' ? 'đoán' : 'nhớ sẵn đáp án'}` : ''}${q.topic ? `, ${esc(q.topic)}` : ''})</p>
    <div class="stem">${blocks(q.stem, pic)}</div><div>${q.fill ? (own ? typed(status === 'right' ? 'key' : 'miss', own, did) : '') + (want && status !== 'right' ? typed('key', want, 'Đáp án') : '') : q.options.map((o) => { const key = q.answer.includes(o.key), mine = (given || unsent).includes(o.key), cls = key ? 'key' : mine ? 'miss' : ''; return `<div class="field ${cls}"><div class="label"><b>${o.key}.</b><div>${blocks(o.text, pic)}</div>${key || mine ? `<em class="tag">${[key && 'Đáp án', mine && 'Bạn chọn'].filter(Boolean).join(', ')}</em>` : ''}</div></div>`; }).join('')}</div>
    <p class="note ${verdict[0]}">${verdict[1]}</p>${q.explain || q.review ? `<div class="explain">${q.explain ? `<h4>Lời giải</h4>${blocks(q.explain, pic)}` : ''}${q.review ? `<p class="back">Đọc lại: ${inline(q.review)}</p>` : ''}</div>` : ''}</section>`;
}

function viewResults(id) {
  const entry = findExam(id), list = store.history().filter((a) => a.examId === id).reverse(), title = entry?.exam.title || list[0]?.title;
  if (!title) return viewMissing('Không thấy đề này trên máy này.');
  view.innerHTML = `${examTabs(id, 'results')}${crumbs(['Đề thi', '#/'], [title, `#/de/${id}`], ['Kết quả'])}
    ${list.length ? `<div class="table-wrap"><table><thead><tr><th>Ngày thi</th><th>Bắt đầu</th><th>Xong</th><th>Điểm</th><th>Thang 10</th><th></th></tr></thead><tbody>${list.map((a) => `<tr><td>${dayMonth(a.startedAt)}</td><td>${hhmm(a.startedAt)}</td><td>${hhmm(a.finishedAt)}${a.timeout ? ' (hết giờ)' : ''}</td><td>${attemptLine(a).replace(' điểm', '')}</td><td>${outOfTen(scoreOf(a))}</td><td><a href="#/ket-qua/${esc(a.id)}">Xem lại</a></td></tr>`).join('')}</tbody></table></div>` : `<p class="empty">Chưa thi lần nào. <a href="#/de/${esc(id)}">Vào thi</a></p>`}`;
}
const viewMissing = (text) => { view.innerHTML = `<h1 class="home-title">${esc(text)}</h1><a class="btn" href="#/">Về danh sách đề</a>`; };

/* ---------- Adding an exam ---------- */

const problemList = (problems) => problems.map((p) => `<li class="${p.level}"><b>${p.level === 'error' ? 'Phải sửa' : 'Nên xem lại'}, dòng ${p.line}:</b> ${esc(p.message)}</li>`).join('');
let draft = null; // { text, images, exam, problems }

function viewAdd() {
  draft = null;
  view.innerHTML = `${crumbs(['Đề thi', '#/'], ['Thêm đề'])}<div class="steps">
    <section><h2>1. Nhờ Claude soạn file đề</h2><p>Chép câu lệnh dưới đây, gửi cho Claude kèm đề và đáp án của bạn (PDF, ảnh hoặc Word). Claude trả lại một file <b>.txt</b> đúng dạng web đọc được. Đề có hình thì lấy thêm các file hình.</p>
      <div class="row"><button class="btn" data-do="copy" data-from="#prompt">${icon('copy')} Chép câu lệnh</button><a class="btn plain" href="exams/mau.txt" download="de-mau.txt">Tải file mẫu</a></div>
      <details><summary>Xem câu lệnh</summary><pre id="prompt">${esc(claudePrompt)}</pre></details></section>
    <section><h2>2. Chọn file đề</h2><p>Trang chỉ đếm câu và báo chỗ thiếu, không hiện nội dung, nên bạn không bị lộ đề trước khi thi.</p>
      <div class="drop" id="drop"><input type="file" id="files" class="sr" multiple accept=".txt,.md,text/plain,image/*"><label class="btn" for="files">Chọn file</label><p class="muted" style="margin-top:10px">hoặc kéo file .txt và các file hình vào đây</p></div>
      <details><summary>Không có file, dán chữ vào đây</summary><textarea id="paste" aria-label="Nội dung đề" spellcheck="false"></textarea><div class="row"><button class="btn plain" data-do="check-paste">Đọc đoạn vừa dán</button></div></details>
      <div id="report" aria-live="polite"></div></section></div>`;
}
function readDraft(text, images = {}) {
  const { exam, problems } = parseExam(text), missing = imageNames(exam).filter((n) => !imageIn(images, n)), broken = problems.some((p) => p.level === 'error');
  draft = { text, images, exam, broken };
  const answered = exam.questions.filter((q) => q.answer).length;
  $('#report').innerHTML = `<div class="copy-box"><h2>${esc(exam.title)}</h2><p>${esc(exam.subject || 'Chưa ghi môn')}: ${exam.questions.length} câu, ${exam.minutes} phút, ${answered === exam.questions.length ? 'đủ đáp án' : `có đáp án ${answered} câu`}.</p>
    ${problems.length || missing.length ? `<ul class="problems">${problemList(problems)}${missing.map((n) => `<li class="warn"><b>Thiếu hình:</b> ${esc(n)}. Chọn lại, lần này chọn cả file .txt và hình.</li>`).join('')}</ul>` : ''}
    <div class="row"><button class="btn" data-do="save-exam"${broken || !exam.questions.length ? ' disabled' : ''}>Lưu đề vào máy này</button></div></div>`;
}
const readAs = (file, how) => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => fail(r.error); r[how](file); });
async function takeFiles(files) {
  const list = [...files], text = list.find((f) => /\.(txt|md)$/i.test(f.name) || f.type === 'text/plain'), pics = list.filter((f) => f.type.startsWith('image/'));
  if (!text && !(draft && pics.length)) return toast('Cần chọn một file .txt chứa đề.');
  const images = text ? {} : { ...draft.images };
  for (const f of pics) images[f.name.normalize('NFC')] = await readAs(f, 'readAsDataURL');
  readDraft(text ? await readAs(text, 'readAsText') : draft.text, images);
}
function saveDraft() {
  if (!draft || draft.broken) return;
  const id = `rieng-${Date.now().toString(36)}`, used = imageNames(draft.exam).flatMap((n) => [n, n.split('/').at(-1)]), images = Object.fromEntries(Object.entries(draft.images).filter(([n]) => used.includes(n)));
  if (!store.addExam({ id, text: draft.text, images, addedAt: Date.now() })) return toast('Trình duyệt hết chỗ lưu. Xóa bớt đề cũ hoặc giảm dung lượng hình.', 7000);
  loadExams().then(() => go(`#/de/${id}`));
}

/* ---------- Small helpers ---------- */

let toastTimer;
function toast(text, ms = 3500) { const el = $('#toast'); el.innerHTML = `<div>${esc(text)}</div>`; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.innerHTML = ''; }, ms); }
function ask({ title, text, yes, run }) {
  const d = document.createElement('dialog');
  d.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row"><button class="btn plain" value="no">Thôi</button><button class="btn danger" value="yes">${esc(yes)}</button></div>`;
  d.addEventListener('click', (e) => { const v = e.target.closest('button')?.value; if (!v) return; d.close(); d.remove(); if (v === 'yes') run(); });
  d.addEventListener('cancel', () => d.remove());
  document.body.append(d); d.showModal();
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); } catch {
    const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove();
    if (!ok) return toast('Trình duyệt không cho chép. Bôi đen rồi bấm Ctrl+C.');
  }
  toast('Đã chép.');
}
const scrollTo = (id) => { foldBoard(); $(id)?.scrollIntoView({ block: 'start', behavior: 'instant' }); };

/* ---------- Router and events ---------- */

function go(hash, replace = false) { if (location.hash === hash) render(); else if (replace) location.replace(hash); else location.hash = hash; }
const route = () => { let h = location.hash; try { h = decodeURIComponent(h); } catch { /* keep it as typed */ } const [, name = '', arg = ''] = h.split('/'); return { name, arg }; };
let pendingJump = null, lastRoute = null;
function render() {
  const { name, arg } = route();
  if (running && left() <= 0) { finish(true); return; }
  document.title = running ? `${countdown(left())} · ${running.title}` : 'Thi thử';
  const routes = { '': viewHome, de: () => viewIntro(arg), thi: viewExam, nop: viewConfirm, 'ket-qua': () => viewResult(arg), 'ket-qua-de': () => viewResults(arg), 'them-de': viewAdd };
  (routes[name] ?? viewHome)();
  drawStatus();
  const here = `${name}/${arg}`;
  if (here !== lastRoute) { window.scrollTo({ top: 0, behavior: 'instant' }); if (lastRoute !== null) view.focus({ preventScroll: true }); }
  lastRoute = here;
  if (pendingJump !== null && name === 'thi') { const i = pendingJump; pendingJump = null; jump(i); }
}
function jump(i) {
  const pages = pagesOf(current().exam, running.perPage), p = pages.findIndex((x) => i >= x.from && i < x.to);
  if (p !== running.page) { running.page = p; save(); viewExam(); }
  scrollTo(`#cau-${i}`);
}

const actions = {
  start() { const id = route().arg; start(id, readSettings(findExam(id).exam)); },
  more(b) { const p = $('.exam-timer .more'); p.hidden = !p.hidden; b.textContent = p.hidden ? 'Xem thêm' : 'Thu gọn'; b.setAttribute('aria-expanded', String(!p.hidden)); },
  'toggle-clock'() { store.savePrefs({ hideClock: !store.prefs().hideClock }); drawStatus(); },
  'ask-finish'() { go('#/nop'); },
  finish() { finish(); },
  discard() { ask({ title: 'Hủy lần thi này?', text: 'Các câu đã làm sẽ mất. Trang không chấm điểm và không hiện đáp án.', yes: 'Hủy lần thi', run: () => { if (!running) return; running = null; store.saveRunning(null); $('#toast').innerHTML = ''; go('#/'); } }); },
  page(b) { running.page = Number(b.dataset.page); save(); viewExam(); window.scrollTo({ top: 0, behavior: 'instant' }); },
  jump(b, e) { e.preventDefault(); const i = Number(b.dataset.i); if (location.hash === '#/thi') jump(i); else { pendingJump = i; go('#/thi'); } },
  send(b) { const i = Number(b.closest('.problem').dataset.i), a = answer(i); if (!a.pick || locked(a)) return; a.sent = a.pick; save(); redraw(i); },
  clear(b) { const i = Number(b.closest('.problem').dataset.i), a = answer(i); if (locked(a)) return; a.pick = ''; a.sent = ''; save(); redraw(i); },
  mark(b) { const i = Number(b.closest('.problem').dataset.i), a = answer(i); a.mark = a.mark === b.dataset.mark ? '' : b.dataset.mark; save(); redraw(i); },
  show(b) { state.show = b.dataset.show; $$('.finder button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); $('#exams').innerHTML = homeList(); },
  filter(b) { state.filter = b.dataset.filter; const y = scrollY; render(); window.scrollTo({ top: y, behavior: 'instant' }); },
  'jump-review'(b, e) { e.preventDefault(); if (!$(`#xem-${b.dataset.i}`)) { state.filter = 'all'; render(); } scrollTo(`#xem-${b.dataset.i}`); },
  copy(b) { copy($(b.dataset.from).textContent); },
  'remove-result'(b) { ask({ title: 'Xóa kết quả này?', text: 'Điểm và bài làm của lần thi này sẽ mất, không lấy lại được.', yes: 'Xóa', run: () => { store.removeResult(b.dataset.id); toast('Đã xóa kết quả.'); go('#/'); } }); },
  'remove-exam'() { const id = route().arg; ask({ title: 'Xóa đề này khỏi máy?', text: 'Điểm các lần đã thi vẫn còn, nhưng sẽ không xem lại được câu hỏi và lời giải.', yes: 'Xóa', run: () => { store.removeExam(id); loadExams().then(() => { toast('Đã xóa đề.'); go('#/'); }); } }); },
  'download-exam'() { const e = findExam(route().arg), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([e.text], { type: 'text/plain;charset=utf-8' })); a.download = `${e.exam.title}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  'check-paste'() { const t = $('#paste').value; if (t.trim()) readDraft(t, draft?.images); else toast('Chưa có chữ nào để đọc.'); },
  'save-exam': saveDraft,
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) actions[b.dataset.do]?.(b, e); });
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'files') { takeFiles(t.files).catch(() => toast('Không đọc được file này.')); t.value = ''; return; }
  if (t.id?.startsWith('opt-')) { const s = readSettings(findExam(route().arg).exam); $('#minutes-shown').textContent = s.minutes; drawRules(s); return; }
  const card = t.closest('.problem[data-i]');
  if (card && running && t.type !== 'text') { const i = Number(card.dataset.i), a = answer(i); if (locked(a)) return; a.pick = $$('input:checked', card).map((x) => x.value).sort().join(''); save(); redraw(i); }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'find') { state.find = e.target.value; $('#exams').innerHTML = homeList(); return; }
  const card = e.target.type === 'text' && running && e.target.closest('.problem[data-i]'); if (!card) return;
  const i = Number(card.dataset.i), a = answer(i); if (locked(a)) return;
  a.pick = e.target.value.trim(); save(); refreshTyped(i);
});
for (const type of ['dragover', 'dragleave', 'drop']) document.addEventListener(type, (e) => {
  const zone = $('#drop'); if (!zone) return;
  e.preventDefault(); zone.classList.toggle('over', type === 'dragover');
  if (type === 'drop' && e.dataTransfer.files.length) takeFiles(e.dataTransfer.files).catch(() => toast('Không đọc được file này.'));
});
// The same exam open in two tabs: follow whatever the other tab just saved.
window.addEventListener('storage', (e) => { if (e.key !== RUNNING_KEY && e.key !== null) return; const was = running?.id; running = store.running(); if (was && !running) go(store.history().some((a) => a.id === was) ? `#/ket-qua/${was}` : '#/'); else render(); });
window.addEventListener('hashchange', render);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
setInterval(tick, 250);
loadExams().then(render);
