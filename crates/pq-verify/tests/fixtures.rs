//! Cross-implementation check: fixtures are signed by the TypeScript signers (bench/src/gen-fixtures.ts)
//! and must verify with these Rust verifiers, and fail when tampered with.
//! Run: cargo test -p pq-verify --features all

use serde::Deserialize;
use std::path::PathBuf;

#[derive(Deserialize)]
struct Fixture {
    #[serde(rename = "publicKey")]
    public_key: String,
    message: String,
    signature: String,
}

fn hex(s: &str) -> Vec<u8> {
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
}

fn load(name: &str) -> (Vec<u8>, Vec<u8>, Vec<u8>) {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../fixtures").join(format!("{name}.json"));
    let f: Fixture = serde_json::from_str(&std::fs::read_to_string(&p).unwrap_or_else(|_| panic!("run `npm run fixtures` first ({p:?})"))).unwrap();
    (hex(&f.public_key), hex(&f.message), hex(&f.signature))
}

fn check(name: &str, verify: fn(&[u8], &[u8], &[u8]) -> bool, pk_len: usize, sig_len: usize) {
    let (pk, msg, sig) = load(name);
    assert_eq!(pk.len(), pk_len, "{name} pk length");
    assert_eq!(sig.len(), sig_len, "{name} sig length");
    assert!(verify(&pk, &msg, &sig), "{name}: valid signature rejected");
    let mut bad = sig.clone();
    bad[sig_len / 2] ^= 1;
    assert!(!verify(&pk, &msg, &bad), "{name}: tampered signature accepted");
    let mut other = msg.clone();
    other[0] ^= 1;
    assert!(!verify(&pk, &other, &sig), "{name}: wrong message accepted");
}

#[cfg(feature = "falcon512")]
#[test]
fn falcon512() {
    use pq_verify::falcon512::*;
    check("falcon512", verify, PK_LEN, SIG_LEN);
}

#[cfg(feature = "mldsa44")]
#[test]
fn mldsa44() {
    use pq_verify::mldsa44::*;
    check("mldsa44", verify, PK_LEN, SIG_LEN);
}

#[cfg(feature = "wots")]
#[test]
fn wots16() {
    use pq_verify::wots16::*;
    check("wots16", verify, PK_LEN, SIG_LEN);
}

#[cfg(feature = "wots")]
#[test]
fn wots256() {
    use pq_verify::wots256::*;
    check("wots256", verify, PK_LEN, SIG_LEN);
}

#[cfg(feature = "xmss")]
#[test]
fn xmss() {
    use pq_verify::xmss::*;
    check("xmss", verify, PK_LEN, SIG_LEN);
}
