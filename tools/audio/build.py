# Builds public/audio/*.m4a from the raw recordings listed in
# public/audio/CREDITS.md. Run: python3 -I tools/audio/build.py <sfx-src> <outdir>
# Slices one-shots out of longer takes, trims noise, makes seamless loops and
# prepares impulse responses (direct sound removed, since the engine plays
# sources dry and sends them to the convolver).
import sys, os, subprocess, glob, numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt, stft, istft
from scipy.ndimage import uniform_filter

SRC, OUT = sys.argv[1], sys.argv[2]
SR = 48000
os.makedirs(OUT + '/ir', exist_ok=True)
tmp = '/tmp/boo-audio-build'; os.makedirs(tmp, exist_ok=True)

def find(pattern):
    hits = glob.glob(f'{SRC}/**/{pattern}*', recursive=True)
    assert hits, pattern
    return hits[0]

def load(pattern, start=0, dur=None, rate=1.0):
    args = ['ffmpeg', '-v', 'error', '-ss', str(start)] + (['-t', str(dur)] if dur else []) + ['-i', find(pattern), '-ac', '1', '-ar', str(int(SR * rate)), '-f', 'f32le', '-']
    x = np.frombuffer(subprocess.run(args, capture_output=True).stdout, np.float32).astype(np.float64)
    return x  # rate < 1 resamples to fewer samples: played at SR it is slower and lower

def filt(x, kind, f, order=2):
    return sosfiltfilt(butter(order, f, kind, fs=SR, output='sos'), x)

def env_db(x, hop=240):
    n = len(x) // hop
    return 20 * np.log10(np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1)) + 1e-9)

def trim(x, below=48, fade=0.06):
    # End the clip once it has decayed `below` dB under its peak.
    db = env_db(x); peak = db.argmax()
    quiet = np.where(db[peak:] < db[peak] - below)[0]
    end = (peak + quiet[0]) * 240 + int(fade * SR) if len(quiet) else len(x)
    x = x[:min(end, len(x))].copy()
    f = min(len(x) // 3, int(fade * SR)); x[-f:] *= np.linspace(1, 0, f) ** 2
    x[:32] *= np.linspace(0, 1, 32)
    return x

def events(x, gap=0.3, rise=12, over=18):
    db = env_db(x); floor = np.percentile(db, 20); hits = []
    for i in range(10, len(db) - 5):
        if db[i] - db[max(0, i - 10):i].min() > rise and db[i] == db[i:i + 5].max() and db[i] > floor + over:
            if hits and (i - hits[-1]) * 240 / SR < gap:
                if db[i] > db[hits[-1]]: hits[-1] = i
            else: hits.append(i)
    out = []
    for k, i in enumerate(hits):
        snr = db[i] - db[max(0, i - 20):max(1, i - 3)].mean()
        out.append((i * 240, (hits[k + 1] * 240 if k + 1 < len(hits) else len(x)), snr, db[i]))
    return out

def shots(x, count, maxlen=0.5, gap=0.3, below=45, pre=0.01, skip=()):
    ev = [e for e in events(x, gap) ]
    ev.sort(key=lambda e: -e[2])
    picked = sorted(ev[:count + len(skip)], key=lambda e: e[0])
    picked = [e for k, e in enumerate(picked) if k not in skip][:count]
    res = []
    for start, nxt, snr, lvl in picked:
        s = max(0, start - int(pre * SR)); e = min(nxt - int(0.015 * SR), s + int(maxlen * SR))
        res.append(trim(x[s:e], below))
    return res

def denoise(x, k=2.5, pct=30, nper=4096):
    # Spectral gate: keep only what rises well above each bin's noise floor,
    # which lifts whale calls out of hydrophone hiss and boat noise.
    _, _, Z = stft(x, SR, nperseg=nper, noverlap=nper * 3 // 4)
    mag = np.abs(Z)
    floor = np.percentile(mag, pct, axis=1, keepdims=True)
    gain = uniform_filter(np.clip((mag - k * floor) / (mag + 1e-12), 0, 1), size=(3, 5))
    return istft(Z * gain, SR, nperseg=nper, noverlap=nper * 3 // 4)[1][:len(x)]

def norm(x, peak=-3.0, rms=None):
    if rms is not None:
        loud = env_db(x); level = 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-12)
        x = x * 10 ** ((rms - level) / 20)
        if np.abs(x).max() > 0.97: x *= 0.97 / np.abs(x).max()
        return x
    return x * (10 ** (peak / 20) / (np.abs(x).max() + 1e-12))

def seamless(x, length, xfade=2.0):
    # Loop of `length` s: the extra tail is crossfaded (equal power) into the head.
    L, F = int(length * SR), int(xfade * SR)
    x = x[:L + F].copy(); assert len(x) == L + F, (len(x), L + F)
    t = np.linspace(0, np.pi / 2, F)
    head = x[:F] * np.sin(t) + x[L:L + F] * np.cos(t)
    y = x[:L].copy(); y[:F] = head
    return y

def save(name, x, rate='96k', stereo=None):
    wav = f'{tmp}/{name.replace("/", "_")}.wav'
    data = x if stereo is None else np.stack([x, stereo], 1)
    sf.write(wav, data.astype(np.float32), SR)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'aac', '-b:a', rate, f'{OUT}/{name}.m4a'], check=True)

