// Exam file format: parser and HTML renderer.
// No DOM access here, so the same code runs in the browser and in the Node tests.

const QUESTION = /^(?:câu|question)\s*(\d+)\s*[.:)]\s*(.*)$/iu;
const OPTION = /^([A-H])\s*[.)](?:\s+(.*))?$/u;
const KEY_LINE = /^([\p{L}][\p{L} ]{1,24}?)\s*:\s*(.*)$/u;
const KEY_TOKEN = /(\d+)\s*[.:)-]?\s*([A-H]{1,8})(?![\p{L}\p{N}])/giu;

const EXAM_KEYS = {
  'môn': 'subject', 'môn thi': 'subject', 'thời gian': 'minutes', 'bài': 'paperNo', 'ghi chú': 'note', 'về đáp án': 'keyNote',
  'câu mỗi trang': 'perPage', 'nút gửi': 'needSend', 'gửi lại': 'allowResend', 'đọc lại chủ đề': 'topicReview',
};
const QUESTION_KEYS = {
  'đáp án': 'answer', 'chủ đề': 'topic', 'loại': 'kind', 'loại câu': 'kind', 'giải thích': 'explain', 'lời giải': 'explain',
  'đọc lại': 'review', 'điểm': 'points', 'điền': 'fill',
};

// "**Câu 1.** …" or "**Đáp án:** B": labels often come bold out of a chat, read them as plain ones.
const plainLabel = (t) => t.replace(/^\*\*([^*]{1,30})\*\*/u, (all, label) => {
  const name = label.replace(/\s*:\s*$/, '').toLowerCase().replace(/\s+/g, ' ');
  return QUESTION.test(`${label}.`) || /^[A-H]\s*[.)]?$/.test(label) || QUESTION_KEYS[name] || EXAM_KEYS[name] ? label : all;
});

export const LETTERS = 'ABCDEFGH';
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** "B", "A, C", "A và C", "AC" or "B. text after it": the letters, or null when the line does not start with one. */
function readLetters(line) {
  const word = /\b(?:AND)\b|VÀ/g;
  if (/^[A-H\s,;+&/]+[.]?$/.test(line.replace(word, ',')) && /^[A-H]/.test(line)) return { letters: line.replace(word, ',') };
  const m = line.match(/^[A-H]{1,8}(?:\s*(?:[,;+&/]|VÀ|AND)\s*[A-H]{1,8}(?![\p{L}\p{N}]))*(?![\p{L}\p{N}])/u)?.[0].replace(word, ',');
  return m ? { letters: m, unsure: m.replace(/[^A-H]/g, '').length > 1 } : null;
}

