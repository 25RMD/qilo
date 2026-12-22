"""Original 30 s soundtrack, synthesised from scratch (no samples). 120 BPM, locked to the cuts in launch-video.mjs."""
import wave
import numpy as np

SR, DUR = 48000, 30
N = SR * DUR
rng = np.random.default_rng(7)
L, R = np.zeros(N + SR * 3), np.zeros(N + SR * 3)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
tt = lambda d: np.arange(int(SR * d)) / SR


def put(sig, at, g=1.0, pan=0.0):
    i = int(at * SR)
    if i < 0:
        sig, i = sig[-i:], 0
    e = min(len(L), i + len(sig))
    L[i:e] += sig[: e - i] * g * np.cos((pan + 1) * np.pi / 4) * 1.2
    R[i:e] += sig[: e - i] * g * np.sin((pan + 1) * np.pi / 4) * 1.2


def lp(x, fc):  # gentle FFT low-pass
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) / (1 + (f / fc) ** 4), len(x))


def hp(x, fc):
    return x - lp(x, fc)


def kick():
    t = tt(0.42)
    return np.sin(2 * np.pi * (46 * t + 34 * (1 - np.exp(-t * 34)) / 9)) * np.exp(-t * 8.5) + hp(rng.standard_normal(len(t)), 2500) * np.exp(-t * 260) * 0.25


def hat(d=0.05):
    t = tt(0.16)
    return hp(rng.standard_normal(len(t)), 7500) * np.exp(-t / d)


def clap():
    t = tt(0.3)
    n = hp(lp(rng.standard_normal(len(t)), 5200), 900)
    return n * (np.exp(-t * 24) + 0.6 * np.exp(-((t - 0.012) % 0.011) * 300) * (t < 0.035))


def thud():  # something heavy meeting the steel pan
    t = tt(1.5)
    body = np.sin(2 * np.pi * (52 * t + 1.6 * (1 - np.exp(-t * 26)))) * np.exp(-t * 5.5)
    ring = sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t * d) for f, a, d in [(523, 0.16, 5), (1187, 0.1, 7), (1874, 0.06, 9), (2790, 0.035, 12)])
    return body * 1.15 + ring + lp(rng.standard_normal(len(t)), 1500) * np.exp(-t * 60) * 0.5


def whoosh(d=0.36):
    t = tt(d)
    n = rng.standard_normal(len(t))
    k = t / d
    return (lp(n, 900) * (1 - k) + hp(lp(n, 6500), 1200) * k) * np.sin(np.pi * k ** 1.7) ** 2


def pluck(m, d=0.5):
    t = tt(d)
    f = hz(m)
    return (np.sin(2 * np.pi * f * t + 2.2 * np.exp(-t * 18) * np.sin(2 * np.pi * 3.01 * f * t)) + 0.3 * np.sin(2 * np.pi * 2 * f * t)) * np.exp(-t * 8) * np.minimum(1, t * 900)


def bass(m, d=0.24):
    t = tt(d)
    f = hz(m)
    saw = sum(np.sin(2 * np.pi * f * k * t) / k for k in range(1, 9))
    return np.tanh(lp(saw, 480) * 1.5) * np.minimum(1, t * 400) * np.minimum(1, (d - t) * 40)


def pad(ms, d):
    t = tt(d)
    env = np.minimum(1, t / 0.5) * np.minimum(1, (d - t) / 0.6)
    return [lp(sum(np.sin(2 * np.pi * hz(m) * (1 + s * dt) * t + m) + 0.35 * np.sin(4 * np.pi * hz(m) * (1 + s * dt) * t) for m in ms for dt in (0.0016, -0.0011)), 2400) * env / len(ms) for s in (1, -1)]


CUTS = [2.5, 6, 8, 10, 12, 14, 17.5, 21, 24, 27]
CH = [(0, 6, [50, 57, 62, 66, 69], 38), (6, 10, [47, 54, 59, 62, 66], 35), (10, 14, [43, 50, 59, 62, 66], 31), (14, 17.5, [45, 52, 57, 61, 64], 33), (17.5, 21, [50, 57, 62, 66, 69], 38), (21, 24, [47, 54, 59, 62, 66], 35), (24, 27, [43, 50, 59, 62, 69], 31), (27, 30, [50, 57, 62, 66, 69], 38)]
chord = lambda t: next(c for c in CH if c[0] <= t < c[1])

for a, e, ms, _ in CH:
    l, r = pad(ms, e - a + 0.6)
    i = int(a * SR)
    L[i:i + len(l)] += l * 0.1
    R[i:i + len(r)] += r * 0.1

for b in range(60):
    t = b * 0.5
    if 2.5 <= t < 27:
        put(kick(), t, 0.72)
    if 6 <= t < 27 and b % 2:
        put(clap(), t, 0.2)
    if 4 <= t < 27:
        put(hat(), t + 0.25, 0.12, 0.25)
        if t >= 14:
            put(hat(0.02), t + 0.125, 0.05, -0.4)
            put(hat(0.02), t + 0.375, 0.05, 0.4)
    if 3.5 <= t < 27:
        root = chord(t)[3]
        for k, o in ((0.25, 0), (0.375, 12 if b % 4 == 3 else 0)):
            put(bass(root + o, 0.2 if k == 0.25 else 0.11), t + k, 0.2)

pat = [0, 2, 4, 3, 1, 4, 2, 3]
for s in range(int(27 / 0.25)):
    t = s * 0.25
    ms = chord(t)[2]
    if t < 2.4 and s % 2:
        continue
    put(pluck(ms[pat[s % 8]] + 12), t, 0.075 + 0.045 * min(1, t / 8), 0.55 * np.sin(s * 1.7))
for k in range(26):  # feathers assembling
    put(pluck(74 + [0, 4, 7, 12, 16][k % 5] + (k // 10) * 2, 0.2), 2.6 + 1.7 * (k / 26) ** 1.3, 0.045, np.sin(k * 2.3) * 0.8)

for c in CUTS:
    put(whoosh(), c - 0.24, 0.17, -0.3 if CUTS.index(c) % 2 else 0.3)
for at, g in [(6.34, 0.8), (8.34, 0.8), (10.34, 0.8), (12.34, 0.8), (24.36, 0.9), (27.26, 1.0)]:
    put(thud(), at, g * 0.72)
for k in range(40):  # byte counter ticking up
    put(hat(0.006), 14.2 + 2.0 * (k / 40) ** 0.8, 0.1, np.sin(k) * 0.6)
for m, d in [(62, 0), (69, 0.06), (74, 0.12), (78, 0.18), (81, 0.24)]:
    put(pluck(m, 2.6) * np.exp(-tt(2.6) * 0.2), 27.26 + d, 0.17, (m - 72) / 20)

# short stereo room
for buf, taps in ((L, (0.031, 0.047, 0.083, 0.127)), (R, (0.037, 0.053, 0.079, 0.139))):
    dry = hp(buf.copy(), 260)
    for k, d in enumerate(taps):
        n = int(d * SR)
        buf[n:] += dry[:-n] * 0.17 * 0.72 ** k
x = np.stack([L[:N], R[:N]], 1)
x = np.tanh(x / np.percentile(np.abs(x), 99.7) * 0.95)
fade = int(1.1 * SR)
x[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 1.5
x *= 0.89 / np.abs(x).max()
with wave.open('tmp/launch.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((x * 32767).astype('<i2').tobytes())
print('peak', np.abs(x).max().round(3), 'rms dB', round(20 * np.log10(np.sqrt((x ** 2).mean())), 1))