def bank(name, clips, **kw):
    for i, c in enumerate(clips): save(f'{name}-{i + 1}', norm(c, **kw))
    print(name, len(clips), [round(len(c) / SR, 2) for c in clips])

# Footsteps -------------------------------------------------------------
tile = shots(filt(load('fs614628'), 'high', 70), 6, 0.4)
bank('step-tile', tile, peak=-4)
wet = shots(filt(load('fs338106'), 'high', 130), 6, 0.45)
bank('step-wet', wet, peak=-4)
bank('step-towel', [filt(c, 'low', 900) for c in tile[:4]], peak=-6)
bank('step-metal', shots(filt(load('fs463659'), 'high', 90), 4, 0.6, gap=0.4), peak=-4)
bank('step-float', shots(filt(load('fs532133'), 'high', 60), 4, 0.7, gap=0.5), peak=-4)
bank('step-splash', shots(filt(load('fs637948'), 'high', 150), 4, 0.6, gap=0.3), peak=-6)
bank('land-tile', shots(filt(load('fs540591'), 'high', 50), 3, 0.3, gap=0.8), peak=-2)
bank('cloth', shots(filt(load('fs435290'), 'high', 120), 2, 0.6, gap=0.6, below=40) + shots(filt(load('fs611276'), 'high', 120), 2, 0.5, gap=0.4, below=40), peak=-6)
bank('effort', shots(filt(load('fs251225'), 'high', 100), 3, 1.2, gap=1.0, below=40), peak=-6)

# Swimming ---------------------------------------------------------------
# A body going in: real pool jumps, the low whump of the entry kept.
def lead(x, under=18, pre=0.02):
    # Start at the hit itself: the game triggers this on contact.
    db = env_db(x); i = max(0, np.argmax(db > db.max() - under) * 240 - int(pre * SR))
    y = x[i:].copy(); y[:48] *= np.linspace(0, 1, 48); return y
bank('plunge', [lead(x) for x in [trim(filt(load(p, t, d), 'high', 35), 50, 0.8) for p, t, d in
                [('fs280220', 0, 4), ('fs567942', 0.25, 3.5), ('fs637823', 0.4, 4), ('fs530152', 0.2, 3)]]], peak=-1)
# Strokes from close recordings of people swimming in pools.
def window(x, fade_in=0.05, fade_out=0.25):
    x = x.copy(); i, o = int(fade_in * SR), int(fade_out * SR)
    x[:i] *= np.linspace(0, 1, i); x[-o:] *= np.linspace(1, 0, o) ** 2; return x
