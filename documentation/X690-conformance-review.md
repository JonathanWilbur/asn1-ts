# X.690 conformance review — asn1-ts 11.5.3

**Priority:** Fix the encoders that silently change the abstract value first. For example, `1 + Number.EPSILON` is written as the REAL value `1`, and a GeneralizedTime ending in `.520Z` is written as the preceding whole second. Also fix the BER indefinite-length option before relying on it for constructed messages: it changes even a child INTEGER into a constructed encoding.

**Basis.** Source revision `d3dda17a6a7a3d90729c7711bcd2cf65b1e06b2c`; Recommendation ITU-T X.690 (02/2021), supplied as `documentation/X.690.pdf`. Clause numbers below refer to that edition. I built the checkout with `npm run build`, ran the existing Node test suite (passed), and checked the examples below against the built code with Node v25.9.0. This is a source and test-vector review, not a certification of unmentioned behavior.

**How to read the evidence.** Hex strings are complete tag-length-value encodings (TLVs) unless labelled *contents*. Text in quotes denotes characters, not hex. In particular, “accepted” for a typed value means the named accessor/decoder returned a result, not just that a generic TLV reader found a boundary. To repeat the examples, run `node --input-type=module` from the repository root after the build:

```js
import * as a from "./dist/index.mjs";
import * as f from "./dist/functional.mjs";
function read(Type, hex) {
    const el = new Type();
    el.fromBytes(Buffer.from(hex.replace(/\s/g, ""), "hex"));
    return el;
}
const hex = el => el.toBytes().toString("hex");
```

**Severity** is about correctness and interoperability: **High** denotes silent changes to a valid value or broken output on an ordinary supported encoding path; **Medium** denotes more limited wrong output, rejection of valid input, or acceptance of forbidden forms by a rule-specific API; **Low** denotes a narrower input-validation or convenience-API issue. Acceptance issues matter when the caller intends to validate an encoding; §7.3 requires BER receivers to support legal alternatives, while §7.4 distinguishes CER and DER from BER.

## Framing and constructed values

### ~~1. High — BER indefinite-length preference changes primitive values into constructors~~

**Location:** `source/codecs/ber.mts:791–795, 815–825, 830–843, 852–863, 870–882`. **Rule:** §§8.1.2.5, 8.1.3.2, 8.3.1.

**Confirmed:** With `a.BERElement.lengthEncodingPreference = a.LengthEncodingPreference.indefinite`, `hex(f._encodeInteger(5, f.BER))` is `22 80 05 00 00`. The first octet now says *constructed INTEGER*, and `05` is still the raw integer contents, not an encoded child. INTEGER must remain `02 01 05` even inside an indefinite-length SEQUENCE. The preference is static; restore its previous value after the test.

**Proposed fix:** Use indefinite length only when the element is already constructed. Use the same decision for the identifier, length, size calculation, and end-of-contents emission in both contiguous and fragmented output.

### ~~2. High — a parent's cached length can describe yesterday's children~~

**Location:** `source/codecs/ber.mts:799–825`, `source/codecs/der.mts:867–885`, `source/codecs/cer.mts:986–1006`. **Rule:** §§8.1.3.3, 8.9.2.

**Confirmed:** Make a one-byte OCTET STRING child, create its parent with `fromSequence([child])`, call `parent.tlvLength()`, then set `child.octetString = Uint8Array.of(1, 2)`. In BER (definite) and DER, `Buffer.concat(parent.toBuffers())` gives `30 03 04 02 01 02`: the parent claims three content octets but emits four. With CER, the indefinite wire header avoids the wrong length field, but `tlvLength()` still reports 7 for an eight-byte encoding. Nothing in this example modifies a private buffer.

**Proposed fix:** Do not cache constructed lengths across mutations of live children or of the child array. Recompute when serializing, or snapshot immutable children and their encodings together. Test changing a child after sizing the parent, including across a length-width boundary.

### 3. Medium — high tag numbers have different ranges in the setter, writer, and reader

