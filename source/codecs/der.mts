import ASN1Element from "../asn1.mjs";
import * as errors from "../errors.mjs";
import {
    ASN1Construction,
    ASN1TagClass,
    ASN1UniversalType,
} from "../values.mjs";
import CharacterString from "../types/CharacterString.mjs";
import convertBytesToText from "../utils/convertBytesToText.mjs";
import convertTextToBytes from "../utils/convertTextToBytes.mjs";
import sortCanonically from "../utils/sortCanonically.mjs";
import compareSetOfElementsCanonically from "../utils/compareSetOfElementsCanonically.mjs";
import encodeBoolean from "./x690/encoders/encodeBoolean.mjs";
import decodeBoolean from "./der/decoders/decodeBoolean.mjs";
import encodeBitString from "./x690/encoders/encodeBitString.mjs";
import decodeBitString from "./der/decoders/decodeBitString.mjs";
import encodeReal from "./x690/encoders/encodeReal.mjs";
import decodeReal from "./der/decoders/decodeReal.mjs";
import encodeSequence from "./x690/encoders/encodeSequence.mjs";
import decodeSequence from "./der/decoders/decodeSequence.mjs";
import encodeUTCTime from "./x690/encoders/encodeUTCTime.mjs";
import decodeUTCTime from "./der/decoders/decodeUTCTime.mjs";
import encodeGeneralizedTime from "./x690/encoders/encodeGeneralizedTime.mjs";
import decodeGeneralizedTime from "./der/decoders/decodeGeneralizedTime.mjs";
import encodeExternal from "../codecs/x690/encoders/encodeExternal.mjs";
import encodeEmbeddedPDV from "../codecs/x690/encoders/encodeEmbeddedPDV.mjs";
import encodeCharacterString from "../codecs/x690/encoders/encodeCharacterString.mjs";
import decodeExternal from "../codecs/x690/decoders/decodeExternal.mjs";
import decodeEmbeddedPDV from "../codecs/x690/decoders/decodeEmbeddedPDV.mjs";
import decodeCharacterString from "../codecs/x690/decoders/decodeCharacterString.mjs";
import encodeGraphicString from "../codecs/ber/encoders/encodeGraphicString.mjs";
import encodeNumericString from "../codecs/ber/encoders/encodeNumericString.mjs";
import encodeObjectDescriptor from "../codecs/ber/encoders/encodeObjectDescriptor.mjs";
import encodePrintableString from "../codecs/ber/encoders/encodePrintableString.mjs";
import encodeVisibleString from "../codecs/ber/encoders/encodeVisibleString.mjs";
import encodeGeneralString from "../codecs/ber/encoders/encodeGeneralString.mjs";
import decodeGraphicString from "../codecs/x690/decoders/decodeGraphicString.mjs";
import decodeNumericString from "../codecs/x690/decoders/decodeNumericString.mjs";
import decodeObjectDescriptor from "../codecs/x690/decoders/decodeObjectDescriptor.mjs";
import decodePrintableString from "../codecs/x690/decoders/decodePrintableString.mjs";
import decodeVisibleString from "../codecs/x690/decoders/decodeVisibleString.mjs";
import decodeGeneralString from "../codecs/x690/decoders/decodeGeneralString.mjs";
import encodeDuration from "../codecs/x690/encoders/encodeDuration.mjs";
import decodeDuration from "../codecs/der/decoders/decodeDuration.mjs";
import writeTagAndLength, { definiteLengthLength, encodeX690Into } from "./x690/encoders/writeTagAndLength.mjs";
import X690Element from "../x690.mjs";
import type {
    SingleThreadUint8Array,
    BOOLEAN,
    BIT_STRING,
    OCTET_STRING,
    ObjectDescriptor,
    EXTERNAL,
    REAL,
    EMBEDDED_PDV,
    UTF8String,
    SEQUENCE,
    SET,
    GraphicString,
    NumericString,
    VisibleString,
    PrintableString,
    TeletexString,
    GeneralString,
    UniversalString,
    VideotexString,
    BMPString,
    IA5String,
    UTCTime,
    GeneralizedTime,
    DURATION,
} from "../macros.mjs";
import { isUniquelyTagged } from "../utils/index.mjs";
import { Buffer } from "node:buffer";
import ObjectIdentifier from "../types/ObjectIdentifier.mjs";
import {
    DER_ELEMENT_BRAND,
    isDERElementLike,
    stampBrand,
} from "../brands.mjs";

