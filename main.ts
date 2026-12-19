// Bulk IBAN checksum validator, built for speed in plain Node.
//
// The whole input is scanned as bytes. The first four non-space
// characters of a line (two letters, two check digits) are held aside
// as one six-digit number, because the ISO 13616 rearrangement moves
// them to the end: appending them later is a single multiply by
// 10^6 mod 97 = 27 instead of a second pass over the line.
//
// The body is consumed two bytes at a time through a lookup table.
// Each table entry packs everything a byte pair contributes: its
// numeric value (digits count once, letters count as two digits,
// spaces count as nothing), the power of ten to shift the running
// remainder by, how many real characters the pair held, its digit
// length, and a sign bit marking pairs that can never appear in a
// valid IBAN. The remainder is only reduced mod 97 once ten or more
// digit-equivalents have piled up, which keeps every intermediate
// value exactly representable in a double while cutting the number
// of modulo operations to roughly two per IBAN.
//
// A line that is already known to be invalid is abandoned to the
// next newline with a native indexOf, and answers are written byte
// by byte into one preallocated buffer: no strings, no regex, no
// per-line allocation.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const POW10 = [1, 10, 100, 1000, 10000];

// What one body byte contributes, per ASCII code: its numeric
// value, its digit length, whether it counts as a character, and
// whether it is illegal. Spaces contribute nothing at all; digits
// count once; letters count as their two-digit value (A=10..Z=35),
// with lowercase folded up. Everything else starts out illegal.
const BYTE_VALUE = new Int16Array(128);
const BYTE_DIGITS = new Int8Array(128);
const BYTE_COUNT = new Int8Array(128);
const BYTE_BAD = new Int8Array(128).fill(1);
BYTE_BAD[32] = 0;
for (let c = 48; c <= 57; c++) {
  BYTE_VALUE[c] = c - 48;
  BYTE_DIGITS[c] = 1;
  BYTE_COUNT[c] = 1;
  BYTE_BAD[c] = 0;
}
for (let c = 65; c <= 90; c++) {
  BYTE_VALUE[c] = c - 55;
  BYTE_DIGITS[c] = 2;
  BYTE_COUNT[c] = 1;
  BYTE_BAD[c] = 0;
}
for (let c = 97; c <= 122; c++) {
  BYTE_VALUE[c] = c - 87;
  BYTE_DIGITS[c] = 2;
  BYTE_COUNT[c] = 1;
  BYTE_BAD[c] = 0;
}

// Pair table, indexed by (first byte << 7) | second byte for ASCII.
// Packed layout: value in bits 0..11, shift multiplier in bits
// 12..25, character count in bits 26..27, digit length in bits
// 28..30, and the sign bit set when either byte is illegal.
const PAIR = new Int32Array(16384);
for (let a = 0; a < 128; a++) {
  const va = BYTE_VALUE[a];
  const da = BYTE_DIGITS[a];
  const ca = BYTE_COUNT[a];
  const ba = BYTE_BAD[a];
  const base = a << 7;
  for (let b = 0; b < 128; b++) {
    const digits = da + BYTE_DIGITS[b];
    PAIR[base | b] =
      (va * POW10[BYTE_DIGITS[b]] + BYTE_VALUE[b]) |
      (POW10[digits] << 12) |
      ((ca + BYTE_COUNT[b]) << 26) |
      (digits << 28) |
      ((ba | BYTE_BAD[b]) << 31);
  }
}

