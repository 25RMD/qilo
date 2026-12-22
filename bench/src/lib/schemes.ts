import { W16, W256, wotsSigLen, WOTS_PK_LEN } from './wots.ts';
import { XMSS_PK_LEN, XMSS_SIG_LEN } from './xmss.ts';

export type SchemeId = 'falcon512' | 'mldsa44' | 'wots16' | 'wots256' | 'xmss';

export interface SchemeInfo {
  id: SchemeId;
  name: string;
  family: 'lattice' | 'hash-based';
  /** What this implementation follows. */
  basis: string;
  security: string;
  publicKeyBytes: number;
  signatureBytes: number;
  stateful: boolean;
  /** Rust crate / feature used on-chain. */
  onchainImpl: string;
}

export const MESSAGE_LEN = 32;

export const SCHEMES: SchemeInfo[] = [
  {
    id: 'falcon512',
    name: 'Falcon-512',
    family: 'lattice',
    basis: 'FN-DSA draft (padded signature, 666 B)',
    security: 'NIST level 1',
    publicKeyBytes: 897,
    signatureBytes: 666,
    stateful: false,
    onchainImpl: 'fn-dsa-vrfy (pure Rust)',
  },
  {
    id: 'mldsa44',
    name: 'ML-DSA-44',
    family: 'lattice',
    basis: 'FIPS 204 (pure mode, empty context)',
    security: 'NIST level 2',
    publicKeyBytes: 1312,
    signatureBytes: 2420,
    stateful: false,
    onchainImpl: 'own FIPS 204 verifier (pure Rust, small stack)',
  },
  {
    id: 'wots16',
    name: 'Winternitz 16',
    family: 'hash-based',
    basis: 'Plain WOTS, SHA-256, 67 chains',
    security: '~128-bit classical / hash-based',
    publicKeyBytes: WOTS_PK_LEN,
    signatureBytes: wotsSigLen(W16),
    stateful: true,
    onchainImpl: 'sha256 syscall',
  },
  {
    id: 'wots256',
    name: 'Winternitz 256',
    family: 'hash-based',
    basis: 'Plain WOTS, SHA-256, 34 chains',
    security: '~128-bit classical / hash-based',
    publicKeyBytes: WOTS_PK_LEN,
    signatureBytes: wotsSigLen(W256),
    stateful: true,
    onchainImpl: 'sha256 syscall',
  },
  {
    id: 'xmss',
    name: 'XMSS',
    family: 'hash-based',
    basis: 'SHA2_10_256, RFC 8391 (1,024 signatures per key)',
    security: '~128-bit classical / hash-based',
    publicKeyBytes: XMSS_PK_LEN,
    signatureBytes: XMSS_SIG_LEN,
    stateful: true,
    onchainImpl: 'sha256 syscall',
  },
];

export const schemeById = (id: string) => SCHEMES.find((s) => s.id === id);
