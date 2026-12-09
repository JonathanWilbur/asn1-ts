# Changelog

All notable changes to this project will be documented in this file.

The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]



## [11.5.5]

- Copy Buffer input by default when decoding BER, CER, and DER elements.

## [11.5.4]

In this release, I did a code review with OpenAI's Astra 6.2. It found 27 issues
and I had it fix almost all of them (some were deemed not a problem or wontfix
for various reasons). I reviewed them as thoroughly as I would a human's code.
Without further ado:

- Count Unicode characters when checking UTF8String size constraints.
- Preserve the least significant zero component in DURATION values.
- Reject malformed time suffixes, noncanonical GeneralizedTime fractions, and
  invalid offset dates.
- Round decoded GeneralizedTime fractions to the nearest millisecond.
- Preserve early years and fractional hours and minutes when decoding
  GeneralizedTime.
- Preserve milliseconds when encoding GeneralizedTime values.
- Use the active encoding rules for EMBEDDED PDV and CHARACTER STRING
  components.
- Still encode falsy EXTERNAL components
- Use the active encoding rules for nested EXTERNAL components.
- Validate primitive INTEGER, OBJECT IDENTIFIER, and NULL in functional
  decoders.
- Validate restricted string alphabets and UTF8String data when decoding.
- Reject surrogate code units in BMPString encoding and decoding.
- Decode constructed BER VisibleString values correctly.
- Reject truncated RELATIVE-OID arcs and invalid numeric OID arcs.
- Validate byte-oriented INTEGER encoding and decoding, including CER.
- Reject ENUMERATED values outside JavaScript's safe integer range.
- Validate BER REAL representations and enforce canonical CER/DER REAL forms.
- Make the base-10 REAL helper emit concise NR3 values that round-trip
  JavaScript numbers.
- Add an option for human-readable BER decimal REAL encodings.
- Preserve full binary64 precision and negative zero when encoding and decoding
  REAL values, including subnormal numbers.
- Allow callers to preserve the supplied SET component order.
- Sort DER and CER SET components by tag class and number, ignoring the
  primitive/constructed bit.
- Enforce CER constructed-length and string-fragmentation rules when decoding.
- Require a separate end-of-contents marker for each indefinite-length BER or
  CER element.
- Accept BER long-form lengths with redundant leading zeroes, and reject
  high-tag-number encodings of tags below 31.
- Use definite lengths for primitive BER elements even when indefinite lengths
  are preferred for constructed elements.
- Snapshot constructed contents when first sized or encoded, so later changes
  to the original child elements cannot invalidate their parent's length.

## [11.5.3] - 2026-12-04

- Preserve precision when combining the first two `OBJECT IDENTIFIER` arcs.
  - There are no real OID arcs that would actually invoke this code path.
    This is basically just to correctly handle malicious input, but I don't
    think it's really even a security issue.

## [11.5.2] - 2026-12-03

- Reject non-decimal, empty, and leading-zero arcs in
  `ObjectIdentifier.fromString()`; reject leading-zero arcs in
  `ObjectIdentifier.fromStringWithBigArcs()`.

## [11.5.1] - 2026-12-03

- Encode and decode UniversalString using Unicode scalar values, and count
  supplementary characters correctly in size constraints.
- Encode definite lengths of 127 octets in short form for BER, CER, and DER.
  BER output at this boundary therefore changes from `81 7f` to `7f`.
- Reject non-minimal definite length encodings when decoding CER.
- Sort DER and CER `SET OF` components by their complete encodings. Components
  supplied by the caller are not converted to DER or CER.

## [11.5.0]

- Make `ObjectIdentifier.toString()` return `DotDelimitedOidString`.
  This is a branded type that indicates that the string is dot-delimited
  numeric form.
- Add `MIN_DATE`, `MAX_DATE`, `MIN_DATE_TIME`, `MAX_DATE_TIME`.
- Add `DURATION_EQUIVALENT.MIN` and `DURATION_EQUIVALENT.MAX`.
- Print `TeletexString` and `VideotexString` better in `ASN1Element.toString()`.
- Reject two-byte integers with leading padding bytes, such as `0x00 0x05`

## [11.4.0]

- Add branded `DotDelimitedOidString` string type, `isDotDelimitedOID()` type
  guard, and compile-time `IsValidDOTDelimitedOID` check
- Add branded `DotDelimitedRelativeOidString` string type,
  `isDotDelimitedRelativeOID()` type guard, and compile-time
  `IsValidDOTDelimitedRelativeOID` check