**Location:** `source/asn1.mts:166–170, 231–242`; `source/codecs/x690/encoders/writeTagAndLength.mts:54–66`; `source/codecs/ber.mts:692–708`, `source/codecs/cer.mts:741–757`, `source/codecs/der.mts:702–718`. **Rule:** §§8.1.2.3–8.1.2.4.

**Confirmed:** A primitive context-specific element with tag `2**21` and empty contents is correctly written as `9f 81 80 80 00 00`, but all three readers throw `ASN1OverflowError` on those six bytes. Their loop ends after only three subsequent identifier octets. Separately, the setter accepts tag `2**32 + 31`, but all three writers emit `9f 1f 00`, the encoding of **31**. JavaScript's unsigned right shift discards all bits above bit 31.

**Proposed fix:** Count, emit, and read base-128 groups using exact arithmetic up to the same explicit limit. For the current safe-integer API, division/remainder and checked multiply/add suffice. Reject unsupported values rather than emitting a different tag.

### ~~4. Medium — BER tag and length decoding disagree with the permitted forms~~

**Location:** `source/codecs/ber.mts:675–709, 762–779`. **Rule:** §§7.3, 8.1.2.2, 8.1.3.5.

**Confirmed:** `read(a.BERElement, "1f 02 01 01").integer` returns `1`. Tag 2 must use the single identifier octet `02`; BER's latitude for nonminimal **lengths** does not extend to low tag numbers. Conversely, the legal BER OCTET STRING `04 85 00 00 00 00 01 41` is rejected as too large. Its contents length is just one; BER expressly permits leading zero length octets.

**Proposed fix:** Apply the decoded-tag `< 31` check already present in the CER/DER readers. For BER long lengths, distinguish the number of length octets from the size of the represented value: skip leading zeroes and use checked unsigned arithmetic on the significant octets. Keep DER/CER's shortest-length checks.

### ~~5. Medium — an inner end marker can stand in for a missing outer one~~

**Location:** `source/codecs/ber.mts:734–759`, `source/codecs/cer.mts:786–811`. **Rule:** §§8.1.3.6.2, 8.1.5.

**Confirmed:** `30 80 30 80 00 00` opens two indefinite-length SEQUENCEs and closes only the inner one. Both readers return success for the outer element and give it the incomplete contents `30 80`. The loop runs out of input after the child; the fallback inspects the last two raw bytes rather than checking that it read an end marker **at this nesting level**.

**Proposed fix:** Track whether this invocation consumed its own exact `00 00` terminator at a child boundary. Return the contents ending at the start of that terminator; otherwise report truncation.

### ~~6. Medium — CER accepts definite constructed lengths and incorrect string fragmentation~~

**Location:** `source/codecs/cer.mts:763–779, 814–850` (lengths), `:95–124, 256–265, 923–962` (string forms). **Rule:** §§9.1–9.2.

**Confirmed:** `read(a.CERElement, "30 03 02 01 01").sequence` returns a child INTEGER `1`; a CER SEQUENCE needs indefinite length. For an independent test *with* an indefinite length, `24 80 04 01 41 00 00` decodes as the one-byte OCTET STRING `"A"`; it must be primitive `04 01 41`. In the other direction, a primitive `04 82 03 e9` followed by 1,001 zero octets returns all 1,001 octets. The same short-constructed problem occurs for BIT STRING: `23 80 03 02 00 80 00 00` is accepted by `.bitString`.

**Proposed fix:** Reject definite constructed lengths in CER's TLV reader. In the typed string decoders check both the primitive/constructed threshold and fragment sizes and construction. For BIT STRING, count the unused-bits octet **once** in the equivalent primitive length. Keep BER's different fragmentation rules.

## SET and SET OF

### ~~7. High — SET sorting compares serialized bytes instead of ASN.1 tags~~

**Location:** `source/utils/sortCanonically.mts:13–26`, called from `source/codecs/der.mts:262–265` and `source/codecs/cer.mts:336–339`. **Rule:** §§9.3, 10.3. Section 11.6 is for **SET OF**, not SET.

