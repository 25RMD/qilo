//! XMSS-SHA2_10_256 verification following RFC 8391 (n = 32, w = 16, h = 10).
//! Mirrors `bench/src/lib/xmss.ts`.
//!
//! Checked against the RFC authors' xmss-reference code: see tests/xmss_reference.rs and scripts/wsl-xmss-reference.sh.

use crate::sha256v;

const N: usize = 32;
const LEN1: usize = 64;
const LEN: usize = 67;
const H: usize = 10;

pub const PK_LEN: usize = 4 + N + N; // OID | root | PUB_SEED
pub const SIG_LEN: usize = 4 + N + LEN * N + H * N; // 2500
const OID: [u8; 4] = [0, 0, 0, 1]; // XMSS-SHA2_10_256

type Node = [u8; N];
type Adrs = [u8; 32];

fn pad(t: u8) -> [u8; 32] {
    let mut p = [0u8; 32];
    p[31] = t;
    p
}

fn put(a: &mut Adrs, off: usize, v: u32) {
    a[off..off + 4].copy_from_slice(&v.to_be_bytes());
}
fn get(a: &Adrs, off: usize) -> u32 {
    u32::from_be_bytes([a[off], a[off + 1], a[off + 2], a[off + 3]])
}
fn set_type(a: &mut Adrs, t: u32) {
    put(a, 12, t);
    for b in a[16..32].iter_mut() {
        *b = 0;
    }
}

fn prf(seed: &[u8], a: &Adrs) -> Node {
    sha256v(&[&pad(3), seed, a])
}

fn chain(x: &Node, start: usize, steps: usize, seed: &[u8], a: &mut Adrs) -> Node {
    let mut tmp = *x;
    for j in start..start + steps {
        put(a, 24, j as u32); // hash address
        put(a, 28, 0);
        let key = prf(seed, a);
        put(a, 28, 1);
        let bm = prf(seed, a);
        let mut m = [0u8; N];
        for i in 0..N {
            m[i] = tmp[i] ^ bm[i];
        }
        tmp = sha256v(&[&pad(0), &key, &m]);
    }
    tmp
}

fn rand_hash(left: &Node, right: &Node, seed: &[u8], a: &mut Adrs) -> Node {
    put(a, 28, 0);
    let key = prf(seed, a);
    put(a, 28, 1);
    let bm0 = prf(seed, a);
    put(a, 28, 2);
    let bm1 = prf(seed, a);
    let mut m = [0u8; 2 * N];
    for i in 0..N {
        m[i] = left[i] ^ bm0[i];
        m[N + i] = right[i] ^ bm1[i];
    }
    sha256v(&[&pad(1), &key, &m])
}

fn ltree(nodes: &mut Vec<Node>, seed: &[u8], a: &mut Adrs) -> Node {
    let mut len = nodes.len();
    put(a, 20, 0); // tree height
    let mut height = 0u32;
    while len > 1 {
        let half = len / 2;
        for i in 0..half {
            put(a, 24, i as u32); // tree index
            let l = nodes[2 * i];
            let r = nodes[2 * i + 1];
            nodes[i] = rand_hash(&l, &r, seed, a);
        }
        if len % 2 == 1 {
            nodes[half] = nodes[len - 1];
        }
        len = (len + 1) / 2;
        height += 1;
        put(a, 20, height);
    }
    nodes[0]
}

fn digits(m: &Node) -> [u8; LEN] {
    let mut out = [0u8; LEN];
    let mut csum: u32 = 0;
    for i in 0..N {
        out[2 * i] = m[i] >> 4;
        out[2 * i + 1] = m[i] & 15;
    }
    for i in 0..LEN1 {
        csum += 15 - out[i] as u32;
    }
    csum <<= 4;
    let b0 = ((csum >> 8) & 255) as u8;
    let b1 = (csum & 255) as u8;
    out[64] = b0 >> 4;
    out[65] = b0 & 15;
    out[66] = b1 >> 4;
    out
}

pub fn verify(pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
    if pk.len() != PK_LEN || sig.len() != SIG_LEN || pk[0..4] != OID {
        return false;
    }
    let root = &pk[4..36];
    let seed = &pk[36..68];
    let idx = u32::from_be_bytes([sig[0], sig[1], sig[2], sig[3]]);
    if idx >= (1u32 << H) {
        return false;
    }
    let r = &sig[4..36];
    let mut idx32 = [0u8; 32];
    idx32[28..32].copy_from_slice(&idx.to_be_bytes());
    let m = sha256v(&[&pad(2), r, root, &idx32, msg]);

    // WOTS+ public key from signature.
    let ds = digits(&m);
    let sig_ots = &sig[36..36 + LEN * N];
    let mut a: Adrs = [0u8; 32];
    set_type(&mut a, 0);
    put(&mut a, 16, idx); // OTS address
    let mut nodes: Vec<Node> = Vec::with_capacity(LEN);
    for i in 0..LEN {
        put(&mut a, 20, i as u32); // chain address
        let mut x = [0u8; N];
        x.copy_from_slice(&sig_ots[i * N..(i + 1) * N]);
        let d = ds[i] as usize;
        nodes.push(chain(&x, d, 15 - d, seed, &mut a));
    }

    // L-tree, then walk the authentication path.
    set_type(&mut a, 1);
    put(&mut a, 16, idx); // L-tree address
    let mut node = ltree(&mut nodes, seed, &mut a);
    set_type(&mut a, 2);
    put(&mut a, 24, idx); // tree index
    let auth = &sig[36 + LEN * N..];
    for k in 0..H {
        put(&mut a, 20, k as u32); // tree height
        let mut sib = [0u8; N];
        sib.copy_from_slice(&auth[k * N..(k + 1) * N]);
        let cur = get(&a, 24);
        if (idx >> k) & 1 == 0 {
            put(&mut a, 24, cur / 2);
            node = rand_hash(&node, &sib, seed, &mut a);
        } else {
            put(&mut a, 24, (cur - 1) / 2);
            node = rand_hash(&sib, &node, seed, &mut a);
        }
    }
    node[..] == *root
}
