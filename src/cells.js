import * as T from 'three'

// Keep the offline meshopt triangle order (and therefore coplanar ties).
// Each leaf bounds a consecutive span of the original index buffer. Compact
// only on visibility changes. The camera, the two top captures, the shadow
// and both reflected cameras can have different active spans.
const matrix = new T.Matrix4()
const clip = new T.Frustum()
const box = new T.Box3()
const vertex = new T.Vector3()
// Allow the kiln height variation and the rounded outer edge, even
// at grazing incidence. The longest diagonal from the centre is <1.4 m.
export function seesCoping(eye, bed, shift, tilt) {
  const x = eye.x - bed.x - shift.x,
    z = eye.z - bed.z - shift.z
  const below = bed.y + shift.y + tilt.x * x + tilt.y * z - eye.y
  return below <= 0.035 * (Math.hypot(x, z) + 1.4)
}
// A camera may first need a partial list minutes after entry.
const reservations = new WeakMap()
export function reserveCells(geometry, cameras) {
  return reservations.get(geometry)?.(cameras) ?? []
}

export function partition(mesh, margin, batch = 192, angularGuard = 0) {
  const geometry = mesh.geometry
  const { position } = geometry.attributes
  const original = geometry.index
  if (!original || mesh.isInstancedMesh || original.count < 18000) return
  const source = original.array
  const guard = angularGuard ? 0.65 : batch === 96 ? 2 : 0.5
  const span = 3 * batch
  const count = Math.ceil(source.length / span)
  const cells = []
  for (let start = 0; start < source.length; start += span) {
    box.makeEmpty()
    const end = Math.min(start + span, source.length)
    for (let i = start; i < end; i++)
      box.expandByPoint(vertex.fromBufferAttribute(position, source[i]))
    const cell = box.clone().expandByVector(margin)
    // A bank sweeps the tail kilometres from the socket. Pad each leaf
    // by its own swept radius instead of rebuilding the entire draw list
    // every time a distant extremity moves by the linear guard distance.
    if (angularGuard) {
      const { min, max } = cell
      const radius = Math.hypot(
        Math.max(Math.abs(min.x), Math.abs(max.x)),
        Math.max(Math.abs(min.y), Math.abs(max.y)),
        Math.max(Math.abs(min.z), Math.abs(max.z)),
      )
      cell.expandByScalar(radius * angularGuard)
    }
    cells.push(cell)
  }
  const bounds = cells.reduce((all, b) => all.union(b), new T.Box3())
  const lists = new WeakMap()
  // Rewriting an index buffer the GPU may still be reading stalls Metal
  // for tens of ms. Rotate each view through three GPU buffers that share
  // one CPU array, so a rebuilt list never overwrites one in flight.
  function makeRing() {
    const array = new source.constructor(source.length)
    const slots = [0, 1, 2].map(() =>
      new T.BufferAttribute(array, 1).setUsage(T.DynamicDrawUsage),
    )
    return { array, slots, slot: 0 }
  }
  reservations.set(geometry, (cameras) => {
    const buffers = []
    for (const key of cameras) {
      if (lists.has(key)) continue
      const ring = makeRing()
      lists.set(key, { ring, index: ring.slots[0] })
      buffers.push(...ring.slots)
    }
    return buffers
  })
  mesh.onBeforeRender = function (renderer, scene, camera) {
    if (this !== mesh) return
    matrix
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(mesh.matrixWorld)
    // Three reuses the virtual water camera for each panel. Its clip
    // matrix changes between views, so retain a list per source view.
    const key = camera.cellKey ?? camera
    let list = lists.get(key)
    if (!list?.last) {
      list = {
        ring: list?.ring,
        index: list?.index,
        last: new T.Matrix4(),
        visible: new Uint8Array(count),
        length: 0,
        planes: new T.Frustum(),
        valid: false,
      }
      lists.set(key, list)
    } else if (list.floor === camera.cellFloor && list.last.equals(matrix)) {
      geometry.index = list.length === source.length || !list.length ? original : list.index
      geometry.setDrawRange(0, list.length)
      return
    }
    list.last.copy(matrix)
    list.floor = camera.cellFloor
    clip.setFromProjectionMatrix(matrix)
    // Only the submerged eye uses a world Y cutoff. Replace its distant
    // plane in local coordinates, retaining whole padded meshlets.
    if (camera.cellFloor != null) {
      const m = mesh.matrixWorld.elements
      clip.planes[4].setComponents(m[1], m[5], m[9], m[13] - camera.cellFloor).normalize()
    }
    // Bound the change of each plane equation over the actual mesh, even
    // for oblique projections with a corner at infinity. A nonnegative
    // minimum of old - new means the padded list still covers this view.
    if (list.valid) {
      let inside = true
      for (let i = 0; i < 6 && inside; i++) {
        const prev = list.planes.planes[i],
          next = clip.planes[i]
        const { x, y, z } = vertex.subVectors(prev.normal, next.normal)
        // |deltaNormal dot position| <= angularGuard * radius. The
        // constant term is separately covered by the linear guard.
        if (
          angularGuard &&
          prev.constant >= next.constant &&
          vertex.lengthSq() <= angularGuard * angularGuard
        )
          continue
        inside =
          prev.constant -
            next.constant +
            x * (x < 0 ? bounds.max.x : bounds.min.x) +
            y * (y < 0 ? bounds.max.y : bounds.min.y) +
            z * (z < 0 ? bounds.max.z : bounds.min.z) >=
          0
      }
      if (inside) {
        geometry.index = list.length === source.length || !list.length ? original : list.index
        geometry.setDrawRange(0, list.length)
        return
      }
    }
    for (const plane of clip.planes) plane.constant += guard
    list.planes.copy(clip)
    list.valid = true
    let firstChange = count
    for (let i = 0; i < count; i++) {
      const show = +clip.intersectsBox(cells[i])
      if (show !== list.visible[i]) {
        list.visible[i] = show
        if (firstChange === count) firstChange = i
      }
    }
    if (firstChange < count) {
      let length = 0
      for (let i = 0; i < count; i++)
        if (list.visible[i]) length += Math.min(span, source.length - i * span)
      list.length = length
      if (length && length < source.length) {
        const ring = (list.ring ??= makeRing())
        // Fill the reserved slot first, then rotate.
        if (list.written) ring.slot = (ring.slot + 1) % 3
        list.written = true
        const index = (list.index = ring.slots[ring.slot])
        let at = 0
        for (let i = 0; i < count;) {
          if (!list.visible[i]) {
            i++
            continue
          }
          const first = i++
          while (i < count && list.visible[i]) i++
          ring.array.set(source.subarray(first * span, i * span), at)
          at += (i - first) * span
        }
        index.clearUpdateRanges()
        index.addUpdateRange(0, length)
        index.needsUpdate = true
      }
    }
    geometry.index = list.length === source.length || !list.length ? original : list.index
    geometry.setDrawRange(0, list.length)
  }
}