**Confirmed:** Make a SET with a context-specific constructed `[1]` (empty SEQUENCE) and primitive `[2]` (INTEGER 7). DER `fromSet` emits `31 05 82 01 07 a1 00`. `[1]` must precede `[2]`: the required DER encoding is `31 05 a1 00 82 01 07`. CER also places `[2]` first. Comparing `82` with `a1` lets the construction bit decide before the tag number.

**Proposed fix:** Sort SET components by tag class and numeric tag number. Leave the complete-encoding comparator for SET OF. Test a mixture of primitive and constructed tags of the same class.

### ~~8. Medium — CER SET cannot order an untagged CHOICE by its smallest possible tag~~

**Location:** `source/functional.mts:1160–1166`, `source/codecs/cer.mts:336–339`, `source/utils/sortCanonically.mts:13–26`. **Rule:** §9.3, in contrast to §10.3.

**Confirmed:** Consider `SET { a [3] IMPLICIT INTEGER, b CHOICE { x [0] IMPLICIT INTEGER, y [5] IMPLICIT INTEGER } }`, with `y` selected. Passing the encoded `[5]` and `[3]` components, in that order, to CER `fromSet` emits `31 80 83 01 02 85 01 01 00 00`. CER requires `b` first because its *least alternative* is `[0]`; `[3]` first would be correct for DER. Even correctly preordered inputs get reordered. Sorting numerically as in finding 7 alone cannot recover `[0]` from the selected `[5]`.

**Proposed fix:** Give the schema encoder a way to supply each component's CER ordering tag, or to pass through a schema-ordered SET without rerunning the generic sort.

### ~~9. Medium — SET OF order is established at assignment, but the elements remain mutable~~

**Location:** `source/codecs/der.mts:292–298`, `source/codecs/cer.mts:366–372`. **Rule:** §11.6.

**Confirmed:** Create INTEGER children `1` and `2`, construct `fromSetOf([two, one])`, then set `one.integer = 3` before serialization. The DER bytes are `31 06 02 01 03 02 01 02`; CER emits the same child order inside its indefinite wrapper. The complete `3` encoding now sorts **after** `2`. Both child lengths are unchanged, so the length-cache problem is not involved.

**Proposed fix:** Snapshot canonical child encodings when setting the collection, or retain its SET OF identity and order the current encodings when writing. Ensure `toBytes()` and `toBuffers()` use the same order.

### ~~10. Medium — typed canonical collection readers do not verify component order~~

**Location:** `source/codecs/der.mts:275–280, 297–299`, `source/codecs/cer.mts:349–355, 371–373`, `source/functional.mts:2332–2340, 2350–2358`. **Rule:** §§9.3, 10.3, 11.6.

**Confirmed:** `_decodeSetOf(() => f._decodeInteger)` applied to DER `31 06 02 01 02 02 01 01` returns `[2, 1]`. CER does the same with `31 80 02 01 02 02 01 01 00 00`. For plain SET, `.set` also accepts an OCTET STRING (tag 4) before an INTEGER (tag 2) in both rules: it checks distinct tags but not order.

**Proposed fix:** Validate consecutive components when the caller asks for SET or SET OF, using the appropriate comparator (and schema ordering information for CER CHOICE). Route the functional SET OF decoders, including the zero-copy path, through that check. A generic TLV parser cannot tell SET from SET OF from tag 17 alone.

## Numbers and identifiers

### ~~11. High — REAL loses representable precision and the sign of zero~~

**Location:** `source/utils/dissectFloat.mts:12–24`; `source/utils/encodeX690BinaryRealNumber.mts:18–39, 45–55`; `source/utils/decodeUnsignedBigEndianInteger.mts:14–23`, used by `source/codecs/ber/decoders/decodeReal.mts:72–88` and `source/codecs/der/decoders/decodeReal.mts:65–75`. **Rule:** §§8.5.2–8.5.3, 8.5.7, 8.5.9, 11.3.1.

