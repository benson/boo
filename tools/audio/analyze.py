# python3 analyze.py in.wav out.png  -> spectrogram + loudness over time + summary
import sys, numpy as np, soundfile as sf, matplotlib
matplotlib.use('Agg'); import matplotlib.pyplot as plt
x, sr = sf.read(sys.argv[1]); m = x.mean(1) if x.ndim > 1 else x
win = int(sr*0.1); n = len(m)//win
rms = np.sqrt((m[:n*win].reshape(n, win)**2).mean(1)+1e-12); db = 20*np.log10(rms)
peak = np.abs(x).max()
live = db[db > -90]
print(f'median {np.median(live):.1f} dB  p10 {np.percentile(live,10):.1f}  p95 {np.percentile(live,95):.1f}')
print(f'dur {len(m)/sr:.1f}s peak {20*np.log10(peak+1e-9):.1f} dBFS  rms mean {20*np.log10(np.sqrt((m**2).mean())+1e-12):.1f} dBFS  clipped {np.mean(np.abs(x)>0.999)*100:.3f}%')
if x.ndim > 1:
    l, r = x[:,0], x[:,1]; print(f'stereo corr {np.corrcoef(l, r)[0,1]:.2f}')
S = np.abs(np.fft.rfft(m[:len(m)//4096*4096].reshape(-1,4096)*np.hanning(4096), axis=1))
spec = 20*np.log10(S.mean(0)+1e-9); f = np.fft.rfftfreq(4096, 1/sr)
for lo, hi in [(20,60),(60,200),(200,800),(800,3000),(3000,8000),(8000,20000)]:
    sel = (f>=lo)&(f<hi); print(f'  band {lo}-{hi} Hz: {spec[sel].mean():.1f} dB')
fig, ax = plt.subplots(2, 1, figsize=(16, 8), sharex=True, gridspec_kw={'height_ratios':[3,1]})
ax[0].specgram(m, NFFT=2048, Fs=sr, noverlap=1536, cmap='magma', vmin=-140, vmax=-30, scale='dB')
ax[0].set_yscale('symlog', linthresh=200); ax[0].set_ylim(20, 20000); ax[0].set_ylabel('Hz')
ax[1].plot(np.arange(n)*0.1, db); ax[1].set_ylim(-80, 0); ax[1].set_ylabel('dBFS rms'); ax[1].grid(alpha=.3)
plt.tight_layout(); plt.savefig(sys.argv[2], dpi=60)
