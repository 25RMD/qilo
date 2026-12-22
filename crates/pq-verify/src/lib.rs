//! Post-quantum signature verifiers for the Solana cost benchmark.
//!
//! Every scheme exposes the same surface so the on-chain program can select one with a Cargo feature:
//!
//! ```ignore
//! pub const PK_LEN: usize;
//! pub const SIG_LEN: usize;
//! pub fn verify(pk: &[u8], msg: &[u8], sig: &[u8]) -> bool;
//! ```
//!
//! The messages are always 32 bytes. Wire formats match `bench/src/lib/*.ts`; the fixtures in
//! `fixtures/*.json` are produced by the TypeScript signers and checked by `tests/fixtures.rs`,
//! which is the cross-implementation test.

#[cfg(any(feature = "wots", feature = "xmss"))]
fn sha256v(parts: &[&[u8]]) -> [u8; 32] {
    solana_sha256_hasher::hashv(parts).to_bytes()
}

#[cfg(feature = "falcon512")]
pub mod falcon512 {
    //! Falcon-512 (FN-DSA draft) with the padded 666-byte signature, raw 32-byte message, empty context.
    use fn_dsa_vrfy::{VerifyingKey, VerifyingKey512, DOMAIN_NONE, HASH_ID_RAW};

    pub const PK_LEN: usize = 897;
    pub const SIG_LEN: usize = 666;

    pub fn verify(pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
        if pk.len() != PK_LEN || sig.len() != SIG_LEN {
            return false;
        }
        match decode_key(pk) {
            Some(vk) => verify_decoded(&vk, msg, sig),
            None => false,
        }
    }

    // Decoding (1 KiB key) and verifying (3 KiB of scratch) together exceed the 4 KiB SBF stack frame,
    // so each gets its own frame and the decoded key lives on the heap.
    #[inline(never)]
    fn decode_key(pk: &[u8]) -> Option<Box<VerifyingKey512>> {
        VerifyingKey512::decode(pk).map(Box::new)
    }

    #[inline(never)]
    fn verify_decoded(vk: &VerifyingKey512, msg: &[u8], sig: &[u8]) -> bool {
        vk.verify(sig, &DOMAIN_NONE, &HASH_ID_RAW, msg)
    }
}

#[cfg(feature = "mldsa44")]
mod keccak;
#[cfg(feature = "mldsa44")]
pub mod mldsa44;

#[cfg(feature = "wots")]
pub mod wots;

#[cfg(feature = "wots")]
pub mod wots16 {
    use super::wots::{self, Params, W16};
    pub const PK_LEN: usize = wots::PK_LEN;
    pub const SIG_LEN: usize = W16.sig_len();
    pub fn verify(pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
        let p: &Params = &W16;
        wots::verify(p, pk, msg, sig)
    }
}

#[cfg(feature = "wots")]
pub mod wots256 {
    use super::wots::{self, Params, W256};
    pub const PK_LEN: usize = wots::PK_LEN;
    pub const SIG_LEN: usize = W256.sig_len();
    pub fn verify(pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
        let p: &Params = &W256;
        wots::verify(p, pk, msg, sig)
    }
}

#[cfg(feature = "xmss")]
pub mod xmss;