**Confirmed:** In BER, CER, and DER, `_encodeReal(1 + Number.EPSILON, rule)` emits `09 03 80 00 01`, exactly **1**. Dissection keeps 32 significant bits of a binary64 value. The correct mantissa is `2^52 + 1`, exponent `−52`; the valid TLV `09 09 80 cc 10 00 00 00 00 00 01` is also rejected by all three getters because the mantissa occupies seven octets. Separately, `-0` produces `09 00` (plus zero) rather than `09 01 43`; JavaScript's `=== 0` matches both signs before the minus-zero branch can run.

**Proposed fix:** Extract the full binary64 significand and exponent, including subnormals; normalize and serialize them with exact integer arithmetic. Decode supported significands wider than four octets. Check `Object.is(value, -0)` before ordinary zero. Use independent wire vectors, not just encoder/decoder round trips.

### ~~12. Medium — REAL decoders accept malformed and noncanonical representations~~

**Location:** `source/codecs/der/decoders/decodeReal.mts:16–32, 42–61, 94–98` (also used by CER at `source/codecs/cer.mts:21`); `source/codecs/ber/decoders/decodeReal.mts:18–39`; `source/values.mts:206, 212`. **Rule:** §§8.5.8–8.5.9, 11.3.1–11.3.2.

**Confirmed:** Both canonical getters return `8` for `09 03 90 01 01` (base 8) and `2` for `09 03 84 00 01` (nonzero scale). These are BER options; canonical binary REAL requires base 2 and scale 0. They also return `1` for NR3 contents `03` followed by ASCII `1.0E+0`, rather than requiring `1.E+0`. All three getters accept `09 02 40 00` as infinity although a special REAL has exactly one contents octet. All three also return `1` for NR3 marker `03` plus ASCII `1.EBAD`: the regex alternatives are not anchored as a group, and `parseFloat` consumes only a prefix.

**Proposed fix:** Validate the complete field before conversion. Share special-value length and BER decimal syntax checks; layer canonical base, scale, minimal mantissa/exponent, and exact canonical NR3 spelling on top for DER/CER.

### ~~13. Medium — ENUMERATED rounds a correctly decoded integer to a different value~~

**Location:** `source/x690.mts:107–113`, `source/macros.mts:30, 39`. **Rule:** §8.4 refers to the INTEGER rules in §8.3.

**Confirmed:** For all three codecs, `.enumerated` on `0a 07 20 00 00 00 00 00 01` returns `9007199254740992`, although the contents represent `9007199254740993`. The INTEGER decoder already has the exact `bigint`; the ENUMERATED getter converts it to `number`.

**Proposed fix:** Return an exact `number | bigint` where the API allows it, or throw a documented range error before a lossy conversion. Two enumeration numbers should not become the same number silently.

### ~~14. Medium — the byte-oriented INTEGER helper can emit a constructed INTEGER~~

**Location:** `source/functional.mts:2401–2409, 2420–2422`; `source/codecs/cer.mts:194–209, 260–265`. **Rule:** §§8.3.1–8.3.2; §9.2 applies to strings, not integers.

**Confirmed:** Give `_encodeBigInt` 1,001 bytes with first byte `01` and all other bytes zero. This is already a minimal positive two's-complement integer. With `f.CER`, output starts `22 80 04 82 03 …`: setting `.octetString` fragmented the bytes before the helper changed the tag to INTEGER. BER and DER produce primitive `02 82 03 e9 …` on the same input. The helper also emits padded contents `00 01` unchanged, which the package's `.integer` getter rejects.

**Proposed fix:** Treat the supplied bytes as INTEGER contents, validate or normalize sign padding, set primitive construction, and assign the contents directly. Apply INTEGER checks on the byte-oriented decode path as well.

### ~~15. Low — OID arc validation differs between byte and numeric entry points~~

**Location:** `source/codecs/x690/decoders/decodeRelativeObjectIdentifier.mts:10–21`; `source/types/ObjectIdentifier.mts:301–323`. **Rule:** §§8.19.2–8.19.5, 8.20.2–8.20.4.

