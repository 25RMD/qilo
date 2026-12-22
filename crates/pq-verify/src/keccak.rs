//! Keccak-f[1600] and the two SHAKE sponges ML-DSA needs. Solana has no syscall for SHAKE, so this runs as program code
//! and dominates the cost of ML-DSA; the permutation is written one output row at a time to suit SBF's few registers.

const RC: [u64; 24] = [
    0x0000000000000001, 0x0000000000008082, 0x800000000000808a, 0x8000000080008000, 0x000000000000808b, 0x0000000080000001,
    0x8000000080008081, 0x8000000000008009, 0x000000000000008a, 0x0000000000000088, 0x0000000080008009, 0x000000008000000a,
    0x000000008000808b, 0x800000000000008b, 0x8000000000008089, 0x8000000000008003, 0x8000000000008002, 0x8000000000000080,
    0x000000000000800a, 0x800000008000000a, 0x8000000080008081, 0x8000000000008080, 0x0000000080000001, 0x8000000080008008,
];

/// Lanes kept inverted between rounds, so each round needs 8 NOTs instead of 25. See scripts/gen_keccak_round.py.
const INVERTED: [usize; 6] = [1, 2, 8, 12, 17, 20];

// Memory access is volatile on purpose. Left alone, LLVM lifts all 25 lanes into virtual registers, which SBF's ten real
// ones cannot hold, and spends half the instructions moving them to the stack and back. This pins each lane in memory.
#[inline(always)]
fn get(a: &[u64; 25], i: usize) -> u64 {
    // SAFETY: a valid reference and an index checked against the array.
    unsafe { core::ptr::read_volatile(&a[i]) }
}
#[inline(always)]
fn put(a: &mut [u64; 25], i: usize, v: u64) {
    // SAFETY: as above.
    unsafe { core::ptr::write_volatile(&mut a[i], v) }
}
#[inline(always)]
fn dget(d: &[u64; 5], i: usize) -> u64 {
    // SAFETY: as above.
    unsafe { core::ptr::read_volatile(&d[i]) }
}
#[inline(always)]
fn dput(d: &mut [u64; 5], i: usize, v: u64) {
    // SAFETY: as above.
    unsafe { core::ptr::write_volatile(&mut d[i], v) }
}

macro_rules! row {
    ($a:ident, $e:ident, $d:ident, $o:expr; $i0:expr, $r0:expr; $i1:expr, $r1:expr; $i2:expr, $r2:expr; $i3:expr, $r3:expr; $i4:expr, $r4:expr;
        |$b0:ident, $b1:ident, $b2:ident, $b3:ident, $b4:ident| $e0:expr, $e1:expr, $e2:expr, $e3:expr, $e4:expr) => {{
        let $b0 = (get($a, $i0) ^ dget($d, $i0 % 5)).rotate_left($r0);
        let $b1 = (get($a, $i1) ^ dget($d, $i1 % 5)).rotate_left($r1);
        let $b2 = (get($a, $i2) ^ dget($d, $i2 % 5)).rotate_left($r2);
        let $b3 = (get($a, $i3) ^ dget($d, $i3 % 5)).rotate_left($r3);
        let $b4 = (get($a, $i4) ^ dget($d, $i4 % 5)).rotate_left($r4);
        put($e, $o, $e0);
        put($e, $o + 1, $e1);
        put($e, $o + 2, $e2);
        put($e, $o + 3, $e3);
        put($e, $o + 4, $e4);
    }};
}

#[inline(always)]
fn parity(a: &[u64; 25], x: usize) -> u64 {
    get(a, x) ^ get(a, x + 5) ^ get(a, x + 10) ^ get(a, x + 15) ^ get(a, x + 20)
}

