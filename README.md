# Segment-Mod IBAN Validator

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/indra260/iban-validator-1217/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/indra260/iban-validator-1217/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Bulk IBAN checksum validation (ISO 13616 mod-97) in pure Node, built for
least CPU time over roughly a million candidate lines.

## How it works

- The validator lives in `main.mjs` behind a one-line `main.ts` shim
  (explicitly allowed by the kit rules), so Node's type-stripping only
  ever processes a single import line instead of the whole program.
- One pass over the input bytes; spaces are skipped and lower case is
  folded as bytes arrive, never by transforming strings.
- The four head characters are deferred. The rearranged number is the
  body digits followed by exactly six head digits, so the head enters
  only at the end: `(bodyRemainder * 27 + head) % 97`, because
  `10^6 % 97 = 27`.
- The body is consumed two characters at a time through a single packed
  table mapping each byte to its multiplier, value and digit count
  (digit: ×10, one digit; letter: ×100, two digits; space, LF and junk
  carry sentinel values).
- Digits accumulate into a small integer segment. At six or more
  digit-equivalents the segment folds into the running remainder via a
  power-of-ten-mod-97 table. The segment stays below 10^9, so all
  arithmetic is fast integer work and no floating-point modulo runs —
  that was the single biggest CPU saving found while tuning.
- Lines that cannot pass (a non-alphanumeric byte in the body, or a
  stripped length over 34) are abandoned on the spot; the remainder of
  the line is skipped with a plain byte scan.
- Answers are emitted as packed 32-bit words into a preallocated buffer
  that doubles only when the next answer would not fit, so empty-line
  heavy inputs stay correct without paying for a worst-case allocation.

## Verification

- Byte-identical output on the kit's three public examples, including
  the ~95,000-line practice test.
- Fuzzed against an independent BigInt oracle over valid and mutated
  IBANs, every layout (compact, groups of four, spaces anywhere, lower
  and mixed case), boundary lengths 13–36, check digits 00/01/02/97/98/99,
  letters in the check digits, punctuation and non-ASCII letters, and
  lines with fewer than two leading letters: zero mismatches.
- Deterministic: repeated runs produce identical bytes.
