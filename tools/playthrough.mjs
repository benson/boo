import { railDiff } from './rail-diff.mjs'
import { ending } from './ending.mjs'
import { heap } from './heap.mjs'
import { coldChrome, sample, peek, matrix } from './cold.mjs'
import { floating } from './floating.mjs'
import { bench } from './perf.mjs'
import { landmarks } from './landmarks.mjs'
// Run with Playwright on NODE_PATH or installed locally. No input events,
// pointer lock or audio. Exercise the live GLBs, physics, camera and gaze.
import { grab } from './grab.mjs'
import { watch } from './review.mjs'
import { audit } from './water-audit.mjs'
import { zones } from './zones.mjs'
import { swell } from './deep.mjs'
import { living } from './living.mjs'
import { ropeRise } from './rope-rise.mjs'
import { study } from './real-water.mjs'
import { survey, contrast } from './unify.mjs'
import { tide } from './tide.mjs'
import { lock } from './world-lock.mjs'
import { turns } from './turns.mjs'
import { surges } from './surges.mjs'
import { dive } from './dive.mjs'
import { rescue } from './swim.mjs'
import { waterline } from './waterline.mjs'
import { inspect } from './encounters.mjs'
import { createServer } from 'vite'
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright')
const server = await createServer({
  server: { host: '127.0.0.1', open: false, watch: null, hmr: false },
  plugins: [
    {
      name: 'route-probe',
      transform(code, id) {
        if (process.env.RAIL_DIFF && id.endsWith('/src/ladders.js'))
          return code.replace('return diameter',`if(window.testRail && Math.abs(diameter-window.testRail.d)<.01){
            window.testRail.matches++
            return window.testRail.far
          }
          return diameter`)
        if (process.env.ENDING && id.endsWith('/src/ocean.js'))
          return code + '\nwindow.offshoreProbe = () => typeof reach === "undefined" ? null : {fields:reach.fields,hit,eye,T};'
        if (process.env.AUDIT && id.endsWith('/src/view.js'))
          return (
            code +
            `
          import {measureTransfers,pollCopies,transfers} from './readback.js'
          measureTransfers()
          window.probe={T,hdr,water,transfers,stepWater(p,n,move){
            pollCopies()
            if(move) prepareOcean(camera,p,n,uniforms.clock,quality)
            surface(renderer,p.sea,quality,p); sealCopies()
          }}`
          )
        if (
          (process.env.ZONES ||
            process.env.WORLD_LOCK ||
            process.env.CONTRAST ||
            process.env.LIVING) &&
          id.endsWith('/src/view.js')
        )
          return code + '\nwindow.probe={T,hdr,water};'
        if (
          (process.env.WATCH ||
            process.env.WORLD_LOCK ||
            process.env.TIDE ||
            process.env.CONTRAST) &&
          id.endsWith('/src/ocean.js')
        )
          return code + '\nwindow.animal=()=>({body,hit,shadow,origins,source:waterSource});'
        if (process.env.TURNS === '1' && id.endsWith('/src/view.js'))
          return code + '\nwindow.lightProbe={hdr,water,decode:T.DataUtils.fromHalfFloat};'
        if (process.env.ZONES && id.endsWith('/src/particle-view.js'))
          return code + '\nwindow.particleProbe={fluid,backdrop};'
        if (id.endsWith('/src/main.js'))
          return (
            // Keep the real title, loader, checkpoints and transitions. The probe
            // supplies the simulation clock and capture state without OS events.
            code.replaceAll(
              'requestAnimationFrame(frame)',
              '(!started && requestAnimationFrame(frame))',
            ) +
            `
      import {field} from './surface.js'
      import {mpmReady} from './mpm.js'
      import {DataUtils,DataTexture,FloatType,RGBAFormat,WebGLRenderTarget,NearestFilter} from 'three'
      import {readBoundary} from './readback.js'
      window.testBoundary=async()=>{
        const w=48,h=384, size=w*h*4
        const data=Float32Array.from({length:size},(_,i)=>i%13===0?-100:Math.sin(i*.123)*37)
        const texture=new DataTexture(data,w,h,RGBAFormat,FloatType)
        texture.needsUpdate=true
        const target=new WebGLRenderTarget(w,h,{type:FloatType,minFilter:NearestFilter,magFilter:NearestFilter,depthBuffer:false})
        const last=renderer.getRenderTarget()
        try{
          renderer.initRenderTarget(target)
          renderer.copyTextureToTexture(texture,target.texture)
          renderer.setRenderTarget(target)
          const actual=new Float32Array(size)
          await readBoundary(renderer,w,h,actual)
          for(let i=0;i<size;i++)if(!Object.is(actual[i],data[i]))throw Error('MPM boundary at '+i+' got '+actual[i]+' expected '+data[i])
          return size
        }finally{
          renderer.setRenderTarget(last)
          texture.dispose()
          target.dispose()
        }
      }
      import {camera} from './view.js'
      import {machinery,advancePatrol} from './game.js'
      import {grip} from './swimming.js'
      window.check={get warming(){return typeof startup==='undefined'?undefined:startup.loading},mpmReady,field,DataUtils,DataTexture,FloatType,RGBAFormat,grip,camera,advancePatrol,
        energy(){
          const rt=field.heights.value.renderTarget
          const pixels=new Uint16Array(4*rt.width*rt.height)
          let e=0
          for(const attachment of [0,1]){
            renderer.readRenderTargetPixels(rt,0,0,rt.width,rt.height,pixels,0,attachment)
            for(let i=0;i<pixels.length;i+=4){
              const x=DataUtils.fromHalfFloat(pixels[i]),y=DataUtils.fromHalfFloat(pixels[i+1])
              e+=attachment===0?9.81*x*x:.612*(x*x+y*y)
            }
          }
          return e*field.stepSize.value.x*field.stepSize.value.y*.5
        },
        profile(s,channel=0,attachment=0){
          const rt=field.heights.value.renderTarget
          const row=new Uint16Array(4*rt.width)
          renderer.readRenderTargetPixels(rt,0,Math.floor(s*rt.height/room.length),rt.width,1,row,0,attachment)
          return Array.from({length:rt.width/2},(_,i)=>DataUtils.fromHalfFloat(row[i*4+channel]))
        },
        tune(tier){resize(false,true,tiers[tier])},
        waterStep(drives=false){p.time+=1/60; if(drives) for(const b of room.blocks)machinery(b,p,1/60); solve(p,room.blocks,room.n,room.length,()=>0)},
        start(target){pending={target};return capture(true)},
        capture, advance, simulate, render, renderer, stare, atExit, crest,
        opening(t){title.time=t;opening()},credits(){render(epilogue)},
        get room(){return room},get p(){return p},get finished(){return finished}
      }
    `
          )
      },
    },
  ],
})
await server.listen()
const out = process.env.SHOTS || 'art/turnstiles/build/review'
mkdirSync(out, { recursive: true })
const options = {
  headless: true,
  channel: 'chrome',
  args: ['--enable-gpu', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
}
const cold = process.env.COLD
const browser = cold ? await coldChrome(chromium, options) : await chromium.launch(options)
try {
  const laptop = process.env.LAPTOP === '1'
  const mac = process.env.MAC === '1'
  const viewport = mac
    ? { width: 1556, height: 1083 }
    : process.env.UHD
      ? { width: 3840, height: 2160 }
      : ['sites', 'hands'].includes(process.env.STUDY_MODE)
        ? { width: 1600, height: 900 }
        : laptop
          ? { width: 1280, height: 720 }
          : { width: 1920, height: 1080 }
  const page = await browser.newPage({ viewport, deviceScaleFactor: mac ? 2 : 1 })
  if (laptop || mac) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  }
  if (process.env.QUALITY)
    await page.addInitScript(
      (tier) => localStorage.setItem('boo.quality', tier),
      process.env.QUALITY,
    )
  if (process.env.NO_GPU || process.env.BASELINE)
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(String(e))
  })
  page.on('console', (m) => {
    if (
      cold &&
      (m.text().includes('Particle path unavailable') ||
        m.type() === 'error' ||
        m.text().includes('INVALID'))
    )
      console.log(m.text().slice(0, 700))
    if (process.env.BENCH && /READ-usage|invalid GPU feedback fence/.test(m.text()))
      errors.push(m.text())
    if (process.env.ZONES && m.type() === 'warning' && /Particle|WebGPU|INVALID/.test(m.text()))
      console.log(m.text().slice(0, 600))
    if (m.type() === 'warning' && m.text().includes('INVALID')) errors.push(m.text())
    if (m.type() === 'error' && !m.location().url.endsWith('favicon.ico')) errors.push(m.text())
  })
  const params = new URLSearchParams({ room: '1' })
  if (process.env.PSO || process.env.BENCH || process.env.ENDING || cold === 'sample' || process.env.CHECK_FEEDBACK)
    params.set('perf', '1')
  if (cold && cold !== 'sample') params.set('verify', 1)
  if (process.env.PRESET) params.set('quality', process.env.PRESET)
  if (process.env.ASYNC_FEEDBACK) params.set('asyncFeedback', '1')
  await page.goto(server.resolvedUrls.local[0] + '?' + params)
  await page
    .waitForFunction(
      () =>
        !document.querySelector('#play').disabled ||
        document.querySelector('#play').textContent.includes('failed'),
      null,
      { timeout: 120000 },
    )
    .catch((e) => {
      console.error(errors)
      throw e
    })
  if (errors.length) throw Error(errors.join('\n'))
  await page.waitForFunction(() => window.check.room.figures)
  if (laptop) await page.waitForTimeout(2800)
  console.log(
    'Profile',
    await page.evaluate(() => [
      document.querySelector('#quality').selectedOptions[0].textContent,
      window.check.renderer.domElement.width,
    ]),
  )
  if (process.env.HEAP) await heap(page, out)
  else if (cold === 'matrix') {
    await page.evaluate('window.peekTest=' + peek.toString())
    await page.evaluate(matrix)
    if (errors.length) throw Error(errors.join('\n'))
  } else if (cold === 'sample') {
    if (process.env.PSO && process.env.ASYNC_FEEDBACK && !process.env.NO_GPU)
      console.log('Matched float32 values', await page.evaluate(() => window.testBoundary()))
    console.log('startup', JSON.stringify(await page.evaluate(sample)))
    if (errors.length) throw Error(errors.join('\n'))
  } else await routes(page, errors)
  if (process.env.PSO) {
    const report = await page.evaluate(() => ({
      keys: [...window.booPipelines.seen.keys()],
      cold: window.booPipelines.cold,
      count: window.booPipelines.replayed,
      transfers: window.booPerf.report().transfers,
    }))
    writeFileSync(out + '/pso.json', JSON.stringify(report))
    console.log('Pipelines', report.keys.length, report.count, 'cold', report.cold.length, report.transfers)
    if (process.env.PSO === 'check' && process.env.ASYNC_FEEDBACK) {
      if (report.transfers.reads) throw Error('PBO reads in async mode')
      if (process.env.NO_GPU && !report.transfers.workerReads) throw Error('No worker feedback')
      if (cold === 'route' && !process.env.NO_GPU && !report.transfers.boundaries)
        throw Error('No particle transfers')
    }
    if (process.env.PSO === 'check' && report.cold.length)
      throw Error('cold PSO ' + report.cold.slice(0, 6))
  }
  if(process.env.CHECK_FEEDBACK){
    const guard=await page.evaluate(()=>window.booPerf.report().guard)
    if(!guard?.draws)throw Error('Feedback guard inactive')
    console.log('Checked for feedback',guard)
  }
  if (cold) {
    const log = await page.evaluate(() => window.cold)
    writeFileSync(out + '/cold.json', JSON.stringify(log, null, 2))
    console.log(
      'cold',
      log.first,
      log.reveal,
      log.links,
      log.late.length,
      log.gaps.sort((a, b) => b - a).slice(0, 5),
    )
    console.log('Premature queries', log.premature.length, 'WebGPU kernels', log.kernels)
    if ((await page.evaluate(() => window.check.mpmReady)) && log.kernels.length !== 5)
      throw Error('Expected five asynchronous WebGPU kernels')
    if (log.premature.length) throw Error('Program queried before link completed, see cold.json')
    if (log.late.length && !process.env.REFERENCE)
      throw Error('Program linked after reveal, see cold.json')
  }
} finally {
  await browser.close()
  await server.close()
}

