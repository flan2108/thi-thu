// Everything the site remembers lives in this browser's localStorage, under one prefix.
const PREFIX = 'thi-thu:';
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { if (value == null) localStorage.removeItem(PREFIX + key); else localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; } catch { return false; } };

export const RUNNING_KEY = PREFIX + 'running';
export const store = {
  running: () => { const a = read('running', null); return a?.id && a.text && a.answers ? a : null; },
  saveRunning: (attempt) => write('running', attempt),
  history: () => { const h = read('history', []); return Array.isArray(h) ? h : []; },
  addResult(attempt) { return write('history', [...this.history().filter((a) => a.id !== attempt.id), attempt]); },
  removeResult(id) { return write('history', this.history().filter((a) => a.id !== id)); },
  exams: () => { const e = read('exams', []); return Array.isArray(e) ? e : []; },
  addExam(exam) { return write('exams', [...this.exams().filter((e) => e.id !== exam.id), exam]); },
  removeExam(id) { return write('exams', this.exams().filter((e) => e.id !== id)); },
  prefs: () => read('prefs', {}),
  savePrefs(change) { return write('prefs', { ...this.prefs(), ...change }); },
};