- Add branded `ASN1BinaryString` (`'...'B`) and `ASN1HexString` (`'...'H`)
  types with `isASN1BinaryString()` / `isASN1HexString()` type guards,
  `toASN1BinaryString()` / `toASN1HexString()` validating constructors, and
  compile-time `IsValidASN1BinaryString` / `IsValidASN1HexString` checks
- Add branded `GuaranteedPrintableString`, `GuaranteedNumericString`,
  `GuaranteedGraphicString`, and `GuaranteedTimeString` string types.
  `isPrintableString()`, `isNumericString()`, `isGraphicString()`, and
  `isTimeString()` are now type guards for these brands.
- Implement `compareBitStrings`
- Implement `binaryStringToBitString` and `bitStringToBinaryString`
- Make `&property` field of `ABSTRACT-SYNTAX` optional
- Implement `ObjectIdentifier.isPrefixOf()`
- Fix `ASN1Element.toString()` for `RELATIVE-OID` values

## [11.3.0]

- Add `ASN1Element.isElement()` and `ObjectIdentifier.isOID()` type guards so
  values from a duplicate install of this package can be recognized without
  changing `instanceof`. Guards consult a `Symbol.for` brand and, for older
  copies with no brand, structure: elements via `tagClass` / `tagNumber` /
  `construction` / `toBytes`, OIDs via `dotDelimitedNotation` and `toBytes`.
- `encode()` and `_encode_choice` use these guards. The previous OID duck-type
  checked instance `fromParts`, which is static and never matched a real
  foreign OID.
- `encodeExternal` treats `Uint8Array` as octet-aligned, `Uint8ClampedArray`
  as BIT STRING, and anything else as the `single-ASN1-type` alternative, so a
  foreign element is no longer encoded as BIT STRING.
- Functional `_decodeSequence` / `_decodeSet` (and the `*Of` variants) call
  `sequenceElements` / `setElements` when present instead of using
  `instanceof DERElement` (so zero-copy still works for a foreign element).
- Export `X690Element`. Brand symbols stay `@internal` on each class as
  `static brand` rather than as package-level exports.
- Add `isElement()` on `X690Element`, `BERElement`, `CERElement`, and
  `DERElement`. Codec-specific BER/CER/DER checks are brand-only (those
  classes are not distinguishable by structure); `X690Element.isElement()`
  still recognizes an unbranded BER/CER/DER via `sequenceElements`.
- Add `isClassOf()` on `External`, `EmbeddedPDV`, `CharacterString`, and every
  X.696 time encoding class in `source/types/time`.
- `DURATION_EQUIVALENT.isClassOf()` and `DURATION_INTERVAL_ENCODING.isClassOf()`
  are brand-only. Those types share the same fields, so `toISOString` is not
  used to tell them apart.
- Pad hexadecimal `toJSON()` encodings of `OCTET STRING` and packed `BIT STRING`
  bytes to two characters per octet. Hex conversion uses only the typed-array
  view so it does not dump the backing `ArrayBuffer`.

## [11.2.1]

- Fix jsr deployment
- Update `SECURITY.md`

## [11.2.0]

- Huge performance improvements: `INTEGER` and `BIT STRING` encode/decode,
  BOOLEAN encode, DATE and other time-type codecs, OID encode/decode, string
  validation, constructed deconstruction, and TLV encoding.
- Add ISO 8601 display and parsing on the X.696 TIME encoding types:
  `fromISOString()` / `fromString()`, `toISOString()` / `toString()` /
  `toJSON()`. `DURATION_EQUIVALENT` gained `toISOString()`.
- Add `ObjectIdentifier.fromStringWithBigArcs()` and `nodesBigAndSmall` so OID
  arcs larger than `Number.MAX_SAFE_INTEGER` can be constructed and inspected
  exactly. `toString()` falls back to this path when `nodes` would overflow.
- Export whole-string validators: `isGraphicString`, `isNumericString`,
  `isPrintableString`, `isVisibleString`, `isTimeString`, and `isTimeCharacter`.
- Add `canEncodeAsBMPString()`.
- Add `toStringEx()` / `toJSONEx()` so recursion depth can be controlled.
  Print `EXTERNAL`, `EMBEDDED PDV`, and `CHARACTER STRING` in ASN.1 value
  notation from `ASN1Element.toString()`.
- Bound `toString()` / `toJSON()` recursion for `SEQUENCE`, `SET`, `EXTERNAL`,
  `EMBEDDED PDV`, and `CHARACTER STRING` by threading the TTL into nested
  values instead of restarting at 100.
