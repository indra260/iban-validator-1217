// Pair-Table IBAN Validator: two bytes per step, mod-97 twice per IBAN.
//
// One pass over the input bytes. The body of each line (everything after
// the first four stripped characters) is consumed two bytes at a time
// through a 65536-entry table that packs, for every byte pair, the pair's
// numeric value, its decimal multiplier, how many stripped characters it
// holds and how many decimal digits those characters expand to. Spaces
// and lower case are folded into the table, so the hot loop has no
// per-character branches. The running remainder is reduced mod 97 only
// when at least ten fresh digits have accumulated, which keeps every
// intermediate below 98 * 10^13, far inside the exact-integer range of a
// double. The four head characters are appended arithmetically at the
// end: total = body * 10^6 + head, and 10^6 mod 97 = 27, so a single
// final (rem * 27 + head) % 97 decides validity.
//
// Lines that cannot be valid (fewer than two leading letters, a letter
// in the check digits, a bad character, more than 34 stripped
// characters) bail out to a plain byte scan for the next LF, which is
// far cheaper than a native indexOf call for the short junk lines the
// tests are full of. Output is written byte by byte into a preallocated
// buffer; no string is built per line.
import fs from 'node:fs';

// ---- pair table -------------------------------------------------------
// Entry layout (Int32): value | multiplier << 12 | count << 26 |
// digit-length << 28. Zero marks a pair containing a byte that is not a
// space, digit or ASCII letter (LF included); every legal pair packs to
// a non-zero word because its multiplier is at least 1.
const T = new Int32Array(65536);
{
  // Per-byte facts for the 63 legal bytes: [value, multiplier, count, digits]
  const legal = [];
  legal.push([32, 0, 1, 0, 0]); // space: contributes nothing
  for (let c = 48; c <= 57; c++) legal.push([c, c - 48, 10, 1, 1]);
  for (let c = 65; c <= 90; c++) legal.push([c, c - 55, 100, 1, 2]);
  for (let c = 97; c <= 122; c++) legal.push([c, c - 87, 100, 1, 2]);
  for (const [a, va, ma, ca, da] of legal) {
    const row = a << 8;
    for (const [b, vb, mb, cb, db] of legal) {
      T[row | b] = (va * mb + vb) | ((ma * mb) << 12) | ((ca + cb) << 26) | ((da + db) << 28);
    }
  }
}

// ---- input ------------------------------------------------------------
let buf;
let outPath = null;
try {
  // Graded runs mount /input and /output; the local grade driver hands
  // the same directories over through the environment instead.
  const inDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const files = fs.readdirSync(inDir);
  const file = files.find((f) => f.endsWith('.in')) ?? files[0];
  buf = fs.readFileSync(inDir + '/' + file);
  outPath = outDir + '/' + file.replace(/\.in$/, '.out');
} catch {
  buf = fs.readFileSync(0); // local runs: stdin in, stdout out
}
// The tests end every line with LF; if a local file does not, add the
// sentinel so the scans below always terminate inside the buffer. An
// empty input has no lines and must produce no output, so it is left
// alone and the main loop simply never runs.
if (buf.length > 0 && buf[buf.length - 1] !== 10) {
  buf = Buffer.concat([buf, Buffer.from([10])]);
}
const b = new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
const n = b.length;

// ---- output buffer ----------------------------------------------------
// At most 11 bytes per line; grow by doubling if a test ever exceeds the
// first allocation (about 120k lines fit before the first grow).
let outB = Buffer.allocUnsafe(Math.max(1310720, n >> 1));
let out = new Uint8Array(outB.buffer, outB.byteOffset, outB.length);
let o = 0;
let i = 0;

