"""Mixes the pinned video's soundtrack from recorded sounds (tmp/sound, see ../launch/pinned-sound-credits.md) and tmp/cues.json."""
import glob, json, subprocess, wave
import numpy as np
SR = 48000; N = SR * 45; BPM = 128; B = 60 / BPM
FF = glob.glob('node_modules/ffmpeg-static/ffmpeg*')[0]

def load(path, extra=()):
    raw = subprocess.run([FF, '-v', 'error', '-i', path, *extra, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
def rms(x, n): return np.sqrt(np.convolve((x ** 2).mean(1), np.ones(n) / n, 'same'))
def fade(x, i=0.002, o=0.03):
    x = x.copy(); a, z = max(1, int(i * SR)), max(1, int(o * SR)); x[:a] *= np.linspace(0, 1, a)[:, None]; x[-z:] *= np.linspace(1, 0, z)[:, None] ** 2; return x

# name: (file, start s, end s, moment that sits on the cue s, level dB, playback speeds to rotate through)
S = {
 'ball': ('2079', .10, 1.0, .16, -7, [1]), 'pop': ('2364', 0, .12, .006, -17, [1, 1.12, .92, 1.25, 1.06]), 'tick': ('2585', 0, .1, 0, -14, [1]),
 'air': ('1471', .1, .9, .43, -15, [1]), 'air2': ('168', 0, .7, .32, -15, [1]), 'wave': ('786', .5, 7.0, .6, -13, [1]), 'glitter': ('2936', 0, .5, .01, -20, [1.5]),
 'sweep': ('1490', .2, .85, .72, -14, [1]), 'thud': ('563', .1, 1.0, .16, -9, [1, .94, 1.05]), 'pour': ('3136', 0, 1.9, .1, -16, [1, 1.1, .9]), 'creak': ('195', .05, 1.6, .15, -15, [.85, .7]), 'creak2': ('176', .1, 1.05, .3, -14, [.8]),
 'knock': ('2300', 1.95, 2.7, 2.13, -9, [1]), 'riser': ('790', .4, 2.58, 2.53, -10, [1]), 'suck': ('1465', .4, 1.95, 1.50, -10, [1]),
 'boom': ('788', 2.05, 5.8, 2.17, -3, [1]), 'sub': ('2299', .04, .9, .08, -6, [1]), 'metal': ('1687', 0, 2.6, .01, -13, [1]), 'feather': ('1469', .2, 1.1, .5, -16, [1]),
 'gear': ('2857', 0, .16, .09, -17, [1, 1.06, .96, 1.1]), 'lock': ('2853', 0, .12, .063, -9, [1]), 'whoosh': ('1492', .5, 1.28, 1.07, -14, [1]), 'dagger': ('1487', 0, .27, .13, -14, [1, 1.1, .9]), 'cut': ('1464', 0, .5, .11, -15, [1]),
 'body': ('2182', .02, .4, .05, -6, [.8]), 'glass': ('2836', 0, 1.1, .237, -9, [1]), 'keys': ('2839', .16, .9, .30, -9, [1]), 'beads': ('1987', .04, 1.4, .28, -10, [1]), 'planks': ('3141', 0, 1.3, .10, -9, [1]),
 'end': ('2908', .5, 4.8, .93, -9, [1]),
}
raw = {}
for n, (f, a, z, hit, db, speeds) in S.items():
    x = load(glob.glob(f'tmp/sound/sfx/{f}.*')[0]); x = x[int(a * SR):int(z * SR)]; x = x / (np.abs(x).max() + 1e-9) * 10 ** (db / 20); v = []
    for sp in speeds:
        i = np.arange(0, len(x) - 1, sp); v.append((fade(np.stack([np.interp(i, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1), .001), (hit - a) / sp))
    raw[n] = v

fx = np.zeros((N + SR * 6, 2)); used = {}
for t, name, gain, pan in json.load(open('tmp/cues.json')):
    v = raw[name]; k = used.get(name, 0); used[name] = k + 1; x, hit = v[k % len(v)]; p = pan or 0
    at = int((t - hit) * SR); y = x * gain * np.array([np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4)]) * 1.414
    if at < 0: y = y[-at:]; at = 0
    fx[at:at + len(y)] += y[:len(fx) - at]
fx = fx[:N]

# "Golden Storm", 127 to 128 beats a minute. Bars 1-16 as they are, then its second build and drop from bar 23.
m = load('tmp/sound/music/470.mp3', ['-af', 'atempo=1.007874']); bar = 4 * B; off = -0.012 / 1.007874
def take(first, bars, tail=0.0):
    a = int(((first - 1) * bar + off) * SR); x = m[max(0, a):max(0, a) + int((bars * bar + tail) * SR)]; return np.pad(x, ((-a, 0), (0, 0))) if a < 0 else x
mu = np.zeros((N + SR * 4, 2)); xf = int(.02 * SR)
for at, first, bars in ((1, 1, 16), (17, 23, 2), (19, 25, 4)):
    x = fade(take(first, bars, .02), .004 if at == 1 else .02, .02); i = int((at - 1) * bar * SR); mu[i:i + len(x)] += x
mu = mu[:N] / np.abs(mu).max() * 10 ** (-5.5 / 20)
t = np.arange(N) / SR; g = np.ones(N)
def dip(b0, b1, to, a=.01, r=.12):
    global g; s, e = b0 * B, b1 * B; g *= 1 - (1 - to) * np.clip((t - s) / a, 0, 1) * np.clip(1 - (t - e) / r, 0, 1)
dip(30, 31.97, .12, .05, .01)                      # the held breath before the drop
dip(87, 87.95, .35, .1, .01)
for b in (40, 44, 48, 52, 60, 82): dip(b, b + .35, .62)  # make room for each landing
g *= np.where(t >= 88 * B, 0, 1)                     # the last hit rings alone
mix = mu * g[:, None] + fx
# space: a short room made from the tail of the recorded impact
ir = raw['boom'][0][0][int(.12 * SR):int(2.6 * SR)]; ir = ir / np.sqrt((ir ** 2).sum()); L = N + len(ir)
send = fx * 0.10; wet = np.stack([np.fft.irfft(np.fft.rfft(send[:, c], L) * np.fft.rfft(ir[:, c], L), L)[:N] for c in (0, 1)], 1); mix += wet
mix *= np.clip((45 - t) / .9, 0, 1)[:, None]
out = (np.clip(mix * .8, -1, 1) * 32767).astype('<i2')
with wave.open('tmp/pinned-raw.wav', 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.tanh(mix * .8) * 32767).astype('<i2').tobytes())
# loudness for social feeds: -14 LUFS, true peak -1 dB
subprocess.run([FF, '-y', '-v', 'error', '-i', 'tmp/pinned-raw.wav', '-af', 'loudnorm=I=-14:TP=-1:LRA=11,alimiter=limit=0.89:level=false', '-ar', str(SR), 'tmp/pinned.wav'], check=True)
r = subprocess.run([FF, '-hide_banner', '-i', 'tmp/pinned.wav', '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr; print(r[r.rfind('Summary'):])
y = load('tmp/pinned.wav'); print('level per beat, dB'); e = [20 * np.log10(np.sqrt((y[int(k * B * SR):int((k + 1) * B * SR)] ** 2).mean()) + 1e-6) for k in range(96)]
for k in range(0, 96, 16): print(f'{k:3}', ' '.join('%4.0f' % v for v in e[k:k + 16]))
# do the hits land where the picture lands? the steepest rise near each big moment
env = rms(y, 96)
for b in (17, 24, 32, 40, 44, 48, 52, 60, 72, 82, 88):
    i = int((b * B - .08) * SR); z = env[i:i + int(.16 * SR)]; d = z[240:] - z[:-240]; print(b, 'hit is', round((d.argmax() + 120) / SR * 1000 - 80), 'ms from the beat', end='; ')
