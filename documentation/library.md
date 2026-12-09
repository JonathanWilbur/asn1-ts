# Usage

## Terminology

* This library uses the term "element" to refer to a datum encoded using one of the ASN.1 codecs.
* This library uses the term "mantissa" instead of "significand," because "mantissa" is what's used in the specification.

## Structure

This library begins with `source/asn1.ts`, whose flagship item is `ASN1Element`,
the abstract class from which all other codecs must inherit. An `ASN1Element`
represents a single encoded value (although it could be a single `SEQUENCE`
or `SET`). In the `source/asn1/codecs` directory, you will find all of the codecs that
inherit from `ASN1Element`. The `BERElement` class, for instance, can be found in
`ber.ts`, and it represents a ASN.1 value, encoded via the Basic Encoding Rules
(BER) specified in the
[International Telecommunications Union](https://www.itu.int/en/pages/default.aspx)'s
[X.690 - ASN.1 encoding rules](https://www.itu.int/rec/T-REC-X.690/en).

## Usage

For each codec in the library, usage entails instantiating the class,
then using that class' properties to get and set the encoded value.
For all classes, the empty constructor creates an `END OF CONTENT`
element. The remaining constructors will be codec-specific.

Here is an example of encoding with Basic Encoding Rules, using the
`BERElement` class.

```typescript
let el : BERElement = new BERElement();
el.typeTag = ASN1UniversalType.integer;
el.integer = 1433; // Now the data is encoded.
console.log(el.integer); // Logs '1433'
```

... and here is how you would decode that same element:

```typescript
let encodedData : Uint8Array = el.toBytes();
let el2 : BERElement = new BERElement();
el2.fromBytes(encodedData);
console.log(el2.integer); // Logs '1433'
```

Each codec contains accessors and mutators for each ASN.1 data type. Each property
takes or returns the data type you would expect it to return (for instance, the
`integer` property returns a signed integral type), and each property is given
the unabbreviated name of the data type it encodes, with aliases mapping the
abbreviated names to the unabbreviated names. There are a few exceptions:

* Properties do not exist for these types:
  * `END OF CONTENT`
  * `NULL`
  * `EXTERNAL`
  * `EmbeddedPDV`
  * `CharacterString`

### Encoding Selected Types

#### `END OF CONTENT`

Just calling the default constructor produces an `END OF CONTENT` element. For
example:

```typescript
let ber : BERElement = new BERElement();
```

However, you should not need to do this. When you encode data in indefinite-
length form, the codec should append the `END OF CONTENT` octets for you.

#### `ANY`

You just encode any data type like normal, then call `toBytes()`.
The returned value can be inserted where `ANY` goes.

#### `CHOICE`

Mind [CVE-2011-1142](https://nvd.nist.gov/vuln/detail/CVE-2011-1142).

You just encode any data type like normal, then call `toBytes()`.
The returned value can be inserted where `CHOICE` goes.

#### `SET` ordering

DER and CER sort SET components by their actual tags by default. This correctly
orders an untagged CHOICE for DER, whose ordering uses the selected
alternative's tag (X.690 10.3).

For CER, an untagged CHOICE is instead ordered by the smallest possible tag
among its alternatives, including nested untagged choices (X.690 9.3). The
library cannot infer that tag from the encoded element and does **not** handle
this case automatically. The caller must supply components in canonical CER
order and disable sorting.

For example, if `choice` is an untagged CHOICE with alternatives `[0]` and
`[5]`, and `[5]` is selected:

```typescript
import { ASN1Construction, ASN1TagClass, CERElement } from "asn1-ts";

const other = new CERElement(ASN1TagClass.context, ASN1Construction.primitive, 3);
other.integer = 2;
const choice = new CERElement(ASN1TagClass.context, ASN1Construction.primitive, 5);
choice.integer = 1;

const set = CERElement.fromSet(
    [ choice, other ], // Caller-supplied CER order.
    false,             // Do not sort by the selected tags.
);
```

Elements also provide `setSetComponents(value, false)`, and the functional
API provides `_encodeSet(value, elGetter, false)`. These
options preserve the supplied order without validating it. If used with DER,
the caller must provide the order of the actual selected tags. BER permits
any SET order and preserves the supplied order. SET OF ordering is separate and
is unaffected by this option.

#### `SET OF`

BER preserves the supplied component order. DER and CER sort `SET OF`
components by their **complete encodings**, including contents; this differs
from the tag ordering used for `SET`.

DER and CER sort when `setOf` is assigned. They copy the input array, but not
the elements. Until the parent's contents are snapshotted, changing a
component's tag, construction, or contents can invalidate that ordering. This
includes changing a shared `Uint8Array` in place. Before the snapshot, the
array returned by the parent's `setOf` getter is also mutable.

For example, if components encoding INTEGER values `1` and `2` are sorted and
the first is then changed to `3`, serializing before re-sorting can produce
`[3, 2]` in noncanonical order. To make changes safely, reassign `setOf` to
sort again before serialization. Alternatively, call `valueLength()` or
`toBytes()` immediately after assignment to snapshot the sorted contents;
subsequent changes to the original elements will not affect the parent.
The snapshot itself is still mutable through the parent's `value`, buffers
returned by `toBuffers()`, or zero-copy child views. Changing those bytes can
also invalidate the order.

```typescript
import { ASN1UniversalType, DERElement } from "asn1-ts";

function integer(value: number): DERElement {
    const el = new DERElement();
    el.tagNumber = ASN1UniversalType.integer;
    el.integer = value;
    return el;
}

const one = integer(1);
const two = integer(2);
const set = DERElement.fromSetOf([ one, two ]);
one.integer = 3;          // The stored component order is now stale.
set.setOf = [ one, two ]; // Re-sort the current values: [2, 3].
set.valueLength();        // Snapshot the sorted contents.
one.integer = 4;          // Does not change the parent.
```

The same rule applies to CER and to `_encodeSetOf()` when it uses a DER or CER
element factory. Components must already use the required encoding rules.

#### `SEQUENCE OF`

This is encoded the same way that `SEQUENCE` is encoded.

#### Base-10 `REAL`

`encodeX690Base10RealNumber()` returns REAL contents octets using JavaScript's
shortest round-trippable decimal spelling, formatted as canonical NR3. For
example, `0.1` produces the NR3 marker `03` followed by `1.E-1`.

Pass `{ format: "ber" }` for ordinary decimal notation when JavaScript uses
it: `1000` produces the NR1 marker `01` followed by `1000`, and `0.1` produces
the NR2 marker `02` followed by `0.1`. Values JavaScript spells in scientific
notation use canonical NR3 instead. NR1 and NR2 are valid BER, but not
canonical CER/DER.

The decimal value round-trips to the same JavaScript number, but may not equal
the exact mathematical value of its binary64 representation. A receiver that
retains exact decimal precision can observe that difference. For exact binary64
preservation, use `encodeX690BinaryRealNumber()` or an element's `real` setter.
Distinct JavaScript numbers remain distinct: for example, `0.1 + 0.2` retains
its longer spelling rather than being rounded to `0.3`.

#### `ENUMERATED`

The `enumerated` accessor returns a `number`. Reading or assigning a value
outside JavaScript's safe integer range throws `ASN1OverflowError` rather than
silently rounding it. To inspect an existing larger encoding exactly, use the
element's `integer` getter, which can return a `bigint`.

#### Byte-oriented `INTEGER`

The functional `_encodeBigInt()` and `_decodeBigInt()` helpers work with
INTEGER contents octets, not OCTET STRING values. The bytes must be nonempty,
minimally padded two's-complement data. Both helpers copy the bytes, and
`_decodeBigInt()` rejects constructed values. The encoder produces a
primitive INTEGER even when using CER.

#### Object identifiers

Use `ObjectIdentifier.fromStringWithBigArcs()` when decimal arcs
exceed JavaScript's safe integer range and must be preserved exactly.

#### `GeneralizedTime`

GeneralizedTime uses JavaScript `Date`, so decoded fractions are rounded to the
nearest millisecond; halfway values round toward the later instant. BER fractions
of hours or minutes are converted to milliseconds; BER values without a timezone
are interpreted in the local timezone, including JavaScript's handling of
daylight-saving transitions. CER/DER require canonical fractional seconds.

#### `DURATION`

The least significant present component is retained even when zero, because it
indicates the duration's accuracy. Other zero components are omitted in
canonical encodings. For example, `1` minute and `0` seconds encode as
`T1M0S`; a value with no components is encoded as `T0S`.

#### `TIME`

TIME encoding replaces commas with periods but performs no other normalization.
Callers using CER or DER are responsible for supplying canonical value notation.

#### Restricted strings and UTF-8

NumericString, PrintableString, VisibleString, and IA5String reject characters
outside their ASN.1 repertoires when decoding. UTF8String rejects malformed
UTF-8 instead of replacing it. BER and CER constructed string fragments are
joined before validation. These encoders do not validate input characters;
callers are responsible for supplying valid values.

#### `EXTERNAL`

EXTERNAL's generated wrappers and string components follow the enclosing
element's BER, CER, or DER rules. A supplied `single-ASN1-type` element is
serialized as supplied; callers must use the appropriate encoding for it.
EMBEDDED PDV and CHARACTER STRING likewise use the enclosing rules for their
OCTET STRING values. Their supplied `identification` elements are serialized as
provided and must already use the appropriate rules.

### Error Handling

At the moment there are only two exceptions: `ASN1Error` and
`ASN1NotImplementedException`, the latter of which means that this library
has something that has not been implemented. Everything else will be an
`ASN1Error`.