#[inline(always)]
fn round(a: &[u64; 25], e: &mut [u64; 25], d: &mut [u64; 5], rc: u64) {
    let (c0, c1, c2, c3, c4) = (parity(a, 0), parity(a, 1), parity(a, 2), parity(a, 3), parity(a, 4));
    dput(d, 0, c4 ^ c1.rotate_left(1));
    dput(d, 2, c1 ^ c3.rotate_left(1));
    dput(d, 4, c3 ^ c0.rotate_left(1));
    dput(d, 1, c0 ^ c2.rotate_left(1));
    dput(d, 3, c2 ^ c4.rotate_left(1));
    row!(a, e, d, 0; 0, 0; 6, 44; 12, 43; 18, 21; 24, 14;
        |b0, b1, b2, b3, b4| b0 ^ (b1 | b2), b1 ^ (!b2 | b3), b2 ^ (b3 & b4), b3 ^ (b4 | b0), b4 ^ (b0 & b1)); // 1 NOT
    row!(a, e, d, 5; 3, 28; 9, 20; 10, 3; 16, 45; 22, 61;
        |b0, b1, b2, b3, b4| b0 ^ (b1 | b2), b1 ^ (b2 & b3), b2 ^ (b3 | !b4), b3 ^ (b4 | b0), b4 ^ (b0 & b1)); // 1 NOT
    row!(a, e, d, 10; 1, 1; 7, 6; 13, 25; 19, 8; 20, 18;
        |b0, b1, b2, b3, b4| b0 ^ (b1 | b2), b1 ^ (b2 & b3), b2 ^ (!b3 & b4), !(b3 ^ (b4 | b0)), b4 ^ (b0 & b1)); // 2 NOT
    row!(a, e, d, 15; 4, 27; 5, 36; 11, 10; 17, 15; 23, 56;
        |b0, b1, b2, b3, b4| b0 ^ (b1 & b2), b1 ^ (b2 | b3), b2 ^ (!b3 | b4), !(b3 ^ (b4 & b0)), b4 ^ (b0 | b1)); // 2 NOT
    row!(a, e, d, 20; 2, 62; 8, 55; 14, 39; 15, 41; 21, 2;
        |b0, b1, b2, b3, b4| b0 ^ (!b1 & b2), !(b1 ^ (b2 | b3)), b2 ^ (b3 & b4), b3 ^ (b4 | b0), b4 ^ (b0 & b1)); // 2 NOT
    put(e, 0, get(e, 0) ^ rc);
}

#[inline(never)]
pub fn permute(a: &mut [u64; 25]) {
    let mut e = [0u64; 25];
    let mut d = [0u64; 5];
    for i in INVERTED {
        a[i] = !a[i];
    }
    let mut k = 0;
    while k < 24 {
        round(a, &mut e, &mut d, RC[k]);
        round(&e, a, &mut d, RC[k + 1]);
        k += 2;
    }
    for i in INVERTED {
        a[i] = !a[i];
    }
}

pub const SHAKE128_WORDS: usize = 21;
pub const SHAKE256_WORDS: usize = 17;

/// SHAKE256 absorbing bytes, for the short and unaligned inputs.
pub struct Shake256 {
    pub s: [u64; 25],
    at: usize, // bytes into the current block
}

impl Shake256 {
    pub fn new() -> Self {
        Self { s: [0; 25], at: 0 }
    }
    pub fn absorb(&mut self, mut m: &[u8]) {
        while !m.is_empty() {
            if self.at % 8 == 0 && m.len() >= 8 {
                let (w, rest) = m.split_at(8);
                self.s[self.at / 8] ^= u64::from_le_bytes([w[0], w[1], w[2], w[3], w[4], w[5], w[6], w[7]]);
                self.at += 8;
                m = rest;
            } else {
                self.s[self.at / 8] ^= (m[0] as u64) << (8 * (self.at % 8));
                self.at += 1;
                m = &m[1..];
            }
            if self.at == SHAKE256_WORDS * 8 {
                permute(&mut self.s);
                self.at = 0;
            }
        }
    }
    /// Absorbs one little-endian word. The position must be on a word boundary.
    #[inline(always)]
    pub fn absorb_word(&mut self, w: u64) {
        self.s[self.at / 8] ^= w;
        self.at += 8;
        if self.at == SHAKE256_WORDS * 8 {
            permute(&mut self.s);
            self.at = 0;
        }
    }
    /// Pads and permutes; the first output block is then in `s`.
    pub fn finish(&mut self) {
        self.s[self.at / 8] ^= 0x1f << (8 * (self.at % 8));
        self.s[SHAKE256_WORDS - 1] ^= 1 << 63;
        permute(&mut self.s);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shake256_empty() {
        let mut h = Shake256::new();
        h.finish();
        // SHAKE256("") from FIPS 202
        assert_eq!(h.s[0].to_le_bytes(), [0x46, 0xb9, 0xdd, 0x2b, 0x0b, 0xa8, 0x8d, 0x13]);
    }
}
