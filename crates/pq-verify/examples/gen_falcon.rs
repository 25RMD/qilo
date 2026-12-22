//! Writes fixtures/falcon512.json using the FN-DSA draft signer (same parameter choices as fn-dsa-vrfy).
//! Round-3 Falcon signers cannot produce this: FN-DSA hashes nonce || mu and reads samples little-endian.
//! The key and signature are deterministic TEST material. Run:
//!   cargo run -p pq-verify --features all --example gen_falcon
//! bench/src/lib/fndsa.ts is an independent verifier that checks the result (npm test).

use fn_dsa_kgen::{sign_key_size, vrfy_key_size, KeyPairGenerator, KeyPairGenerator512, FN_DSA_LOGN_512};
use fn_dsa_sign::{
    signature_size, CryptoRng, RngCore, RngError, SigningKey, SigningKey512, DOMAIN_NONE, HASH_ID_RAW,
};
use solana_sha256_hasher::hashv;

/// sha256(label || counter) stream. Reproducible on purpose, never use for real keys.
struct TestRng {
    label: &'static [u8],
    counter: u64,
}
impl RngCore for TestRng {
    fn next_u32(&mut self) -> u32 {
        let mut b = [0u8; 4];
        self.fill_bytes(&mut b);
        u32::from_le_bytes(b)
    }
    fn next_u64(&mut self) -> u64 {
        let mut b = [0u8; 8];
        self.fill_bytes(&mut b);
        u64::from_le_bytes(b)
    }
    fn fill_bytes(&mut self, dest: &mut [u8]) {
        for chunk in dest.chunks_mut(32) {
            let h = hashv(&[self.label, &self.counter.to_le_bytes()]).to_bytes();
            self.counter += 1;
            chunk.copy_from_slice(&h[..chunk.len()]);
        }
    }
    fn try_fill_bytes(&mut self, dest: &mut [u8]) -> Result<(), RngError> {
        self.fill_bytes(dest);
        Ok(())
    }
}
impl CryptoRng for TestRng {}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn main() {
    let mut rng = TestRng { label: b"pq-bench/falcon512/seed", counter: 0 };
    let mut sk = vec![0u8; sign_key_size(FN_DSA_LOGN_512)];
    let mut pk = vec![0u8; vrfy_key_size(FN_DSA_LOGN_512)];
    KeyPairGenerator512::default().keygen(FN_DSA_LOGN_512, &mut rng, &mut sk, &mut pk);

    let msg = hashv(&[b"pq-bench/v1"]).to_bytes();
    let mut sig = vec![0u8; signature_size(FN_DSA_LOGN_512)];
    SigningKey512::decode(&sk).expect("signing key").sign(&mut rng, &DOMAIN_NONE, &HASH_ID_RAW, &msg, &mut sig);
    assert!(pq_verify::falcon512::verify(&pk, &msg, &sig), "self-check failed");

    let json = format!(
        "{{\n  \"scheme\": \"falcon512\",\n  \"publicKey\": \"{}\",\n  \"message\": \"{}\",\n  \"signature\": \"{}\",\n  \"note\": \"FN-DSA draft format (fn-dsa 0.4). Deterministic test key.\"\n}}\n",
        hex(&pk), hex(&msg), hex(&sig)
    );
    let out = concat!(env!("CARGO_MANIFEST_DIR"), "/../../fixtures/falcon512.json");
    std::fs::write(out, json).unwrap();
    println!("wrote {out}  pk={}B sig={}B", pk.len(), sig.len());
}