# Whole stroke gestures (the arm through the water), not just their first click.
bank('stroke', [window(filt(load(p, t - 0.35, 0.85), 'high', 70)) for p, t in
                [('fs438845', 0.8), ('fs438845', 9.1), ('fs438845', 15.4), ('fs438845', 22.4), ('fs530158', 5.5), ('fs530158', 6.5)]], peak=-4)
# Surfacing: a sharp gasp for air.
bank('gasp', [trim(filt(load('fs157835', 17.6, 1.0), 'high', 90), 40, 0.3)], peak=-4)
# Bubbles and churn, recorded under the surface of a pool.
bank('bubbles', [trim(filt(load('fs209459', t - 0.05, 1.3), 'band', [80, 6000]), 50, 0.3) for t in (2.67, 24.67, 27.78, 98.75)] + [trim(filt(load('fs865358', 0.2, 2.6), 'high', 60), 50, 0.4)], peak=-3)
# Water moving right at your chin while you tread: the take between strokes.
save('slosh', norm(seamless(filt(load('fs438852', 12, 28), 'high', 90), 24, 2), rms=-24))
# Hauling out: water streams off the body, then drips.
save('climb-out', norm(trim(filt(load('fs637948'), 'high', 60), 60, 0.6), peak=-4))

# Breathing: whole breath cycles --------------------------------------
# Breathing beds; the engine crossfades calm into nervous as the stare builds.
save('breath', norm(seamless(filt(load('fs554735'), 'high', 80), 14, 2), rms=-26))
save('breath-fast', norm(seamless(filt(load('fs388773'), 'high', 80), 13, 2), rms=-24))

# Water ---------------------------------------------------------------
drips = shots(filt(load('fs166326'), 'high', 200), 6, 0.2, gap=0.08, below=50)
drips += shots(filt(load('fs402929'), 'high', 200), 2, 1.4, gap=0.4, below=50)
bank('drip', drips, peak=-4)
bank('splash', [trim(filt(load('fs280220', 0, 6), 'high', 40), 55, 0.8), trim(filt(load('fs529794', 0, 7), 'high', 40), 55, 0.8)], peak=-1)
# Lapping beds: sparse lake lapping and the slower slap of water in a tank.
save('lap-1', norm(seamless(filt(load('fs528067'), 'high', 80), 18), rms=-24))
save('lap-2', norm(seamless(filt(load('fs817173', 5), 'high', 80), 24), rms=-24))
save('lap-3', norm(seamless(filt(load('fs528067', 0), 'high', 80)[::-1].copy(), 18), rms=-24))
print('lap 3')

# Room tone and machinery --------------------------------------------
save('tone-hall', norm(seamless(filt(load('fs832010', 10), 'high', 30), 60, 4), rms=-26), rate='128k')
save('hvac', norm(seamless(filt(load('fs524286', 5), 'high', 25), 40, 4), rms=-24))
save('underwater', norm(seamless(filt(load('fs706430', 20), 'low', 2500), 30, 3), rms=-22))

# From below: slowed ocean recordings. -------------------------------
amb = filt(load('fs482167', 0, None, 2.0), 'low', 300)  # half speed: an octave down
trem = filt(load('noaa_tremorx16', 0, None, 4.0), 'low', 200)  # quarter speed
n = min(len(amb), len(trem), int(64 * SR))
deep = norm(amb[:n], rms=-20) + 0.6 * norm(trem[:n], rms=-20)
save('deep', norm(seamless(deep, n / SR - 4, 4), rms=-18))
# Whale calls, denoised. Humpback calls are kept at real speed (the game slows
# them further); blue whale calls come from NOAA's 10x sped-up files, which the
# game plays at a quarter speed or less, back down near their true 15-40 Hz.
def windows(x, spans, fade=0.3):
    out = []
    for a, b in spans:
        c = x[int(a * SR):int(b * SR)].copy(); f = int(fade * SR)
        c[:f] *= np.linspace(0, 1, f); c[-f:] *= np.linspace(1, 0, f)
        out.append(c)
    return out