- Decode BER / CER / DER with optional zero-copy (`fromBytes(bytes, zeroCopy)`).
  Functional `_decodeSequence`, `_decodeSet`, `_decodeSequenceOf`, and
  `_decodeSetOf` now alias the parent content octets. Use the new
  `_decodeSequenceCloned`, `_decodeSetCloned`, `_decodeSequenceOfCloned`, and
  `_decodeSetOfCloned` (or `sequence` / `set` getters) when you need
  independently owned buffers.
- Fix `ObjectIdentifier.fromBytes()` treating a leading `0x80` as a missing
  first arc instead of prohibited padding. Large arcs no longer throw
  overflow during `fromBytes()`; they can be decoded via the big-arc APIs.
- Fix constructed `BIT STRING` deconstruction so only the last fragment's
  unused-bits octet is kept.
- Fix recursion handling when determining indefinite-length encodings.
- Decode `EXTERNAL` / `EMBEDDED PDV` / `CHARACTER STRING` identification OIDs
  by primitive vs constructed encoding instead of try/catch.

## [11.1.0]

- Add `ObjectIdentifier.byteLength()` - Returns the length of the X.690
  encoding's content octets
- Add `ObjectIdentifier.toBytesUnsafe()` - Obtains a reference to the underlying
  encoding that you pinky-promise not to modify. (Avoids an unnecessary
  allocation in cases where you are just reading the bytes.)
- Cache value returned from `ObjectIdentifier.dotDelimitedNotation`,
  `ObjectIdentifier.toString()`, and `ObjectIdentifier.toJSON()`.
- Removed some function call indirection in the functional API for small
  performance gains.

## [11.0.6]

- Fix an issue where, in some cases, decoding an integer can contain the entire
  underlying `ArrayBuffer`. To be clear, this is a security vulnerability and
  you should update this package to this version as soon as possible. (Sorry!)
  - This seems to have been a problem since version 7.0.4, starting with commit
    `a46d307b5094b706059f40df2afd044cbb81d4a1`.

## [11.0.5]

