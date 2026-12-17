import { wake } from './game.js'

let ctx,
  master,
  ambient,
  body,
  pressure,
  rumble,
  filter,
  echo,
  noise,
  volume = 0.6
let nextDrip = 0,
  nextBreath = 0,
  nextPA = 70,
  nextKnock = 0,
  steps = 0,
  dead = false
function bus(dest, gain = 1) {
  const node = ctx.createGain()
  node.gain.value = gain
  node.connect(dest)
  return node
}
function tone(dest, freq, level, duration = 0, end = freq, pan = 0, delay = 0) {
  const t = ctx.currentTime + delay
  const spatial = ctx.createStereoPanner()
  spatial.pan.value = pan
  spatial.connect(dest)
  const gain = bus(spatial, level)
  let source
  if (freq) {
    source = ctx.createOscillator()
    source.frequency.value = freq
    if (duration) source.frequency.exponentialRampToValueAtTime(end, t + duration)
    source.connect(gain)
  } else {
    source = ctx.createBufferSource()
    source.buffer = noise
    const low = ctx.createBiquadFilter()
    low.frequency.value = end
    source.connect(low).connect(gain)
  }
  source.start(t)
  if (duration) {
    gain.gain.setValueAtTime(0.00001, t)
    gain.gain.linearRampToValueAtTime(level, t + duration * 0.12)
    gain.gain.exponentialRampToValueAtTime(0.00001, t + duration)
    source.stop(t + duration)
  }
}
export function startAudio() {
  if (ctx) return ctx.resume()
  ctx = new AudioContext()
  master = bus(ctx.destination, volume)
  filter = ctx.createBiquadFilter()
  filter.frequency.value = 19000
  filter.connect(master)
  ambient = bus(filter)
  body = bus(filter)
  pressure = bus(filter, 0)
  rumble = bus(ambient)
  echo = ctx.createConvolver()
  echo.connect(bus(ambient, 0.28))
  noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  tone(ambient, 94, 0.012)
  tone(ambient, 96, 0.009)
  tone(rumble, 39, 0.105)
  tone(pressure, 57, 0.12)
}
export function resetAudio(n) {
  if (!ctx) return
  const len = Math.floor(ctx.sampleRate * [0, 2, 2.8, 1.6, 2.3][n])
  const impulse = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let k = 0; k < 2; k++) {
    const data = impulse.getChannelData(k)
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4
  }
  echo.buffer = impulse
  nextBreath = nextDrip = steps = 0
  nextKnock = 2
  nextPA = 60 + Math.random() * 120
  dead = false
}
export function pauseAudio() {
  ctx?.suspend()
}
export function setVolume(v) {
  volume = v
  if (master) master.gain.value = v
}
export function sound(p, room) {
  const now = ctx.currentTime,
    t = p.time
  if (p.death && !dead) {
    dead = true
    tone(body, 0, 0.85, 1.5, 3200)
    tone(body, 87, 0.3, 2, 26)
  }
  filter.frequency.setTargetAtTime(dead ? 220 : 19000, now, 0.065)
  ambient.gain.setTargetAtTime(p.stare >= 3.9 || dead ? 0 : 1, now, 0.1)
  pressure.gain.setTargetAtTime(p.stare >= 5.1 && !dead ? 1 : 0, now, 0.15)
  rumble.gain.setTargetAtTime(0.15 + wake(t), now, 0.23)
  if (dead) return
  if (t > nextDrip) {
    nextDrip = t + 0.6 + Math.random() * 1.8
    tone(echo, 530, 0.09, 0.27, 970, Math.random() * 2 - 1)
    tone(ambient, 0, 0.058, 2, 480)
  }
  if (t > nextPA) {
    nextPA = t + 60 + Math.random() * 120
    const pan = Math.random() * 2 - 1
    for (let i = 0; i < 12; i++)
      tone(echo, i < 2 ? 660 - i * 165 : 170 + Math.random() * 50, 0.064, 0.55, 165, pan, i * 0.32)
  }
  if (t > nextBreath) {
    nextBreath = t + (p.stare >= 3.9 ? 0.69 : 1.65)
    tone(body, 0, 0.049, 1, 1250)
    if (p.ride) tone(body, 0, 0.44, 2.5, 2350)
  }
  if (p.steps < steps || p.steps - steps > 0.86) {
    steps = p.steps
    const k = p.grounded?.type
    tone(body, 0, 0.2, 0.21, k === 'wet' ? 3100 : 930)
    tone(body, k === 'rope' ? 320 : 117, 0.06, 0.17, 61)
  }
  if (t > nextKnock) {
    nextKnock = t + 1.27
    for (const b of room.blocks)
      if (b.floating) {
        const x = b.x - p.x,
          s = b.s - p.s,
          d = Math.hypot(x, s, p.y - b.y)
        if (d < 9)
          tone(
            ambient,
            b.type === 'rope' ? 215 : 410,
            0.045 / (1 + d),
            0.36,
            139,
            (Math.cos(p.yaw) * x + Math.sin(p.yaw) * s) / Math.max(1, d),
          )
      }
  }
}
