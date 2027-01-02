// Parser and scoring. Run: node --test tests/unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseExam, blocks, inline, fingerprint, imageNames, safeImage } from '../js/format.js';
import { grade, resultText, countdown, span, num, givenOf, unsentOf, sameText } from '../js/score.js';
import { version, stamps } from '../tools/stamp.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), 'utf8');
const one = (key, options = 'A. một\nB. hai\nC. ba\nD. bốn') => parseExam(`Thời gian: 5 phút\nCâu 1. Hỏi?\n${options}\nĐáp án: ${key}`);
const levels = (r) => r.problems.map((p) => p.level);

test('every exam on the site reads cleanly and has its pictures', () => {
  for (const id of JSON.parse(read('exams/index.json'))) {
    const { exam, problems } = parseExam(read(`exams/${id}.txt`));
    assert.deepEqual(problems, [], id);
    assert.ok(exam.questions.length > 0 && exam.minutes > 0, id);
    for (const q of exam.questions) assert.ok(q.answer && (q.fill || q.options.length >= 2), `${id} ${q.no}`);
    for (const name of imageNames(exam)) assert.ok(fs.existsSync(new URL(`exams/${name}`, root)), name);
    const topics = new Set(exam.questions.map((q) => q.topic));
    for (const t of exam.topicReview) assert.ok(topics.has(t.name), `${id}: ${t.name}`);
  }
});

test('every real exam date belongs to a subject on the site', () => {
  const codes = JSON.parse(read('exams/index.json')).map((id) => parseExam(read(`exams/${id}.txt`)).exam.subject.match(/\(([^)]+)\)/)?.[1]);
  for (const [code, when] of Object.entries(JSON.parse(read('exams/lich-thi.json')))) { assert.ok(codes.includes(code), code); assert.match(when, /^\d{4}-\d\d-\d\d \d\d:\d\d$/); assert.ok(Date.parse(when.replace(' ', 'T')), when); }
});

test('the sample file shows every part of the format', () => {
  const { exam, problems } = parseExam(read('exams/mau.txt'));
  assert.deepEqual(problems, []);
  assert.equal(exam.minutes, 5);
  assert.deepEqual(exam.sections.map((s) => s.at), [0, 2]);
  assert.deepEqual(exam.questions.map((q) => q.answer), ['7 hoặc bảy', 'AC', 'B', 'A']);
  assert.deepEqual(exam.questions.map((q) => q.fill), [['7', 'bảy'], null, null, null]);
  assert.deepEqual(exam.questions.map((q) => q.points), [1, 2, 1, 1]);
  assert.match(blocks(exam.questions[2].stem), /<table>.*<i>x<\/i><sub>1<\/sub>/s);
  assert.match(blocks(exam.questions[3].stem), /<pre><code>for i in range\(3\):\n {4}print/);
});

test('header lines: settings, notes over several lines, topics to read again', () => {
  const { exam } = parseExam('# Đề\nMôn: M (IT1)\nThời gian: 45\nBài: 2\nCâu mỗi trang: 5\nNút gửi: không\nGửi lại: có\nGhi chú: dòng một\ndòng hai\nĐọc lại chủ đề:\n- Đồ thị: tr. 3\n- Cây: tr. 9, 10\n\nCâu 1. ?\nA. 1\nB. 2\nĐáp án: A\nChủ đề: Cây');
  assert.deepEqual([exam.title, exam.subject, exam.minutes, exam.paperNo, exam.perPage, exam.needSend, exam.allowResend], ['Đề', 'M (IT1)', 45, '2', 5, false, true]);
  assert.equal(exam.note, 'dòng một\ndòng hai');
  assert.deepEqual(exam.topicReview, [{ name: 'Đồ thị', text: 'tr. 3' }, { name: 'Cây', text: 'tr. 9, 10' }]);
  assert.equal(parseExam('Câu mỗi trang: cả đề\nCâu 1. ?\nA. 1\nB. 2\nĐáp án: A').exam.perPage, 0);
  assert.equal(parseExam('Câu 1. ?\nA. 1\nB. 2\nĐáp án: A').exam.perPage, null);
});

