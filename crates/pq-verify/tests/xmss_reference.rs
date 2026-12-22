//! Signatures made by the RFC 8391 authors' reference code (see scripts/wsl-xmss-reference.sh) must verify here.
//! The repo carries seven; set XMSS_VECTORS to a file with 1,023 leaves for the full run.
#![cfg(feature = "xmss")]
use pq_verify::xmss;

fn unhex(s: &str) -> Vec<u8> {
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
}

#[test]
fn reference_signatures_verify() {
    let path = std::env::var("XMSS_VECTORS").unwrap_or_else(|_| concat!(env!("CARGO_MANIFEST_DIR"), "/../../fixtures/xmss-reference.json").into());
    let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let pk = unhex(v["publicKey"].as_str().unwrap());
    let list = v["vectors"].as_array().unwrap();
    assert!(list.len() >= 7);
    for x in list {
        let (msg, mut sig) = (unhex(x["message"].as_str().unwrap()), unhex(x["signature"].as_str().unwrap()));
        assert!(xmss::verify(&pk, &msg, &sig), "leaf {}", x["index"]);
        let at = (x["index"].as_u64().unwrap() as usize * 7919) % sig.len();
        sig[at] ^= 1;
        assert!(!xmss::verify(&pk, &msg, &sig), "leaf {} accepted with byte {at} changed", x["index"]);
    }
    println!("{} reference signatures accepted, {} altered ones rejected", list.len(), list.len());
}
