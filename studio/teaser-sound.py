"""Sound for the coin teaser: a warm hum, air as the coin whips round, one bell per colour. Wraps so it loops."""
import wave
import numpy as np
SR, TURN = 48000, 1.6
N = int(SR * TURN * 5)
rng = np.random.default_rng(4)
t = np.arange(N) / SR
out = np.zeros((N, 2))
def add(sig, at, pan):  # tails wrap to the start so the loop is seamless
    i = (int(at * SR) + np.arange(len(sig))) % N
    for c, g in ((0, np.cos((pan + 1) * np.pi / 4)), (1, np.sin((pan + 1) * np.pi / 4))):
        np.add.at(out[:, c], i, sig * g)
def band(x, lo, hi):
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) * (1 / (1 + (f / hi) ** 4)) * (1 - 1 / (1 + (f / lo) ** 4)), len(x))
for m, a in ((38, .3), (45, .16), (50, .1), (57, .05)):  # whole cycles per loop
    f = round(440 * 2 ** ((m - 69) / 12) * N / SR) * SR / N
    out += (a * np.sin(2 * np.pi * f * t) * (0.75 + 0.25 * np.cos(2 * np.pi * t / TURN)))[:, None]
for k, m in enumerate((74, 78, 81, 85, 81)):
    edge = (k + 0.5) * TURN
    d = np.arange(int(SR * 0.7)) / SR
    add(band(rng.standard_normal(len(d)), 500, 5200) * np.sin(np.pi * d / 0.7) ** 4 * 0.75, edge - 0.35, -0.3 if k % 2 else 0.3)
    d = np.arange(int(SR * 2.6)) / SR
    f = 440 * 2 ** ((m - 69) / 12)
    bell = sum(a * np.sin(2 * np.pi * f * r * d) * np.exp(-d * q) for r, a, q in ((1, .3, 2), (2.01, .12, 3), (2.76, .1, 4.5), (5.4, .05, 8)))
    add(bell * np.minimum(1, d * 400), edge + 0.04, 0.25 * (-1) ** k)
    d = np.arange(int(SR * 0.5)) / SR
    add(np.sin(2 * np.pi * (48 * d + 1.2 * (1 - np.exp(-d * 30)))) * np.exp(-d * 9) * 0.5, edge, 0)
out = np.tanh(out * 1.1)
out *= 0.8 / np.abs(out).max()
with wave.open('tmp/teaser.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((out * 32767).astype('<i2').tobytes())
