//! ML-DSA-44 verification (FIPS 204, pure mode, empty context), shaped for Solana.
//!
//! - Every stack frame stays under SBF's 4 KiB; polynomials live on the heap (about 8 KiB in total).
//! - The public matrix is never stored: each entry is multiplied into the running row as it is sampled.
//! - Arithmetic uses Plantard multiplication by precomputed constants: with q of 23 bits and 64-bit words it accepts
//!   any operand below 2^40 and returns a value in [0, q), so the transforms need no other reductions.

use crate::keccak::{permute, Shake256, SHAKE128_WORDS, SHAKE256_WORDS};

pub const PK_LEN: usize = 1312;
pub const SIG_LEN: usize = 2420;

const Q: u64 = 8_380_417;
const K: usize = 4; // rows
const L: usize = 4; // columns
const N: usize = 256;
const TAU: usize = 39;
const BETA: u32 = 78;
const GAMMA1: u32 = 1 << 17;
const GAMMA2: u32 = 95_232; // (q - 1) / 88
const OMEGA: usize = 80;
const C_LEN: usize = 32;
const Z_LEN: usize = 576; // 256 coefficients of 18 bits
const T1_LEN: usize = 320; // 256 coefficients of 10 bits

/* ---------- arithmetic ---------- */

const fn pow(mut b: u64, mut e: u64) -> u64 {
    let mut r = 1;
    while e > 0 {
        if e & 1 == 1 {
            r = r * b % Q;
        }
        b = b * b % Q;
        e >>= 1;
    }
    r
}
/// q^-1 mod 2^64
const QINV: u64 = {
    let mut x = 1u64;
    let mut i = 0;
    while i < 6 {
        x = x.wrapping_mul(2u64.wrapping_sub(Q.wrapping_mul(x)));
        i += 1;
    }
    x
};
/// -2^64 mod q: what a Plantard multiplication divides out
const SHIFT: u64 = Q - ((1u128 << 64) % Q as u128) as u64;
/// The constant that makes `mul(a, konst(v))` equal a * v mod q.
const fn konst(v: u64) -> u64 {
    (v * SHIFT % Q).wrapping_mul(QINV)
}
/// a * v mod q in [0, q), for a < 2^40 and c = konst(v)
#[inline(always)]
fn mul(a: u64, c: u64) -> u64 {
    (((a.wrapping_mul(c) >> 32) + 1) * Q) >> 32
}
/// -x * 2^-64 mod q in [0, q), for x < 2^63
#[inline(always)]
fn fold(x: u64) -> u64 {
    mul(x, QINV)
}

/// konst(1753^brv8(k)), the roots in the order the transform uses them
static ZETAS: [u64; N] = {
    let mut t = [0u64; N];
    let mut k = 0;
    while k < N {
        t[k] = konst(pow(1753, (k as u8).reverse_bits() as u64));
        k += 1;
    }
    t
};
/// Undoes the factor 256 of the inverse transform and the -2^-64 left by `fold`.
const UNSCALE: u64 = konst(pow(256, Q - 2) * SHIFT % Q);

type Poly = [u32; N];

/// Forward transform. Input below q, output below 9q.
#[inline(never)]
fn ntt(w: &mut Poly) {
    let p = w.as_mut_ptr();
    let mut k = 1;
    let mut len = 128;
    while len > 0 {
        let mut start = 0;
        while start < N {
            let z = ZETAS[k];
            k += 1;
            // SAFETY: start + 2 * len <= N at every level.
            unsafe {
                let mut a = p.add(start);
                let end = a.add(len);
                while a < end {
                    let b = a.add(len);
                    let (u, t) = (*a as u64, mul(*b as u64, z));
                    *a = (u + t) as u32;
                    *b = (u + Q - t) as u32;
                    a = a.add(1);
                }
            }
            start += 2 * len;
        }
        len >>= 1;
    }
}

/// Inverse transform. Input below q; output below 2^8 q (so within 32 bits) and scaled by 256.
#[inline(never)]
fn intt(w: &mut Poly) {
    let p = w.as_mut_ptr();
    let mut k = N;
    let mut len = 1;
    let mut bound = Q; // every coefficient is below this
    while len < N {
        let mut start = 0;
        while start < N {
            k -= 1;
            let z = ZETAS[k];
            // SAFETY: start + 2 * len <= N at every level.
            unsafe {
                let mut a = p.add(start);
                let end = a.add(len);
                while a < end {
                    let b = a.add(len);
                    let (u, v) = (*a as u64, *b as u64);
                    *a = (u + v) as u32;
                    *b = mul(v + bound - u, z) as u32; // the root is negated by swapping the operands
                    a = a.add(1);
                }
            }
            start += 2 * len;
        }
        len <<= 1;
        bound <<= 1;
    }
}

