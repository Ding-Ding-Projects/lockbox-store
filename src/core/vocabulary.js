'use strict';
// Personal wording: a person's own local JSON file that swaps words the app shows for their own.
// Pure functions shared by the main process, the window and the tests. Nothing here reads a
// file, touches the network or logs anything: the caller hands over text and gets a verdict.
//
// File format, version 1 (the root has exactly these two fields):
//   { "schemaVersion": 1, "entries": { "shown wording": "your wording", ... } }
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Vocabulary = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const LIMITS = Object.freeze({ bytes: 256 * 1024, depth: 8, keyChars: 160, valueChars: 1000 });
  const UNSAFE = new Set(['__proto__', 'prototype', 'constructor']);
  const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
  // The key whose value, when present, becomes the headline of the "applied" celebration.
  const HEADLINE_KEY = 'private vocabulary';

  class VocabularyError extends Error {
    constructor(code, detail) { super(code); this.code = code; this.detail = detail || {}; }
  }

  const utf8Length = (s) => {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
    return Buffer.byteLength(s, 'utf8');
  };

  // A small strict JSON reader. JSON.parse quietly keeps the last of two duplicate keys and has
  // no depth limit, and both of those have to be refused here, so the file is read by hand.
  function parseStrict(text) {
    let i = 0;
    const fail = (code) => { throw new VocabularyError(code, { at: i }); };
    const ws = () => { while (i < text.length && ' \t\n\r'.includes(text[i])) i++; };
    const str = () => {
      if (text[i] !== '"') fail('malformed');
      i++;
      let out = '';
      for (;;) {
        if (i >= text.length) fail('malformed');
        const c = text[i++];
        if (c === '"') return out;
        if (c === '\\') {
          const e = text[i++];
          if (e === 'u') {
            const h = text.slice(i, i + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(h)) fail('malformed');
            out += String.fromCharCode(parseInt(h, 16)); i += 4;
          } else if ('"\\/bfnrt'.includes(e) && e !== undefined) {
            out += { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }[e];
          } else fail('malformed');
        } else if (c < ' ') fail('malformed');
        else out += c;
      }
    };
    const value = (depth) => {
      ws();
      const c = text[i];
      if (c === '{') {
        if (depth + 1 > LIMITS.depth) fail('too-deep');
        i++;
        const obj = Object.create(null);
        const seen = new Set();
        ws();
        if (text[i] === '}') { i++; return obj; }
        for (;;) {
          ws();
          const k = str();
          if (seen.has(k)) fail('duplicate-key');
          seen.add(k);
          ws();
          if (text[i++] !== ':') fail('malformed');
          obj[k] = value(depth + 1);
          ws();
          const n = text[i++];
          if (n === '}') return obj;
          if (n !== ',') fail('malformed');
        }
      }
      if (c === '[') {
        if (depth + 1 > LIMITS.depth) fail('too-deep');
        i++;
        const arr = [];
        ws();
        if (text[i] === ']') { i++; return arr; }
        for (;;) {
          arr.push(value(depth + 1));
          ws();
          const n = text[i++];
          if (n === ']') return arr;
          if (n !== ',') fail('malformed');
        }
      }
      if (c === '"') return str();
      const m = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i, i + 64));
      if (!m) fail('malformed');
      i += m[0].length;
      return JSON.parse(m[0]);
    };
    const v = value(0);
    ws();
    if (i !== text.length) fail('malformed');
    return v;
  }

  // Validate the whole file before anything is used. Returns { ok: true, entries, count, headline }
  // or { ok: false, code, detail }. Error details never contain the file's own words.
  function validate(text) {
    try {
      if (typeof text !== 'string') throw new VocabularyError('not-text');
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      if (utf8Length(text) > LIMITS.bytes) throw new VocabularyError('too-large', { limit: LIMITS.bytes });
      if (!text.trim()) throw new VocabularyError('empty');
      const root = parseStrict(text);
      if (!root || typeof root !== 'object' || Array.isArray(root)) throw new VocabularyError('wrong-shape');
      const fields = Object.keys(root);
      for (const f of fields) if (f !== 'schemaVersion' && f !== 'entries') throw new VocabularyError('unknown-field');
      if (!('schemaVersion' in root)) throw new VocabularyError('no-version');
      if (root.schemaVersion !== 1) throw new VocabularyError('unsupported-version');
      const e = root.entries;
      if (!e || typeof e !== 'object' || Array.isArray(e)) throw new VocabularyError('wrong-shape');
      const entries = Object.create(null);
      let count = 0;
      for (const k of Object.keys(e)) {
        const v = e[k];
        if (UNSAFE.has(k)) throw new VocabularyError('unsafe-key');
        if (!k.trim()) throw new VocabularyError('empty-key');
        if ([...k].length > LIMITS.keyChars) throw new VocabularyError('key-too-long', { limit: LIMITS.keyChars });
        if (typeof v !== 'string') throw new VocabularyError('not-a-string');
        if ([...v].length > LIMITS.valueChars) throw new VocabularyError('value-too-long', { limit: LIMITS.valueChars });
        if (CONTROL.test(k) || CONTROL.test(v)) throw new VocabularyError('control-character');
        entries[k] = v;
        count++;
      }
      const headline = typeof entries[HEADLINE_KEY] === 'string' && entries[HEADLINE_KEY].trim() ? entries[HEADLINE_KEY].trim() : null;
      return { ok: true, entries, count, headline };
    } catch (err) {
      if (err instanceof VocabularyError) return { ok: false, code: err.code, detail: err.detail };
      return { ok: false, code: 'malformed', detail: {} };
    }
  }

  const WORD = /[\p{L}\p{N}_]/u;
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const upperFirst = (s) => (s ? s[0].toLocaleUpperCase() + s.slice(1) : s);

  // Build a replacer from validated entries. Longest wording wins at any position, whole words
  // only, a plain plural "s" follows its singular when the file has no plural of its own, and a
  // capitalised start of sentence keeps its capital.
  function compile(entries) {
    const map = new Map();
    const add = (k, v) => { if (!map.has(k)) map.set(k, v); };
    for (const k of Object.keys(entries || {})) add(k, entries[k]);
    for (const k of Object.keys(entries || {})) {
      const cap = upperFirst(k);
      if (cap !== k) add(cap, upperFirst(entries[k]));
    }
    if (!map.size) return (s) => s;
    const keys = [...map.keys()].sort((a, b) => [...b].length - [...a].length || (a < b ? -1 : 1));
    const parts = keys.map((k) => {
      const pre = WORD.test(k[0]) ? '(?<![\\p{L}\\p{N}_])' : '';
      const plural = /[\p{L}]$/u.test(k) ? '(?:s)?' : '';
      const post = WORD.test(k[k.length - 1]) ? '(?![\\p{L}\\p{N}_])' : '';
      return `${pre}${escapeRe(k)}${plural}${post}`;
    });
    const re = new RegExp(parts.join('|'), 'gu');
    return (s) => {
      if (typeof s !== 'string' || !s) return s;
      return s.replace(re, (m) => {
        if (map.has(m)) return map.get(m);
        if (m.endsWith('s') && map.has(m.slice(0, -1))) return map.get(m.slice(0, -1)) + 's';
        return m;
      });
    };
  }

  // The wording of an error, without any of the file's own words, keys, values or name.
  const MESSAGES = {
    'not-text': ['The file could not be read as text.', '呢個檔案讀唔到做文字。'],
    'too-large': ['The file is larger than 256 KB.', '個檔案大過 256 KB。'],
    empty: ['The file is empty.', '個檔案係空嘅。'],
    malformed: ['The file is not valid JSON.', '個檔案唔係有效嘅 JSON。'],
    'too-deep': ['The file nests deeper than 8 levels.', '個檔案疊得太深，超過 8 層。'],
    'duplicate-key': ['The file lists the same wording twice.', '個檔案有同一個字眼寫咗兩次。'],
    'wrong-shape': ['The file needs a schemaVersion and an entries object.', '個檔案要有 schemaVersion 同 entries。'],
    'unknown-field': ['The file has a field other than schemaVersion and entries.', '個檔案除咗 schemaVersion 同 entries 仲有其他欄位。'],
    'no-version': ['The file has no schemaVersion.', '個檔案冇 schemaVersion。'],
    'unsupported-version': ['Only schemaVersion 1 is supported.', '只支援 schemaVersion 1。'],
    'unsafe-key': ['The file uses a reserved name as wording.', '個檔案用咗一個保留名做字眼。'],
    'empty-key': ['The file has an empty wording to replace.', '個檔案有一個空白嘅字眼。'],
    'key-too-long': ['A wording to replace is longer than 160 characters.', '有個字眼長過 160 個字。'],
    'not-a-string': ['Every replacement has to be text.', '每個替換都要係文字。'],
    'value-too-long': ['A replacement is longer than 1,000 characters.', '有個替換長過 1,000 個字。'],
    'control-character': ['The file contains control characters.', '個檔案有控制字元。'],
  };
  const message = (code, lang) => {
    const m = MESSAGES[code] || MESSAGES.malformed;
    return lang === 'yue' ? m[1] : lang === 'both' ? `${m[0]} · ${m[1]}` : m[0];
  };

  return { LIMITS, HEADLINE_KEY, validate, compile, message, parseStrict };
});
