'use strict';
// Chunked, authenticated encryption for Lockbox packages and catalogs.
//
// Format "LBX1":
//   header  = magic "LBX1" | version u8 | log2N u8 | r u8 | p u8 | salt[16] | noncePrefix[8] | chunkSize u32be
//   chunks  = repeated { length u32be | ciphertext[length] | tag[16] }
// Each chunk is AES-256-GCM with nonce = noncePrefix || counter u32be and
// additional data = header || counter u32be || finalFlag u8. The last chunk
// carries finalFlag = 1, so truncation and reordering are both detected.
// The key comes from scrypt(password, salt). One catalog password can protect
// every package because every file gets its own random salt and nonce prefix.

const crypto = require('node:crypto');
const { Transform } = require('node:stream');

const MAGIC = Buffer.from('LBX1', 'ascii');
const VERSION = 1;
const HEADER_LEN = 4 + 1 + 3 + 16 + 8 + 4;
const TAG_LEN = 16;
const DEFAULT_CHUNK = 4 * 1024 * 1024;
const DEFAULT_KDF = { log2N: 17, r: 8, p: 1 };
const MAX_CHUNK = 64 * 1024 * 1024;

class WrongPasswordError extends Error {
  constructor(message = 'The password is wrong, or the data was changed after it was encrypted.') {
    super(message);
    this.code = 'LBX_WRONG_PASSWORD';
  }
}

class FormatError extends Error {
  constructor(message) {
    super(message);
    this.code = 'LBX_FORMAT';
  }
}

function deriveKey(password, salt, kdf) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('A catalog password is required.');
  }
  const N = 2 ** kdf.log2N;
  const maxmem = 256 * N * kdf.r + 32 * 1024 * 1024;
  return crypto.scryptSync(password.normalize('NFC'), salt, 32, { N, r: kdf.r, p: kdf.p, maxmem });
}

function buildHeader({ kdf, salt, noncePrefix, chunkSize }) {
  const h = Buffer.alloc(HEADER_LEN);
  MAGIC.copy(h, 0);
  h[4] = VERSION;
  h[5] = kdf.log2N;
  h[6] = kdf.r;
  h[7] = kdf.p;
  salt.copy(h, 8);
  noncePrefix.copy(h, 24);
  h.writeUInt32BE(chunkSize, 32);
  return h;
}

function parseHeader(h) {
  if (h.length < HEADER_LEN || !h.subarray(0, 4).equals(MAGIC)) {
    throw new FormatError('This is not a Lockbox encrypted file.');
  }
  if (h[4] !== VERSION) throw new FormatError(`Unsupported Lockbox format version ${h[4]}.`);
  const kdf = { log2N: h[5], r: h[6], p: h[7] };
  if (kdf.log2N < 10 || kdf.log2N > 22 || kdf.r < 1 || kdf.r > 32 || kdf.p < 1 || kdf.p > 16) {
    throw new FormatError('The key settings in this file are out of the supported range.');
  }
  const chunkSize = h.readUInt32BE(32);
  if (chunkSize < 1024 || chunkSize > MAX_CHUNK) throw new FormatError('The chunk size in this file is out of range.');
  return {
    kdf,
    salt: Buffer.from(h.subarray(8, 24)),
    noncePrefix: Buffer.from(h.subarray(24, 32)),
    chunkSize,
    header: Buffer.from(h.subarray(0, HEADER_LEN)),
  };
}

function chunkIv(noncePrefix, counter) {
  const iv = Buffer.alloc(12);
  noncePrefix.copy(iv, 0);
  iv.writeUInt32BE(counter, 8);
  return iv;
}

function chunkAad(header, counter, final) {
  const aad = Buffer.alloc(header.length + 5);
  header.copy(aad, 0);
  aad.writeUInt32BE(counter, header.length);
  aad[header.length + 4] = final ? 1 : 0;
  return aad;
}

