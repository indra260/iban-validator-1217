# One-Pass Byte-Loop IBAN Validator — deferred head, mod-97 twice per IBAN

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![Rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/indra260/iban-validator-1217/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![Reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/indra260/iban-validator-1217/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

## About

Bounty: https://make.fun/c/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9

@naakent's entry for "Fastest Bulk IBAN Checksum Validator in Node" on
make.fun. `main.ts` (plain JavaScript, Node 22 standard library only)
reads the one `/input/<id>.in` file as a single buffer and walks it
once, byte by byte: spaces are skipped and a-z upper-cased as they
arrive, so no cleaned copy of any line and no regular expression is
ever built. The first four characters — two letters and the check
digits — are held aside as one six-digit number while the body
accumulates into the running mod-97 remainder; appending the head at
the end is `(body * 10^6 + head) mod 97`, and since `10^6 mod 97` is
27 the IBAN rearrangement costs one multiply instead of a second pass.
The remainder is reduced only once 12 digit-equivalents have piled up
(a letter counts two, so at most 13 accumulate, staying under
`97 * 10^13 < 2^53`), keeping every step exact while the expensive `%`
runs about twice per IBAN instead of once per character. A line known
invalid early — bad leading letters, a letter among the check digits,
an illegal character, a 35th character — is abandoned to a native
`indexOf` scan for its newline, and answers are written as bytes
straight into one preallocated buffer with no per-line string
allocation. Length 15–34, the `^[A-Z]{2}\d{2}[A-Z0-9]+$` shape, and
checksum 1 mod 97 decide VALID; anything else is INVALID, with XX
when the first two non-space characters are not both ASCII letters.

Verified locally against the kit's three public examples byte for
byte (including the ~95,000-line practice test) and against an
independent BigInt oracle on 60,022 generated lines covering every
edge kind in the rules, with zero mismatches and identical output
hashes across repeated runs.

## Run it

```bash
node main.ts
cat /output/*.out
```

## License

MIT, as declared in the LICENSE file.