/* ---------- decoding and sampling ---------- */

/// z: 18-bit values gamma1 - x. Returns false if any |x| >= gamma1 - beta.
#[inline(never)]
fn decode_z(b: &[u8], out: &mut Poly) -> bool {
    let mut ok = true;
    for (c, o) in b.chunks_exact(9).zip(out.chunks_exact_mut(4)) {
        let lo = u32::from_le_bytes([c[0], c[1], c[2], c[3]]) as u64 | (u32::from_le_bytes([c[4], c[5], c[6], c[7]]) as u64) << 32;
        let v = [lo as u32 & 0x3ffff, (lo >> 18) as u32 & 0x3ffff, (lo >> 36) as u32 & 0x3ffff, (lo >> 54) as u32 | (c[8] as u32) << 10];
        for i in 0..4 {
            // x = gamma1 - v lies strictly within +-(gamma1 - beta) when v is in (beta, 2 gamma1 - beta)
            ok &= v[i].wrapping_sub(BETA + 1) < 2 * (GAMMA1 - BETA) - 1;
            let x = GAMMA1 + Q as u32 - v[i];
            o[i] = if x >= Q as u32 { x - Q as u32 } else { x };
        }
    }
    ok
}

/// t1 * 2^13, always below q
#[inline(never)]
fn decode_t1(b: &[u8], out: &mut Poly) {
    for (c, o) in b.chunks_exact(5).zip(out.chunks_exact_mut(4)) {
        let v = u32::from_le_bytes([c[0], c[1], c[2], c[3]]);
        o[0] = (v & 0x3ff) << 13;
        o[1] = (v >> 10 & 0x3ff) << 13;
        o[2] = (v >> 20 & 0x3ff) << 13;
        o[3] = (v >> 30 | (c[4] as u32) << 2) << 13;
    }
}

/// Samples matrix entry (row, col) from SHAKE128 and adds entry * z to `acc`, coefficient by coefficient.
#[inline(never)]
fn add_entry(rho: &[u64; 4], row: usize, col: usize, z: &Poly, acc: &mut [u64; N]) {
    let mut s = [0u64; 25];
    s[..4].copy_from_slice(rho);
    s[4] = col as u64 | (row as u64) << 8 | 0x1f << 16;
    s[SHAKE128_WORDS - 1] ^= 1 << 63;
    let mut n = 0;
    loop {
        permute(&mut s);
        let mut w = 0;
        while w < SHAKE128_WORDS {
            let (a, b, c) = (s[w], s[w + 1], s[w + 2]);
            w += 3;
            // eight candidates of 23 bits, each taken from 24
            macro_rules! take {
                ($e:expr) => {
                    let v = $e & 0x7f_ffff;
                    if v < Q {
                        // SAFETY: n < N here, and the loop returns as soon as it reaches N.
                        unsafe { *acc.get_unchecked_mut(n) += v * *z.get_unchecked(n) as u64 };
                        n += 1;
                        if n == N {
                            return;
                        }
                    }
                };
            }
            take!(a);
            take!(a >> 24);
            take!(a >> 48 | b << 16);
            take!(b >> 8);
            take!(b >> 32);
            take!(b >> 56 | c << 8);
            take!(c >> 16);
            take!(c >> 40);
        }
    }
}

/// The challenge: 39 coefficients of +-1.
#[inline(never)]
fn sample_in_ball(seed: &[u8], c: &mut Poly) {
    let mut h = Shake256::new();
    h.absorb(seed);
    h.finish();
    let mut signs = h.s[0];
    let mut at = 8;
    c.fill(0);
    for i in N - TAU..N {
        let j = loop {
            if at == SHAKE256_WORDS * 8 {
                permute(&mut h.s);
                at = 0;
            }
            let j = (h.s[at / 8] >> (8 * (at % 8))) as usize & 255;
            at += 1;
            if j <= i {
                break j;
            }
        };
        c[i] = c[j];
        c[j] = if signs & 1 == 1 { Q as u32 - 1 } else { 1 };
        signs >>= 1;
    }
}

/// Checks the hint's encoding: positions strictly rising within each row, counts rising, unused bytes zero.
fn hint_ok(h: &[u8]) -> bool {
    let mut at = 0;
    for r in 0..K {
        let end = h[OMEGA + r] as usize;
        if end < at || end > OMEGA {
            return false;
        }
        for i in at + 1..end {
            if h[i - 1] >= h[i] {
                return false;
            }
        }
        at = end;
    }
    h[at..OMEGA].iter().all(|&b| b == 0)
}

