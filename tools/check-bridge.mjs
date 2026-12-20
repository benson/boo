import { createServer } from 'vite'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const server = await createServer({
  configFile: false,
  plugins: [
    {
      name: 'feedback-fixture',
      resolveId(id) {
        if (id === '/fixture.js') return id
      },
      load(id) {
        if (id === '/fixture.js') return "import * as T from 'three';export default T"
      },
    },
  ],
  server: { host: '127.0.0.1', open: false, watch: null, hmr: false },
})
await server.listen()
const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--enable-gpu'] })
try {
  const page = await browser.newPage()
  await page.route('**/fixture', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  )
  await page.goto(server.resolvedUrls.local[0] + 'fixture')
  console.log(
    await page.evaluate(async () => {
      const { feedbackBridge } = await import('/src/feedback-bridge.js')
      const { default: T } = await import('/fixture.js')
      const r = new T.WebGLRenderer()
      r.setSize(512, 512)
      const device = await (await navigator.gpu.requestAdapter()).requestDevice()
      const stats = { asyncReads: 0, bytes: 0, submit: 0, apply: 0 }
      const b = feedbackBridge(device, stats)
      const target = new T.WebGLRenderTarget(48, 156, { type: T.HalfFloatType })
      const camera = new T.Camera()
      const mesh = new T.Mesh(
        new T.PlaneGeometry(2, 2),
        new T.ShaderMaterial({
          vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
          fragmentShader: 'void main(){gl_FragColor=vec4(gl_FragCoord.xy,-0.125,0.25);}',
        }),
      )
      mesh.frustumCulled = false
      r.setRenderTarget(target)
      r.render(mesh, camera)
      const result = new Uint16Array(48 * 156 * 4)
      const expected = new Uint16Array(result.length)
      r.readRenderTargetPixels(target, 0, 0, 48, 156, expected)
      const probes = []
      await new Promise((resolve, reject) => {
        setTimeout(() => reject(Error('timeout')), 3000)
        b.enqueue(r, 48, result, null, resolve)
        for (const w of [3, 5]) {
          const t = new T.WebGLRenderTarget(w, w)
          r.setRenderTarget(t)
          r.render(mesh, camera)
          const bytes = new Uint8Array(w * w * 4),
            reference = new Uint8Array(w * w * 4)
          r.readRenderTargetPixels(t, 0, 0, w, w, reference)
          b.enqueue(r, w, bytes, null, () =>
            probes.push(bytes.every((v, i) => i % 4 || v === reference[i])),
          )
        }
        b.flush(r, camera)
      })
      if (probes.length !== 2 || !probes.every(Boolean) || result.some((x, i) => x !== expected[i]))
        throw Error('GPU feedback mismatch')
      return { components: result.length, probes: 34, stats }
    }),
  )
} finally {
  await browser.close()
  await server.close()
}
