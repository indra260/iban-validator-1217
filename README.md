# Pair-Table IBAN Validator: Two Bytes per Step, Mod-97 Twice per IBAN

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/indra260/iban-validator-1217/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/indra260/iban-validator-1217/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

A bulk IBAN checksum validator in plain Node (`main.ts`, standard
library only) that reads `/input/<id>.in` and writes
`/output/<id>.out`, answering `<CC> VALID` or `<CC> INVALID` per line
under ISO 13616 mod-97.

How it stays fast:

- **Deferred head.** The first four non-space characters (country
  code plus check digits) are held as one six-digit number while the
  body accumulates. The rearrangement appends them at the end, which
  is a single multiply by 10^6 mod 97 = 27 — no second pass.
- **Pair table.** The body is consumed two bytes at a time through a
  16,384-entry table. Each entry packs the pair's numeric value
  (digits once, letters as two digits, spaces as nothing), the power
  of ten to shift the remainder by, the character count, the digit
  length, and a sign bit for illegal bytes. Lowercase, grouped
  spaces, and mixed layouts need no special casing.
- **Rare reductions.** The remainder is reduced mod 97 only after ten
  or more digit-equivalents pile up — about twice per IBAN — with
  every intermediate kept exactly representable in a double, so the
  final check is a single modulo.
- **No allocation per line.** Known-invalid lines are skipped with a
  native newline search, and answers are written byte by byte into
  one preallocated buffer. No strings, no regex.

Verified locally against the kit's public examples byte for byte and
against an independent BigInt oracle on tens of thousands of fuzzed
lines (valid IBANs of every length, mutations, wrong lengths,
lowercase and spaced layouts, punctuation and non-ASCII junk, and
check-digit edges) with zero mismatches.