async function routes(page, errors) {
  const reviews = {
    ENDING: ending,
    FLOATING: floating,
    BENCH: bench,
    RAIL_DIFF: railDiff,
    LANDMARKS: landmarks,
    GRAB: grab,
    WATCH: watch,
    AUDIT: audit,
    ZONES: zones,
    DEEP: swell,
    LIVING: living,
    ROPE_RISE: ropeRise,
    STUDY: study,
    CONTRAST: contrast,
    UNIFY: survey,
    TIDE: tide,
    WORLD_LOCK: lock,
    TURNS: turns,
    SURGES: surges,
    DIVE: dive,
    SWIM: rescue,
    WATERLINE: waterline,
    PEEKS: inspect,
  }
  const review = reviews[Object.keys(reviews).find((key) => process.env[key] === '1')]
  const rooms = process.argv.slice(2).map(Number)
  // PROFILE=tiers runs the same breach at all three settings plus a
  // paced non-blocking pass to measure exchange latency in game ticks.
  const profiles =
    review === zones && process.env.PROFILE === 'tiers' ? ['high', 'balanced', 'low', 'live'] : []
  if (profiles.length) rooms.push(2, 2, 2, 2)
  const scenes =
    review === zones && !rooms.length && !process.env.STUDY_MODE
      ? ['fall', 'wall', 'rope', 'breach']
      : []
  if (scenes.length) rooms.push(1, 1, 2, 2)
  if (review === audit && !rooms.length)
    rooms.push(
      ...(process.env.STUDY_MODE === 'stripe'
        ? [9]
        : process.env.STUDY_MODE === 'movie'
          ? [1]
          : Array.from({ length: 12 }, (_, i) => i + 1)),
    )
  if (review === inspect && process.env.STUDY_MODE?.startsWith('wet') && !rooms.length)
    rooms.push(2)
  if (review === grab && !rooms.length) rooms.push(1, 2, 5)
  if (review === living && !rooms.length) rooms.push(1)
  if (review === study && !rooms.length) rooms.push(1, 2, 3, 11)
  if (review === dive && !rooms.length) rooms.push(1)
  if (review === watch && !rooms.length) rooms.push(...Array.from({ length: 12 }, (_, i) => i + 1))
  if (review === rescue && !rooms.length) rooms.push(1, 2, 9)
  if ((review === lock || review === tide || review === contrast) && !rooms.length) rooms.push(2)
  if (review === turns && !rooms.length) rooms.push(1, 2, 11)
  if (review && !rooms.length) rooms.push(...Array.from({ length: 13 }, (_, i) => i + 1))
  const shot = (name) => page.screenshot({ path: out + '/' + name + '.png' })
  if (!rooms.length) {
    await page.evaluate(() => window.check.opening(3))
    await page.waitForTimeout(1100)
    await shot('00-title')
    await page.evaluate(() => window.check.start())
    await page.evaluate(() => window.check.capture(false))
    await shot('00-pause')
    await page.evaluate(async () => {
      const c = window.check
      await c.start()
      const player = c.p
      const forward = new Set(['KeyW'])
      while (!player.swimming && !player.death && player.time < 6) c.simulate(forward)
      if (!player.swimming || player.death) throw Error('Missed edge did not start swim')
      const rest = new Set()
      while (!player.death && player.time < 19) {
        c.simulate(rest)
        c.simulate(rest)
        c.stare(player, 0, 1 / 60, 1)
        if (Math.round(player.time * 60) % 10 === 0) c.render()
      }
      if (!player.death) throw Error('No attack on idle swimmer')
      for (let i = 0; i < 14; i++) c.advance(1 / 60)
    })
    await shot('01-plunge')
    await page.evaluate(() => {
      for (let i = 0; i < 85; i++) window.check.advance(1 / 60)
    })
    if (cold && !(await page.evaluate(() => window.check.p.grab?.joints?.length > 0)))
      throw Error('No grab')
    await shot('01-under')
    await page.evaluate(async () => {
      const c = window.check
      const player = c.p
      for (let i = 0; i < 620 && c.p === player; i++) await c.advance(1 / 60)
      if (c.p === player || c.p.death || c.p.s !== -4) throw Error('Failed respawn')
    })
    await shot('01-respawn')
    const trip = await page.evaluate(dive, { n: 1, mode: 'check' })
    console.log('Dive and climb', trip.low, trip.climbed)
    if (cold) {
      await page.evaluate(() => window.check.start(2))
      await page.evaluate(peek)
    }
    await page.evaluate(() => window.check.start(1))
  }
  for (const n of rooms.length ? rooms : Array.from({ length: 13 }, (_, i) => i + 1)) {
    const preset = profiles.shift()
    if (preset)
      await page.evaluate((t) => window.check.tune(t), preset === 'live' ? 'high' : preset)
    if (rooms.length) await page.evaluate((n) => window.check.start(n), n)
    const { shots, ...report } = await page.evaluate(review ?? run, {
      n,
      surveyRoute: !!process.env.REVIEW,
      mode: preset ? 'breach' : (scenes.shift() ?? process.env.STUDY_MODE),
      baseline: !!process.env.BASELINE,
      profile: preset === 'live' ? 'live' : process.env.PROFILE,
      fallback: !!process.env.NO_GPU,
      seam: !!process.env.SEAM,
      stride: Number(process.env.STRIDE || 2),
    })
    for (const [name, data] of Object.entries(shots))
      writeFileSync(
        out +
          '/' +
          String(n).padStart(2, '0') +
          '-' +
          name +
          ((review && review !== bench) || name.startsWith('clip-') ? '.webp' : '.png'),
        Buffer.from(data.split(',')[1], 'base64'),
      )
    if (review === bench && n === 1 && process.env.STUDY_MODE !== 'steady') {
      await page.evaluate(() => window.check.start(1))
      const { result } = await page.evaluate(bench, { n, mode: 'impact' })
      writeFileSync(out + '/impact.json', JSON.stringify({ result }))
    }
    if (review === bench) writeFileSync(out + '/' + n + '.json', JSON.stringify(report))
    console.log(preset ?? n, JSON.stringify(report))
    if (
      review === zones &&
      preset !== 'live' &&
      (preset || process.env.PROFILE === '1') &&
      !(report.fps >= 60)
    )
      throw Error('Below 60 fps on ' + (preset ?? process.env.QUALITY))
    if (
      review === inspect &&
      ['sites', 'hands'].includes(process.env.STUDY_MODE) &&
      report.report.some(
        ([, active, area, peak]) =>
          !active || area < (process.env.STUDY_MODE === 'hands' ? 80 : 280) || peak < 26,
      )
    )
      throw Error('Peeker failed 1600x900 visibility check in room ' + n)
    if (report.gaps?.some((g) => g < 0.45)) throw Error('Insufficient horizontal margin')
    if (!rooms.length && !report.error) {
      if (n === 1) {
        await page.evaluate(() => {
          window.passage = window.check.advance(0)
          const fade = document.querySelector('#wash').getAnimations()[0]
          fade.pause()
          fade.currentTime = fade.effect.getTiming().duration * 0.5
        })
        await shot('01-transfer')
        await page.evaluate(() => {
          document.querySelector('#wash').getAnimations()[0].play()
          return window.passage
        })
      } else await page.evaluate(() => window.check.advance(0))
      if (n === 13) {
        await page.waitForFunction(
          () => window.check.finished && !document.querySelector('#credits').hidden,
        )
        await page.evaluate(() => window.check.credits())
        await page.waitForTimeout(2200)
        await shot('13-credits')
      }
    }
    if (errors.length || report.error) throw Error([...errors, report.error].join('\n'))
  }
}