/**
 * @classdesc
 * A `DERElement` is a class that represents an ASN.1 element encoded in
 * Distinguished Encoding Rules (DER).
 *
 * It is used to encode and decode ASN.1 elements in DER format.
 */
export default
class DERElement extends X690Element {
    /**
     * @summary Determine whether a value is a `DERElement`
     * @description
     *
     * Returns `true` if `value` is a `DERElement` from this copy or another
     * copy of the package. BER, CER, and DER instances are not distinguishable
     * by structure, so this check is brand-only. Older copies without a brand
     * are not recognized here; use {@link X690Element.isElement} for that.
     *
     * @param {unknown} value The value to test
     * @return {boolean} `true` if `value` is a `DERElement`
     * @static
     * @function
     * @author Cursor Grok 4.6
     */
    static override isElement (value: unknown): value is DERElement {
        return isDERElementLike(value);
    }

    /**
     * @summary `Symbol.for` brand for this class
     * @description
     *
     * Interned in the realm-wide symbol registry so another copy of this
     * package observes the same symbol. Prefer {@link DERElement.isElement} over
     * using this directly.
     *
     * @return {symbol} The interned brand
     * @static
     * @internal
     * @author Cursor Grok 4.6
     */
    static override readonly brand: symbol = DER_ELEMENT_BRAND;

    private _value: SingleThreadUint8Array | ASN1Element[] = new Uint8Array(0);
    private _currentValueLength: number | undefined;

    /** Get the value octets */
    get value (): SingleThreadUint8Array {
        if (this._value instanceof Uint8Array) {
            return this._value;
        }
        const bytes = encodeSequence(this._value);
        this._value = bytes;
        return bytes;
    }

    /** Set the value octets */
    set value (v: SingleThreadUint8Array) {
        this._currentValueLength = v.length;
        this._value = v;
    }

    /** Make this element constructed from other elements */
    public construct (els: ASN1Element[]): void {
        this._currentValueLength = undefined;
        this._value = els;
    }

    set boolean (value: BOOLEAN) {
        this.value = encodeBoolean(value);
    }

