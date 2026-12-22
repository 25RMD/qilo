"""Derives the lane-complemented Keccak round used in crates/pq-verify/src/keccak.rs and prints it.
Six lanes are kept inverted between rounds, which leaves a single NOT per output row instead of five."""
INV = {1, 2, 8, 12, 17, 20}
ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14]
src = [0] * 25  # lane index feeding each position after rho and pi
for x in range(5):
    for y in range(5):
        src[y + 5 * ((2 * x + 3 * y) % 5)] = x + 5 * y
C = [sum(x + 5 * y in INV for y in range(5)) % 2 for x in range(5)]
D = [C[(x + 4) % 5] ^ C[(x + 1) % 5] for x in range(5)]
total = 0
for y in range(5):
    s = [src[5 * y + x] for x in range(5)]
    f = [(l in INV) ^ D[l % 5] for l in s]
    best = None
    for want in [tuple((5 * y + x in INV) for x in range(5))]:
        lines, nots = [], 0
        for x in range(5):
            f0, f1, f2 = f[x], f[(x + 1) % 5], f[(x + 2) % 5]
            b0, b1, b2 = f'b{x}', f'b{(x + 1) % 5}', f'b{(x + 2) % 5}'
            opts = []
            # term = ~b1 & b2, written on the stored values, and whether it comes out inverted
            if f1 and not f2: opts.append((f'({b1} & {b2})', 0, 0))
            if not f1 and f2: opts.append((f'({b1} | {b2})', 1, 0))
            if not f1 and not f2: opts += [(f'(!{b1} & {b2})', 0, 1), (f'({b1} | !{b2})', 1, 1)]
            if f1 and f2: opts += [(f'({b1} & !{b2})', 0, 1), (f'(!{b1} | {b2})', 1, 1)]
            t, inv, n = min(opts, key=lambda o: o[2] + ((f0 ^ o[1]) != want[x]))
            flip = (f0 ^ inv) != want[x]
            nots += n + flip
            lines.append(f'!({b0} ^ {t})' if flip else f'{b0} ^ {t}')
    total += nots
    print(f'    row!(a, e, d, {5 * y}; ' + '; '.join(f'{l}, {ROT[l]}' for l in s) + ';\n        |b0, b1, b2, b3, b4| ' + ', '.join(lines) + f'); // {nots} NOT')
print('//', total, 'NOTs per round')