**Confirmed:** `.relativeObjectIdentifier` on `0d 01 81` returns `[]` in all three codecs. The high bit of `81` says another octet must follow; the one-byte shortcut skips the termination check used for longer contents. In the numeric builder, `ObjectIdentifier.fromParts([2, -1]).toString()` returns `"1.39"`. Combining the invalid second arc with 80 turns it into an unrelated, valid first subidentifier.

**Proposed fix:** Reject a one-byte unterminated subidentifier. At numeric construction boundaries validate nonnegative integral arcs before combining or copying them, including the suffix when a prefix is supplied. Keep the exact big-arc path for values outside number precision.

## Strings and typed decoding

### ~~16. Medium — BER rejects the standard's constructed VisibleString example~~

**Location:** `source/codecs/ber.mts:380–386`, `source/codecs/x690/decoders/decodeVisibleString.mts:7–17`. **Rule:** §§7.3, 8.23.3, 8.23.5–8.23.6.

**Confirmed:** The definite-length `"Jones"` example on printed page 17 is `3a 09 04 03 4a 6f 6e 04 02 65 73`. `.visibleString` throws on character code `4`. The child OCTET STRING tags are correct; the getter passes the nested TLVs directly to the character validator instead of joining their payloads.

**Proposed fix:** Use `this.deconstruct("VisibleString")` before calling the character decoder, as the BER PrintableString getter already does. Test both definite and indefinite constructed forms from the example.

### ~~17. Medium — BMPString accepts supplementary characters as UTF-16 surrogate pairs~~

**Location:** `source/codecs/ber.mts:414–439`, `source/codecs/der.mts:425–452`, `source/codecs/cer.mts:472–497`. **Rule:** §8.23.8.

**Confirmed:** In all three codecs, `_encodeBMPString("😀", rule)` emits `1e 04 d8 3d de 00`, and `.bmpString` on those bytes returns `"😀"`. U+1F600 lies outside the Basic Multilingual Plane. Two surrogate code units are not two BMP characters; a successful round trip masks the invalid representation.

**Proposed fix:** Reject code units `D800`–`DFFF` in both directions and retain the even-length check. Keep supplementary character support in UniversalString and UTF8String.

### ~~18. Medium — restricted alphabets and UTF-8 validity are lost in text conversion~~

**Location:** `source/codecs/ber/encoders/encodeNumericString.mts:5–7`, `source/codecs/ber/encoders/encodePrintableString.mts:5–7`, `source/codecs/ber/encoders/encodeVisibleString.mts:5–7`; IA5String in `source/codecs/ber.mts:347–353`, `source/codecs/der.mts:339–348`, `source/codecs/cer.mts:407–413`; `source/utils/convertTextToBytes.mts:16–20`, `source/utils/convertBytesToText.mts:15–31`. **Rule:** §§8.23.1, 8.23.4–8.23.5 (Table 3), 8.23.10.

**Confirmed:** All three encoders emit `12 01 41` for NumericString `"A"`, which is not a digit or space; IA5String `"é"` produces UTF-8 `16 02 c3 a9` despite IA5's seven-bit repertoire. In the opposite direction, `.utf8String` on `0c 01 ff` returns U+FFFD: an invalid byte is turned into a valid, different string.

**Proposed fix:** Enforce each restricted repertoire before encoding and after deconstruction on decode. For UTF8String, use strict UTF-8 decoding that reports invalid sequences rather than substituting a character. Keep any deliberately lossy text utility separate from the typed ASN.1 codec.

## ~~19. Low — functional primitive decoders skip checks made by typed accessors~~

**Location:** `source/functional.mts:903–905, 954–956, 980–982`; compare `source/x690.mts:89–94, 100–105`. **Rule:** §§8.3.1, 8.8, 8.19.1.

**Confirmed:** On `22 01 01`, `_decodeInteger` returns `1` but `.integer` rejects the constructed form. `_decodeObjectIdentifier` similarly returns `"2.5"` for constructed `26 01 55`. `_decodeNull` ignores its argument and returns `null` even for `05 01 01`. These discrepancies occur after TLV parsing and across all three element classes.