/** Turn the text of an exam file into an exam object plus a list of problems found on the way. */
export function parseExam(source) {
  const lines = String(source).replace(/^\uFEFF/, '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/\u00A0/g, ' ').split('\n');
  const exam = { title: '', subject: '', minutes: null, paperNo: '', note: '', keyNote: '', perPage: null, needSend: null, allowResend: null, topicReview: [], sections: [], questions: [] };
  const problems = [];
  const report = (level, line, message) => problems.push({ level, line, message });
  const globalKey = new Map(); // answers given as one list: "Đáp án: 1B 2C 3A"
  let q = null, field = null, lastExamKey = null, inCode = false, inKeyList = false, lastNo = 0;

  // Add a line to whatever part of the question is being read.
  const append = (text) => {
    if (!q) return;
    if (field === 'option') q.options.at(-1).text += '\n' + text;
    else if (field) q[field] += '\n' + text;
  };
  const readKeyList = (text) => { for (const m of text.matchAll(KEY_TOKEN)) globalKey.set(Number(m[1]), m[2].toUpperCase()); };

  lines.forEach((raw, i) => {
    const no = i + 1, line = plainLabel(raw.trimEnd()), t = line.trim();
    if (/^```/.test(t)) { inCode = !inCode; append(t); return; }
    if (inCode) { append(line); return; }

    let m;
    if ((m = t.match(/^#\s+(.+)$/))) { if (!exam.title) exam.title = m[1].trim(); else exam.sections.push({ title: m[1].trim(), at: exam.questions.length }); q = null; field = null; inKeyList = false; return; }
    if ((m = t.match(/^#{2,}\s+(.+)$/))) { exam.sections.push({ title: m[1].trim(), at: exam.questions.length }); q = null; field = null; lastNo = 0; inKeyList = false; return; }

    if ((m = t.match(QUESTION))) {
      const n = Number(m[1]);
      if (n > lastNo || !q) {
        if (lastNo && n !== lastNo + 1) report('warn', no, `Sau câu ${lastNo} là câu ${n}, không liền nhau.`);
        if (exam.questions.some((x) => x.no === n)) report('warn', no, `Có hai câu cùng số ${n}. Nên đánh số liền một mạch để phần kết quả không bị lẫn.`);
        if (!lastNo && n !== 1 && !exam.questions.length) report('warn', no, `Đề bắt đầu từ câu ${n}, không phải câu 1.`);
        q = { no: n, line: no, stem: m[2], options: [], fill: null, answer: '', topic: '', kind: '', explain: '', review: '', points: '' };
        exam.questions.push(q); field = 'stem'; lastNo = n; inKeyList = false;
        return;
      }
      append(t); // "Câu 5: ..." inside the explanation of a later question is plain text
      return;
    }

    const key = (m = t.match(KEY_LINE)) ? m[1].toLowerCase().replace(/\s+/g, ' ') : null;
    // One answer key for the whole exam, anywhere in the file.
    if (key && /^(bảng )?đáp án$/.test(key) && (/^\d+\s*[.:)-]?\s*[A-H]/i.test(m[2]) || (key === 'bảng đáp án'))) { readKeyList(m[2]); inKeyList = true; q = null; field = null; return; }
    if (inKeyList) { if (t) readKeyList(t); return; }

    if (!q) {
      if (key && EXAM_KEYS[key]) { lastExamKey = EXAM_KEYS[key]; if (lastExamKey !== 'topicReview') exam[lastExamKey] = m[2]; return; }
      // "- Topic: pages to read again", one line each; this is also the order of the topics on the result page
      if (lastExamKey === 'topicReview' && (m = t.match(/^[-–•*]\s*([^:]+?)\s*:\s*(.+)$/u))) { exam.topicReview.push({ name: m[1], text: m[2] }); return; }
      if (t && lastExamKey && (lastExamKey === 'note' || lastExamKey === 'keyNote')) exam[lastExamKey] += '\n' + t;
      return;
    }

    // "Điền: …" with options below it after all: it was a line of the question, not a fill-in answer.
    if (field === 'fill' && t.match(OPTION)?.[1] === 'A') { q.stem += `\nĐiền: ${q.fill}`; q.fill = null; field = 'stem'; }
    const readingOptions = field === 'stem' || field === 'option';
    if (readingOptions) {
      const next = LETTERS[q.options.length];
      if ((m = t.match(OPTION)) && m[1] === next) {
        // "A. 9    B. 8    C. 6" on a single line, as copied out of a PDF
        const parts = [];
        let rest = t, letter = q.options.length;
        for (;;) {
          const cut = LETTERS[letter + 1] ? rest.search(new RegExp(`(?:\\s{2,}|\\t)${LETTERS[letter + 1]}\\s*[.)]\\s`)) : -1;
          if (cut < 0) { parts.push(rest); break; }
          parts.push(rest.slice(0, cut)); rest = rest.slice(cut).trim(); letter += 1;
        }
        for (const part of parts) q.options.push({ key: LETTERS[q.options.length], text: (part.match(OPTION)[2] || '').trim() });
        field = 'option';
        return;
      }
    }
    const k2 = t.match(KEY_LINE);
    const qKey = k2 ? QUESTION_KEYS[k2[1].toLowerCase().replace(/\s+/g, ' ')] : null;
    if (qKey === 'fill' ? !q.options.length && q.fill === null : qKey && (q.options.length || q.fill !== null)) { q[qKey] = k2[2]; field = qKey; return; }
    append(line);
  });

  // Exam-level values
  const minutes = parseInt(String(exam.minutes ?? '').match(/\d+/)?.[0] ?? '', 10);
  if (exam.questions.length && !(minutes > 0)) report('warn', 1, 'Chưa có dòng "Thời gian: … phút", tạm để 60 phút.');
  exam.minutes = minutes > 0 ? Math.min(minutes, 600) : 60;
  const per = parseInt(String(exam.perPage ?? '').match(/\d+/)?.[0] ?? '', 10);
  exam.perPage = per > 0 ? per : /tất cả|cả đề/iu.test(exam.perPage ?? '') ? 0 : null;
  const yesNo = (v) => (v == null || v === '' ? null : !/^(không|ko|no|0)/iu.test(v.trim()));
  exam.needSend = yesNo(exam.needSend); exam.allowResend = yesNo(exam.allowResend);
  exam.title ||= exam.subject || 'Đề chưa đặt tên';
  exam.paperNo = String(exam.paperNo).trim();

  if (!exam.questions.length) report('error', 1, 'Không thấy câu hỏi nào. Mỗi câu phải bắt đầu bằng "Câu 1.", "Câu 2."…');
  const clean = (s) => s.replace(/^\n+|\s+$/g, '');
  for (const it of exam.questions) {
    for (const f of ['stem', 'topic', 'kind', 'explain', 'review']) it[f] = clean(it[f]);
    for (const o of it.options) o.text = clean(o.text);
    it.points = Number(String(it.points).replace(',', '.').match(/[\d.]+/)?.[0]) || 1;
    if (it.fill !== null) { // a box to type in; "56 | 0x38" lists every way to write the answer
      const [first, ...more] = it.fill.split('\n');
      if (more.some((l) => l.trim())) report('warn', it.line, `Câu ${it.no}: dòng "Điền:" chỉ đọc một dòng, chữ ở các dòng ngay dưới nó không được dùng.`);
      it.fill = first.replace(/[*`]/g, '').split('|').map((s) => s.trim()).filter(Boolean);
      it.answer = it.fill.join(' hoặc ');
      if (!it.answer) report('warn', it.line, `Câu ${it.no}: chưa có đáp án nên không chấm được câu này.`);
      if (!it.stem) report('warn', it.line, `Câu ${it.no}: chưa có nội dung câu hỏi.`);
      continue;
    }
    const written = it.answer.replace(/[*`]/g, '').trim().split('\n')[0].toUpperCase();
    const own = readLetters(written), letters = own?.letters ?? globalKey.get(it.no) ?? '';
    if (written && !own) report('error', it.line, `Câu ${it.no}: không đọc được dòng đáp án, cần dạng "Đáp án: B".`);
    if (own?.unsure) report('warn', it.line, `Câu ${it.no}: dòng đáp án có nhiều chữ cái rồi còn chữ phía sau, xem lại xem có phải câu nhiều đáp án không.`);
    it.answer = [...new Set(letters.replace(/[^A-H]/g, ''))].sort().join('');
    if (it.options.length < 2) report('error', it.line, `Câu ${it.no}: thấy ${it.options.length} phương án, cần ít nhất 2 (mỗi phương án một dòng "A. …"). Câu tự điền đáp án thì cần dòng "Điền: …".`);
    if (!it.answer && !(written && !own)) report('warn', it.line, `Câu ${it.no}: chưa có đáp án nên không chấm được câu này.`);
    for (const c of it.answer) if (it.options.length >= 2 && !it.options.some((o) => o.key === c)) report('error', it.line, `Câu ${it.no}: đáp án là ${c} mà câu không có phương án ${c}.`);
    if (!it.stem) report('warn', it.line, `Câu ${it.no}: chưa có nội dung câu hỏi.`);
  }
  if (inCode) report('warn', lines.length, 'Có khối ``` mở ra mà chưa đóng lại.');
  return { exam, problems: problems.sort((a, b) => a.line - b.line) };
}

/** Short hash of the questions, to notice that an exam was edited after somebody sat it. */
export function fingerprint(exam) {
  let h = 5381;
  for (const c of exam.questions.map((q) => q.stem + q.options.map((o) => o.text).join('|')).join('\n')) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
  return h.toString(36);
}

const UPRIGHT = new Set(['min', 'max', 'sin', 'cos', 'tan', 'cot', 'log', 'ln', 'exp', 'lim', 'argmax', 'argmin', 'mod', 'gcd']);
const MATH = /\^\{([^{}]*)\}|\^(\S)|_\{([^{}]*)\}|_(\S)|([A-Za-z\u0370-\u03FF][A-Za-z0-9\u0370-\u03FF]*)/gu;

/** `$...$`: Unicode symbols with ^{sup} and _{sub}; letters are set in italics. */
function math(src) {
  let out = '', last = 0;
  const plain = (s) => esc(s).replace(/ {2,}/g, ' &ensp;');
  for (const m of src.matchAll(MATH)) {
    out += plain(src.slice(last, m.index)); last = m.index + m[0].length;
    if (m[1] !== undefined || m[2] !== undefined) out += `<sup>${math(m[1] ?? m[2])}</sup>`;
    else if (m[3] !== undefined || m[4] !== undefined) out += `<sub>${math(m[3] ?? m[4])}</sub>`;
    else out += UPRIGHT.has(m[5]) ? esc(m[5]) : `<i>${esc(m[5])}</i>`;
  }
  return out + plain(src.slice(last));
}

const INLINE = /\\([$*|`\\])|`([^`\n]+)`|\$(?=\S)((?:\\\$|[^$])*?)(?<=\S)\$(?!\d)|\*\*(?=\S)(.+?)(?<=\S)\*\*|(?<![\p{L}\p{N}*])\*(?=[^\s*])([^*]+?)(?<=[^\s*])\*(?![\p{L}\p{N}*])/gu;

const PICTURE = /^!\[(.*?)\]\(\s*(\S.*?)\s*\)$/u; // a picture stands on a line of its own

/** One line of text with `code`, $math$, **bold** and *italic*. */
export function inline(src) {
  let out = '', last = 0;
  for (const m of src.matchAll(INLINE)) {
    out += esc(src.slice(last, m.index)); last = m.index + m[0].length;
    if (m[1]) out += esc(m[1]);
    else if (m[2]) out += `<code>${esc(m[2])}</code>`;
    else if (m[3]) out += `<span class="math">${math(m[3])}</span>`;
    else if (m[4]) out += `<b>${inline(m[4])}</b>`;
    else out += `<em>${inline(m[5])}</em>`;
  }
  return out + esc(src.slice(last));
}

const cells = (row) => {
  const out = ['']; let inMath = false;
  for (let i = 0; i < row.length; i++) {
    const c = row[i];
    if (c === '\\' && row[i + 1] === '|') { out[out.length - 1] += '|'; i++; continue; }
    if (c === '$') inMath = !inMath;
    if (c === '|' && !inMath) out.push(''); else out[out.length - 1] += c;
  }
  return out.slice(1, /\|\s*$/.test(row) ? -1 : undefined).map((s) => s.trim());
};

/**
 * Whole question text: paragraphs, tables, code blocks and pictures.
 * `resolve(name)` turns a picture name into a URL, or returns null when the picture is not available.
 */
export function blocks(src, resolve = () => null) {
  const lines = src.split('\n');
  let html = '', para = [];
  const flush = () => { if (para.length) html += `<p>${para.map(inline).join('<br>')}</p>`; para = []; };
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (/^```/.test(t)) {
      flush(); const code = [];
      while (++i < lines.length && !/^```/.test(lines[i].trim())) code.push(lines[i]);
      html += `<pre><code>${esc(code.join('\n'))}</code></pre>`; continue;
    }
    if (/^\|.*\|/.test(t)) {
      flush(); const rows = [];
      while (i < lines.length && /^\|.*\|/.test(lines[i].trim())) rows.push(cells(lines[i++].trim()));
      i--;
      const body = rows.slice(1).filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c)));
      const row = (r, tag) => `<tr>${r.map((c) => `<${tag}>${inline(c)}</${tag}>`).join('')}</tr>`;
      html += `<div class="table-wrap"><table><thead>${row(rows[0], 'th')}</thead><tbody>${body.map((r) => row(r, 'td')).join('')}</tbody></table></div>`; continue;
    }
    const img = t.match(PICTURE);
    if (img) {
      flush(); const url = safeImage(img[2]) ? resolve(img[2]) : null;
      html += url ? `<figure><img src="${esc(url)}" alt="${esc(img[1])}"></figure>` : `<p class="missing">Thiếu hình: ${esc(img[1] || img[2])}</p>`; continue;
    }
    if (t) para.push(lines[i]); else flush();
  }
  flush();
  return html;
}

/** Pictures may be a data URI, an https link, or a plain file name next to the exam. */
export const safeImage = (src) => /^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i.test(src) || /^https:\/\//i.test(src) || (/^[\p{L}\p{N}_][\p{L}\p{N}_ .()\-/]*$/u.test(src) && !src.includes('..'));
export const imageNames = (exam) => [...new Set(exam.questions.flatMap((q) => [q.stem, q.explain, ...q.options.map((o) => o.text)]).flatMap((s) => s.split('\n').map((l) => l.trim().match(PICTURE)?.[2]).filter(Boolean)))].filter((n) => !/^(data:|https:)/i.test(n));
