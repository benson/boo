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
  plugins: [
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