function createEncryptStream(password, options = {}) {
  const kdf = options.kdf || DEFAULT_KDF;
  const chunkSize = options.chunkSize || DEFAULT_CHUNK;
  const salt = crypto.randomBytes(16);
  const noncePrefix = crypto.randomBytes(8);
  const header = buildHeader({ kdf, salt, noncePrefix, chunkSize });
  const key = deriveKey(password, salt, kdf);
  let counter = 0;
  let pending = Buffer.alloc(0);
  let headerSent = false;

  function sealChunk(stream, plain, final) {
    if (counter >= 0xffffffff) throw new Error('The file is too large for one Lockbox stream.');
    const cipher = crypto.createCipheriv('aes-256-gcm', key, chunkIv(noncePrefix, counter));
    cipher.setAAD(chunkAad(header, counter, final));
    const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(ct.length, 0);
    stream.push(Buffer.concat([len, ct, cipher.getAuthTag()]));
    counter += 1;
  }

  return new Transform({
    transform(data, _enc, cb) {
      try {
        if (!headerSent) { this.push(header); headerSent = true; }
        pending = pending.length ? Buffer.concat([pending, data]) : data;
        // Keep at least one byte back so the final chunk is never empty unless the input is.
        while (pending.length > chunkSize) {
          sealChunk(this, pending.subarray(0, chunkSize), false);
          pending = pending.subarray(chunkSize);
        }
        cb();
      } catch (err) { cb(err); }
    },
    flush(cb) {
      try {
        if (!headerSent) { this.push(header); headerSent = true; }
        sealChunk(this, pending, true);
        key.fill(0);
        cb();
      } catch (err) { cb(err); }
    },
  });
}

function createDecryptStream(password) {
  let buf = Buffer.alloc(0);
  let meta = null;
  let key = null;
  let counter = 0;
  let finished = false;

  return new Transform({
    transform(data, _enc, cb) {
      try {
        buf = buf.length ? Buffer.concat([buf, data]) : data;
        if (!meta) {
          if (buf.length < HEADER_LEN) return cb();
          meta = parseHeader(buf.subarray(0, HEADER_LEN));
          key = deriveKey(password, meta.salt, meta.kdf);
          buf = buf.subarray(HEADER_LEN);
        }
        while (buf.length >= 4) {
          if (finished) throw new FormatError('Extra data was found after the end of the encrypted file.');
          const len = buf.readUInt32BE(0);
          if (len > meta.chunkSize) throw new FormatError('A chunk in this file is larger than allowed.');
          const total = 4 + len + TAG_LEN;
          if (buf.length < total) break;
          const ct = buf.subarray(4, 4 + len);
          const tag = buf.subarray(4 + len, total);
          // A chunk shorter than chunkSize must be the final one; a full chunk may still be final.
          let plain = null;
          for (const final of len < meta.chunkSize ? [true] : [false, true]) {
            try {
              const d = crypto.createDecipheriv('aes-256-gcm', key, chunkIv(meta.noncePrefix, counter));
              d.setAAD(chunkAad(meta.header, counter, final));
              d.setAuthTag(tag);
              plain = Buffer.concat([d.update(ct), d.final()]);
              finished = final;
              break;
            } catch { /* try the other flag, then give up */ }
          }
          if (!plain) throw new WrongPasswordError();
          this.push(plain);
          counter += 1;
          buf = buf.subarray(total);
        }
        cb();
      } catch (err) { cb(err); }
    },
    flush(cb) {
      if (key) key.fill(0);
      if (!meta) return cb(new FormatError('The encrypted file is empty or cut short.'));
      if (!finished || buf.length) return cb(new FormatError('The encrypted file is cut short; the download may be incomplete.'));
      cb();
    },
  });
}

async function streamToBuffer(stream) {
  const parts = [];
  for await (const p of stream) parts.push(p);
  return Buffer.concat(parts);
}

async function encryptBuffer(password, plain, options) {
  const s = createEncryptStream(password, options);
  const done = streamToBuffer(s);
  s.end(plain);
  return done;
}

async function decryptBuffer(password, data) {
  const s = createDecryptStream(password);
  const done = streamToBuffer(s);
  s.end(data);
  return done;
}

module.exports = {
  createEncryptStream,
  createDecryptStream,
  encryptBuffer,
  decryptBuffer,
  WrongPasswordError,
  FormatError,
  DEFAULT_KDF,
  HEADER_LEN,
};
