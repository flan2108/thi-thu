// Walks through the site the way a student would, in a real browser.
//   node tests/flow.cjs                                    serves this folder on a free port
//   node tests/flow.cjs https://flan2108.github.io/thi-thu/  checks the live site
// Prints check names only, never the content of an exam.
process.env.TZ = 'Asia/Ho_Chi_Minh';
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const serve = () => new Promise((ready) => {
  const server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (file.endsWith(path.sep)) file += 'index.html';
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
  }).listen(0, () => ready([server, `http://localhost:${server.address().port}/`]));
});

let passed = 0; const failed = [];
const check = (name, ok, detail = '') => { if (ok) passed += 1; else { failed.push(name); console.log(`FAIL ${name} ${detail}`); } };
const same = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`);

(async () => {
  const { parseExam } = await import(path.join(ROOT, 'js/format.js'));
  const { grade, resultText, hhmm } = await import(path.join(ROOT, 'js/score.js'));
  const [server, local] = process.argv[2] ? [null, process.argv[2]] : await serve();
  const base = local.replace(/\/?$/, '/'), EXAM = 'it3160-1';
  const exam = parseExam(fs.readFileSync(path.join(ROOT, `exams/${EXAM}.txt`), 'utf8')).exam, n = exam.questions.length;
  const listed = JSON.parse(fs.readFileSync(path.join(ROOT, 'exams/index.json'), 'utf8')).map((id) => ({ id, ...parseExam(fs.readFileSync(path.join(ROOT, `exams/${id}.txt`), 'utf8')).exam }));
  const codeOf = (subject) => subject.match(/\(([^)]+)\)/)?.[1] ?? '', codes = [...new Set(listed.map((e) => codeOf(e.subject)).filter(Boolean))], [CODE] = codes;
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10), DATES = Object.fromEntries(codes.map((c, i) => [c, `${day(i + 2)} 07:00`])); // real dates pass, the tests should not notice
  const browser = await chromium.launch(), noise = [];

  // Every section gets a clean browser profile, so they can run side by side. ONLY="two tabs" runs one of them.
  const sections = [];
  const section = (name, run, options) => { if (!process.env.ONLY || name.includes(process.env.ONLY)) sections.push(() => runSection(name, run, options)); };
  async function runSection(name, run, { dates = DATES, ...options } = {}) {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, timezoneId: 'Asia/Ho_Chi_Minh', permissions: ['clipboard-read', 'clipboard-write'], ...options });
    context.setDefaultTimeout(process.argv[2] ? 15000 : 6000);
    await context.route('**/exams/lich-thi.json', (r) => r.fulfill({ json: dates }));
    const open = async (hash = '') => {
      const page = await context.newPage();
      page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) noise.push(`${name}: ${m.text()}`); });
      page.on('pageerror', (e) => noise.push(`${name}: ${e.message}`));
      page.on('response', (r) => { if (r.status() >= 400) noise.push(`${name}: ${r.status()} ${r.url()}`); });
      await page.goto(base + hash); await page.waitForFunction(() => !document.querySelector('.loading')); return page;
    };
    try { await run(open, context); } catch (e) { check(`${name}: finished`, false, `${e.message.split('\n').slice(0, 4).join(' | ')} ${e.stack.match(/flow\.cjs:\d+/g)?.at(-1) ?? ''}`); }
    await context.close(); console.log(`done: ${name}`);
  }
  const ids = (page) => page.$$eval('.subject[open] .exam-row h3 a', (e) => e.map((x) => x.getAttribute('href').split('/').at(-1)));
  const enter = (page) => page.click(`.exam-row .btn[href="#/de/${EXAM}"]`);
  const Q = (i) => `#cau-${i}`;
  const pick = (page, i, key) => page.click(`${Q(i)} label[for="c${i}${key}"]`);
  const send = async (page, i, key) => { await pick(page, i, key); await page.click(`${Q(i)} [data-do=send]`); };
  const start = async (page) => { await page.click('[data-do=start]'); await page.waitForSelector('#board .cell', { state: 'attached' }); };
  const submit = async (page) => { await page.click('.turn-in'); await page.click('[data-do=finish]'); await page.waitForSelector('.score'); };
  const cell = (page, i) => page.$eval(`#board [data-i="${i}"]`, (e) => e.className.replace('cell', '').trim() + (e.querySelector('sup')?.textContent ?? ''));
  const saved = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(`thi-thu:${k}`)), key);
  const wrong = (i) => exam.questions[i].options.find((o) => !exam.questions[i].answer.includes(o.key)).key;
  const right = (i) => exam.questions[i].answer;

  section('sit the exam', async (open) => {
    const page = await open();
    same('home lists every exam by subject, the sample last', await ids(page), [...codes.flatMap((c) => listed.filter((e) => codeOf(e.subject) === c)), ...listed.filter((e) => !codeOf(e.subject))].map((e) => e.id));
    await enter(page); await page.waitForSelector('.timed');
    check('start page says how long', (await page.textContent('.timed h2')).includes(`${exam.minutes} phút`));
    check('no question is shown before the start', !(await page.textContent('main')).includes(exam.questions[0].stem.slice(0, 20)));
    const t0 = Date.now(); await start(page);
    same('all questions on one page', await page.$$eval('.problem', (e) => e.length), n);
    same('board has every question', await page.$$eval('#board .cell', (e) => e.length), n);
    const run = await saved(page, 'running');
    check('real start time is kept', Math.abs(run.startedAt - t0) < 5000 && run.endsAt - run.startedAt === exam.minutes * 60000);
    check('no answer or topic leaks into the exam page', !(await page.textContent('main')).includes(exam.questions[0].explain.slice(0, 25)) && !(await page.content()).includes(exam.questions[0].explain.slice(0, 25)));
    check('pictures load', await page.$$eval('.problem img', (e) => Promise.all(e.map((x) => x.decode().then(() => x.naturalWidth > 50))).then((r) => r.length > 0 && r.every(Boolean))));

    await pick(page, 0, right(0));
    same('chosen, not sent', [await cell(page, 0), await page.textContent('#board-count')], ['picked', `Đã gửi 0/${n} câu`]);
    check('says it is not counted yet', (await page.textContent(`${Q(0)} .note`)).startsWith('Chưa gửi'));
    await page.click(`${Q(0)} [data-do=clear]`);
    same('choice can be cleared before sending', [await cell(page, 0), await page.$$eval(`${Q(0)} input:checked`, (e) => e.length)], ['', 0]);
    await send(page, 0, right(0));
    same('sent', [await cell(page, 0), await page.textContent('#board-count')], ['done', `Đã gửi 1/${n} câu`]);
    same('a sent answer is final', await page.$$eval(`${Q(0)} input, ${Q(0)} [data-do=send]`, (e) => e.every((x) => x.disabled)), true);
    await page.click(`${Q(0)} label[for="c0${wrong(0)}"]`, { force: true });
    same('clicking another option changes nothing', (await saved(page, 'running')).answers[0].pick, right(0));

    await send(page, 1, wrong(1)); await page.click(`${Q(1)} [data-mark="?"]`);
    await page.click(`${Q(2)} [data-mark="?"]`); await page.click(`${Q(2)} [data-mark="*"]`); await send(page, 2, right(2));
    same('marks', [await cell(page, 1), await cell(page, 2)], ['done?', 'done*']);
    await page.click(`${Q(1)} [data-mark="?"]`); same('a mark can be taken off after sending', await cell(page, 1), 'done');
    await page.click(`${Q(1)} [data-mark="?"]`);
    await pick(page, 3, right(3));

    await page.focus(`#c4${exam.questions[4].options[0].key}`); await page.keyboard.press('Space'); await page.keyboard.press('ArrowDown');
    same('keyboard: arrow keys move the choice and keep the focus', [(await saved(page, 'running')).answers[4].pick, await page.evaluate(() => document.activeElement.id)], ['B', 'c4B']);
    await page.keyboard.press('Tab'); same('keyboard: next stop is the send button', await page.evaluate(() => document.activeElement.dataset.do), 'send');
    await page.click(`${Q(4)} [data-do=clear]`);

    await page.reload(); await page.waitForSelector('#board .cell');
    same('everything is there after a reload', [await cell(page, 0), await cell(page, 1), await cell(page, 2), await cell(page, 3), await cell(page, 4)], ['done', 'done?', 'done*', 'picked', '']);
    same('the clock is not reset by a reload', (await saved(page, 'running')).endsAt, run.endsAt);

    for (const i of [n - 3, 0, n - 1]) {
      await page.click(`#board [data-i="${i}"]`);
      const { bar, top, head } = await page.evaluate((i) => ({ bar: document.querySelector('.exam-timer').getBoundingClientRect().top, top: document.querySelector('.exam-timer').getBoundingClientRect().bottom, head: document.querySelector(`#cau-${i} h3`).getBoundingClientRect() }), i);
      check(`jump to question ${i + 1}: timer bar at the top, heading visible below it`, Math.abs(bar) < 1 && head.top >= top && head.bottom < 768, JSON.stringify({ bar, top, head }));
    }

    await page.click('[data-do=toggle-clock]'); same('clock can be hidden', await page.$eval('.clock b', (e) => getComputedStyle(e).visibility), 'hidden');
    await page.click('[data-do=toggle-clock]');
    await page.click('.turn-in');
    const confirm = await page.textContent('.timed');
    check('confirm page counts', confirm.includes(`Đã gửi 3/${n} câu`) && confirm.includes('chưa gửi (1 câu): 4') && confirm.includes(`Chưa làm (${n - 4} câu)`));
    await page.click('.timed .late a'); await page.waitForSelector(Q(3));
    check('link on the confirm page goes to the question', await page.$eval(Q(3), (e) => { const r = e.getBoundingClientRect(); return r.top > 0 && r.top < 300; }));
    await submit(page);

    const done = (await saved(page, 'history'))[0], g = grade(exam, done);
    same('graded right', [g.right, g.wrong, g.blank, g.score], [2, 1, n - 3, 2]);
    check('score on screen', (await page.textContent('.score')).startsWith(`2/${n}`));
    check('unsent answer is pointed out', (await page.textContent('.timed .late')).includes('câu 4'));
    const message = await page.textContent('#message');
    same('text for the study chat', message, resultText(exam, done));
    check('text for the study chat: form', message.startsWith(`chấm bài ${exam.paperNo}: 1${right(0)} 2${wrong(1)}? 3${right(2)}* 4- `) && message.includes(`Bắt đầu ${hhmm(run.startedAt)}, xong ${hhmm(done.finishedAt)}`), message);
    await page.click('[data-do=copy]'); same('copy button', await page.evaluate(() => navigator.clipboard.readText()), message);
    same('running copy is gone', await saved(page, 'running'), null);
    same('timer bar is gone', await page.$$eval('.exam-timer', (e) => e.length), 0);
    same('review opens on the missed ones', await page.$$eval('.review .problem', (e) => e.length), n - 2);
    await page.click('[data-filter=all]'); same('review: all', await page.$$eval('.review .problem', (e) => e.length), n);
    await page.click('[data-filter=guessed]'); same('review: guessed', await page.$$eval('.review .problem', (e) => e.length), 1);
    await page.click('.stats td a >> nth=0'); check('a number in the topic table goes to that question', await page.$$eval('.review .problem', (e) => e.length) === n);
    same('right answers marked on every question', await page.$$eval('.review .problem', (e) => e.map((x) => [...x.querySelectorAll('.key b')].map((b) => b.textContent[0]).join(''))), exam.questions.map((q) => q.answer));
    same('topics and pages to read again', await page.$$eval('.stats table:first-of-type >> nth=0', () => 0).catch(() => 0) || await page.$eval('.stats table', (t) => [...t.tBodies[0].rows].map((r) => r.cells[0].textContent)), exam.topicReview.map((t) => t.name));

    await page.click('text=Về danh sách đề'); check('home shows the last score', (await page.textContent('.exam-row')).includes(`Đã thi 1 lần, gần nhất 2/${n} điểm`));
    await page.click('text=Thi lại'); await page.click('.tabs >> text=Kết quả'); await page.waitForSelector('tbody tr'); same('results tab', await page.$$eval('tbody tr', (e) => e.length), 1);
    await page.click('text=Xem lại'); await page.click('[data-do=remove-result]'); await page.click('dialog button[value=no]');
    same('delete can be called off', (await saved(page, 'history')).length, 1);
    await page.click('[data-do=remove-result]'); await page.click('dialog button[value=yes]'); await page.waitForSelector('.exam-row');
    same('result deleted', (await saved(page, 'history')).length, 0);
  });

  section('all answers right', async (open) => {
    const page = await open(`#/de/${EXAM}`); await start(page);
    for (let i = 0; i < n; i++) { for (const k of right(i)) await pick(page, i, k); await page.click(`${Q(i)} [data-do=send]`); }
    await submit(page); const text = await page.textContent('.score');
    check('full marks', text.startsWith(`${n}/${n}`) && text.includes('Quy ra thang 10: 10'), text);
    check('no blanks in the text', !(await page.textContent('#message')).includes('-'));
    same('nothing to review, so everything is shown', await page.$$eval('.review .problem', (e) => e.length), n);
  });

  section('time runs out', async (open, context) => {
    await context.clock.install({ time: new Date('2026-12-30T03:00:00Z') });
    const page = await open(`#/de/${EXAM}`); await start(page); await send(page, 0, right(0)); await pick(page, 1, right(1));
    same('clock starts full', (await page.textContent('.clock b')).startsWith('0:59:5') || (await page.textContent('.clock b')) === '1:00:00', true);
    await context.clock.fastForward((exam.minutes * 0.79) * 60000); check('normal bar until 20% is left', !(await page.$('.exam-timer.low')));
    await context.clock.fastForward((exam.minutes * 0.02) * 60000); check('bar turns dark at 20%', !!(await page.$('.exam-timer.low:not(.critical)')));
    check('and says how much is left', (await page.textContent('#toast')).startsWith('Còn 11 phút'), await page.textContent('#toast'));
    await context.clock.fastForward((exam.minutes * 0.15) * 60000); check('clock turns red at 5%', !!(await page.$('.exam-timer.critical')));
    await context.clock.fastForward((exam.minutes * 0.05) * 60000); await page.waitForSelector('.score');
    const done = (await saved(page, 'history'))[0];
    same('handed in by itself, with only what was sent', [done.timeout, done.finishedAt - done.startedAt, done.score], [true, exam.minutes * 60000, 1]);
    check('says so', (await page.textContent('.timed h2')).startsWith('Hết giờ')); same('no leftover time warning', await page.textContent('#toast'), '');
    check('10:00 to 11:00 Vietnam time in the text', (await page.textContent('#message')).includes('Bắt đầu 10:00, xong 11:00'));
  });

  section('time runs out while the page is closed', async (open, context) => {
    await context.clock.install({ time: new Date('2026-12-30T03:00:00Z') });
    const page = await open(`#/de/${EXAM}`); await start(page); await send(page, 0, right(0)); await page.close();
    await context.clock.fastForward(3 * 3600000);
    const again = await open(); await again.waitForSelector('.score');
    const done = (await saved(again, 'history'))[0];
    same('handed in at the deadline, not at reopening', [done.timeout, done.finishedAt - done.startedAt, done.score], [true, exam.minutes * 60000, 1]);
  });

  section('other ways to sit it', async (open) => {
    const page = await open(`#/de/${EXAM}`); await page.click('.options summary');
    await page.fill('#opt-minutes', '25'); await page.selectOption('#opt-page', '5'); await page.uncheck('#opt-send');
    check('start page follows the settings', (await page.textContent('#minutes-shown')) === '25' && (await page.textContent('#rules')).includes('Chọn đáp án là được lưu ngay'));
    await start(page);
    const run = await saved(page, 'running'); same('25 minutes', run.endsAt - run.startedAt, 25 * 60000);
    same('five on a page, a tab for each page', [await page.$$eval('.problem', (e) => e.length), await page.$$eval('.sequence ol button', (e) => e.length)], [5, Math.ceil(n / 5)]);
    same('no send button', await page.$$eval('[data-do=send]', (e) => e.length), 0);
    await pick(page, 0, wrong(0)); await pick(page, 0, right(0)); same('choosing is enough, and can change', await cell(page, 0), 'done');
    await page.click(`#board [data-i="${n - 1}"]`); check('board jumps across pages', !!(await page.$(Q(n - 1))) && !(await page.$(Q(0))));
    await pick(page, n - 1, right(n - 1)); await page.reload(); await page.waitForSelector(Q(n - 1));
    await page.click('.sequence li:first-child button'); same('first page kept its answer', await page.$$eval(`${Q(0)} input:checked`, (e) => e.map((x) => x.value)), [right(0)]);
    await page.click('.pager >> text=Trang sau >> nth=0'); check('next page', !!(await page.$(Q(5))));
    await submit(page); check('score', (await page.textContent('.score')).startsWith(`2/${n}`));

    await page.goto(`${base}#/de/${EXAM}`); await page.click('.options summary'); await page.check('#opt-resend'); await start(page);
    await send(page, 0, wrong(0)); await pick(page, 0, right(0));
    same('changed after sending: old one still counts', [await cell(page, 0), (await page.textContent(`${Q(0)} .note`)).startsWith(`Đang tính ${wrong(0)}`)], ['picked', true]);
    await page.click(`${Q(0)} [data-do=send]`); await submit(page); check('the last one sent counts', (await page.textContent('.score')).startsWith(`1/${n}`));
  });

  const OWN = '# Đề riêng <b>x</b>\nMôn: Thử (TT1)\nThời gian: 7 phút\nBài: 9\n\nCâu 1. Xem hình.\n![hình một](hinh 1.png)\nA. một\nB. hai\nĐáp án: B\nChủ đề: Hình\n\nCâu 2. Chọn hai.\nA. a\nB. b\nC. c\nĐáp án: A, C\nĐiểm: 2\n';
  const asFile = (name, text, mimeType = 'text/plain') => ({ name, mimeType, buffer: Buffer.from(text) });
  section('add an exam', async (open) => {
    const page = await open('#/them-de');
    await page.click('[data-do=copy]'); check('prompt for Claude is copied', (await page.evaluate(() => navigator.clipboard.readText())).startsWith('Chuyển đề thi'));
    await page.setInputFiles('#files', asFile('hong.txt', 'Thời gian: 5\nCâu 1. a\nA. 1\nĐáp án: C')); await page.waitForSelector('#report .error');
    check('a broken file cannot be saved, and says why', await page.isDisabled('[data-do=save-exam]') && (await page.textContent('#report')).includes('dòng 2'));
    await page.setInputFiles('#files', asFile('de.txt', OWN)); await page.waitForSelector('#report .warn');
    const report = await page.textContent('#report');
    check('report: counts, missing picture, no content', report.includes('2 câu, 7 phút, đủ đáp án') && report.includes('hinh 1.png') && !report.includes('Chọn hai'), report);
    await page.setInputFiles('#files', [{ name: 'hinh 1.png', mimeType: 'image/png', buffer: PNG }]); await page.waitForFunction(() => !document.querySelector('#report .warn'));
    await page.click('[data-do=save-exam]'); await page.waitForSelector('[data-do=start]');
    check('title is text, not HTML', (await page.textContent('.timed h2')).includes('Đề riêng <b>x</b>'));
    await start(page);
    check('own picture shows', await page.$eval('.problem img', (e) => e.decode().then(() => e.naturalWidth === 1)));
    check('own pictures are not copied into the running attempt', !JSON.stringify(await saved(page, 'running')).includes('base64'));
    await send(page, 0, 'B'); await pick(page, 1, 'C'); await pick(page, 1, 'A'); await page.click(`${Q(1)} [data-do=send]`);
    await page.goto(`${base}#/de/${(await saved(page, 'running')).examId}`); await page.waitForSelector('.timed');
    same('an exam being sat cannot be deleted', await page.$$eval('[data-do=remove-exam]', (e) => e.length), 0);
    await page.goto(`${base}#/de/${EXAM}`); await page.waitForSelector('.timed'); same('nor another one started', await page.$$eval('[data-do=start]', (e) => e.length), 0);
    await submit(page);
    same('several right answers, points per question', [(await page.textContent('.score')).startsWith('3/3'), (await page.textContent('#message')).startsWith('chấm bài 9: 1B 2AC Bắt đầu')], [true, true]);
    await page.reload(); await page.waitForSelector('.score'); check('still there after a reload', await page.$eval('.review, .stats', () => true));
    await page.click('text=Thi lại đề này'); const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-do=download-exam]')]);
    same('file can be taken back out', fs.readFileSync(await download.path(), 'utf8'), OWN);
    await page.click('[data-do=remove-exam]'); await page.click('dialog button[value=yes]'); await page.waitForSelector('.exam-row');
    same('exam deleted, result kept', [(await saved(page, 'exams')).length, (await saved(page, 'history')).length, await page.$$eval('.exam-row', (e) => e.length)], [0, 1, listed.length]);
    await page.click('.side a[href^="#/ket-qua/"]'); await page.waitForSelector('.score'); check('old result opens without the exam', (await page.textContent('main')).includes('không còn trên máy') && (await page.textContent('#message')).startsWith('chấm bài 9'));

    await page.goto(`${base}#/them-de`); await page.click('text=Không có file'); await page.fill('#paste', fs.readFileSync(path.join(ROOT, 'exams/mau.txt'), 'utf8')); await page.click('[data-do=check-paste]');
    check('pasted text works too', (await page.textContent('#report')).includes('4 câu, 5 phút, đủ đáp án') && await page.isEnabled('[data-do=save-exam]'));
  });

  section('fill-in answers', async (open) => {
    const page = await open('#/them-de');
    await page.click('text=Không có file'); await page.fill('#paste', '# Đề điền\nThời gian: 5\nBài: 8\n\nCâu 1. Mấy?\nĐiền: 56 | 0x38\nGiải thích: <i>vậy</i>\n\nCâu 2. Mấy?\nĐiền: 2.5\n\nCâu 3. Mấy?\nĐiền: 3\n\nCâu 4. Mấy?\nA. 1\nB. 2\nĐáp án: A\n'); await page.click('[data-do=check-paste]');
    check('report counts them as answered', (await page.textContent('#report')).includes('4 câu, 5 phút, đủ đáp án'));
    await page.click('[data-do=save-exam]'); await page.waitForSelector('[data-do=start]'); check('start page explains the box', (await page.textContent('#rules')).includes('gõ vào ô trống'));
    await start(page);
    const box = `${Q(0)} input`, button = `${Q(0)} [data-do=send]`;
    check('nothing to send yet, and the answer is not in the page', await page.isDisabled(button) && !(await page.content()).includes('0x38'));
    await page.click(box); await page.keyboard.type('0x3'); await page.keyboard.type('9'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Backspace');
    same('typing keeps the cursor', [await page.inputValue(box), await page.evaluate(() => [document.activeElement.id, document.activeElement.selectionStart])], ['0x9', ['c0', 2]]);
    same('typed, not sent', [await cell(page, 0), await page.isEnabled(button), (await page.textContent(`${Q(0)} .note`)).startsWith('Chưa gửi')], ['picked', true, true]);
    await page.click(`${Q(0)} [data-do=clear]`); same('can be emptied', [await page.inputValue(box), await cell(page, 0)], ['', '']);
    await page.click(box); await page.keyboard.type(' 0X0038 '); await page.reload(); await page.waitForSelector(box);
    same('still there after a reload', await page.inputValue(box), '0X0038');
    await page.click(button); same('sent is final', [await cell(page, 0), await page.isDisabled(box), (await saved(page, 'running')).answers[0].sent], ['done', true, '0X0038']);
    await page.click(`${Q(1)} input`); await page.keyboard.type('<b>"2"</b>'); await page.click(`${Q(1)} [data-do=send]`); await page.click(`${Q(1)} [data-mark="?"]`); // straight from the box to the button
    await page.fill(`${Q(2)} input`, '3'); await send(page, 3, 'A');
    await submit(page);
    check('score', (await page.textContent('.score')).startsWith('2/4'));
    check('text for the study chat', (await page.textContent('#message')).startsWith('chấm bài 8: 1"0X0038" 2"<b>\'2\'</b>"? 3- 4A Bắt đầu'), await page.textContent('#message'));
    await page.click('[data-filter=all]');
    same('review shows both answers as text', await page.$$eval('.review .problem', (e) => e.slice(0, 3).map((x) => [...x.querySelectorAll('.field')].map((f) => f.className.replace('field ', '') + ':' + f.textContent))), [['key:0X0038Bạn điền'], ['miss:<b>"2"</b>Bạn điền', 'key:2.5Đáp án'], ['miss:3Bạn điền', 'key:3Đáp án']]);
    await page.goto(`${base}#/`); await page.click('.exam-row:has-text("Đề điền") >> text=Thi lại'); await page.click('.options summary'); await page.check('#opt-resend'); await start(page);
    await page.fill(box, '1'); await page.click(button); await page.fill(box, '56'); check('changed after sending: old one still counts', (await page.textContent(`${Q(0)} .note`)).startsWith('Đang tính 1. Bấm “Gửi” để đổi sang 56'));
    await page.click(button); await submit(page); check('the last one sent counts', (await page.textContent('.score')).startsWith('1/4'));
  });

  section('finding an exam', async (open) => {
    const page = await open(), list = () => ids(page), of = (c) => listed.filter((e) => codeOf(e.subject) === c).map((e) => e.id), last = codes.at(-1);
    same('nearest real exam first', await page.$$eval('.subject .code', (e) => e.map((x) => x.textContent)), codes);
    await page.click('#find'); await page.keyboard.type(last.toLowerCase()); same('by subject code', await list(), of(last)); same('the box keeps the cursor', await page.evaluate(() => document.activeElement.id), 'find');
    await page.fill('#find', 'nhap mon tri tue'); same('by name, typed without accents', await list(), of('IT3160'));
    await page.fill('#find', 'lan 2 it3160'); same('words in any order', await list(), ['it3160-2']);
    await page.fill('#find', 'khong co de nay'); check('says so when nothing fits', (await page.textContent('#exams')).includes('Không có đề nào khớp'));
    await page.fill('#find', ''); await page.click('[data-show=done]'); same('nothing sat yet', await list(), []);
    await page.goto(`${base}#/de/${EXAM}`); await start(page); await submit(page); await page.goto(`${base}#/`); await page.waitForSelector('.exam-row');
    same('the filter stays on', [await list(), await page.getAttribute('[data-show=done]', 'aria-pressed')], [[EXAM], 'true']);
    await page.click('[data-show=todo]'); check('not sat yet', !(await list()).includes(EXAM) && (await list()).length === listed.length - 1);
    check('a recent result names its subject', (await page.textContent('.side a[href^="#/ket-qua/"]')).startsWith(`${CODE} `));
    await page.goto(`${base}#/them-de`); await page.click('text=Không có file'); await page.fill('#paste', `# Đề của mình\nMôn: ${listed.find((e) => codeOf(e.subject) === last).subject.replace(/\s*\(.*/, '')}\n\nCâu 1. Mấy?\nĐiền: 1\n`); await page.click('[data-do=check-paste]'); await page.click('[data-do=save-exam]'); await page.waitForSelector('[data-do=start]');
    await page.goto(`${base}#/`); await page.waitForSelector('#find'); await page.click('[data-show=all]'); same('an own exam joins its subject', [await page.$$eval('.subject', (e) => e.length), (await page.textContent(`.subject:has-text("${last}")`)).includes('Đề bạn thêm')], [codes.length + 1, true]);
  });

  section('subject already sat', async (open) => {
    const page = await open(), shown = () => page.$$eval('.subject', (e) => e.map((x) => [x.querySelector('.code')?.textContent ?? '', x.open]));
    same('goes to the end, folded, before the sample', await shown(), [...codes.slice(1).map((c) => [c, true]), [CODE, false], ['', true]]);
    check('says when it was', (await page.textContent('.subject:not([open]) summary')).includes('Đã thi'));
    await page.click('.subject:not([open]) summary'); check('opens with a click', await page.isVisible(`.exam-row a[href="#/de/${EXAM}"]`));
    await page.fill('#find', CODE); same('a search opens it', await shown(), [[CODE, true]]);
  }, { dates: { ...DATES, [CODE]: `${day(-1)} 07:00` } });

  section('no exam dates', async (open) => {
    const page = await open(); same('subjects in the order of the list', await page.$$eval('.subject .code', (e) => e.map((x) => x.textContent)), codes); same('and no date shown', await page.$$eval('.subject .when', (e) => e.length), 0);
  }, { dates: {} });

  section('two tabs', async (open) => {
    const a = await open(`#/de/${EXAM}`); await start(a); const b = await open('#/thi');
    await send(a, 0, right(0)); await b.waitForFunction(() => document.querySelector('#board .done')); same('work done in one tab shows in the other', await cell(b, 0), 'done');
    await send(b, 1, right(1)); await a.waitForFunction(() => document.querySelectorAll('#board .done').length === 2);
    await submit(a); await b.waitForSelector('.score'); same('one result', [(await saved(b, 'history')).length, (await saved(b, 'history'))[0].score], [1, 2]);
    await a.goto(`${base}#/de/${EXAM}`); await start(a); await b.waitForSelector('.exam-timer'); await b.goto(`${base}#/thi`); await b.waitForSelector(Q(0));
    await a.click('.turn-in'); await a.click('[data-do=discard]'); await a.click('dialog button[value=yes]'); await b.waitForSelector('.exam-row');
    same('called off in one tab, gone in both', [await saved(b, 'running'), (await saved(b, 'history')).length, await b.$$eval('.exam-timer', (e) => e.length)], [null, 1, 0]);
  });

  section('sample exam and calling an exam off', async (open) => {
    const page = await open(), sample = parseExam(fs.readFileSync(path.join(ROOT, 'exams/mau.txt'), 'utf8')).exam;
    await page.click('.exam-row:has-text("Đề mẫu") .btn'); await page.waitForSelector('.timed'); await start(page);
    for (const [i, q] of sample.questions.entries()) { if (q.fill) await page.fill(`${Q(i)} input`, q.fill[0]); else for (const k of q.answer) await pick(page, i, k); await page.click(`${Q(i)} [data-do=send]`); }
    await submit(page); same('sample: full marks, points per question', (await page.textContent('.score')).startsWith('5/5'), true);
    await page.goto(`${base}#/de/${EXAM}`); await start(page); await send(page, 0, wrong(0)); await page.click('.turn-in'); await page.waitForSelector('[data-do=discard]');
    await page.click('[data-do=discard]'); await page.click('dialog button[value=no]'); check('can change your mind', !!(await saved(page, 'running')));
    await page.click('[data-do=discard]'); await page.click('dialog button[value=yes]'); await page.waitForSelector('.exam-row');
    same('nothing graded, nothing shown', [await saved(page, 'running'), (await saved(page, 'history')).length, (await page.textContent('.exam-row >> nth=0')).includes('Chưa thi')], [null, 1, true]);
  });

  section('browser that cannot store anything', async (open, context) => {
    await context.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    const page = await open(`#/de/${EXAM}`); await start(page); check('warns at the start', (await page.textContent('#toast')).includes('không cho lưu bài'));
    await send(page, 0, right(0)); await submit(page);
    check('the result is still shown', (await page.textContent('.score')).startsWith(`1/${n}`) && (await page.textContent('.timed')).includes('không lưu được') && (await page.textContent('#message')).startsWith('chấm bài'));
  });

  section('one question per page', async (open) => {
    const page = await open(`#/de/${EXAM}`); await page.click('.options summary'); await page.selectOption('#opt-page', '1'); await start(page);
    same('page number instead of 40 tabs', [await page.textContent('.sequence p'), await page.$$eval('.problem', (e) => e.length)], [`Trang 1/${n}`, 1]);
    await page.click('.pager.bottom >> text=Trang sau'); same('next', await page.textContent('.sequence p'), `Trang 2/${n}`);
    await page.click(`#board [data-i="${n - 1}"]`); same('last page has the finish button and no next', [await page.$$eval('.exam-body [data-do=ask-finish]', (e) => e.length), await page.isDisabled('.pager.bottom >> text=Trang sau')], [1, true]);
  });

  section('short window', async (open) => {
    const page = await open(`#/de/${EXAM}`); await start(page); await page.evaluate(() => scrollTo(0, 3000)); await page.click(`#board [data-i="${n - 1}"]`);
    check('every number on the board can be reached', await page.$eval(Q(n - 1), (e) => e.getBoundingClientRect().top < 300));
  }, { viewport: { width: 1200, height: 420 } });

  section('odd addresses', async (open) => {
    for (const hash of ['#/de/khong-co', '#/ket-qua/khong-co', '#/ket-qua-de/khong-co', '#/thi', '#/nop', '#/%E0%A4%A', '#la']) { const page = await open(hash); check(`${hash} shows something useful`, await page.isVisible('main .btn')); await page.close(); }
  });

  for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['tablet', { width: 900, height: 1100 }], ['small laptop', { width: 1280, height: 640 }]]) {
    section(name, async (open) => {
      const page = await open(), fits = async (where) => check(`${where} fits the width`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await fits('home'); await enter(page); await page.waitForSelector('.timed'); await fits('start page'); await start(page); await fits('exam');
      const folded = viewport.width <= 1000; same('board folded', await page.$eval('.board details', (d) => !d.open), folded);
      await send(page, 0, right(0));
      if (folded) { await page.evaluate(() => scrollTo(0, 3000)); await page.click('.board summary'); }
      await page.click(`#board [data-i="${n - 3}"]`);
      const place = await page.evaluate((i) => { const h = document.querySelector(`#cau-${i} h3`).getBoundingClientRect(), hit = document.elementFromPoint(h.left + 10, h.top + h.height / 2); return { hit: hit?.id ?? '', y: h.top }; }, n - 3);
      same('jump: heading not covered', place.hit, `t${n - 3}`);
      await fits('exam after a jump'); await page.click('.turn-in'); await fits('confirm page'); await page.click('[data-do=finish]'); await page.waitForSelector('.score'); await fits('result');
      await page.goto(`${base}#/them-de`); await page.waitForSelector('#drop'); await fits('add page');
    }, { viewport });
  }

  await Promise.all(Array.from({ length: 4 }, async () => { while (sections.length) await sections.shift()(); }));
  same('no errors in the browser console', noise.filter((x) => !x.includes('/%E0%A4%A')), []);
  await browser.close(); server?.close();
  console.log(failed.length ? `\n${failed.length} FAILED, ${passed} passed` : `\nall ${passed} checks passed`);
  process.exit(failed.length ? 1 : 0);
})();