**Proposed fix:** Delegate INTEGER/OID decoding to their checked accessors. For NULL, require primitive construction and empty contents. These checks work for implicitly tagged values too; they do not require a hard-coded universal tag.

## Composite built-in types

### ~~20. High — EXTERNAL's nested fields use DER even when encoding or decoding CER or BER~~

**Location:** `source/codecs/x690/encoders/encodeExternal.mts:38–68`, `source/codecs/x690/decoders/decodeExternal.mts:5, 16–17, 44–48`, `source/codecs/der/decoders/decodeSequence.mts:9–15`. **Rule:** §§8.18.1, 9.1–9.2, 11 (opening paragraph).

**Confirmed:** Encode EXTERNAL with direct reference `2.5` and a single-ASN1-type INTEGER `7` using CER. The result is `28 80 06 01 55 a0 03 02 01 07 00 00`. The outer EXTERNAL is indefinite, but its constructed `[0]` wrapper is definite. The correct CER bytes are `28 80 06 01 55 a0 80 02 01 07 00 00 00 00`. Both the CER and BER `.external` getters reject that valid input with “Indefinite length used in DER encoding.” A 1,001-octet octet-aligned EXTERNAL also gets a primitive `[1]` under CER instead of fragments.

**Proposed fix:** Pass the active element factory and child decoder into the composite helpers. Apply the active codec's rules to the generated wrapper and string fields; do not change the user's embedded application value. Check other composite helpers that hard-code DER when sharing this fix.

### ~~21. Medium — EXTERNAL drops present optional components if their JS values are falsy~~

**Location:** `source/codecs/x690/encoders/encodeExternal.mts:18–36`, `source/codecs/x690/decoders/decodeExternal.mts:25–39`. **Rule:** §§8.18.1, 8.18.3–8.18.4.

**Confirmed:** With a direct reference `2.5`, an explicitly present empty ObjectDescriptor, and octet-aligned data `41`, DER emits `28 06 06 01 55 81 01 41`. It omits the descriptor TLV `07 00`. The same truthiness check drops `indirectReference = 0`. Conversely, `28 06 02 01 00 81 01 05` is decoded as having *no* reference and rejected. Presence of a component and the numeric/string value of that component are different facts.

**Proposed fix:** Test optional fields against `undefined` on both paths. If an application profile restricts the allowed presentation-context identifiers, validate those values separately rather than deleting a supplied component.

## Times and durations

### ~~22. High — GeneralizedTime encoding discards milliseconds~~

**Location:** `source/codecs/x690/encoders/encodeGeneralizedTime.mts:5–14`. **Rule:** §§8.25, 11.7.2–11.7.4.

**Confirmed:** `_encodeGeneralizedTime(new Date("2024-01-02T03:04:05.520Z"), rule)` produces ASCII `20240102030405Z` in BER, CER, and DER. The instant has changed by 520 ms. The canonical contents for that value are `20240102030405.52Z`: omit the *trailing zero*, not the fraction.

**Proposed fix:** Format the millisecond field with three digits, trim trailing zeroes, and include a decimal point and the remaining digits only if nonempty. Test `.001`, `.052`, `.520`, and whole seconds against literal contents.

### ~~23. Medium — GeneralizedTime decoding changes early years and loses fractions of minutes~~

**Location:** `source/codecs/der/decoders/decodeGeneralizedTime.mts:35–43` (shared by CER); `source/codecs/ber/decoders/decodeGeneralizedTime.mts:37–40, 61–89, 113–116`. **Rule:** §8.25 and the referenced GeneralizedTime value notation; §11.7 for canonical time.

**Confirmed:** The ASCII contents `00990102030405Z` decode to `1999-01-02T03:04:05.000Z` in all three codecs. JavaScript's multi-argument date constructors remap years 0–99 into the twentieth century. In BER, `202401020304.001Z` also returns `03:04:00.000Z`: one thousandth of a **minute** is 60 ms. The decoder floors seconds before assigning any milliseconds.

