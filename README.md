# Pair-Table IBAN Validator: Two Bytes per Step, Mod-97 Twice per IBAN

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/indra260/iban-validator-1217/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/indra260/iban-validator-1217/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

A bulk IBAN checksum validator for Node.js 22 (`node main.ts`, standard
library only) that reads one candidate IBAN per line from
`/input/<id>.in` and writes `<CC> VALID`, `<CC> INVALID` or
`XX INVALID` per line to `/output/<id>.out`, following ISO 13616
mod-97 exactly: spaces stripped, ASCII upper-casing, length 15-34,
pattern `LLDD` plus alphanumerics, first four characters moved to the
end.

How it is fast:

- **Two bytes per step.** The body of each line is consumed through a
  65,536-entry table that packs every byte pair's numeric value,
  decimal multiplier, stripped-character count and expanded digit
  length into one Int32. Spaces and lower case fold into the table, so
  the hot loop has no per-character branches.
- **Mod-97 about twice per IBAN.** The running remainder is reduced
  only once ten fresh digits have accumulated, keeping every
  intermediate below 98 x 10^13, safely inside the exact-integer range
  of a double. The head characters are appended arithmetically
  (`10^6 mod 97 = 27`), so one final `(rem * 27 + head) % 97` decides.
- **Cheap bail-outs.** Lines that cannot be valid (fewer than two
  leading letters, a letter in the check digits, punctuation or a
  non-ASCII byte, over 34 stripped characters) drop to a plain byte
  scan for the next LF instead of paying for a native `indexOf` call
  per junk line.
- **No per-line strings.** Answers are written byte by byte into a
  preallocated buffer and flushed with a single write.

Verified locally against the kit's three public examples
(byte-identical, including the 95,189-line practice test) and a
BigInt-oracle fuzz over valid, mutated, mis-sized, junk and
non-ASCII lines.
