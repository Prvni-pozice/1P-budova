// batch.js — slučování hotového modelu do pár velkých meshů.
//
// Generátor staví po kvádrech: židle jsou tři, stůl pět, celkem přes tři tisíce
// meshů a každý se svým materiálem. Pro grafiku je to tři tisíce příkazů na
// snímek (a ještě jednou tolik do stínové mapy). Tady se po vygenerování sloučí
// všechno, co se už samo nehýbe — barva jde do vrcholů, takže materiálů
// zbude jen tolik, kolik je opravdu různých povrchů.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** Dva materiály se stejným klíčem se liší nejvýš barvou → jeden mesh. */
function surfaceKey(m) {
  if (m.map || m.normalMap || m.userData.keep) return m.uuid
  return [m.type, m.roughness, m.metalness, m.opacity, m.transparent, m.depthWrite, m.side,
    m.emissive?.getHex(), m.emissiveIntensity, m.userData.tag ?? ''].join('|')
}

const cache = new Map()
/** Materiál s barvou ve vrcholech; žije přes přegenerování jako sdílený. */
function vertexMat(m) {
  const key = surfaceKey(m)
  if (!cache.has(key)) {
    const c = m.clone()
    c.color.set(0xffffff)
    c.vertexColors = true
    c.userData = { ...m.userData, shared: true }
    cache.set(key, c)
  }
  return cache.get(key)
}

const _c = new THREE.Color()
function bake(mesh, inv, textured) {
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
  g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld))
  for (const k of Object.keys(g.attributes)) {
    // vlastní barvy vrcholů (stromy) musí zůstat, bez nich je mesh černý
    const own = textured ? ['uv', ...(mesh.material.vertexColors ? ['color'] : [])] : []
    if (!['position', 'normal', ...own].includes(k)) g.deleteAttribute(k)
  }
  if (!textured) {
    _c.copy(mesh.material.color)
    const n = g.attributes.position.count
    const a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) _c.toArray(a, i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  }
  return g
}

/**
 * Sloučí meshe pod `group`. `keyOf(mesh, topChild)` vrací klíč skupiny (např.
 * podlaží), nebo null = mesh se nechá být. `tag(merged, first, topChild)`
 * dostane výsledek a může na něj přenést userData.
 */
export function batchGroup(group, keyOf, tag = () => {}) {
  group.updateWorldMatrix(true, true)
  const inv = group.matrixWorld.clone().invert()
  const buckets = new Map()
  for (const top of [...group.children]) {
    top.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.material.isShaderMaterial) return
      const k = keyOf(o, top)
      if (k === null) return
      const id = `${k}#${surfaceKey(o.material)}#${o.castShadow}#${o.receiveShadow}#${o.renderOrder}`
      if (!buckets.has(id)) buckets.set(id, [])
      buckets.get(id).push([o, top])
    })
  }
  const made = []
  const oldGeo = new Set()
  const oldMat = new Set()
  for (const list of buckets.values()) {
    if (list.length < 2) continue
    const [first, top] = list[0]
    const textured = !!(first.material.map || first.material.normalMap || first.material.userData.keep)
    const parts = list.map(([o]) => bake(o, inv, textured))
    const geo = mergeGeometries(parts)
    parts.forEach((g) => g.dispose())
    if (!geo) continue
    const m = new THREE.Mesh(geo, textured ? first.material : vertexMat(first.material))
    m.castShadow = first.castShadow
    m.receiveShadow = first.receiveShadow
    m.renderOrder = first.renderOrder
    tag(m, first, top)
    for (const [o] of list) {
      oldGeo.add(o.geometry)
      if (!textured) oldMat.add(o.material)
      o.removeFromParent()
    }
    made.push(m)
  }
  // prázdné skupiny po rozebraných kusech pryč (dveře si nechaly křídlo)
  for (const top of [...group.children]) {
    let keep = false
    top.traverse((o) => { if (o.isMesh || o.isLine || o.isSprite || o.isPoints || o.isLight) keep = true })
    if (!keep) group.remove(top)
  }
  if (made.length) group.add(...made)
  for (const g of oldGeo) g.dispose()
  for (const m of oldMat) if (!m.userData.shared) m.dispose()
  return made
}

/**
 * Sloučí celý model haly. Zůstává samostatně jen to, co se hýbe, kliká nebo
 * otevírá: křídla dveří, schody a trampolíny (chodí se po nich), obrazy
 * (načítají si fotku), stropní desky a funkční bloky (tahají se v editaci).
 */
export function batchBuilding(built) {
  const g = built.groups
  const WALKED = new Set(['stairs', 'tramp', 'picture'])
  const inPivot = (o, top) => {
    for (let p = o; p && p !== top; p = p.parent) if (p === top.userData.doorPivot) return true
    return false
  }
  batchGroup(g.furniture, (o, top) => {
    if (WALKED.has(top.userData.item?.kind)) return null
    if (top.userData.doorPivot && inPivot(o, top)) return null
    return `L${top.userData.block?.level ?? 'x'}`
  }, (m, first, top) => { if (top.userData.block) m.userData.block = { level: top.userData.block.level } })

  batchGroup(g.partitions, (o) => `L${o.userData.level}`, (m, first) => { m.userData.level = first.userData.level })
  batchGroup(g.ground, (o) => `L${o.userData.block?.level ?? 'x'}`,
    (m, first) => { if (first.userData.block) m.userData.block = { level: first.userData.block.level } })
  batchGroup(g.structure, () => 's')
  batchGroup(g.site, (o) => (o.userData.keep ? null : 's'))
  for (const svc of Object.values(built.mepByService)) batchGroup(svc, () => 's')

  // Vesnička otevírá každou buňku zvlášť podle její polohy → obálka zůstává.
  const village = !!built.cutSpec?.noInside
  // Obálka: průhlednost řídí cutaway podle vnější normály, takže se smí
  // sloučit jen díly se stejnou normálou a základní průhledností.
  const wallKey = (o) => {
    const n = o.userData.outward
    if (village || !built.walls.includes(o) || !n || o.userData.binary || o.material.map) return null
    return `${n.x},${n.y},${n.z}|${o.userData.baseOpacity ?? 1}`
  }
  const onWall = (m, first) => {
    m.material = m.material.clone()          // cutaway mění průhlednost jen téhle stěně
    m.material.userData = { ...m.material.userData, shared: false }
    m.userData.outward = first.userData.outward
    m.userData.baseOpacity = first.userData.baseOpacity
    m.name = first.name
    made.push(m)
  }
  const made = []
  for (const grp of [g.shell, g.glass]) {
    batchGroup(grp, (o) => (built.walls.includes(o) ? wallKey(o) : 'pevne'), (m, first) => {
      if (built.walls.includes(first)) onWall(m, first)
    })
  }
  built.walls = [...built.walls.filter((w) => w.parent), ...made]
}