hump = filt(denoise(load('noaa_akhumphi1x')), 'band', [60, 2000])
bank('groan', windows(hump, [(5.5, 9), (10, 13), (24.5, 28.5), (31, 35)]), peak=-3)
nep = filt(denoise(load('noaa_nepblue24s10x')), 'low', 400)
wbl = filt(denoise(load('noaa_wblue26s10x')), 'low', 400)
bank('moan', windows(nep, [(0, 3.4), (6.0, 8.8)]) + windows(wbl, [(5.8, 8.4), (20.3, 23.6)]), peak=-3)
# The attack: a loud stretch of humpback song, slowed an octave.
save('roar', norm(trim(filt(denoise(load('commons_Humpbackwhale2', 0, None, 2.0)), 'band', [40, 1500])[: int(9 * SR)], 50, 1.5), peak=-2))

# Toys, ropes, ladders --------------------------------------------------
bank('creak', shots(filt(load('fs231438'), 'high', 80), 4, 1.0, gap=0.8, below=40), peak=-5)
bank('squeak', shots(filt(load('fs532129'), 'high', 80), 4, 0.9, gap=0.7, below=40), peak=-5)
bank('knock', shots(filt(load('fs733136'), 'high', 60), 1, 0.6) + [trim(filt(load('fs532130'), 'high', 60), 45)] + shots(filt(load('fs532133'), 'high', 60), 1, 0.5), peak=-5)
# The slide: dense rushing water, band-limited like water heard inside a
# fibreglass tube, over the low resonance of water running through a pipe.
rush = filt(filt(load('fs437017'), 'high', 150), 'low', 5000)
pipe = filt(load('fs550919', 30, 20), 'low', 400)
n = int(12.5 * SR)
save('slide', norm(seamless(norm(rush[:n], rms=-20) + 0.5 * norm(pipe[:n], rms=-20), 10.5, 2), rms=-16))

# Distant PA: a store chime, and a stretch of airport announcement that the
# game band-limits and buries in reverb so it is never intelligible.
bank('chime', [trim(filt(load('fs238428'), 'high', 200), 55, 0.5)], peak=-3)
bank('pa', [trim(filt(load('fs159719', 12, 9), 'band', [250, 3500]), 60, 0.6), trim(filt(load('fs159719', 60, 9), 'band', [250, 3500]), 60, 0.6), trim(filt(load('fs588487', 2, 9.5), 'band', [250, 3500]), 60, 0.6)], peak=-3)

# Zone 2 machinery ------------------------------------------------------
# Ballast ticks and a second, rougher fixture hum for the plant's tube lights.
bank('tick', shots(filt(load('fs875944'), 'high', 300), 6, 0.3, gap=0.25), peak=-6)
save('ballast', norm(seamless(filt(load('fs273625', 3), 'high', 80), 20, 2), rms=-22))
save('buzz', norm(seamless(filt(load('fs454098', 5), 'high', 80), 20, 2), rms=-22))
# Pump hall: a pool plant room's tonal hum over a big ventilation fan.
pump = filt(load('fs884106', 5, 34), 'high', 30)
fan = filt(load('fs453546', 0, 30), 'high', 30)
n = min(len(pump), len(fan))
save('pump', norm(seamless(norm(pump[:n], rms=-20) + 0.7 * norm(fan[:n], rms=-20), n / SR - 3, 3), rms=-18))
save('pipe', norm(seamless(filt(load('fs550919', 60, 34), 'high', 40), 30, 3), rms=-22))
bank('clank', shots(filt(load('fs269694'), 'high', 50), 4, 1.6, gap=1.0, below=50), peak=-2)