    get boolean (): BOOLEAN {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("BOOLEAN cannot be constructed.", this);
        }
        return decodeBoolean(this.value);
    }

    set bitString (value: BIT_STRING) {
        this.value = encodeBitString(value);
    }

    get bitString (): BIT_STRING {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("BIT STRING cannot be constructed.", this);
        }
        return decodeBitString(this.value);
    }

    set octetString (value: OCTET_STRING) {
        this.value = new Uint8Array(value); // Clones it.
    }

    get octetString (): OCTET_STRING {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("OCTET STRING cannot be constructed.", this);
        }
        return new Uint8Array(this.value);
    }

    set objectDescriptor (value: ObjectDescriptor) {
        this.value = encodeObjectDescriptor(value);
    }

    get objectDescriptor (): ObjectDescriptor {
        return decodeObjectDescriptor(this.value);
    }

    set external (value: EXTERNAL) {
        this.value = encodeExternal(value);
        this.construction = ASN1Construction.constructed;
    }

    get external (): EXTERNAL {
        if (this.construction !== ASN1Construction.constructed) {
            throw new errors.ASN1ConstructionError("EXTERNAL cannot be primitively-constructed.", this);
        }
        return decodeExternal(this.value);
    }

    set real (value: REAL) {
        this.value = encodeReal(value);
    }

    get real (): REAL {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("REAL cannot be constructed.", this);
        }
        return decodeReal(this.value);
    }

    set embeddedPDV (value: EMBEDDED_PDV) {
        this.value = encodeEmbeddedPDV(value);
        this.construction = ASN1Construction.constructed;
    }

    get embeddedPDV (): EMBEDDED_PDV {
        if (this.construction !== ASN1Construction.constructed) {
            throw new errors.ASN1ConstructionError("EMBEDDED PDV cannot be primitively-constructed.", this);
        }
        return decodeEmbeddedPDV(this.value);
    }

    set utf8String (value: UTF8String) {
        this.value = convertTextToBytes(value);
    }

    get utf8String (): UTF8String {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("UTF8String cannot be constructed.", this);
        }
        return convertBytesToText(this.value);
    }

    set sequence (value: SEQUENCE<ASN1Element>) {
        this.construct(value);
        this.construction = ASN1Construction.constructed;
    }

    get sequence (): SEQUENCE<ASN1Element> {
        return this.sequenceElements(false);
    }

    /**
     * Decode this element's constructed contents as a SEQUENCE of elements.
     * @param zeroCopy If true, child `value` buffers alias this element's value.
     */
    public sequenceElements (zeroCopy: boolean = false): SEQUENCE<ASN1Element> {
        if (this.construction !== ASN1Construction.constructed) {
            throw new errors.ASN1ConstructionError("SET or SEQUENCE cannot be primitively constructed.", this);
        }
        if (Array.isArray(this._value)) {
            return this._value;
        }
        return decodeSequence(this.value, zeroCopy);
    }

    set set (value: SET<ASN1Element>) {
        sortCanonically(value);
        this.sequence = value;
    }

    get set (): SET<ASN1Element> {
        return this.setElements(false);
    }

    /**
     * Decode this element's constructed contents as a SET of elements.
     * @param zeroCopy If true, child `value` buffers alias this element's value.
     */
    public setElements (zeroCopy: boolean = false): SET<ASN1Element> {
        const ret = this.sequenceElements(zeroCopy);
        if (!isUniquelyTagged(ret)) {
            throw new errors.ASN1ConstructionError("Duplicate tag in SET.", this);
        }
        return ret;
    }

    set sequenceOf (value: SEQUENCE<ASN1Element>) {
        this.construct(value);
        this.construction = ASN1Construction.constructed;
    }

    get sequenceOf (): SEQUENCE<ASN1Element> {
        return this.sequenceElements(false);
    }

    /** Sort the supplied encodings; components must already be DER-encoded. */
    set setOf (value: SET<ASN1Element>) {
        this.sequence = [...value].sort(compareSetOfElementsCanonically);
    }

    get setOf (): SET<ASN1Element> {
        return this.sequence;
    }

    set numericString (value: NumericString) {
        this.value = encodeNumericString(value);
    }

    get numericString (): NumericString {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("NumericString cannot be constructed.", this);
        }
        return decodeNumericString(this.value);
    }

    set printableString (value: PrintableString) {
        this.value = encodePrintableString(value);
    }

    get printableString (): PrintableString {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("PrintableString cannot be constructed.", this);
        }
        return decodePrintableString(this.value);
    }

    set teletexString (value: TeletexString) {
        this.value = new Uint8Array(value); // Clones it.
    }

    get teletexString (): TeletexString {
        return this.octetString;
    }

    set videotexString (value: VideotexString) {
        this.value = new Uint8Array(value); // Clones it.
    }

    get videotexString (): VideotexString {
        return this.octetString;
    }

    set ia5String (value: IA5String) {
        this.value = convertTextToBytes(value);
    }

    get ia5String (): IA5String {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("IA5String cannot be constructed.", this);
        }
        return convertBytesToText(this.value);
    }

    set utcTime (value: UTCTime) {
        this.value = encodeUTCTime(value);
    }

    get utcTime (): UTCTime {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("UTCTime cannot be constructed.", this);
        }
        return decodeUTCTime(this.value);
    }

    set generalizedTime (value: GeneralizedTime) {
        this.value = encodeGeneralizedTime(value);
    }

    get generalizedTime (): GeneralizedTime {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("GeneralizedTime cannot be constructed.", this);
        }
        return decodeGeneralizedTime(this.value);
    }

    set graphicString (value: GraphicString) {
        this.value = encodeGraphicString(value);
    }

    get graphicString (): GraphicString {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("GraphicString cannot be constructed.", this);
        }
        return decodeGraphicString(this.value);
    }

    set visibleString (value: VisibleString) {
        this.value = encodeVisibleString(value);
    }

    get visibleString (): VisibleString {
        return decodeVisibleString(this.value);
    }

    set generalString (value: GeneralString) {
        this.value = encodeGeneralString(value);
    }

    get generalString (): GeneralString {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("GeneralString cannot be constructed.", this);
        }
        return decodeGeneralString(this.value);
    }

    set characterString (value: CharacterString) {
        this.value = encodeCharacterString(value);
        this.construction = ASN1Construction.constructed;
    }

    get characterString (): CharacterString {
        if (this.construction !== ASN1Construction.constructed) {
            throw new errors.ASN1ConstructionError("CHARACTER STRING cannot be primitively-constructed.", this);
        }
        return decodeCharacterString(this.value);
    }

    set universalString (value: UniversalString) {
        const buf = new Uint8Array(value.length << 2);
        for (let i: number = 0; i < value.length; i++) {
            buf[(i << 2)]      = value.charCodeAt(i) >>> 24;
            buf[(i << 2) + 1]  = value.charCodeAt(i) >>> 16;
            buf[(i << 2) + 2]  = value.charCodeAt(i) >>> 8;
            buf[(i << 2) + 3]  = value.charCodeAt(i);
        }
        this.value = buf;
    }

    /** NOTE:
     * This might not decode anything above 0xFFFF, because JavaScript
     * natively uses either UCS-2 or UTF-16. If it uses UTF-16 (which
     * most do), it might work, but UCS-2 will definitely not work.
     */
    get universalString (): UniversalString {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("UniversalString cannot be constructed.", this);
        }
        if (this.value.length % 4) {
            throw new errors.ASN1Error("UniversalString encoded on non-mulitple of four bytes.", this);
        }
        let ret: string = "";
        for (let i: number = 0; i < this.value.length; i += 4) {
            ret += String.fromCharCode(
                (this.value[i + 0] << 24)
                + (this.value[i + 1] << 16)
                + (this.value[i + 2] <<  8)
                + (this.value[i + 3] <<  0),
            );
        }
        return ret;
    }

    set bmpString (value: BMPString) {
        const buf = new Uint8Array(value.length << 1);
        for (let i: number = 0, strLen: number = value.length; i < strLen; i++) {
            buf[(i << 1)]      = value.charCodeAt(i) >>> 8;
            buf[(i << 1) + 1]  = value.charCodeAt(i);
        }
        this.value = buf;
    }

    get bmpString (): BMPString {
        if (this.construction !== ASN1Construction.primitive) {
            throw new errors.ASN1ConstructionError("BMPString cannot be constructed.", this);
        }
        if (this.value.length % 2) throw new errors.ASN1Error("BMPString encoded on non-mulitple of two bytes.", this);
        if (typeof Buffer !== "undefined") { // NodeJS
            const swappedEndianness = Buffer.allocUnsafe(this.value.length);
            for (let i: number = 0; i < this.value.length; i += 2) {
                swappedEndianness[i] = this.value[i + 1];
                swappedEndianness[i + 1] = this.value[i];
            }
            /** REVIEW:
             * Since NodeJS does not have a UTF-16-BE decoder, can we swap
             * every pair of bytes to make it little-endian, then decode
             * using NodeJS's utf-16-le decoder?
             */
            return swappedEndianness.toString("utf16le");
        } else if (typeof TextEncoder !== "undefined") {
            return (new TextDecoder("utf-16be")).decode(new Uint8Array(this.value));
        } else {
            throw new errors.ASN1Error("Neither TextDecoder nor Buffer are defined to decode bytes into text.", this);
        }
    }

    set duration (value: DURATION) {
        this.value = encodeDuration(value);
    }

    get duration (): DURATION {
        return decodeDuration(this.value);
    }

    /**
     * Encode anything into an ASN.1 element.
     *
     * @deprecated Use type-specific methods, if possible. This can be buggy if used with bundlers.
     **/
    public encode (value: any): void {
        switch (typeof value) {
        case ("undefined"): {
            this.value = new Uint8Array(0);
            break;
        }
        case ("boolean"): {
            this.tagNumber = ASN1UniversalType.boolean;
            this.boolean = value;
            break;
        }
        case ("number"): {
            if (Number.isInteger(value)) {
                this.tagNumber = ASN1UniversalType.integer;
                this.integer = value;
            } else {
                this.tagNumber = ASN1UniversalType.realNumber;
                this.real = value;
            }
            break;
        }
        case ("bigint"): {
            this.tagNumber = ASN1UniversalType.integer;
            this.integer = value;
            break;
        }
        case ("string"): {
            this.tagNumber = ASN1UniversalType.utf8String;
            this.utf8String = value;
            break;
        }
        case ("object"): {
            if (!value) {
                this.tagNumber = ASN1UniversalType.nill;
                this.value = new Uint8Array(0);
            } else if (value instanceof Uint8Array) {
                this.tagNumber = ASN1UniversalType.octetString;
                this.octetString = value;
            } else if (value instanceof Uint8ClampedArray) {
                this.tagNumber = ASN1UniversalType.bitString;
                this.bitString = value;
            } else if (ASN1Element.isElement(value)) {
                this.construction = ASN1Construction.constructed;
                this.sequence = [ value as DERElement ];
            } else if (value instanceof Set) {
                this.construction = ASN1Construction.constructed;
                this.set = Array.from(value).map((v: any) => {
                    if (typeof v === "object" && ASN1Element.isElement(v)) {
                        return v;
                    } else {
                        const e = new DERElement();
                        e.encode(v);
                        return e;
                    }
                });
            } else if (
                ObjectIdentifier.isOID(value)
                || (
                    (typeof value["fromParts"] === "function")
                    && (typeof value["toBytes"] === "function")
                )
            ) {
                this.tagNumber = ASN1UniversalType.objectIdentifier;
                this.objectIdentifier = value;
            } else if (Array.isArray(value)) {
                this.construction = ASN1Construction.constructed;
                this.tagNumber = ASN1UniversalType.sequence;
                this.sequence = value.map((sub: any): DERElement => {
                    const ret: DERElement = new DERElement();
                    ret.encode(sub);
                    return ret;
                });
            } else if (value instanceof Date) {
                this.generalizedTime = value;
            } else {
                throw new errors.ASN1Error(`Cannot encode value of type ${value.constructor.name}.`, this);
            }
            break;
        }
        default: {
            throw new errors.ASN1Error(`Cannot encode value of type ${typeof value}.`, this);
        }
        }
    }

    /**
     * A convenience method, created because `SEQUENCE` is so common. `null`
     * and `undefined` elements may be supplied, and will simply be filtered
     * out, which is particularly handy for encoding optional elements in a
     * `SEQUENCE`.
     *
     * @param sequence The elements (or absence thereof) to encode.
     */
    public static fromSequence (sequence: (ASN1Element | null | undefined)[]): DERElement {
        const ret: DERElement = new DERElement(
            ASN1TagClass.universal,
            ASN1Construction.constructed,
            ASN1UniversalType.sequence,
        );
        ret.sequence = sequence.filter((element) => Boolean(element)) as SEQUENCE<ASN1Element>;
        return ret;
    }

    /**
     * A convenience method, created because `SET` is so common. `null`
     * and `undefined` elements may be supplied, and will simply be filtered
     * out, which is particularly handy for encoding optional elements in a
     * `SET`.
     *
     * @param set The elements (or absence thereof) to encode.
     */
    public static fromSet (set: (ASN1Element | null | undefined)[]): DERElement {
        const ret: DERElement = new DERElement(
            ASN1TagClass.universal,
            ASN1Construction.constructed,
            ASN1UniversalType.set,
        );
        ret.set = set.filter((element) => Boolean(element)) as SET<ASN1Element>;
        return ret;
    }


    /**
     * A convenience method, created because `SET OF` is so common. `null`
     * and `undefined` elements may be supplied, and will simply be filtered
     * out.
     *
     * @param set The elements (or absence thereof) to encode.
     */
    public static fromSetOf (set: (DERElement | null | undefined)[]): DERElement {
        const ret: DERElement = new DERElement(
            ASN1TagClass.universal,
            ASN1Construction.constructed,
            ASN1UniversalType.set,
        );
        ret.setOf = set.filter((element) => Boolean(element)) as DERElement[];
        return ret;
    }

    /**
     * Get the inner element, if constructed. This is a convenience method
     * for when `EXPLICIT` tags are used.
     */
    get inner (): ASN1Element {
        if (this.construction !== ASN1Construction.constructed) {
            throw new errors.ASN1ConstructionError(
                "An explicitly-encoded element cannot be encoded using "
                + "primitive construction.",
                this,
            );
        }
        if (Array.isArray(this._value)) {
            if (this._value.length !== 1) {
                throw new errors.ASN1ConstructionError(
                    `An explicitly-encoding element contained ${this._value.length} encoded elements.`,
                    this,
                );
            }
            return this._value[0];
        }
        const ret: DERElement = new DERElement();
        const readBytes: number = ret.fromBytes(this._value);
        if (readBytes !== this._value.length) {
            throw new errors.ASN1ConstructionError(
                "An explicitly-encoding element contained more than one single "
                + "encoded element. The tag number of the first decoded "
                + `element was ${ret.tagNumber}, and it was encoded on `
                + `${readBytes} bytes.`,
                this,
            );
        }
        return ret;
    }

    /**
     * Set the inner element, and make this element constructed. This is a
     * convenience method for when `EXPLICIT` tags are used.
     */
    set inner (value: ASN1Element) {
        this.construction = ASN1Construction.constructed;
        this._currentValueLength = undefined;
        this._value = [ value ];
    }

    constructor (
        tagClass: ASN1TagClass = ASN1TagClass.universal,
        construction: ASN1Construction = ASN1Construction.primitive,
        tagNumber: number = ASN1UniversalType.endOfContent,
        value: any = undefined,
    ) {
        super();
        this.encode(value);
        this.tagClass = tagClass;
        this.construction = construction;
        this.tagNumber = tagNumber;
    }

    /**
     * Decode a DER element from a byte array.
     *
     * @param bytes - The byte array to decode.
     * @param zeroCopy - If true, `value` aliases `bytes` instead of copying.
     * @returns The number of bytes read.
     */
    public fromBytes (bytes: Uint8Array, zeroCopy: boolean = false): number {
        const bytesLen: number = bytes.length;
        if (bytesLen < 2) {
            throw new errors.ASN1TruncationError("Tried to decode a DER element that is less than two bytes.", this);
        }
        const first: number = bytes[0];
        // ASN1TagClass / ASN1Construction enum values match these bit fields.
        this.tagClass = first >>> 6;
        this.construction = (first >>> 5) & 1;
        let cursor: number = 1;
        if ((first & 0x1F) !== 0x1F) {
            this.tagNumber = first & 0x1F;
        } else {
            /* NOTE:
                Section 8.1.2.4.2, point C of the International
                Telecommunications Union's X.690 specification says:
                "bits 7 to 1 of the first subsequent octet shall not all be zero."
                in reference to the bytes used to encode the tag number in long
                form, which happens when the least significant five bits of the
                first byte are all set.
                This essentially means that the long-form tag number must be
                encoded on the fewest possible octets. If the first byte is
                0b10000000, then it is not encoded on the fewest possible octets.
            */
            if (bytes[cursor] === 0b10000000) {
                throw new errors.ASN1PaddingError("Leading padding byte on long tag number encoding.", this);
            }
            this.tagNumber = 0;
            // This loop looks for the end of the encoded tag number.
            const limit: number = (((bytesLen - 1) >= 4) ? 4 : (bytesLen - 1));
            while (cursor < limit) {
                if (!(bytes[cursor++] & 0b10000000)) break;
            }
            if (bytes[cursor-1] & 0b10000000) {
                if (limit === (bytes.length - 1)) {
                    throw new errors.ASN1TruncationError("ASN.1 tag number appears to have been truncated.", this);
                } else {
                    throw new errors.ASN1OverflowError("ASN.1 tag number too large.", this);
                }
            }
            for (let i: number = 1; i < cursor; i++) {
                this.tagNumber <<= 7;
                this.tagNumber |= (bytes[i] & 0x7F);
            }
            if (this.tagNumber < 31) {
                throw new errors.ASN1Error("ASN.1 tag number could have been encoded in short form.", this);
            }
        }

        // Length
        const lengthByte: number = bytes[cursor];
        if ((lengthByte & 0x80) === 0) { // Definite Short (common case)
            const length: number = lengthByte;
            cursor++;
            const end: number = cursor + length;
            if (end > bytesLen) {
                throw new errors.ASN1TruncationError("ASN.1 element was truncated.", this);
            }
            this.value = (zeroCopy
                ? bytes.subarray(cursor, end)
                : bytes.slice(cursor, end)) as SingleThreadUint8Array;
            return end;
        }

        const numberOfLengthOctets: number = (lengthByte & 0x7F);
        if (numberOfLengthOctets === 0x7F) { // Reserved
            throw new errors.ASN1UndefinedError("Length byte with undefined meaning encountered.", this);
        }
        if (numberOfLengthOctets === 0) {
            throw new errors.ASN1Error("Indefinite length used in DER encoding.", this);
        }
        // Definite Long
        if (numberOfLengthOctets > 4) {
            throw new errors.ASN1OverflowError("Element length too long to decode to an integer.", this);
        }
        if (cursor + numberOfLengthOctets >= bytesLen) {
            throw new errors.ASN1TruncationError("Element length bytes appear to have been truncated.", this);
        }
        cursor++;
        let length: number = 0;
        for (let i: number = 0; i < numberOfLengthOctets; i++) {
            length = (length << 8) | bytes[cursor++];
        }
        const end: number = cursor + length;
        if (end < cursor) { // This catches an overflow.
            throw new errors.ASN1OverflowError("ASN.1 element too large.", this);
        }
        if (end > bytesLen) {
            throw new errors.ASN1TruncationError("ASN.1 element truncated.", this);
        }

        // Length is unsigned; reject encodings that could fit in fewer octets.
        // One long-form content octet with length ≤ 127 must use short form;
        // otherwise each content octet is a full unsigned byte (MSB is not a sign bit).
        if (
            (numberOfLengthOctets === 1 && length <= 0x7F)
            || (numberOfLengthOctets > 1 && length <= 0xFF)
            || (numberOfLengthOctets > 2 && length <= 0xFFFF)
            || (numberOfLengthOctets > 3 && length <= 0xFFFFFF)
        ) {
            throw new errors.ASN1PaddingError(
                "DER-encoded long-form length encoded on more octets than necessary",
                this,
            );
        }

        this.value = (zeroCopy
            ? bytes.subarray(cursor, end)
            : bytes.slice(cursor, end)) as SingleThreadUint8Array;
        return end;
    }

    /** Get the tag and length bytes of the element. */
    public tagAndLengthBytes (): SingleThreadUint8Array {
        const valueLen: number = this.valueLength();
        const constructed: boolean = this.construction === ASN1Construction.constructed;
        const ret = new Uint8Array(this.tagLength() + this.lengthLength(valueLen));
        writeTagAndLength(
            ret,
            0,
            this.tagClass,
            constructed,
            this.tagNumber,
            valueLen,
            false,
        );
        return ret;
    }

    /**
     * Write this element's DER encoding into `destination` starting at `offset`.
     *
     * @returns The offset immediately after the last written octet.
     */
    public encodeInto (destination: Uint8Array, offset: number = 0): number {
        return encodeX690Into(
            destination,
            offset,
            this.tagClass,
            this.construction === ASN1Construction.constructed,
            this.tagNumber,
            this._value,
            this.valueLength(),
            false,
        );
    }

    /**
     * Append this element's DER encoding as buffer fragments to `into`.
     * Concatenating the fragments yields the same encoding as {@link toBytes}.
     */
    public appendBuffers (into: Uint8Array[]): void {
        into.push(this.tagAndLengthBytes());
        if (Array.isArray(this._value)) {
            const children: ASN1Element[] = this._value;
            for (let i: number = 0; i < children.length; i++) {
                children[i].appendBuffers(into);
            }
        } else {
            into.push(this._value);
        }
    }

    public deconstruct (): SingleThreadUint8Array {
        return new Uint8Array(this.value);
    }

    /**
     * Get the components of the element, if constructed.
     * The content octets are interpreted as DER elements, regardless of
     * the primitive / constructed status of the element.
     */
    public get components (): ASN1Element[] {
        if (Array.isArray(this._value)) {
            return this._value;
        }
        const encodedElements: DERElement[] = [];
        let i: number = 0;
        while (i < this._value.length) {
            const next: DERElement = new DERElement();
            i += next.fromBytes(this.value.subarray(i));
            encodedElements.push(next);
        }
        return encodedElements;
    }

    /** Get the length of the length octets. */
    public lengthLength(valueLength?: number): number {
        return definiteLengthLength(valueLength ?? this.valueLength());
    }

    /** Get the length of the value octets. */
    public valueLength(): number {
        if (this._currentValueLength !== undefined) {
            return this._currentValueLength;
        }
        if (!Array.isArray(this._value)) {
            return this._value.length;
        }
        let len = 0;
        // For loop because it is most performant.
        for (let i = 0; i < this._value.length; i++) {
            len += this._value[i].tlvLength();
        }
        this._currentValueLength = len;
        return len;
    }

    /** Get the total length of the element when fully serialized. */
    public tlvLength(): number {
        const value_len = this.valueLength();
        return (
            this.tagLength()
            + this.lengthLength(value_len)
            + value_len
        )
    }
}

stampBrand(DERElement.prototype, DER_ELEMENT_BRAND);
