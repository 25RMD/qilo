//! Plain Winternitz one-time signature verification over SHA-256 (n = 32).
//! Mirrors `bench/src/lib/wots.ts`; see that file for the construction.

use crate::sha256v;

pub const N: usize = 32;
pub const PK_LEN: usize = 32;
const MAX_LEN: usize = 67;

pub struct Params {
    pub w: usize,
    pub len1: usize,
    pub len2: usize,
}

pub const W16: Params = Params { w: 16, len1: 64, len2: 3 };
pub const W256: Params = Params { w: 256, len1: 32, len2: 2 };

impl Params {
    pub const fn len(&self) -> usize {
        self.len1 + self.len2
    }
    pub const fn sig_len(&self) -> usize {
        self.len() * N
    }
}

/// Base-w digits of sha256(msg) followed by checksum digits.
fn digits(p: &Params, msg: &[u8]) -> [u16; MAX_LEN] {
    let d = sha256v(&[msg]);
    let mut out = [0u16; MAX_LEN];
    let mut csum: u32 = 0;
    if p.w == 16 {
        for i in 0..32 {
            out[2 * i] = (d[i] >> 4) as u16;
            out[2 * i + 1] = (d[i] & 15) as u16;
        }
        for i in 0..64 {
            csum += 15 - out[i] as u32;
        }
        out[64] = ((csum >> 8) & 15) as u16;
        out[65] = ((csum >> 4) & 15) as u16;
        out[66] = (csum & 15) as u16;
    } else {
        for i in 0..32 {
            out[i] = d[i] as u16;
            csum += 255 - d[i] as u32;
        }
        out[32] = ((csum >> 8) & 255) as u16;
        out[33] = (csum & 255) as u16;
    }
    out
}

pub fn verify(p: &Params, pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
    if pk.len() != PK_LEN || sig.len() != p.sig_len() {
        return false;
    }
    let ds = digits(p, msg);
    let len = p.len();
    let mut ends: Vec<u8> = Vec::with_capacity(len * N);
    for i in 0..len {
        let mut x = [0u8; N];
        x.copy_from_slice(&sig[i * N..(i + 1) * N]);
        for _ in 0..(p.w - 1 - ds[i] as usize) {
            x = sha256v(&[&x]);
        }
        ends.extend_from_slice(&x);
    }
    sha256v(&[&ends])[..] == *pk
}
