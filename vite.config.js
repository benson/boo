import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'

const versions = Object.fromEntries(
  readdirSync('public/assets')
    .filter((file) => file.endsWith('.glb') || file === 'dermis.png')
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
  define: { __ASSET_VERSIONS__: JSON.stringify(versions) },
}
