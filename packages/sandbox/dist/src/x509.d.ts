/**
 * Minimal X.509 certificate builder and parser on top of `node:crypto`.
 *
 * Node can generate keys, sign data and parse/verify certificates but cannot
 * create certificates, so this module implements just enough DER to build the
 * RSA/SHA-256 certificates used for TLS MITM and to inspect the extensions
 * that `X509Certificate` does not expose.
 */
import crypto from "node:crypto";
/** Decoded DER tag-length-value element */
export type DerElement = {
    /** identifier octet (class, constructed bit and tag number) */
    tag: number;
    /** content octets */
    content: Buffer;
    /** full encoding including identifier and length octets */
    raw: Buffer;
};
/** X.509 v3 certificate extension */
export type CertificateExtension = {
    /** extension oid in dotted decimal notation */
    oid: string;
    critical: boolean;
    /** DER payload wrapped by the extnValue octet string */
    value: Buffer;
};
/** Fields of a certificate that `X509Certificate` does not expose */
export type ParsedCertificate = {
    /** content octets of the serialNumber integer (two's complement) */
    serialNumber: Buffer;
    /** DER encoded issuer name */
    issuer: Buffer;
    /** DER encoded subject name */
    subject: Buffer;
    extensions: CertificateExtension[];
};
export type CreateCertificateOptions = {
    /** public key certified by the certificate */
    publicKey: crypto.KeyObject;
    /** RSA key signing the certificate (the issuer key) */
    signingKey: crypto.KeyObject;
    /** content octets of the serialNumber integer (two's complement) */
    serialNumber: Buffer;
    notBefore: Date;
    notAfter: Date;
    /** DER encoded subject name */
    subject: Buffer;
    /** DER encoded issuer name */
    issuer: Buffer;
    extensions: CertificateExtension[];
};
export type KeyUsage = {
    digitalSignature?: boolean;
    keyEncipherment?: boolean;
    keyCertSign?: boolean;
    cRLSign?: boolean;
};
export declare const OID_SUBJECT_KEY_IDENTIFIER = "2.5.29.14";
export declare const OID_KEY_USAGE = "2.5.29.15";
export declare const OID_SUBJECT_ALT_NAME = "2.5.29.17";
export declare const OID_BASIC_CONSTRAINTS = "2.5.29.19";
export declare const OID_AUTHORITY_KEY_IDENTIFIER = "2.5.29.35";
export declare const OID_EXT_KEY_USAGE = "2.5.29.37";
export declare const OID_SERVER_AUTH = "1.3.6.1.5.5.7.3.1";
/** Encode a distinguished name consisting of a single common name */
export declare function encodeCommonNameName(commonName: string): Buffer;
/** Create and sign a DER encoded X.509 v3 certificate */
export declare function createCertificate(options: CreateCertificateOptions): Buffer;
export declare function basicConstraintsExtension(options: {
    ca: boolean;
    critical?: boolean;
}): CertificateExtension;
export declare function keyUsageExtension(usage: KeyUsage, critical?: boolean): CertificateExtension;
export declare function extKeyUsageExtension(oids: string[]): CertificateExtension;
/** Encode an IPv4 or IPv6 address as network order bytes */
export declare function ipAddressToBytes(address: string): Buffer;
/** Subject alternative name for a DNS name or an IP address literal */
export declare function subjectAltNameExtension(name: string): CertificateExtension;
export declare function subjectKeyIdentifierExtension(keyIdentifier: Buffer): CertificateExtension;
export declare function authorityKeyIdentifierExtension(keyIdentifier: Buffer): CertificateExtension;
/**
 * RFC 5280 method 1 key identifier: SHA-1 of the subjectPublicKey bit string
 *
 * For RSA keys this is the hash of the PKCS#1 RSAPublicKey structure.
 */
export declare function computeKeyIdentifier(publicKey: crypto.KeyObject): Buffer;
/** Decode the DER element starting at `offset` */
export declare function readDer(buffer: Buffer, offset?: number): DerElement;
/** Decode all elements contained in a constructed element */
export declare function readDerChildren(element: DerElement): DerElement[];
export declare function decodeOid(content: Buffer): string;
/** Parse the certificate fields not exposed by `X509Certificate` */
export declare function parseCertificate(der: Buffer): ParsedCertificate;
/** Find an extension by oid */
export declare function getExtension(parsed: ParsedCertificate, oid: string): CertificateExtension | undefined;
