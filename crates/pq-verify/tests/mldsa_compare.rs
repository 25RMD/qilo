//! Our ML-DSA-44 verifier against signatures from an independent signer (@noble/post-quantum, see
//! bench/src/gen-mldsa-vectors.ts) and against a second verifier (RustCrypto ml-dsa), on valid and damaged inputs.
#![cfg(feature = "mldsa44")]
use ml_dsa::{EncodedSignature, EncodedVerifyingKey, MlDsa44, Signature, VerifyingKey};
use pq_verify::mldsa44;

fn unhex(s: &str) -> Vec<u8> {
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
}
fn other(pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
    let vk = VerifyingKey::<MlDsa44>::decode(&EncodedVerifyingKey::<MlDsa44>::try_from(pk).unwrap());
    Signature::<MlDsa44>::decode(&EncodedSignature::<MlDsa44>::try_from(sig).unwrap()).is_some_and(|s| vk.verify_with_context(msg, &[], &s))
}

#[test]
fn agrees_with_a_second_verifier() {
    let path = std::env::var("MLDSA_VECTORS").unwrap_or_else(|_| concat!(env!("CARGO_MANIFEST_DIR"), "/../../fixtures/mldsa44-extra.json").into());
    let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let list = v.as_array().unwrap();
    assert!(!list.is_empty());
    let mut x = 0x9e37_79b9_7f4a_7c15u64;
    let mut rnd = |n: usize| { x ^= x << 13; x ^= x >> 7; x ^= x << 17; (x >> 20) as usize % n };
    let mut damaged = 0;
    for f in list {
        let get = |k: &str| unhex(f[k].as_str().unwrap());
        let (pk, msg, sig) = (get("publicKey"), get("message"), get("signature"));
        assert!(mldsa44::verify(&pk, &msg, &sig), "valid signature rejected");
        assert!(other(&pk, &msg, &sig));
        // anywhere, then the hint, which has the fiddliest rules
        for k in 0..40 {
            let (mut p, mut m, mut s) = (pk.clone(), msg.clone(), sig.clone());
            match k % 4 {
                0 => { let i = rnd(p.len()); p[i] ^= 1 << rnd(8) }
                1 => { let i = rnd(m.len()); m[i] ^= 1 << rnd(8) }
                2 => { let i = rnd(s.len()); s[i] ^= 1 << rnd(8) }
                _ => { let i = s.len() - 84 + rnd(84); s[i] = rnd(256) as u8 }
            }
            let ours = mldsa44::verify(&p, &m, &s);
            assert_eq!(ours, other(&p, &m, &s), "the verifiers disagree");
            if (p, m, s) != (pk.clone(), msg.clone(), sig.clone()) {
                assert!(!ours, "damaged input accepted");
                damaged += 1;
            }
        }
    }
    println!("{} signatures accepted, {damaged} damaged ones rejected, both verifiers agree", list.len());
}
