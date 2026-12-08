'use strict';
// School mode: one switch shared by every app of the same Windows user. This file holds the pure
// parts: the shared record (version 1, six fields, at most 4096 bytes), the unlock answer's
// verifier (70 bytes, PBKDF2-HMAC-SHA256), and what the mode hides.
//
// The record lives at %LOCALAPPDATA%\DingDing\SharedPresentation\school-mode-v1.json:
//   { version: 1, enabled, displayName, revision, credentialGeneration, updatedAt }
// The verifier lives in Windows Credential Manager as the generic credential
// DingDing.LocalSecurity.v1/org.dingding.shared.school.v1, laid out as
//   [0] 1   [1] kind (0 PIN, 1 password)   [2..5] iterations, big-endian (600000)
//   [6..21] salt   [22..53] derived key   [54..69] generation
// The generation, as lower-case hex, is what the record names in credentialGeneration.
// This is a convenience lock, not a security boundary: deleting the record turns the mode off.

const crypto = require('node:crypto');

const VERSION = 1;
const MAX_BYTES = 4096;
const ITERATIONS = 600000;
const VERIFIER_BYTES = 70;
const ACCOUNT = 'org.dingding.shared.school.v1';
const TARGET = `DingDing.LocalSecurity.v1/${ACCOUNT}`;
const SHIPPED_NAME = 'School mode';
const FIELDS = ['version', 'enabled', 'displayName', 'revision', 'credentialGeneration', 'updatedAt'];
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
// Capabilities the mode makes behave as if not installed.
const HIDDEN = ['cantonese', 'bilingual', 'funny', 'vocabulary', 'dimsum'];

// A display name: visible text, 1 to 128 bytes, no control or direction-override characters.
function checkName(name) {
  const n = typeof name === 'string' ? name.trim() : '';
  if (!n) return { error: 'Give the mode a name.' };
  if (Buffer.byteLength(n, 'utf8') > 128) return { error: 'The name is too long: at most 128 bytes.' };
  if (/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/.test(n)) return { error: 'The name has control or direction characters.' };
  if (!/[\p{L}\p{N}\p{S}\p{P}]/u.test(n)) return { error: 'The name needs at least one visible character.' };
  return { name: n };
}

// Reads the record, refusing anything outside version 1: unknown or missing fields, duplicates,
// nesting, oversize, bad values.
function parseRecord(text) {
  if (typeof text !== 'string') return { error: 'The record could not be read.' };
  if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) return { error: 'The record is larger than 4096 bytes.' };
  let o;
  try { o = JSON.parse(text); } catch { return { error: 'The record is not valid JSON.' }; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { error: 'The record is not an object.' };
  const keys = Object.keys(o);
  // JSON.parse keeps the last of two equal keys; count the keys in the text to catch duplicates.
  const written = [...text.matchAll(/"((?:[^"\\]|\\.)*)"\s*:/g)].map((m) => m[1]);
  if (written.length !== keys.length) return { error: 'The record has a repeated or nested field.' };
  if (keys.length !== FIELDS.length || !FIELDS.every((k) => keys.includes(k))) return { error: 'The record does not have exactly the six expected fields.' };
  if (o.version !== VERSION) return { error: 'The record is not version 1.' };
  if (typeof o.enabled !== 'boolean') return { error: 'The record\'s enabled field is not true or false.' };
  const n = checkName(o.displayName);
  if (n.error || n.name !== o.displayName) return { error: 'The record\'s name is not valid.' };
  if (!Number.isSafeInteger(o.revision) || o.revision < 0) return { error: 'The record\'s revision is not a whole number.' };
  if (typeof o.credentialGeneration !== 'string' || o.credentialGeneration.length > 128 || !/^[\x21-\x7e]*$/.test(o.credentialGeneration)) return { error: 'The record\'s credential generation is not valid.' };
  if (o.enabled && !o.credentialGeneration) return { error: 'The record is on without an unlock answer.' };
  if (typeof o.updatedAt !== 'string' || !STAMP.test(o.updatedAt)) return { error: 'The record\'s time is not valid.' };
  return { record: { version: 1, enabled: o.enabled, displayName: o.displayName, revision: o.revision, credentialGeneration: o.credentialGeneration, updatedAt: o.updatedAt } };
}