test('text from Windows, from a PDF and from a chat', () => {
  const windows = parseExam('\uFEFF# Đề\r\nThời gian: 5 phút\r\nCâu 1. Hỏi?\r\nA.\u00A0một\r\nB. hai\r\nĐáp án: B\r\n');
  assert.deepEqual([windows.exam.title, windows.exam.questions[0].options[0].text, windows.exam.questions[0].answer], ['Đề', 'một', 'B']);
  const decomposed = parseExam('Câu 1. Hỏi?\nA. 1\nB. 2\nĐáp án: B'.normalize('NFD'));
  assert.equal(decomposed.exam.questions[0]?.answer, 'B');
  const oneLine = parseExam('Câu 1. Hỏi?\nA. 9   B. 8   C. 6\tD. 7\nĐáp án: D');
  assert.deepEqual(oneLine.exam.questions[0].options.map((o) => o.text), ['9', '8', '6', '7']);
  const bold = parseExam('**Thời gian:** 10 phút\n**Câu 1.** x **y** z\n**A.** một\n**B.** hai\n**Đáp án:** **B**');
  assert.equal(bold.exam.minutes, 10);
  assert.deepEqual([bold.exam.questions[0].stem, bold.exam.questions[0].options[1].text, bold.exam.questions[0].answer], ['x **y** z', 'hai', 'B']);
});

test('answer lines', () => {
  const good = { B: 'B', b: 'B', 'A, C': 'AC', AC: 'AC', 'C và A': 'AC', 'A C': 'AC', 'A,C.': 'AC', 'A; B; D': 'ABD', 'B. hai': 'B', 'C (xem slide)': 'C', 'B vì A sai': 'B', 'C. A, B sai': 'C' };
  for (const [line, want] of Object.entries(good)) { const r = one(line); assert.equal(r.exam.questions[0].answer, want, line); assert.deepEqual(r.problems, [], line); }
  assert.deepEqual(levels(one('B, C sai')), ['warn']);
  assert.deepEqual(levels(one('Bốn')), ['error']);
  assert.deepEqual(levels(one('')), ['warn']);
  assert.deepEqual(levels(one('D', 'A. 1\nB. 2')), ['error']);
  assert.deepEqual(levels(one('A', 'A. 1')), ['error']);
});

test('fill-in questions', () => {
  const fill = (rest) => parseExam(`Thời gian: 5\nCâu 1. Hỏi?\n${rest}`);
  const full = fill('**Điền:** `56` | 0x38\nChủ đề: Số\nĐiểm: 2\nGiải thích: vì\nvậy\n\nCâu 2. a\nA. 1\nB. 2\nĐáp án: B');
  assert.deepEqual(full.problems, []);
  const [q, next] = full.exam.questions;
  assert.deepEqual([q.fill, q.answer, q.options, q.topic, q.points, q.explain, next.answer, next.fill], [['56', '0x38'], '56 hoặc 0x38', [], 'Số', 2, 'vì\nvậy', 'B', null]);
  assert.deepEqual(levels(fill('Điền:')), ['warn']);
  assert.deepEqual(levels(fill('Điền: 5\n6')), ['warn']);
  assert.match(fill('không có gì').problems[0].message, /Điền/);
  const line = fill('Điền: số vào chỗ trống\nA. 1\nB. 2\nĐáp án: B').exam.questions[0]; // part of a question with options
  assert.deepEqual([line.fill, line.stem, line.options.length, line.answer], [null, 'Hỏi?\nĐiền: số vào chỗ trống', 2, 'B']);
  assert.equal(one('A', 'A. một\nĐiền: x\nB. hai').exam.questions[0].fill, null);
});

test('typed answers are compared by meaning', () => {
  for (const [a, b] of [['12,5', '12.50'], ['0X0000001b', '0x1B'], [' 47 ', '47'], ['−6', '-6'], ['0 / 1/1/00', '0/1/1/0'], ['0x00402060/0x00402038', '0x402060 / 0X402038'], ['if/id', 'IF/ID'], ['BẢY'.normalize('NFD'), 'bảy'], ['add  x1, x2', 'add x1, x2']]) { assert.ok(sameText(a, b), `${a} = ${b}`); assert.ok(sameText(b, a), `${b} = ${a}`); }
  for (const [a, b] of [['12.5%', '12.5'], ['0x10', '10'], ['1/2', '0.5'], ['0/1', '0/1/1'], ['0x', '0x0'], ['', '0'], ['1.2.3', '1.2'], ['7 ngày', '7']]) assert.ok(!sameText(a, b), `${a} is not ${b}`);
});

test('one key for the whole paper', () => {
  const body = 'Câu 1. a\nA. 1\nB. 2\n\nCâu 2. b\nA. 1\nB. 2\n\nCâu 3. c\nA. 1\nB. 2\nC. 3\n\n';
  for (const key of ['Đáp án: 1B 2A 3C', 'Bảng đáp án:\n1. B\n2. A\n3. C', 'Đáp án: 1-B, 2-A, 3-C']) {
    const { exam, problems } = parseExam(`Thời gian: 5\n${body}${key}`);
    assert.deepEqual(exam.questions.map((q) => q.answer), ['B', 'A', 'C'], key); assert.deepEqual(problems, [], key);
  }
});