- Fix an [issue](https://github.com/JonathanWilbur/asn1-ts/pull/35) with imports
  - Thank you [`@hayes-mysten`](https://github.com/hayes-mysten)!
- Add missing type import

## [11.0.4]

- Fix the `Enbyteable` interface so that it returns a `Buffer` instead of a
  `Uint8Array`

## [11.0.3]

In light of
[this](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-7.html#typedarrays-are-now-generic-over-arraybufferlike)
very breaking TypeScript change in TypeScript 5.7, the Prisma developers came up
with a pretty clever solution
[here](https://github.com/prisma/prisma/pull/28139/files#diff-84a6c6d9582ac715b1e97a45de988653ae2e33d10cdb979d6b5f643777ec015d)
so that their package can compile with versions before and after that change.

This package incorporates these changes.

## [11.0.2]

- Fix issue with calling `(B|C|D)ERelement.encode()` using object identifiers
  when you have multiple versions of this package installed. Internally,
  encoding of `EXTERNAL`, `EMBEDDED PDV`, and `CHARACTER STRING` now avoid this
  less reliable code-path _and_ the less reliable code-path has been improved.

## [11.0.0]

- Much more performant OID implementation
  - The constructor no longer accepts any arguments
    - It was replaced with `ObjectIdentifier.fromParts()`.
  - Merely finding and replacing `new ObjectIdentifier` with
    `ObjectIdentifier.fromParts` should be sufficient to upgrade.
- You can now construct OIDs from `ObjectIdentifier.fromBytes()` and
  `ObjectIdentifier.fromBytesUnsafe()`.

## [10.0.1]

- Performance improvements to string encoding
- Performance improvements to `SET`, `SEQUENCE`, `SET OF`, `SEQUENCE OF`, and `CHOICE` parsing.

## [10.0.0]

- **BREAKING**: Remove some deprecated APIs.
- Fix JSR package. See [this issue](https://github.com/jsr-io/jsr/issues/1145).
- Add JSDoc documentation.

## [9.0.3]

- Build to ES2020 target. Newer ECMAScript features are not used.

## [9.0.2]

- Fix bug when encoding `DATE` values having a year less than 1000.
- Fix bug when encoding `DATE-TIME` values having a year less than 1000.
- Fix bug when encoding `TIME-OF-DAY` values having hours, minutes, or seconds
  that are single-digit.
- Fix bug when encoding `UTCTime` values having a year less than 1000.
- Fix bug when encoding `GeneralizedTime` values having a year less than 1000.

## [9.0.1]

- Fix types export

## [9.0.0]

- Compile ESM Modules: no more CommonJS
- Stricter TypeScript Checks
- Native NodeJS Test Runner: no more Jest
- Deno Support
- Bun Support

## [8.0.5]

- Explicitly import `Buffer`
  - Apparently, this is required when running on Cloudflare Workers.
  - Closes [#32](https://github.com/JonathanWilbur/asn1-ts/issues/32).

## [8.0.4]

- Fix `UTCTime` and `GeneralizedTime` decoding to use the timezone offsets.
  - I think I mistakenly copied the DER decoders into the BER decoder without
    modification. Because the DER syntax is so strict, the parsing ignores
    timezones, because they shouldn't be present at all.
  - There is now a very rigorous test suite ensuring these are correct.
- I think `UTCTime` and `GeneralizedTime` should be a lot more performant too,
  since I am not using regular expressions anymore.
- Remove a `console.log()`. (Sorry! I _do_ know how to debug, but sometimes
  `console.log()` is just too dang easy.)

## [8.0.3]

- Significant performance improvements in encoding and decoding object identifiers.

## [8.0.2]

- Fixed catastrophic performance issue when serializing values

## [8.0.1]

- Fixed broken `ObjectIdentifier.fromString()`.

## [8.0.0]

- 4x faster object identifier encoding and decoding
- Performance optimization to avoid repeatedly re-allocating byte arrays

This is only a breaking change because a few functions you probably shouldn't
use to begin with have been removed and some fields that were `public` have
become `private`. For normal usage of this library, this should still be a
drop-in replacement.

## [7.1.12]

- Fix bugs in decoding `UTCTime` and `GeneralizedTime`.

## [7.0.11]

- Fix invalid type for `_encode_choice`
- Fix invalid validation of `SEQUENCE` types with a trailing root component type list.
  - This would cause an error saying `SEQUENCE '<sequence name>' had excess elements at the end.`

## [7.0.0]

Make `ENUMERATED` have `number` type only. This is most just to avoid breaking
existing code. This is important, because:

- In common use cases, you'll compare enumerated values. Using the `===` strict
  equality operator, a `bigint` will not equate to a `number` of similar value.
  So supporting `bigint` would complicate comparisons.
- You may wish to represent `ENUMERATED` types as actual enums. If you do, you
  would not be able to represent all decoded values as a member of that enum
  without first converting the `bigint` into a `number`.
- `ENUMERATED` types typically do not have absurdly large values.

## [6.0.0]

It's 2021 and we have Browserify and BigInt. We can use `Buffer` methods to
encode and decode integers (instead rolling our own implementation for
`Uint8Array`), and we can use `BigInt` so that we can support `INTEGER` and
`ENUMERATED` values that are infinitely large!

This does mean that I have removed the Webpack configuration. If you want this
in a web app, it really should just be packed along with your project as a whole
rather than imported separately. If you really want it as a separate import, the
only thing you should have to do is define `Buffer` in the global context.

## [5.0.0]

- Remove `anythingElseHandler` from `_decode_inextensible_choice` and use wildcard `"*"` instead.
- Fix definition of classes in `classes`.

## [3.0.0]

### Added :seedling:

- Dozens of macros that alias the native types and make the code look and feel more like ASN.1.
- Add the `prefix` argument to `ObjectIdentifier`, which permits another `ObjectIdentifier` as a prefix.
- Support for the `TIME` data type defined in ITU X.680:2015.
- Support for the `DATE` data type defined in ITU X.680:2015.
- Support for the `TIME-OF-DAY` data type defined in ITU X.680:2015.
- Support for the `DATE-TIME` data type defined in ITU X.680:2015.
- Support for the `DURATION` data type defined in ITU X.680:2015.
- Support for the `OID-IRI` data type defined in ITU X.680:2015.
- Support for the `RELATIVE-OID-IRI` data type defined in ITU X.680:2015.

### Changed :sweat_drops:

- :warning: Use `Uint8ClampedArray` to represent `BIT STRING`.
- `encode()` now encodes `Uint8ClampedArray` as a `BIT STRING`.
- Made `TypeIdentifier` a `default` export. (It should have been in the first place.)

### Removed :boom:

- `ASN1Element.decodeBigEndianUnsignedInteger()`
- `ASN1Element.decodeBigEndianSignedInteger()`
