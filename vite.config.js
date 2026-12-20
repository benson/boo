import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'

const versions = Object.fromEntries(
  readdirSync('public/assets')
    .filter((file) => file.endsWith('.glb') || file.startsWith('dermis'))
    .map((file) => [
      file,
      createHash('sha256')
        .update(readFileSync('public/assets/' + file))
        .digest('hex')
        .slice(0, 12),
    ]),
)
export default {
  base: '/boo/',
  build: {
    // Keep the stable renderer and the state catalog independently cacheable.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) return 'renderer'
          if (id.endsWith('/src/pipelines.json')) return 'pipeline-states'
        },
      },
    },
  },
  plugins: [
    {
      name: 'preload-shared-room-assets',
      apply: 'build',
      transformIndexHtml() {
        // These files are needed even on a direct jump to the Dry Room.
        return [
          'leviathan.glb',
          'leviathan-near.glb',
          'afterhours.glb',
          'corners.glb',
          'dermis.png',
          'dermis-far.png',
        ].map((name) => ({
          tag: 'link',
          injectTo: 'head',
          attrs: {
            rel: 'preload',
            as: 'fetch',
            crossorigin: 'anonymous',
            href:
              './assets/' + name + (name.endsWith('.glb') ? '.bin' : '') + '?v=' + versions[name],
          },
        }))
      },
    },
    {
      name: 'packed-models',
      apply: 'build',
      // Pages doesn't negotiate compression for GLBs. Meshopt's byte
      // streams (especially repeated tiles) still benefit from deflate.
      generateBundle() {
        for (const name of Object.keys(versions).filter((n) => n.endsWith('.glb'))) {
          this.emitFile({
            type: 'asset',
            fileName: 'assets/' + name + '.bin',
            source: gzipSync(readFileSync('public/assets/' + name), { level: 5 }),
          })
        }
      },
    },
  ],
  define: { __ASSET_VERSIONS__: JSON.stringify(versions) },
}