test('mistakes in a file are reported with the line', () => {
  assert.match(parseExam('xin chào').problems[0].message, /Không thấy câu hỏi/);
  const gap = parseExam('Thời gian: 5\nCâu 1. a\nA. 1\nB. 2\nĐáp án: A\nCâu 3. c\nA. 1\nB. 2\nĐáp án: A');
  assert.deepEqual(gap.problems.map((p) => [p.level, p.line]), [['warn', 6]]);
  assert.match(parseExam('Câu 1. a\nA. 1\nB. 2\nĐáp án: A').problems[0].message, /Thời gian/);
  const twice = parseExam('Thời gian: 5\n## Phần 1\nCâu 1. a\nA. 1\nB. 2\nĐáp án: A\n## Phần 2\nCâu 1. c\nA. 1\nB. 2\nĐáp án: B');
  assert.deepEqual([twice.exam.questions.length, levels(twice)], [2, ['warn']]);
});

test('text that looks like a label stays inside the question', () => {
  const { exam } = parseExam('Thời gian: 5\nCâu 1. So với\nCâu 1: ở trên, chọn câu đúng.\nLoại: hình tròn hay vuông?\nA. 1\nB. 2\nmột dòng nữa\nĐáp án: A\nGiải thích: Xem câu 1.\nA. không phải phương án\nLưu ý: nhớ kỹ');
  assert.equal(exam.questions.length, 1);
  assert.match(exam.questions[0].stem, /ở trên.*\nLoại: hình tròn/);
  assert.equal(exam.questions[0].options[1].text, '2\nmột dòng nữa');
  assert.match(exam.questions[0].explain, /A\. không phải phương án\nLưu ý: nhớ kỹ$/);
});

test('nothing in a file can become live HTML', () => {
  const evil = '<img src=x onerror=alert(1)>';
  for (const html of [inline(evil), inline(`**${evil}**`), inline(`$${evil}$`), inline(`\`${evil}\``), blocks(evil), blocks(`| ${evil} |\n| ${evil} |`), blocks(`\`\`\`\n${evil}\n\`\`\``), blocks(`![${evil}](a.png)`, () => evil)]) assert.doesNotMatch(html, /<img src=x|onerror=alert\(1\)>/);
  for (const bad of ['javascript:alert(1)', 'http://a.b/c.png', '//a.b/c.png', '../secret.png', 'data:text/html,x', '/etc/x.png']) assert.equal(safeImage(bad), false, bad);
  for (const fine of ['hình 1.png', 'hinh (1).png', 'anh/hinh1.png', 'cau-38.png', 'https://a.b/c.png', 'data:image/png;base64,AAAA']) assert.equal(safeImage(fine), true, fine);
});

test('pictures', () => {
  const { exam } = parseExam('Thời gian: 5\nCâu 1. Xem\n![a](hinh 1.png)\n  ![b](anh/hinh (2).png)  \nrồi ![c](khong-tinh.png) trong dòng\nA. ![d](a.png)\nB. 2\nĐáp án: A\nGiải thích: xem\n![e](https://a.b/c.png)');
  assert.deepEqual(imageNames(exam), ['hinh 1.png', 'anh/hinh (2).png', 'a.png']);
  assert.match(blocks('![mô tả](hinh 1.png)', (n) => `x/${n}`), /<img src="x\/hinh 1\.png" alt="mô tả">/);
  assert.match(blocks('![mô tả](hinh 1.png)'), /Thiếu hình: mô tả/);
});

test('inline markup', () => {
  assert.equal(inline('$O(b^{d+1})$'), '<span class="math"><i>O</i>(<i>b</i><sup><i>d</i>+1</sup>)</span>');
  assert.equal(inline('$x_1^2$'), '<span class="math"><i>x</i><sub>1</sub><sup>2</sup></span>');
  assert.equal(inline('A* và 2 * 3 * 4'), 'A* và 2 * 3 * 4');
  assert.equal(inline('giá 5$ và 7$'), 'giá 5$ và 7$');
  assert.equal(inline('$\\min(a, b)$'.replace('\\', '')), '<span class="math">min(<i>a</i>, <i>b</i>)</span>');
  assert.match(blocks('| $P(x|c)$ | b |\n| 1 | 2 |'), /<th><span class="math"><i>P<\/i>\(<i>x<\/i>\|<i>c<\/i>\)<\/span><\/th><th>b<\/th>/);
});

