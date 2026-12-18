// Fastest bulk IBAN checksum validator (ISO 13616 mod-97), one byte pass.
//
// Spaces are skipped and a-z upper-cased as bytes arrive, so no cleaned
// copy of any line is ever built and no regular expression runs. The
// first four characters (two letters, two check digits) are held aside
// as one six-digit number while the body accumulates into the running
// remainder; appending the head at the end is then
// (body * 10^6 + head) mod 97, and 10^6 mod 97 is 27, so the IBAN
// rearrangement costs one multiply instead of a second pass over the
// line. The remainder is reduced only once 12 digit-equivalents have
// piled up (a letter counts two, so at most 13 ever accumulate): from
// below 97, thirteen more digits stay under 97 * 10^13 < 2^53, so
// every step is exact integer arithmetic and the expensive % runs
// about twice per IBAN instead of once per character. A line that is
// already known invalid (bad leading letters, a letter among the check
// digits, an illegal character, a 35th character) is abandoned to a
// native indexOf scan for its newline instead of a byte loop. Answers
// are written as bytes straight into one preallocated buffer, so no
// per-line string is allocated either. Bench variants that lost and
// were dropped: a classification table, finding the line end first,
// suffix copies with Buffer.set, an 11x output allocation, and
// reducing on a remainder threshold instead of a digit counter.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir).find((f) => f.endsWith('.in'));
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;
let out = Buffer.allocUnsafe(n + 65536);
let p = 0;
let i = 0;

while (i < n) {
  let c0 = 88; // 'X', kept unless two leading letters replace it
  let c1 = 88;
  let head = 0; // first four chars as a six-digit number
  let rem = 0; // body value, reduced every 12 digit-equivalents
  let w = 0; // digit-equivalents since the last reduction
  let count = 0; // non-space characters on this line
  let bad = false;

  for (; i < n; i++) {
    const c = buf[i];
    if (c === 10) break; // LF ends the line
    if (c === 32) continue; // spaces are stripped
    if (++count > 34) { bad = true; break; }
    if (count < 5) {
      if (count <= 2) {
        // Leading letters: A-Z or a-z, anything else means XX INVALID.
        if (c >= 65 && c <= 90) {
          if (count === 1) c0 = c; else c1 = c;
          head = head * 100 + (c - 55); // A=10 .. Z=35
        } else if (c >= 97 && c <= 122) {
          if (count === 1) c0 = c - 32; else c1 = c - 32;
          head = head * 100 + (c - 87); // a=10 .. z=35
        } else {
          c0 = 88; c1 = 88; bad = true; break;
        }
      } else if (c >= 48 && c <= 57) {
        head = head * 10 + (c - 48); // check digits must be digits
      } else {
        bad = true; break;
      }
    } else if (c >= 48 && c <= 57) {
      rem = rem * 10 + (c - 48);
      if (++w === 12) { rem %= 97; w = 0; }
    } else if (c >= 65 && c <= 90) {
      rem = rem * 100 + (c - 55);
      w += 2;
      if (w >= 12) { rem %= 97; w = 0; }
    } else if (c >= 97 && c <= 122) {
      rem = rem * 100 + (c - 87);
      w += 2;
      if (w >= 12) { rem %= 97; w = 0; }
    } else {
      bad = true; break; // punctuation or a byte outside ASCII
    }
  }
  if (bad) {
    // Skip the rest of the line with a native scan.
    const nl = buf.indexOf(10, i);
    i = nl === -1 ? n : nl;
  }
  if (i < n) i++; // consume the LF (the last line has one too)

  const valid = !bad && count >= 15 && ((rem % 97) * 27 + head) % 97 === 1;
  if (count < 2) { c0 = 88; c1 = 88; }
  if (p + 11 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger);
    out = bigger;
  }
  out[p++] = c0;
  out[p++] = c1;
  if (valid) {
    out[p++] = 32; out[p++] = 86; out[p++] = 65; out[p++] = 76;
    out[p++] = 73; out[p++] = 68; out[p++] = 10; // " VALID\n"
  } else {
    out[p++] = 32; out[p++] = 73; out[p++] = 78; out[p++] = 86;
    out[p++] = 65; out[p++] = 76; out[p++] = 73; out[p++] = 68;
    out[p++] = 10; // " INVALID\n"
  }
}

writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out.subarray(0, p));