while (i < n) {
  if (o + 11 > out.length) {
    const nb = Buffer.allocUnsafe(out.length * 2);
    outB.copy(nb);
    outB = nb;
    out = new Uint8Array(nb.buffer, nb.byteOffset, nb.length);
  }
  let c = b[i];
  if (c === 10) { // empty line
    out[o] = 88; out[o + 1] = 88; out[o + 2] = 32; out[o + 3] = 73;
    out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65; out[o + 7] = 76;
    out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10; o += 11; i++;
    continue;
  }

  // ---- head: two letters and two check digits, spaces anywhere -------
  let cc1, cc2, head;
  const f1 = c | 32, f2 = b[i + 1] | 32;
  if (f1 >= 97 && f1 <= 122 && f2 >= 97 && f2 <= 122 &&
      b[i + 2] >= 48 && b[i + 2] <= 57 && b[i + 3] >= 48 && b[i + 3] <= 57) {
    // Fast path: LLDD with no spaces, the common layout.
    cc1 = f1 - 32; cc2 = f2 - 32;
    head = (((cc1 - 55) * 100 + (cc2 - 55)) * 10 + (b[i + 2] - 48)) * 10 + (b[i + 3] - 48);
    i += 4;
  } else {
    while (c === 32) { i++; c = b[i]; }
    let f = c | 32;
    if (f < 97 || f > 122) { // fewer than two leading letters
      out[o] = 88; out[o + 1] = 88; out[o + 2] = 32; out[o + 3] = 73;
      out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65; out[o + 7] = 76;
      out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10; o += 11;
      while (b[i] !== 10) i++;
      i++;
      continue;
    }
    cc1 = f - 32; i++; c = b[i];
    while (c === 32) { i++; c = b[i]; }
    f = c | 32;
    if (f < 97 || f > 122) {
      out[o] = 88; out[o + 1] = 88; out[o + 2] = 32; out[o + 3] = 73;
      out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65; out[o + 7] = 76;
      out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10; o += 11;
      while (b[i] !== 10) i++;
      i++;
      continue;
    }
    cc2 = f - 32; i++; c = b[i];
    while (c === 32) { i++; c = b[i]; }
    if (c < 48 || c > 57) { // letter or junk in the check digits
      out[o] = cc1; out[o + 1] = cc2; out[o + 2] = 32; out[o + 3] = 73;
      out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65; out[o + 7] = 76;
      out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10; o += 11;
      while (b[i] !== 10) i++;
      i++;
      continue;
    }
    const d1 = c - 48; i++; c = b[i];
    while (c === 32) { i++; c = b[i]; }
    if (c < 48 || c > 57) {
      out[o] = cc1; out[o + 1] = cc2; out[o + 2] = 32; out[o + 3] = 73;
      out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65; out[o + 7] = 76;
      out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10; o += 11;
      while (b[i] !== 10) i++;
      i++;
      continue;
    }
    head = (((cc1 - 55) * 100 + (cc2 - 55)) * 10 + d1) * 10 + (c - 48);
    i++;
  }

  // ---- body: two bytes per step ---------------------------------------
  let rem = 0, cnt = 4, dl = 0, bad = false;
  for (;;) {
    const t = T[(b[i] << 8) | b[i + 1]];
    if (t === 0) {
      if (b[i] === 10) { i++; break; }
      if (b[i + 1] === 10) {
        // One trailing byte before the LF: fold it in as a pair with a
        // trailing space, which contributes nothing.
        const s = T[(b[i] << 8) | 32];
        if (s === 0) bad = true;
        else { rem = rem * ((s >> 12) & 16383) + (s & 4095); cnt += (s >> 26) & 3; }
        i += 2;
        break;
      }
      bad = true; // punctuation or a non-ASCII byte inside the line
      while (b[i] !== 10) i++;
      i++;
      break;
    }
    rem = rem * ((t >> 12) & 16383) + (t & 4095);
    cnt += (t >> 26) & 3;
    dl += t >> 28;
    i += 2;
    if (dl >= 10) {
      rem %= 97;
      dl = 0;
      if (cnt > 34) { // too long; stop paying for the rest of the line
        bad = true;
        while (b[i] !== 10) i++;
        i++;
        break;
      }
    }
  }

  if (!bad && cnt >= 15 && cnt <= 34 && (rem * 27 + head) % 97 === 1) {
    out[o] = cc1; out[o + 1] = cc2; out[o + 2] = 32; out[o + 3] = 86;
    out[o + 4] = 65; out[o + 5] = 76; out[o + 6] = 73; out[o + 7] = 68;
    out[o + 8] = 10; o += 9;
  } else {
    out[o] = cc1; out[o + 1] = cc2; out[o + 2] = 32; out[o + 3] = 73;
    out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65; out[o + 7] = 76;
    out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10; o += 11;
  }
}

if (outPath !== null) fs.writeFileSync(outPath, outB.subarray(0, o));
else fs.writeSync(1, outB, 0, o);