function stamp(d = new Date()) { return d.toISOString().replace(/\.\d{3}Z$/, 'Z'); }
function serialize(r) { return `${JSON.stringify({ version: 1, enabled: r.enabled, displayName: r.displayName, revision: r.revision, credentialGeneration: r.credentialGeneration, updatedAt: r.updatedAt }, null, 2)}\n`; }
function next(prev, change, now = new Date()) {
  const base = prev || { version: 1, enabled: false, displayName: SHIPPED_NAME, revision: 0, credentialGeneration: '', updatedAt: stamp(now) };
  return { ...base, ...change, version: 1, revision: base.revision + 1, updatedAt: stamp(now) };
}

function checkAnswer(kind, answer) {
  const a = typeof answer === 'string' ? answer : '';
  if (kind === 'pin') {
    if (!/^\d{4,32}$/.test(a)) return { error: 'A PIN is 4 to 32 digits.' };
  } else if (kind === 'password') {
    const n = Buffer.byteLength(a, 'utf8');
    if (n < 8 || n > 1024) return { error: 'A password is 8 to 1,024 bytes long.' };
  } else return { error: 'Choose a PIN or a password.' };
  return { ok: true };
}

const derive = (answer, salt) => new Promise((resolve, reject) => crypto.pbkdf2(Buffer.from(answer, 'utf8'), salt, ITERATIONS, 32, 'sha256', (e, k) => (e ? reject(e) : resolve(k))));

async function makeVerifier(kind, answer) {
  const c = checkAnswer(kind, answer);
  if (c.error) throw Object.assign(new Error(c.error), { code: 'ANSWER' });
  const blob = Buffer.alloc(VERIFIER_BYTES);
  blob[0] = 1; blob[1] = kind === 'pin' ? 0 : 1; blob.writeUInt32BE(ITERATIONS, 2);
  const salt = crypto.randomBytes(16);
  salt.copy(blob, 6);
  (await derive(answer, salt)).copy(blob, 22);
  crypto.randomBytes(16).copy(blob, 54);
  return blob;
}

function verifierInfo(blob) {
  if (!Buffer.isBuffer(blob) || blob.length !== VERIFIER_BYTES || blob[0] !== 1 || blob[1] > 1 || blob.readUInt32BE(2) !== ITERATIONS) return { error: 'The saved unlock answer is damaged.' };
  return { kind: blob[1] === 0 ? 'pin' : 'password', generation: blob.subarray(54, 70).toString('hex') };
}

async function verify(blob, answer) {
  if (verifierInfo(blob).error || typeof answer !== 'string' || Buffer.byteLength(answer, 'utf8') > 1024) return false;
  const k = await derive(answer, blob.subarray(6, 22));
  return crypto.timingSafeEqual(k, blob.subarray(22, 54));
}

// The settings shown while the mode is on: English, serious, no dialog emoji. The saved choices
// are untouched and come back when the mode ends.
function effective(base, on) {
  if (!on) return { ...base };
  return { ...base, language: 'en', funnyEn: 1, funnyYue: 1 };
}
function available(capability, on) { return !(on && HIDDEN.includes(capability)); }

// Waiting time after wrong answers: five free tries, then 30 seconds doubling up to 15 minutes.
function waitAfter(failures) { return failures < 5 ? 0 : Math.min(15 * 60, 30 * 2 ** (failures - 5)) * 1000; }

module.exports = { VERSION, MAX_BYTES, ITERATIONS, VERIFIER_BYTES, ACCOUNT, TARGET, SHIPPED_NAME, HIDDEN, checkName, parseRecord, serialize, next, stamp, checkAnswer, makeVerifier, verifierInfo, verify, effective, available, waitAfter };