function solve(input) {
  const n = input.length;
  // Padded copy so pair reads and the head probe never run off the
  // end; the padding bytes are newlines, which end any open line.
  const buf = new Uint8Array(n + 4);
  buf.set(input);
  buf[n] = 10;
  buf[n + 1] = 10;
  buf[n + 2] = 10;
  buf[n + 3] = 10;

  let cap = (n >> 1) + 1024;
  let out = new Uint8Array(cap + 16);
  let o = 0;
  let i = 0;

  while (i < n) {
    // Empty lines are answered without touching the machinery below.
    if (buf[i] === 10) {
      if (o + 16 > cap) {
        const bigger = new Uint8Array(cap * 2 + 16);
        bigger.set(out.subarray(0, o));
        out = bigger;
        cap *= 2;
      }
      out[o++] = 88;
      out[o++] = 88;
      out[o++] = 32;
      out[o++] = 73;
      out[o++] = 78;
      out[o++] = 86;
      out[o++] = 65;
      out[o++] = 76;
      out[o++] = 73;
      out[o++] = 68;
      out[o++] = 10;
      i++;
      continue;
    }

    let cc1 = 88; // 'X'
    let cc2 = 88;
    let head = 0;
    let bad = false;
    let pos = 0; // non-space characters consumed in the head; -1 = line ended

    // Fast path: the common LLDD opening with no spaces inside it.
    // Setting bit 5 folds both cases onto lowercase, so one range
    // check per letter covers A-Z and a-z; the folded byte minus 87
    // is the letter's two-digit value.
    const a = buf[i];
    const b = buf[i + 1];
    const c = buf[i + 2];
    const d = buf[i + 3];
    const la = a | 32;
    const lb = b | 32;
    if (la >= 97 && la <= 122 && lb >= 97 && lb <= 122 && c >= 48 && c <= 57 && d >= 48 && d <= 57) {
      cc1 = la - 32;
      cc2 = lb - 32;
      head = ((la - 87) * 100 + (lb - 87)) * 100 + (c - 48) * 10 + (d - 48);
      pos = 4;
      i += 4;
    } else {
      // Slow path: walk the head allowing spaces anywhere. The
      // country code is only adopted once both letters are known
      // good; anything else reports XX.
      let first = 88;
      while (pos < 4 && i < n) {
        let ch = buf[i++];
        if (ch === 10) {
          pos = -1;
          break;
        }
        if (ch === 32) continue;
        if (ch >= 97 && ch <= 122) ch -= 32;
        if (pos < 2) {
          if (ch < 65 || ch > 90) {
            bad = true;
            break;
          }
          if (pos === 0) first = ch;
          else {
            cc1 = first;
            cc2 = ch;
          }
          head = head * 100 + (ch - 55);
        } else {
          if (ch < 48 || ch > 57) {
            bad = true;
            break;
          }
          head = head * 10 + (ch - 48);
        }
        pos++;
      }
    }

    let rem = 0;
    let weight = 0; // digit-equivalents since the last reduction
    let body = 0; // non-space body characters
    if (!bad && pos === 4) {
      for (;;) {
        const c1 = buf[i];
        if (c1 === 10) {
          i++;
          break;
        }
        const c2 = buf[i + 1];
        if (c1 >= 128 || c2 >= 128) {
          bad = true;
          break;
        }
        if (c2 === 10) {
          // One trailing character: pair it with a space so the
          // table still describes it exactly.
          const p = PAIR[(c1 << 7) | 32];
          if (p < 0) {
            bad = true;
            break;
          }
          body += (p >> 26) & 3;
          rem = rem * ((p >> 12) & 16383) + (p & 4095);
          i += 2;
          break;
        }
        const p = PAIR[(c1 << 7) | c2];
        if (p < 0) {
          bad = true;
          break;
        }
        body += (p >> 26) & 3;
        rem = rem * ((p >> 12) & 16383) + (p & 4095);
        weight += (p >>> 28) & 7;
        if (weight >= 10) {
          rem %= 97;
          weight = 0;
          // Overlong bodies are rejected here, at reduction points,
          // rather than on every pair; the final length check below
          // catches any that end between reductions. A line of pure
          // spaces never reaches this, but it also never grows the
          // body count, and pairs still scan it two bytes at a time.
          if (body > 30) {
            bad = true;
            break;
          }
        }
        i += 2;
      }
    }

    if (bad) {
      const j = input.indexOf(10, i);
      i = j < 0 ? n : j + 1;
    }

    // Total length 15..34 means a body of 11..30; the deferred head
    // is appended with the x27 factor explained at the top. One
    // modulo suffices here: the reduction rule above keeps
    // rem < 97 * 10^11 at this point (at most nine unreduced
    // digit-equivalents, plus a trailing character worth two), so
    // rem * 27 + head stays far below 2^53 and exact.
    const valid =
      !bad && pos === 4 && body >= 11 && body <= 30 && (rem * 27 + head) % 97 === 1;

    if (o + 16 > cap) {
      const bigger = new Uint8Array(cap * 2 + 16);
      bigger.set(out.subarray(0, o));
      out = bigger;
      cap *= 2;
    }
    out[o++] = cc1;
    out[o++] = cc2;
    out[o++] = 32;
    if (valid) {
      out[o++] = 86; // V
      out[o++] = 65; // A
      out[o++] = 76; // L
      out[o++] = 73; // I
      out[o++] = 68; // D
    } else {
      out[o++] = 73; // I
      out[o++] = 78; // N
      out[o++] = 86; // V
      out[o++] = 65; // A
      out[o++] = 76; // L
      out[o++] = 73; // I
      out[o++] = 68; // D
    }
    out[o++] = 10;
  }

  return out.subarray(0, o);
}

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
mkdirSync(outputDir, { recursive: true });
const names = readdirSync(inputDir).filter((name) => name.endsWith('.in'));
for (const name of names) {
  const data = readFileSync(join(inputDir, name));
  writeFileSync(join(outputDir, name.slice(0, -3) + '.out'), solve(data));
}