/// High bits of r, in 0..44.
#[inline(always)]
fn high(r: u32) -> u32 {
    let a = ((r + 127 >> 7) * 11_275 + (1 << 23)) >> 24;
    if a == 44 { 0 } else { a }
}

/// Finishes one row: back to normal form, apply the hint, absorb the packed high bits.
#[inline(never)]
fn commit_row(w: &mut Poly, hints: &[u8], h: &mut Shake256) {
    for x in w.iter_mut() {
        *x = mul(*x as u64, UNSCALE) as u32;
    }
    let mut next = 0;
    let (mut word, mut bits) = (0u64, 0u32);
    for (n, &r) in w.iter().enumerate() {
        let mut a = high(r);
        if next < hints.len() && hints[next] as usize == n {
            next += 1;
            let low = r as i32 - (a * 2 * GAMMA2) as i32; // in (-gamma2, gamma2], or near q when r wraps to zero
            let up = low > 0 && low <= GAMMA2 as i32;
            a = if up { if a == 43 { 0 } else { a + 1 } } else if a == 0 { 43 } else { a - 1 };
        }
        word |= (a as u64) << bits;
        bits += 6;
        if bits >= 64 {
            h.absorb_word(word);
            bits -= 64;
            word = (a as u64) >> (6 - bits);
        }
    }
}

struct Work {
    z: [Poly; L],
    c: Poly,
    t: Poly,
    acc: [u64; N],
}

/// Zeroed on the heap directly, so it never crosses the stack.
fn work() -> Box<Work> {
    // SAFETY: Work is plain integers, for which all-zero bytes are valid.
    unsafe {
        let layout = std::alloc::Layout::new::<Work>();
        let p = std::alloc::alloc_zeroed(layout) as *mut Work;
        if p.is_null() {
            std::alloc::handle_alloc_error(layout);
        }
        Box::from_raw(p)
    }
}

/// mu = H(H(pk) || 0 || 0 || msg), returned as a sponge that has already absorbed it.
#[inline(never)]
fn start_commitment(pk: &[u8], msg: &[u8]) -> Shake256 {
    let mut tr = Shake256::new();
    tr.absorb(pk);
    tr.finish();
    let mut mu = Shake256::new();
    for w in &tr.s[..8] {
        mu.absorb_word(*w);
    }
    mu.absorb(&[0, 0]);
    mu.absorb(msg);
    mu.finish();
    let mut h = Shake256::new();
    for w in &mu.s[..8] {
        h.absorb_word(*w);
    }
    h
}

pub fn verify(pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
    if pk.len() != PK_LEN || sig.len() != SIG_LEN {
        return false;
    }
    let (rho_b, t1) = pk.split_at(32);
    let (seed, rest) = sig.split_at(C_LEN);
    let (zs, hint) = rest.split_at(L * Z_LEN);
    if !hint_ok(hint) {
        return false;
    }
    let mut k = work();
    let Work { z, c, t, acc } = &mut *k;
    for (b, p) in zs.chunks_exact(Z_LEN).zip(z.iter_mut()) {
        if !decode_z(b, p) {
            return false;
        }
        ntt(p);
    }
    sample_in_ball(seed, c);
    ntt(c);
    let mut rho = [0u64; 4];
    for (w, b) in rho.iter_mut().zip(rho_b.chunks_exact(8)) {
        *w = u64::from_le_bytes([b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7]]);
    }
    let mut h = start_commitment(pk, msg);
    let mut from = 0;
    for r in 0..K {
        // w = A z - c t1 2^13, in the transform domain
        decode_t1(&t1[r * T1_LEN..(r + 1) * T1_LEN], t);
        ntt(t);
        for n in 0..N {
            acc[n] = c[n] as u64 * (9 * Q - t[n] as u64);
        }
        for (col, p) in z.iter().enumerate() {
            add_entry(&rho, r, col, p, acc);
        }
        for n in 0..N {
            t[n] = fold(acc[n]) as u32;
        }
        intt(t);
        let to = hint[OMEGA + r] as usize;
        commit_row(t, &hint[from..to], &mut h);
        from = to;
    }
    h.finish();
    seed.chunks_exact(8).zip(&h.s).all(|(b, w)| b == w.to_le_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn multiplication_is_exact() {
        let mut x = 0x1234_5678_9abc_def1u64;
        for _ in 0..200_000 {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            let (a, v) = (x >> 24, x % Q);
            assert_eq!(mul(a, konst(v)), (a as u128 * v as u128 % Q as u128) as u64);
            let y = x >> 1;
            assert_eq!((fold(y) as u128 * SHIFT as u128 % Q as u128) as u64 * 1, y % Q);
        }
    }
}