async function run({ n, stride, surveyRoute, mode }) {
  const { simulate, stare, render, renderer, atExit, crest } = window.check
  if (window.check.room.n !== n) throw Error('Expected room ' + n)
  const { room, p } = window.check,
    { blocks, length } = room
  p.phase = 0
  const shots = {},
    gaps = [],
    margins = []
  // Use the hard limits in opposing directions. This envelope holds at
  // every pressure stage, even with a landing impact at peak heave.
  const excursion = (b) => (b?.rig ? b.rig.travel + Math.hypot(b.rig.dx, b.rig.ds) : 0)
  // For pontoons use both rest heights plus their full stroke. Measuring
  // from a crest and adding the full stroke again counts the lift twice.
  const heightError = (b) =>
    b?.dock
      ? b.rig.heave
      : b?.rig
        ? b.rig.heave +
          Math.abs(b.rig.dz) +
          Math.abs(Math.tan(b.roll)) * (b.w / 2 + 0.3) +
          Math.abs(Math.tan(b.tilt)) * (b.l / 2 + 0.3)
        : 0
  const check = (distance, rise, b) => {
    const dy = rise + launch.vertical + heightError(b)
    const reach = 2.05 * (1 + Math.sqrt(Math.max(0, 1 - dy / 1.25)))
    const margin = reach - distance - launch.horizontal - excursion(b)
    if (!(dy < 1.25 && margin > 0))
      throw Error('Wave travel exceeds jump budget ' + [launch.s, dy, margin])
    margins.push(+margin.toFixed(3))
  }
  const gl = renderer.getContext()
  if (room.trays.length) {
    const bound = new Set()
    room.hall.traverse((o) => {
      const attr = o.geometry?.attributes.rig
      if (attr) for (let i = 0; i < attr.count; i++) if (attr.getW(i) > 0) bound.add(attr.getW(i))
    })
    if (bound.size !== room.trays.length)
      throw Error('Missing rigged mesh in ' + n + ' ' + [...bound])
  }
  const clip = document.createElement('canvas')
  clip.width = 1280
  clip.height = 720
  const times =
    n === 13
      ? [0, 1, 2, 2.7, 3.5, 4.5, 5.5, 7, 8, 10, 11.5, 13]
      : [0, 0.14, 0.27, 0.42, 0.57, 0.72, 0.86, 0.96].map(
          (k) => k * [0, 10, 65, 13, 17, 14, 32, 13, 23, 14, 17, 16, 17][n],
        )
  let frames = 0,
    steps = 0,
    peak = 0,
    launch,
    spent = 0
  const take = (name, pitch = p.pitch, yaw = p.yaw) => {
    const old = [p.pitch, p.yaw]
    Object.assign(p, { pitch, yaw })
    render()
    shots[name] = renderer.domElement.toDataURL()
    ;[p.pitch, p.yaw] = old
  }
  // Let Chrome retire the same fences as a real animation tick. A chain
  // of resolved promises never yields to the WebGL command processor.
  const { port1, port2 } = new MessageChannel()
  function yieldTask() {
    return new Promise((resolve) => {
      port1.onmessage = () => resolve()
      port2.postMessage(0)
    })
  }
  const stress = mode === 'surge' && n <= 4
  let provoke = false,
    excursionPeak = 0
  const step = async (run = false, slow = false) => {
    const was = p.grounded
    const takeoff =
      p.buffer > 0 && was
        ? {
            x: p.x,
            s: p.s,
            y: p.y,
            rest: was.dock ? was.top : p.y,
            horizontal: excursion(was),
            vertical: heightError(was),
          }
        : null
    const keys = new Set()
    if (run) keys.add('KeyW')
    if (slow) keys.add('ShiftLeft')
    const start = performance.now()
    simulate(keys)
    spent += performance.now() - start
    if (takeoff && !p.grounded && p.vy > 0) launch = takeoff
    if (launch && p.ladder) {
      if (p.ladder.type === 'down') throw Error('Jumped onto a descent')
      // The tower climbs three metres automatically once the next ladder catches.
      check(Math.hypot(p.x - launch.x, p.s - launch.s), 0, p.ladder)
      gaps.push(+(4.1 - Math.hypot(p.x - launch.x, p.s - launch.s)).toFixed(2))
      launch = null
    }
    if (p.grounded && launch) {
      // Horizontal budget at landing height minus distance from takeoff
      // to nearest point of the target surface. Ignore capsule overhang.
      const b = p.grounded,
        a = b.angle || 0,
        x = b.x - launch.x,
        s = b.s - launch.s
      const dx = Math.max(0, Math.abs(x * Math.cos(a) + s * Math.sin(a)) - b.w / 2)
      const ds = Math.max(0, Math.abs(s * Math.cos(a) - x * Math.sin(a)) - b.l / 2)
      const distance = b.type === 'ring' ? Math.hypot(x, s) - 0.99 : Math.hypot(dx, ds)
      const range = 2.05 * (1 + Math.sqrt(Math.max(0, 1 - (p.y - launch.y) / 1.25)))
      if (p.y - launch.y > 1.25) throw Error('Unreachable landing')
      check(distance, (b.dock ? b.top : p.y) - launch.rest, b)
      gaps.push(+(range - distance).toFixed(2))
      launch = null
    }
    if (n === 6 && p.time >= 9 && p.time < 9 + 1 / 120) take('stall', -0.93, -0.1)
    if (++steps % stride === 0) {
      const t = performance.now()
      const rate = render()
      if (mode === 'passage' && frames >= 330 && frames < 810 && frames % 2 === 0) {
        clip.getContext('2d').drawImage(renderer.domElement, 0, 0, 1280, 720)
        shots['clip-' + String((frames - 330) / 2).padStart(3, '0')] = clip.toDataURL(
          'image/webp',
          0.94,
        )
      }
      if (surveyRoute && times.some((t) => Math.round((t * 120) / stride) === frames))
        shots['route-' + String(frames).padStart(4, '0')] = renderer.domElement.toDataURL()
      if (p.sea?.zones?.busy) await p.sea.zones.pending
      if (!p.ride) stare(p, stress ? Number(provoke) : rate, stride / 120, n)
      if (stress)
        for (const b of p.sea.bodies)
          if (b.dock) excursionPeak = Math.max(excursionPeak, Math.abs(b.rig.dz))
      peak = Math.max(peak, p.stare)
      await yieldTask()
      spent += performance.now() - t
      frames++
    }
    if (p.death || p.time > (n === 2 ? 120 : 95))
      throw Error('blocked at ' + [p.x, p.s, p.y, p.time, p.stare])
  }
  const walk = async (x, s, slow = false) => {
    while (Math.hypot(x - p.x, s - p.s) > 0.04) {
      p.yaw = -Math.atan2(x - p.x, s - p.s)
      await step(true, slow)
    }
  }
  const jump = async (x, s) => {
    if (!p.grounded) throw Error('missing support at ' + p.s)
    p.buffer = 0.1
    await walk(x, s)
    while (!p.grounded) await step()
  }
  const go = async (s, x = 0, leap = false, slow = false) => {
    if (leap) {
      while (!p.grounded) await step()
      p.buffer = 0.1
    }
    // Do not spend the waypoint tolerance on the exit trigger.
    while (p.s < s - (s >= length ? 0 : 0.001)) {
      if (!p.ride) p.yaw = -Math.atan2(x - p.x, Math.max(0.35, s - p.s))
      await step(true, slow)
    }
  }
  // Hold an uninterrupted sampled gaze through the heave stage, then
  // break it just before the grab. Run the usual jumps in the receding surge.
  const heave = async () => {
    if (!stress) return
    provoke = true
    while (p.stare < 5.73) await step()
    provoke = false
    if (!(excursionPeak > 0.01)) throw Error('Surge did not reach a pontoon')
  }
  const path = (...types) => blocks.filter((b) => types.includes(b.type))
  try {
    p.pitch = n === 12 ? -0.48 : n === 8 ? -0.32 : n === 13 ? 0 : -0.19
    await step()
    if (n === 1) {
      await go(3)
      take('gate')
      await heave()
      for (const [i, x] of [0.3, 1.4, 0.4, -0.9, -1.5, -0.2].entries())
        await go(6.95 + i * 3.65, x, true)
      await go(length + 2, 0, true)
    }
    if (n === 2) {
      await go(3.8, -0.36)
      take('lanes')
      for (let i = 0; i < 10; i++) {
        const x = i % 2 ? 0.36 : -0.36
        await go(9.85 + 10 * i, x)
        if (i === 2) take('crossing', -0.93, 0)
        await go(13.65 + 10 * i, i === 9 ? 0 : -x, true)
        if (i === 2 && stress) {
          while (!p.grounded) await step()
          await heave()
        } else if (i === 2) {
          while (!p.grounded) await step()
          p.pitch = -1.03
          p.yaw = -0.69
          const start = p.time
          for (const [value, label] of [
            [1.8, 'notice'],
            [4, 'silence'],
            [5.25, 'rising'],
          ]) {
            while (p.stare < value) {
              await step()
              if (p.time - start > 26) throw Error('Gaze did not build at ' + p.stare)
            }
            take(label)
          }
          p.pitch = 0
          while (p.stare > 0) await step()
          p.pitch = -0.19
        }
      }
      await go(length + 2)
    }
    if (n === 3) {
      await go(2.9)
      await heave()
      for (let i = 0; i < 4; i++) await go(6.5 + i * 3.6, 0, true)
      take('floats', -0.48)
      for (const [s, x] of [
        [23.05, 0],
        [27.1, 0.45],
        [31.5, 0.5],
        [35.63, -0.2],
        [39.91, -0.98],
        [44.21, 0],
      ]) {
        await go(s, x, true)
        if (s === 23.05) take('toys', -0.71, 0)
      }
      await go(length + 2, 0, true)
    }
    if (n === 4) {
      await go(5.2)
      take('climb', 0)
      await heave()
      await go(9.2, 0.65, true)
      await go(13.2, 0, true)
      await go(17, 0, true)
      await go(49)
      take('tunnel')
      await go(60)
      take('glass')
      await go(length)
    }
    if (n === 5) {
      await walk(0, 4.6)
      take('gallery')
      const xs = [0, 0.91, -0.38, -0.92]
      for (let i = 0; i < 4; i++) {
        await walk(xs[i], 7.1 + 8 * i, true)
        if (i < 3) {
          await jump(xs[i], 10 + 8 * i)
          await jump(xs[i + 1], 13.7 + 8 * i)
        }
      }
      await jump(0, 35.1)
    }
    if (n === 6) {
      await walk(0, 3.6)
      take('pumps')
      for (const b of path('pad')) {
        while (!(b.x < 0 && b.s < b.s0 - 2.3 && b.x > -1.42)) await step()
        await jump(0, b.s0 - 3.1)
        while (b.s < b.s0) await step()
        if (b.s0 === 9) take('wake', -0.75, -0.25)
        while (b.s < b.s0 + 2.95) await step()
        await jump(0, b.s0 + 5.33)
      }
    }
    if (n === 7) {
      await walk(0, 3.65)
      take('lockers')
      for (const b of path('bench', 'bank', 'partition')) {
        await jump(b.x + (b.type === 'bank' ? 0.22 : 0), b.s)
        if (b.type === 'bank') for (let i = 0; i < 30; i++) await step()
      }
      await jump(0, 36.6)
    }
    if (n === 8) {
      take('shaft')
      for (const b of path('ledge')) {
        await jump(b.x, b.s)
        if (b.s > 26 && b.x > 7) take('oculus', -0.18, 0.74)
        if (b.s > 28 && b.x > 3) take('arms', -0.04, 0.78)
      }
      await jump(0, 2.6)
      await walk(0, -1.2)
    }
    if (n >= 9 && n <= 11) {
      await walk(0, 3.6)
      take('path')
      for (const b of path('marker', 'wash', 'refuge', 'shadow')) {
        if (b.type === 'wash')
          while (crest(p.time + 1.16, b.s) > 0.1 || crest(p.time + 1.5, b.s) > 0.16) await step()
        await jump(b.x, b.s)
        if (b.type === 'wash') await walk(b.x, b.s + 0.34)
        if (b.s >= 19 && b.s < 22) {
          take('middle', -0.38, 0)
          if (n === 9) take('mirror', 1.34, 0)
        }
      }
      await jump(0, length - 3.65)
    }
    if (n === 12) {
      await walk(0, 3.6)
      take('dive')
      for (const [i, b] of path('board').entries()) {
        await jump(b.x, b.s - 1.1)
        await walk(b.x, b.s + 1.3)
        if (i === 0) take('overlook', -1.06, -0.26)
        if (i === 2) take('below', -1.3, -0.47)
        if (i === 1 || i === 3) {
          if (i === 1) take('ladder', -0.9)
          while (!p.ladder) await step(true)
          while (p.ladder) await step()
          await walk(b.x, b.s + 3.35)
        }
      }
      await jump(0, length - 3.65)
    }
    if (n === 13) {
      take('bench')
      await walk(0, 7)
      while (p.door < 0.64) await step()
      take('threshold')
      await walk(0, 8.06)
      while (p.door < 10.8) await step()
      if (p.fade) throw Error('The ocean reveal ended early')
      take('ocean', -0.1)
      while (!atExit(p, n, length)) await step()
    }
    if (n >= 5 && n <= 12 && n !== 8) await walk(0, length + 2.1)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    const error = gl.getError()
    if (!atExit(p, n, length) || error)
      throw Error('exit or GL failure ' + [p.s, p.y, length, error])
    return {
      shots,
      seconds: +p.time.toFixed(1),
      gaps,
      excursionPeak: stress ? excursionPeak : undefined,
      reserve: Math.min(...margins),
      frames,
      fps: Math.round((frames * 1000) / spent),
      peak: +peak.toFixed(2),
    }
  } catch (e) {
    return { shots, error: e.message }
  }
}