**Proposed fix:** Set the full year explicitly when constructing the date. Convert each fraction using the unit it qualifies (hour, minute, or second), carrying all the way down to the supported millisecond precision.

### ~~24. Medium — time decoders accept trailing data, redundant fractions, and impossible dates~~

**Location:** `source/codecs/der/decoders/decodeGeneralizedTime.mts:20–43` (also CER); `source/codecs/ber/decoders/decodeGeneralizedTime.mts:87–89, 91–116`; `source/codecs/ber/decoders/decodeUTCTime.mts:40–43, 47–58`. **Rule:** §§8.25, 11.7.1–11.7.3.

**Confirmed:** CER and DER return a date for `20240102030405.520Z`, despite the forbidden trailing fractional zero, and for `20240102030405ZZ`, despite the extra `Z`. The latter also passes the BER getter. On the BER offset branch, `20240230030405+0000` and UTCTime `240230030405+0000` both return **March 1**: the code calls `Date.UTC` without the calendar validation used on the `Z` branch.

**Proposed fix:** Consume the entire input, enforce the canonical fraction spelling only for CER/DER, and validate the local calendar fields before offset conversion. Keep a regression pair with `.52Z` (canonical) and `.520Z` (permitted in BER only).

### ~~25. Medium — DURATION removes even the least significant zero component~~

**Location:** `source/codecs/x690/encoders/encodeDuration.mts:42–71, 92–109`, `source/codecs/ber/decoders/decodeDuration.mts:60–74, 140–146`, `source/codecs/der/decoders/decodeDuration.mts:5–7`. **Rule:** §§8.26.5.2, 11.9.1(d), 11.9.2.

**Confirmed:** Set only `seconds = 0` in `DURATION_EQUIVALENT` and encode it. All three encoders produce **empty contents**; the value notation `PT0S` calls for contents `T0S`. CER and DER then reject the correct contents `T0S` as a prohibited zero. They also reject `T1M0S`, where seconds are the least significant component present. Section 11.9.1(d) explicitly preserves this component.

**Proposed fix:** Determine the least significant *present* component before dropping any zeroes; distinguish absence from zero when deciding whether to write `T`. On canonical decoding, defer zero-component checks until the least significant component is known. Update tests that currently require rejection of a duration solely because it is zero.

### ~~26. Medium — the TIME encoder canonicalizes the decimal separator but not the time difference~~

**Location:** `source/x690.mts:126–132`, `source/codecs/x690/encoders/encodeTime.mts:5–7`. **Rule:** §§11.9.1(a)–(c), 11.9.2.

**Confirmed:** `_encodeTime("12:30:00+05:00", f.DER)` retains the exact ASCII contents `12:30:00+05:00`; CER does likewise. In these rules, an integral-hour difference has its minute digits removed: `12:30:00+05`. The only rewrite the helper performs is comma to period.

**Proposed fix:** Canonicalize from the parsed TIME value and its components for CER/DER. Include both the integral-hour rule and the interval rule for repeated endpoint differences. Keep BER's accepted syntax separate.

## Related API correctness

### ~~27. Low — UTF8String's size validator counts UTF-16 code units as characters~~

**Location:** `source/asn1.mts:423–426`; compare the UniversalString implementation at `source/asn1.mts:489–493`. **Scope:** This is a post-decode constraint bug. X.690 §8.1.1.4 distinguishes subtype constraints from the wire encoding; §8.23.10 specifies UTF-8 for the contents.

**Confirmed:** `_encodeUTF8String("😀", rule)` yields a string containing one Unicode character. On all three codecs, calling `sizeConstrainedUTF8String(1, 1)` on it throws an `ASN1SizeError` reporting **two** characters. JavaScript `.length` counts the two UTF-16 code units making up U+1F600.

**Proposed fix:** Count decoded Unicode scalar values, as the UniversalString validator already does. Test a supplementary character both by itself and between two BMP characters; do not use UTF-8 byte length or grapheme-cluster count for this constraint.