const paper = parseExam('Bài: 1\nThời gian: 60\n' + ['B', 'A', 'C', 'D', 'AC'].map((k, i) => `Câu ${i + 1}. ?\nA. 1\nB. 2\nC. 3\nD. 4\nĐáp án: ${k}\nChủ đề: ${i % 2 ? 'Hai' : 'Một'}\nLoại: ${i ? 'Hiểu' : 'Nhớ'}\nĐiểm: ${i === 4 ? 2 : 1}`).join('\n')).exam;
const at = (h, m) => new Date(2026, 11, 30, h, m).getTime();
const attempt = { needSend: true, startedAt: at(10, 0), finishedAt: at(10, 55), answers: { 0: { pick: 'B', sent: 'B', mark: '' }, 1: { pick: 'C', sent: 'C', mark: '?' }, 2: { pick: 'C', sent: 'C', mark: '*' }, 3: { pick: 'D', sent: '', mark: '' }, 4: { pick: 'AC', sent: 'AC', mark: '?' } } };

test('grading counts only what was sent', () => {
  const g = grade(paper, attempt);
  assert.deepEqual(g.rows.map((r) => r.status), ['right', 'wrong', 'right', 'blank', 'right']);
  assert.deepEqual([g.score, g.max, g.right, g.wrong, g.blank], [5 - 1, 6, 3, 1, 1]);
  assert.deepEqual([g.guessed, g.known, g.fresh], [{ total: 2, right: 1 }, { total: 1, right: 1 }, { total: 4, right: 2 }]);
  assert.deepEqual(g.topics.map((t) => [t.name, t.right, t.total]), [['Một', 3, 3], ['Hai', 0, 2]]);
  assert.deepEqual(g.kinds.map((t) => t.name), ['Nhớ', 'Hiểu']);
  assert.equal(unsentOf(attempt, 3), 'D');
  assert.equal(givenOf({ ...attempt, needSend: false }, 3), 'D');
  assert.equal(grade(paper, { ...attempt, needSend: false }).rows[3].status, 'right');
  assert.equal(grade(paper, { needSend: true, answers: { 4: { pick: 'A', sent: 'A' } } }).rows[4].status, 'wrong');
});

test('the line to paste into the study chat', () => {
  assert.equal(resultText(paper, attempt), 'chấm bài 1: 1B 2C? 3C* 4- 5AC? Bắt đầu 10:00, xong 10:55 (dấu - là bỏ trống) (đã chọn mà chưa gửi: 4D)');
  const full = { ...attempt, answers: { ...attempt.answers, 3: { pick: 'D', sent: 'D', mark: '' } } };
  assert.equal(resultText(paper, full), 'chấm bài 1: 1B 2C? 3C* 4D 5AC? Bắt đầu 10:00, xong 10:55');
});

test('grading and the text for typed answers', () => {
  const { exam } = parseExam('Bài: 2\nThời gian: 5\n' + ['Điền: 56 | 0x38', 'Điền: 2.5', 'Điền: B', 'Điền: 1', 'A. 1\nB. 2\nĐáp án: B'].map((k, i) => `Câu ${i + 1}. ?\n${k}`).join('\n'));
  const typed = (x, mark = '') => ({ pick: x, sent: x, mark });
  const sat = { needSend: true, startedAt: at(10, 0), finishedAt: at(10, 4), answers: { 0: typed('0x038', '?'), 1: typed('2,50'), 2: typed('say "b"', '*'), 3: { pick: '1', sent: '', mark: '' }, 4: typed('B') } };
  assert.deepEqual(grade(exam, sat).rows.map((r) => r.status), ['right', 'right', 'wrong', 'blank', 'right']);
  assert.equal(resultText(exam, sat), `chấm bài 2: 1"0x038"? 2"2,50" 3"say 'b'"* 4- 5B Bắt đầu 10:00, xong 10:04 (dấu - là bỏ trống) (đã chọn mà chưa gửi: 4"1")`);
});

test('clock and numbers', () => {
  assert.deepEqual([3600000, 3599001, 59000, 1, 0, -5].map(countdown), ['1:00:00', '1:00:00', '0:00:59', '0:00:01', '0:00:00', '0:00:00']);
  assert.deepEqual([3300000, 3605000, 61000, 12000, 0].map(span), ['55 phút', '1 giờ', '1 phút 1 giây', '12 giây', '0 giây']);
  assert.deepEqual([7.25, 10, 6.6666].map(num), ['7,25', '10', '6,67']);
});

test('an edited question changes the fingerprint, an edited key does not', () => {
  const base = fingerprint(one('A').exam);
  assert.equal(fingerprint(one('B').exam), base);
  assert.notEqual(fingerprint(one('A', 'A. một\nB. khác\nC. ba\nD. bốn').exam), base);
});

test('the version in the page is up to date (node tools/stamp.mjs)', () => {
  assert.deepEqual([...new Set(stamps())], [version()]);
});