# Zone 3 and the ending --------------------------------------------------
# Wave pool swell: dense rushing water, dulled, as a loop the game moves along
# with the travelling crest.
save('swell', norm(seamless(filt(filt(load('fs437017'), 'low', 1400), 'high', 60), 10.5, 2), rms=-18))
# Wind off the open ocean for the Dry Room door: a strong, steady wind on an
# Atlantic coastal path, with gusts from a cliff top (high-passed to drop the
# mic buffeting).
calm = filt(load('fs706471', 30, 32), 'high', 40)
gusts = filt(load('fs683013', 5, 32), 'high', 150)
n = min(len(calm), len(gusts))
save('wind', norm(seamless(norm(calm[:n], rms=-20) + 0.55 * norm(gusts[:n], rms=-20), 27, 3), rms=-20))
# Calm open-water waves breaking softly (lake shore recording).
# Open swell washing round a harbour wall: big and slow, no beach.
save('waves', norm(seamless(filt(load('fs662862', 5, 50), 'high', 40), 44, 4), rms=-20))

# Impulse responses -----------------------------------------------------
# Measured early reflections (first 80 ms of a real concrete space) joined to
# a decaying-noise tail whose reverb time per band matches a tiled hall:
# concrete garages lose their highs much faster than glazed tile and water.
def tail(n, rts, seed):
    rng = np.random.default_rng(seed); t = np.arange(n) / SR; y = np.zeros((n, 2))
    edges = [(None, 250), (250, 1000), (1000, 4000), (4000, None)]
    for (lo, hi), rt in zip(edges, rts):
        noise = rng.standard_normal((n, 2))
        kind, f = ('low', hi) if lo is None else ('high', lo) if hi is None else ('band', [lo, hi])
        y += sosfiltfilt(butter(3, f, kind, fs=SR, output='sos'), noise, axis=0) * (10 ** (-3 * t / rt))[:, None]
    return y

def ir(name, pattern, rts, length):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', find(pattern), '-ar', str(SR), '-f', 'f32le', '-ac', '2', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
    m = np.abs(x).sum(1); onset = int(np.argmax(m > m.max() * 0.3))
    # Drop the direct sound (first 4 ms); the engine plays sources dry.
    early = x[onset + int(0.004 * SR): onset + int(0.12 * SR)].copy()
    n = int(length * SR)
    y = tail(n, rts, len(name))
    # Match the tail's level to the measured response around 60-100 ms.
    a, b = int(0.056 * SR), int(0.096 * SR)
    y *= np.sqrt((early[a:b] ** 2).mean() / (y[a:b] ** 2).mean())
    fade = np.clip((np.arange(n) / SR - 0.05) / 0.04, 0, 1)[:, None]
    out = y * fade
    out[:len(early)] += early * (1 - fade[:len(early)])
    out[:int(0.003 * SR)] *= np.linspace(0, 1, int(0.003 * SR))[:, None]
    f = int(0.3 * SR); out[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
    out /= np.sqrt((out ** 2).sum(0).mean())
    sf.write(f'{tmp}/ir_{name}.wav', out.astype(np.float32), SR)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{tmp}/ir_{name}.wav', '-c:a', 'aac', '-b:a', '160k', f'{OUT}/ir/{name}.m4a'], check=True)
    print('ir', name, round(len(out) / SR, 2), 's')

ir('hall', 'fs732457', (2.8, 2.6, 2.1, 1.5), 4.2)
ir('hall-long', 'fs843277', (3.4, 3.2, 2.5, 1.8), 5.0)
ir('tower', 'fs732025', (3.0, 2.8, 2.2, 1.6), 4.5)
ir('tunnel', 'fs175363', (1.6, 1.4, 1.1, 0.8), 2.6)
ir('lockers', 'fs732030', (1.4, 1.3, 1.1, 0.8), 2.4)
ir('shaft', 'fs846029', (4.8, 4.4, 3.4, 2.3), 6.5)
