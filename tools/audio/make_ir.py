# Synthesise a stereo impulse response for a tiled hall: image-source early
# reflections for a shoebox room plus a diffuse tail whose decay time varies
# by frequency band (tile and water keep highs ringing longer than plaster).
# python3 make_ir.py out.wav W H L rt_low rt_mid rt_high [seconds]
import sys, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt
sr = 48000
out, W, H, L, rl, rm, rh = sys.argv[1], *map(float, sys.argv[2:8])
dur = float(sys.argv[8]) if len(sys.argv) > 8 else min(6, rm * 1.4)
n = int(sr * dur); rng = np.random.default_rng(7)
ir = np.zeros((n, 2))
src = np.array([W * .55, 1.6, L * .5]); ears = [np.array([W*.45-.09, 1.65, L*.45]), np.array([W*.45+.09, 1.65, L*.45])]
refl = 0.93
for c, ear in enumerate(ears):
    for i in range(-3, 4):
        for j in range(-2, 3):
            for k in range(-3, 4):
                img = np.array([(i if i % 2 == 0 else i + 1) * W + (src[0] if i % 2 == 0 else -src[0]),
                                (j if j % 2 == 0 else j + 1) * H + (src[1] if j % 2 == 0 else -src[1]),
                                (k if k % 2 == 0 else k + 1) * L + (src[2] if k % 2 == 0 else -src[2])])
                d = np.linalg.norm(img - ear); order = abs(i) + abs(j) + abs(k)
                if order == 0: continue  # direct sound is played dry by the engine
                t = int(d / 343 * sr)
                if t < n: ir[t, c] += refl ** order / max(d, 1) * (1 + .3 * rng.standard_normal())
t = np.arange(n) / sr
tail = np.zeros((n, 2))
bands = [(None, 300, rl), (300, 3000, rm), (3000, None, rh)]
onset = np.clip((t - 0.012) / 0.06, 0, 1) ** 1.5
for lo, hi, rt in bands:
    noise = rng.standard_normal((n, 2))
    if lo is None: sos = butter(4, hi, 'low', fs=sr, output='sos')
    elif hi is None: sos = butter(4, lo, 'high', fs=sr, output='sos')
    else: sos = butter(4, [lo, hi], 'band', fs=sr, output='sos')
    env = 10 ** (-3 * t / rt)  # -60 dB at rt
    tail += sosfilt(sos, noise, axis=0) * (env * onset)[:, None]
tail *= 0.06
ir = ir * 0.5 + tail
ir[:, :] = sosfilt(butter(2, 40, 'high', fs=sr, output='sos'), ir, axis=0)
ir *= np.linspace(1, 0, n)[:, None] ** 0.3
ir /= np.abs(ir).max() * 1.05
sf.write(out, ir.astype(np.float32), sr, subtype='PCM_16')
print(out, dur, 's')
