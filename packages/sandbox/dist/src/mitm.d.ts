import crypto from "node:crypto";
export type MitmCa = {
    /** ca private key */
    key: crypto.KeyObject;
    /** ca certificate */
    cert: crypto.X509Certificate;
    /** ca private key pem */
    keyPem: string;
    /** ca certificate pem */
    certPem: string;
};
/** PEM encoded leaf key and certificate */
export type MitmLeafPem = {
    keyPem: string;
    certPem: string;
};
export declare function getDefaultMitmCertDir(): string;
export declare function resolveMitmCertDir(mitmCertDir?: string): string;
export declare function loadOrCreateMitmCa(mitmDir: string): Promise<MitmCa>;
export declare function loadOrCreateMitmCaSync(mitmDir: string): MitmCa;
/** Random positive serial number as DER integer content octets */
export declare function generatePositiveSerialNumber(byteLength?: number): Buffer;
/** Whether the certificate serial number is non-negative (required by e.g. Go) */
export declare function certificateHasNonNegativeSerialNumber(cert: crypto.X509Certificate): boolean;
/** Subject key identifier if present and derived from the certificate key */
export declare function getCertificateSubjectKeyIdentifier(cert: crypto.X509Certificate): Buffer | undefined;
export declare function certificateHasAuthorityKeyIdentifier(cert: crypto.X509Certificate, expectedKeyIdentifier: Buffer): boolean;
export declare function mitmCaHasRequiredKeyIdentifiers(cert: crypto.X509Certificate): boolean;
export declare function mitmLeafHasRequiredKeyIdentifiers(caCert: crypto.X509Certificate, leafCert: crypto.X509Certificate): boolean;
/** Whether the leaf names the ca as issuer and carries a valid ca signature */
export declare function caCertVerifiesLeaf(caCert: crypto.X509Certificate, leafCert: crypto.X509Certificate): boolean;
export declare function privateKeyMatchesLeafCert(keyPem: string, leafCert: crypto.X509Certificate): boolean;
/** Validate a persisted leaf certificate against the current ca */
export declare function validateMitmLeaf(ca: Pick<MitmCa, "cert">, leaf: MitmLeafPem): void;
/** Generate a leaf certificate for `servername` signed by the ca */
export declare function generateMitmLeaf(ca: Pick<MitmCa, "key" | "cert">, servername: string): Promise<MitmLeafPem>;
