// Segment-Mod IBAN Validator — bulk ISO 13616 mod-97 in one byte pass.
//
// The program lives in main.mjs behind a one-line main.ts shim (the kit
// rules explicitly allow this) so Node's type-stripping machinery only
// ever touches a single import line, not the whole validator.
//
// The four head characters are deferred: the rearranged number is the body
// digits followed by exactly six head digits, so the head only enters at
// the end as (bodyRemainder * 27 + head) % 97, since 10^6 % 97 = 27.
//
// The body is consumed two characters at a time through one packed table:
// each byte maps to (multiplier << 9) | (value << 3) | digitCount, where a
// digit has multiplier 10 / one digit and a letter multiplier 100 / two
// digits. Space, LF and everything else carry sentinel values 36/37/38.
//
// Digits accumulate into a small integer segment instead of a running
// remainder. Once the segment holds at least six digit-equivalents it is
// folded into the remainder with a power-of-ten-mod-97 table. The segment
// never reaches 10^9, so every operation stays in fast integer range and
// no floating-point modulo ever runs. Lines that cannot be valid (bad
// character, or stripped length past 34) are abandoned immediately and
// the rest of the line is skipped with a plain byte scan.
//
// Answers are written as packed 32-bit words into a preallocated buffer
// that doubles only when a line would not fit.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

let inPath, outPath;
if (process.argv.length > 2) { inPath = process.argv[2]; outPath = process.argv[3]; }
else {
  const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const nm = readdirSync(inDir)[0];
  inPath = inDir + '/' + nm;
  outPath = outDir + '/' + nm.slice(0, -3) + '.out';
}
let buf = readFileSync(inPath);
if (buf.length && buf[buf.length - 1] !== 10) buf = Buffer.concat([buf, Buffer.from([10])]);
const n = buf.length;
const a = new Uint8Array(buf.buffer, buf.byteOffset, n);

const VD = new Uint16Array(256).fill(38 << 3); // sentinel: not alphanumeric
VD[32] = 36 << 3; // space
VD[10] = 37 << 3; // LF
for (let c = 48; c <= 57; c++) VD[c] = (10 << 9) | ((c - 48) << 3) | 1;
for (let c = 65; c <= 90; c++) VD[c] = VD[c + 32] = (100 << 9) | ((c - 55) << 3) | 2;
const POW = [1, 10, 3, 30, 9, 90, 27, 76, 81, 34];

let cap = n + 64;
let out = Buffer.allocUnsafe(cap);
let ov = new Uint8Array(out.buffer, out.byteOffset, cap);
let odv = new DataView(out.buffer, out.byteOffset, cap);
let o = 0, i = 0;

while (i < n) {
  if (o + 11 > cap) {
    const nb = Buffer.allocUnsafe(cap * 2);
    out.copy(nb, 0, 0, o);
    out = nb; cap *= 2;
    ov = new Uint8Array(out.buffer, out.byteOffset, cap);
    odv = new DataView(out.buffer, out.byteOffset, cap);
  }
  let b = a[i];
  while (b === 32) b = a[++i];
  if (b === 10) { // empty or spaces only
    odv.setUint32(o, 0x49205858, true); odv.setUint32(o + 4, 0x4c41564e, true);
    ov[o + 8] = 73; ov[o + 9] = 68; ov[o + 10] = 10; o += 11;
    i++; continue;
  }
  const c0 = b & 223; // folds a-z onto A-Z; other bytes stay outside 65..90
  b = a[++i]; while (b === 32) b = a[++i];
  if (b === 10) { // a single character
    odv.setUint32(o, 0x49205858, true); odv.setUint32(o + 4, 0x4c41564e, true);
    ov[o + 8] = 73; ov[o + 9] = 68; ov[o + 10] = 10; o += 11;
    i++; continue;
  }
  const c1 = b & 223;
  if (c0 < 65 || c0 > 90 || c1 < 65 || c1 > 90) {
    odv.setUint32(o, 0x49205858, true); odv.setUint32(o + 4, 0x4c41564e, true);
    ov[o + 8] = 73; ov[o + 9] = 68; ov[o + 10] = 10; o += 11;
    while (a[i++] !== 10) {}
    continue;
  }
  i++;
  b = a[i]; while (b === 32) b = a[++i];
  const d2 = b - 48;
  if (d2 < 0 || d2 > 9) {
    odv.setUint32(o, c0 | (c1 << 8) | 0x49200000, true); odv.setUint32(o + 4, 0x4c41564e, true);
    ov[o + 8] = 73; ov[o + 9] = 68; ov[o + 10] = 10; o += 11;
    while (a[i++] !== 10) {}
    continue;
  }
  i++; b = a[i]; while (b === 32) b = a[++i];
  const d3 = b - 48;
  if (d3 < 0 || d3 > 9) {
    odv.setUint32(o, c0 | (c1 << 8) | 0x49200000, true); odv.setUint32(o + 4, 0x4c41564e, true);
    ov[o + 8] = 73; ov[o + 9] = 68; ov[o + 10] = 10; o += 11;
    while (a[i++] !== 10) {}
    continue;
  }
  i++;

  let r = 0, seg = 0, segD = 0, len = 4;
  body: for (;;) {
    b = a[i++];
    const vd = VD[b], v = (vd >> 3) & 63;
    if (v < 36) {
      const vd2 = VD[a[i]], v2 = (vd2 >> 3) & 63;
      if (v2 < 36) {
        const m2 = vd2 >> 9;
        seg = seg * ((vd >> 9) * m2) + v * m2 + v2;
        segD += (vd & 3) + (vd2 & 3);
        i++; len += 2;
      } else {
        seg = seg * (vd >> 9) + v;
        segD += vd & 3;
        len++;
      }
      if (segD >= 6) { r = (r * POW[segD] + seg) % 97; seg = 0; segD = 0; }
      if (len > 34) break body;
      continue;
    }
    if (v === 36) continue; // space
    if (v === 37) break body; // LF: line finished
    len = 99; break body; // any other byte poisons the line
  }
  if (segD) r = (r * POW[segD] + seg) % 97;
  if (len > 34) {
    odv.setUint32(o, c0 | (c1 << 8) | 0x49200000, true); odv.setUint32(o + 4, 0x4c41564e, true);
    ov[o + 8] = 73; ov[o + 9] = 68; ov[o + 10] = 10; o += 11;
    while (a[i++] !== 10) {}
    continue;
  }
  const head = (((c0 - 55) * 100 + (c1 - 55)) * 10 + d2) * 10 + d3;
  if (len >= 15 && (r * 27 + head) % 97 === 1) {
    odv.setUint32(o, c0 | (c1 << 8) | 0x56200000, true); odv.setUint32(o + 4, 0x44494c41, true);
    ov[o + 8] = 10; o += 9;
  } else {
    odv.setUint32(o, c0 | (c1 << 8) | 0x49200000, true); odv.setUint32(o + 4, 0x4c41564e, true);
    ov[o + 8] = 73; ov[o + 9] = 68; ov[o + 10] = 10; o += 11;
  }
}
writeFileSync(outPath, out.subarray(0, o));
