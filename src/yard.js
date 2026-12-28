// yard.js — AREÁL variant na pozemku (E a F): pozemek, dvůr, doky a rampa.
//
// U variant A–C je venkovní část kulisa (pár stání před halou). Tady je
// půlka zadání: budova se usazuje na konkrétní parcelu, drží odstupy
// a musí kolem sebe nechat tolik místa, aby se kamion otočil a zacouval
// do doku. Proto je celý areál v spec.site a kreslí se odsud.
//
// KÓTOVÁNÍ VÝŠEK
//   ±0,000   podlaha skladu i kanceláří = rostlý terén, ulice, parkoviště
//   −1,200   manipulační plocha (dvůr) před doky a otočka za budovou
// Rozdíl 1,20 m je výška ložné plochy návěsu — vrata skladu tak vycházejí
// přímo do návěsu přes vyrovnávací můstek. Dvůr se kvůli tomu hloubí
// a po obvodu drží opěrné zdi; sjezd z ulice řeší rampa ve sklonu 7,7 %.

import * as THREE from 'three'
import { labelSprite } from './building.js'
import { sharedMat, worldUV, rng } from './textures.js'
import { treeKinds, treeMat } from './env.js'
import { TRACTOR, TRAILER, RIG_LENGTH, exitPath } from './truck.js'

const mat = (c, o = 1) => {
  const m = new THREE.MeshStandardMaterial({
    color: c, roughness: 0.9, transparent: o < 1, opacity: o, depthWrite: o > 0.9,
  })
  m.userData.shared = true
  return m
}

/**
 * Trávník s dírou pro zapuštěný dvůr. Kdyby se travnatá rovina nechala
 * celistvá, zakryla by manipulační plochu, která je pod ní — model by
 * tvářil, že dvůr není. Komplement se skládá zametacím algoritmem přes
 * osu x, takže funguje pro libovolný počet obdélníků dvora.
 */
export function groundPatches(yard, box = 1300) {
  if (!yard.length) return [{ x0: -box, x1: box, z0: -box, z1: box }]
  const xs = [...new Set([-box, box, ...yard.flatMap((r) => [r.x0, r.x1])])].sort((a, b) => a - b)
  const out = []
  for (let i = 0; i < xs.length - 1; i++) {
    const [x0, x1] = [xs[i], xs[i + 1]]
    if (x1 - x0 < 1e-6) continue
    const xm = (x0 + x1) / 2
    const covered = yard.filter((r) => r.x0 < xm && r.x1 > xm)
      .map((r) => [r.z0, r.z1]).sort((a, b) => a[0] - b[0])
    let cur = -box
    for (const [a, b] of covered) {
      if (a > cur) out.push({ x0, x1, z0: cur, z1: a })
      cur = Math.max(cur, b)
    }
    if (cur < box) out.push({ x0, x1, z0: cur, z1: box })
  }
  return out
}

/** Terén pod modelem — jedna rovina, nebo díravý trávník kolem dvora. */
export function buildGround(S, group, grassMat) {
  // zapuštěná rampa čelního doku: trávník by ji zakryl stejně jako dvůr
  const B = S.bay
  const yard = [...(S.site?.yard ?? []),
    ...(B ? [{ x0: B.ramp[0], x1: B.x1, z0: Math.min(...B.south.map((p) => p[1])), z1: northEdge(B) }] : [])]
  for (const p of groundPatches(yard)) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.x1 - p.x0, p.z1 - p.z0), grassMat)
    m.rotation.x = -Math.PI / 2
    // UV v metrech podle světa; rovina je otočená, takže se počítají ručně
    const uv = m.geometry.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.x0 + uv.getX(i) * (p.x1 - p.x0), -p.z1 + uv.getY(i) * (p.z1 - p.z0))
    m.position.set((p.x0 + p.x1) / 2, -0.02, (p.z0 + p.z1) / 2)
    m.receiveShadow = true
    group.add(m)
  }
  // rampa svůj obdélník nevyplní celý — zbytek mezi ní a budovou je zase trávník
  if (B) group.add(worldUV(flatPoly([...B.north, [B.x1, northEdge(B)], [B.x1, S.depth], [0, S.depth]], grassMat, () => -0.02)))
}

/** Vodorovná plocha z bodů [x, z]; yOf(x, z) ji umí sklonit. */
function flatPoly(pts, material, yOf = () => 0) {
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))))
  g.rotateX(-Math.PI / 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, yOf(p.getX(i), p.getZ(i)))
  g.computeVertexNormals()
  const m = new THREE.Mesh(g, material)
  m.receiveShadow = true
  return m
}

/** Klín pod rampou: nahoře 0, dole −h, délka len podél osy x. */
function wedge(len, h, t, material) {
  const sh = new THREE.Shape()
  sh.moveTo(0, 0)
  sh.lineTo(len, 0)
  sh.lineTo(len, -h)
  sh.closePath()
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false })
  g.translate(0, 0, -t / 2)
  return new THREE.Mesh(g, material)
}

const wheel = (r, w, m) => {
  const g = new THREE.CylinderGeometry(r, r, w, 20)
  g.rotateX(Math.PI / 2)
  return new THREE.Mesh(g, m)
}

/** Osobní auto 4,4 m: bok jako profil vytažený do šířky, předek míří na +X. */
export function carModel(color) {
  const g = new THREE.Group()
  const paint = mat(color); paint.roughness = 0.28; paint.metalness = 0.35
  const glass = mat(0x141b21); glass.roughness = 0.06; glass.metalness = 0.6
  const tyre = mat(0x17181a)
  const prism = (pts, w, m) => {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))
    const e = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2 })
    e.translate(0, 0, -w / 2)
    g.add(new THREE.Mesh(e, m))
  }
  prism([[-2.12, 0.32], [2.08, 0.32], [2.12, 0.66], [1.2, 0.86], [-1.95, 0.92], [-2.14, 0.72]], 1.62, paint)
  prism([[1.0, 0.88], [0.28, 1.33], [-1.2, 1.36], [-1.88, 0.92]], 1.36, glass)
  prism([[0.2, 1.34], [-1.12, 1.37], [-1.12, 1.41], [0.16, 1.38]], 1.3, paint)
  for (const x of [1.32, -1.3]) for (const s of [-1, 1]) {
    const w = wheel(0.32, 0.22, tyre)
    w.position.set(x, 0.32, s * 0.78)
    g.add(w)
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  return g
}

/**
 * Souprava 16,65 m. Lokální osa +X míří DOPŘEDU, počátek je zadní hrana
 * návěsu na vozovce. Rozměry jsou z truck.js, aby model i vlečná křivka
 * mluvily o stejném autě. Tahač je samostatná skupina s počátkem na hnací
 * nápravě — na rampě se naklání nezávisle na návěsu.
 */
export function truckModel() {
  const g = new THREE.Group()
  const body = mat(0xe9ebee); body.roughness = 0.45
  const paint = mat(0xc8551f); paint.roughness = 0.35; paint.metalness = 0.2
  const chassis = mat(0x2a2d31)
  const tyre = mat(0x17181a)
  const glass = mat(0x1c2a35); glass.roughness = 0.08; glass.metalness = 0.6
  const lamp = mat(0xfff2cf); lamp.emissive.set(0xffe2a0); lamp.emissiveIntensity = 0.6
  const red = mat(0x8c1512); red.emissive.set(0xff2a1a); red.emissiveIntensity = 0.5
  const put = (to, w, h, d, m, x, y, z = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    b.position.set(x, y, z)
    to.add(b)
    return b
  }
  const L = TRAILER.rear + TRAILER.kingpinToAxles + TRAILER.front
  put(g, L, 2.78, TRAILER.w, body, L / 2, 2.61)                 // skříň, ložná plocha 1,20
  put(g, L, 0.16, TRAILER.w - 0.04, chassis, L / 2, 1.13)
  put(g, L + 0.01, 0.12, TRAILER.w + 0.01, paint, L / 2, 1.45)  // pruh po boku
  for (const s of [-1, 1]) {
    put(g, 0.03, 2.6, 1.2, chassis, 0, 2.6, s * 0.62)           // zadní vrata
    put(g, 0.05, 0.14, 0.35, red, -0.01, 1.0, s * 1.0)
    put(g, 5.2, 0.55, 0.05, chassis, 7.3, 0.72, s * 1.2)        // boční zábrana
  }
  for (const dx of [-1.31, 0, 1.31]) for (const s of [-1, 1]) {
    const w = wheel(0.5, 0.36, tyre)
    w.position.set(TRAILER.rear + dx, 0.5, s * 1.05)
    g.add(w)
  }
  const t = new THREE.Group()
  t.position.x = TRAILER.rear + TRAILER.kingpinToAxles - TRACTOR.kingpin
  const nose = TRACTOR.wheelbase + TRACTOR.front
  const cabL = 2.25
  put(t, nose + TRACTOR.rear - 0.1, 0.25, 0.95, chassis, (nose - TRACTOR.rear) / 2, 0.85)
  put(t, cabL, 2.5, 2.48, paint, nose - cabL / 2, 2.05)
  put(t, cabL - 0.35, 0.5, 2.3, paint, nose - cabL / 2 - 0.17, 3.5)
  put(t, 0.04, 0.95, 2.2, glass, nose + 0.005, 2.55)
  for (const s of [-1, 1]) {
    put(t, 0.95, 0.75, 0.03, glass, nose - 0.75, 2.55, s * 1.245)
    put(t, 0.05, 0.22, 0.42, lamp, nose + 0.01, 0.95, s * 0.92)
    put(t, 0.12, 0.6, 0.22, chassis, nose - 0.1, 2.6, s * 1.42) // zrcátko
    put(t, 1.5, 0.6, 0.5, chassis, 2.0, 0.75, s * 0.95)         // nádrž
  }
  put(t, 0.05, 0.75, 2.3, chassis, nose + 0.01, 1.35)           // maska
  for (const x of [0, TRACTOR.wheelbase]) for (const s of [-1, 1]) {
    const w = wheel(0.5, x ? 0.32 : 0.56, tyre)
    w.position.set(x, 0.5, s * (x ? 1.08 : 0.96))
    t.add(w)
  }
  g.add(t)
  g.userData.tractor = t
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  return g
}

export function buildYard(S, groups, siteMat, solids = []) {
  const P = S.site
  const drop = P.dockDrop ?? 0
  const yardY = -drop
  const add = (m, shadow = true) => {
    m.receiveShadow = true
    if (shadow) m.castShadow = true
    groups.site.add(m)
    return m
  }

  const asphalt = sharedMat('asphalt')
  const concrete = sharedMat('slab')
  const kerb = mat(0x6f7276)
  const paint = mat(0xd8d2b8)
  const steel = mat(0x6f7680)
  const rubber = mat(0x24262a)

  // ---------------------------------------------------- zpevněné plochy
  const PAVE = { asphalt, paving: sharedMat('paving'), deck: sharedMat('wood') }
  for (const p of P.paving) {
    if (p.poly) {
      groups.ground.add(worldUV(flatPoly(p.poly, PAVE[p.mat] ?? asphalt, () => 0.035)))
      continue
    }
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(p.x1 - p.x0, 0.04, p.z1 - p.z0), PAVE[p.mat] ?? asphalt)
    m.position.set((p.x0 + p.x1) / 2, 0.015, (p.z0 + p.z1) / 2)
    m.receiveShadow = true
    groups.ground.add(worldUV(m))                  // po zpevněných plochách se chodí
  }
  for (const b of P.bays) {
    const bx0 = b.x0 ?? P.parkX0
    const bx1 = b.x1 ?? P.parkX1
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(bx1 - bx0 - 0.1, b.bf ? 0.05 : 0.04, b.z1 - b.z0 - 0.12),
      b.bf ? siteMat(0x2f6fa8) : siteMat(0x565656))
    m.position.set((bx0 + bx1) / 2, b.bf ? 0.03 : 0.02, (b.z0 + b.z1) / 2)
    m.receiveShadow = true
    groups.site.add(m)
  }

  // ------------------------------------------------- zapuštěná plocha dvora
  // Betonová deska na kótě −1,20; snese kolo návěsu, proto beton a ne asfalt.
  for (const r of P.yard) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(r.x1 - r.x0, 0.06, r.z1 - r.z0), concrete)
    m.position.set((r.x0 + r.x1) / 2, yardY + 0.03, (r.z0 + r.z1) / 2)
    m.receiveShadow = true
    groups.ground.add(worldUV(m))
  }

  // opěrné zdi — všude, kde dvůr sousedí s rostlým terénem
  for (const w of P.retaining ?? []) {
    const len = Math.hypot(w.x1 - w.x0, w.z1 - w.z0)
    const along = Math.abs(w.x1 - w.x0) > Math.abs(w.z1 - w.z0)
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(along ? len : 0.3, drop, along ? 0.3 : len), kerb)
    m.position.set((w.x0 + w.x1) / 2, yardY + drop / 2, (w.z0 + w.z1) / 2)
    add(m)
  }

  // ---------------------------------------------------------------- rampa
  // Sjezd z ulice na kótu dvora. Klesá se s rostoucím x (tedy k západu),
  // proto je úhel záporný — stejná konvence jako u venkovního schodiště.
  const R = P.ramp
  if (R) {
    const rl = R.x1 - R.x0
    const rw = R.z1 - R.z0
    const slope = Math.atan2(drop, rl)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(rl, drop), 0.12, rw), asphalt)
    deck.position.set((R.x0 + R.x1) / 2, -drop / 2, (R.z0 + R.z1) / 2)
    deck.rotation.z = -slope
    deck.receiveShadow = true
    groups.ground.add(worldUV(deck))
    for (const z of [R.z0, R.z1]) {
      const w = wedge(rl, drop, 0.3, kerb)
      w.position.set(R.x0, 0, z)
      w.castShadow = true
      groups.site.add(w)
    }
  }

  // ------------------------------------------------------------------ doky
  // Každý dok: nárazníky, vyrovnávací můstek, těsnicí límec kolem vrat
  // a vodicí pruh na desce, podle kterého řidič couvá.
  const dw = P.door?.width
  for (const d of P.docks) {
    for (const s of [-1, 1]) {
      const bmp = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, 0.22), rubber)
      bmp.position.set(d.x + s * (dw / 2 + 0.35), -0.35, -0.11)
      add(bmp)
    }
    // vyrovnávací můstek — sklopná deska z prahu vrat do návěsu
    const lev = new THREE.Mesh(new THREE.BoxGeometry(dw - 0.2, 0.08, 1.8), steel)
    lev.position.set(d.x, -0.06, -0.95)
    lev.rotation.x = -0.06
    add(lev)
    // těsnicí límec kolem otvoru
    for (const [w, h, ox, oy] of [
      [0.35, P.door.height, -(dw / 2 + 0.18), P.door.height / 2],
      [0.35, P.door.height, dw / 2 + 0.18, P.door.height / 2],
      [dw + 0.7, 0.35, 0, P.door.height + 0.18],
    ]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.45), rubber)
      c.position.set(d.x + ox, oy, -0.24)
      add(c)
    }
    // vodicí pruhy na desce dvora
    for (const s of [-1, 1]) {
      const ln = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.02, 17), paint)
      ln.position.set(d.x + s * 1.75, yardY + 0.07, -8.6)
      groups.site.add(ln)
    }
    const l = labelSprite(d.name, `práh ${drop.toFixed(2).replace('.', ',')} m nad dvorem`)
    l.position.set(d.x, 4.6, -2.2)
    groups.labels.add(l)
  }

  // únikové schodiště ze skladu do dvora (dveře jsou 1,20 m nad deskou)
  const ES = P.escapeStair
  if (ES) {
    for (let i = 0; i < 6; i++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 0.3), steel)
      st.position.set(ES.x, -0.1 - i * 0.2, -0.2 - i * 0.3)
      add(st)
    }
    const land = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 1.2), steel)
    land.position.set(ES.x, yardY + 0.15, -2.6)
    add(land)
  }

  // -------------------------------------------------------------- souprava
  // Obrys návěsové soupravy 16,5 m zacouvané do prostředního doku — je z něj
  // vidět, kolik z 24 m manipulační hloubky opravdu spotřebuje.
  if (P.docks.length) {
    const dock2 = P.docks[Math.floor(P.docks.length / 2)]
    const rig = truckModel()
    rig.position.set(dock2.x, yardY, -0.15)
    rig.rotation.y = Math.PI / 2                  // předek k jihu (−z)
    groups.site.add(rig)
    solids.push({ x: dock2.x, z: -0.15 - RIG_LENGTH / 2, hx: 1.5, hz: RIG_LENGTH / 2 + 0.2, yBase: yardY, yTop: yardY + 4 })
    const free = -P.yard[0].z0 - RIG_LENGTH - 0.15
    const tl = labelSprite('Souprava 16,65 m',
      `zacouvaná do doku — před ní zbývá ${free.toFixed(1).replace('.', ',')} m`)
    tl.position.set(dock2.x, 5.6, -13.8)
    groups.labels.add(tl)
  }

  // ------------------------------------------------------- vlečná křivka
  const T = P.turning
  if (T) {
    const pts = []
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2
      pts.push(new THREE.Vector3(T.x + Math.cos(a) * T.d / 2, yardY + 0.09, T.z + Math.sin(a) * T.d / 2))
    }
    const circle = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineDashedMaterial({ color: 0xffd54f, dashSize: 1.0, gapSize: 0.7 }))
    circle.computeLineDistances()
    groups.site.add(circle)
    const l = labelSprite(`Otočka Ø ${T.d} m`, 'souprava se otáčí na plochu za budovou')
    l.position.set(T.x, yardY + 3.4, T.z)
    groups.labels.add(l)
  }

  // ------------------------------------------------------------- vybavení
  if (P.binstore) {
    const bins = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.25, 1.1), siteMat(0x5a6169))
    bins.position.set(P.binstore.x, 0.63, P.binstore.z)
    add(bins)
  }
  if (P.retentionTank) {
    const r = P.retentionTank
    const t = new THREE.Mesh(new THREE.BoxGeometry(r.w, 0.1, r.d), siteMat(0x3f6f8f, 0.5))
    t.position.set(r.x, 0.05, r.z)
    groups.site.add(t)
  }
  ;(P.trees ?? []).forEach(([tx, tz], i) => {
    const tr = new THREE.Mesh(treeKinds()[0].clone(), treeMat())
    tr.position.set(tx, 0, tz)
    tr.rotation.y = i * 2.1
    tr.scale.setScalar(0.92 + (i % 3) * 0.09)
    add(tr).receiveShadow = false      // koruna by se zastínila sama do černa
  })

  // ------------------------------------------------ silnice a zaparkovaná auta
  if (P.road) {
    // skutečný pás silnice a točny mezi parcelami (katastr); za posledním
    // bodem pokračuje jen kulisa, aby silnice nekončila v louce
    groups.site.add(worldUV(flatPoly(P.road.poly, asphalt, () => 0.025)))
    const [a, b] = [P.road.poly[P.road.poly.length - 1], P.road.poly[0]]
    const far = ([x, z]) => [x - 44, z - 156]
    groups.site.add(worldUV(flatPoly([b, a, far(a), far(b)], asphalt, () => 0.025)))
    const T2 = P.turnaround
    const cz = (v) => String(v).replace('.', ',')
    const l = labelSprite(`Točna Ø ${cz(T2.d)} m`, `podle katastru, pás silnice ${cz(P.road.width)} m`)
    l.position.set(T2.x, 1.6, T2.z)
    groups.labels.add(l)
  } else {
    const road = new THREE.Mesh(new THREE.BoxGeometry(7, 0.04, 420), asphalt)
    road.position.set(P.parcel.x0 - 3.5, 0.005, 0)
    road.receiveShadow = true
    groups.site.add(worldUV(road))
    for (let z = -200; z < 200; z += 9) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.01, 3), paint)
      dash.position.set(P.parcel.x0 - 3.5, 0.031, z)
      dash.receiveShadow = true
      groups.site.add(dash)
    }
  }
  const pick = rng(7)
  const PAINT = [0xd9dcdf, 0x23282e, 0x7d2a24, 0x34506e, 0x8c9298, 0xe7e4dc]
  for (const b of P.bays) {
    if (b.bf || pick() < 0.4) continue
    const x0 = b.x0 ?? P.parkX0
    const x1 = b.x1 ?? P.parkX1
    const c = carModel(PAINT[Math.floor(pick() * PAINT.length)])
    c.position.set((x0 + x1) / 2, 0.04, (b.z0 + b.z1) / 2)
    // auto stojí podél delší strany stání
    c.rotation.y = (x1 - x0 > b.z1 - b.z0 ? 0 : Math.PI / 2) + (pick() < 0.5 ? Math.PI : 0)
    groups.site.add(c)
  }

  // ------------------------------------------------------------ plot a brány
  const meshFence = new THREE.MeshStandardMaterial({
    color: 0x8a9199, roughness: 0.55, metalness: 0.5, transparent: true, opacity: 0.45, depthWrite: false,
  })
  meshFence.userData.shared = true
  const postMat = mat(0x565b61)
  const B = P.parcel
  const run = (from, to, fx, fz, skips = []) => {
    const segs = []
    let cur = from
    for (const [g0, g1] of [...skips].sort((a, b) => a[0] - b[0])) {
      if (g0 > cur + 0.1) segs.push([cur, g0])
      cur = Math.max(cur, g1)
    }
    if (cur < to - 0.1) segs.push([cur, to])
    for (const [f, g] of segs) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(
        Math.abs(fx(g) - fx(f)) || 0.05, 1.6, Math.abs(fz(g) - fz(f)) || 0.05), meshFence)
      rail.position.set(fx((f + g) / 2), 0.85, fz((f + g) / 2))
      groups.site.add(rail)
      for (let q = f + 0.2; q < g; q += 3) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.7, 0.08), postMat)
        post.position.set(fx(q), 0.85, fz(q))
        groups.site.add(post)
      }
    }
  }
  if (P.fence) {
    // skutečný tvar pozemku: plot jde po lomových bodech, i šikmo
    for (const line of P.fence) for (let i = 1; i < line.length; i++) {
      const [[xa, za], [xb, zb]] = [line[i - 1], line[i]]
      const len = Math.hypot(xb - xa, zb - za)
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 1.6, 0.05), meshFence)
      rail.position.set((xa + xb) / 2, 0.85, (za + zb) / 2)
      rail.rotation.y = -Math.atan2(zb - za, xb - xa)
      groups.site.add(rail)
      const n = Math.ceil(len / 3)
      for (let k = 0; k <= n; k++) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.7, 0.08), postMat)
        post.position.set(xa + ((xb - xa) * k) / n, 0.85, za + ((zb - za) * k) / n)
        groups.site.add(post)
      }
    }
  } else {
    const gateGaps = (P.gates ?? []).map((g) => [g.z0, g.z1])
    run(B.z0, B.z1, () => B.x0, (q) => q, gateGaps)            // východ — ulice
    run(B.z0, B.z1, () => B.x1, (q) => q)                      // západ
    run(B.x0, B.x1, (q) => q, () => B.z0)                      // jih
    run(B.x0, B.x1, (q) => q, () => B.z1)                      // sever
  }

  // ------------------------------------------------------------- popisky
  const w = B.x1 - B.x0
  const dp = B.z1 - B.z0
  const plot = B.poly
    ? labelSprite(`Pozemek ${B.area.toLocaleString('cs-CZ')} m²`, 'parcela 2360/110, tvar podle katastru')
    : labelSprite(`Pozemek ${w} × ${dp} m`, `${(w * dp).toLocaleString('cs-CZ')} m² · parcela 2360/110`)
  plot.position.set(B.poly ? 34 : B.x0 + 1, 2.4, B.poly ? B.z1 + 2 : B.z1 + 5)
  groups.labels.add(plot)
  if (P.yard.length) {
    const apron = labelSprite('Manipulační plocha −1,20', `hloubka ${(0 - P.yard[0].z0).toFixed(0)} m před doky`)
    apron.position.set(24, yardY + 3.2, -18)
    groups.labels.add(apron)
  }
  if (R) {
    const rl = R.x1 - R.x0
    const rl2 = labelSprite(`Rampa ${((drop / rl) * 100).toFixed(1).replace('.', ',')} %`,
      `${rl.toFixed(1).replace('.', ',')} m na ${drop.toFixed(2).replace('.', ',')} m`)
    rl2.position.set((R.x0 + R.x1) / 2, 2.6, (R.z0 + R.z1) / 2)
    groups.labels.add(rl2)
  }
}

/** Kde rampa začíná klesat: v pruhu k doku rovná čára, severněji hranice u ulice. */
function streetX(B, z) {
  const i = B.street.findIndex((p) => p[1] >= z)
  if (i === 0) return B.ramp[0]
  const [[xa, za], [xb, zb]] = i < 0 ? B.street.slice(-2) : [B.street[i - 1], B.street[i]]
  return xa + ((xb - xa) * (z - za)) / (zb - za)
}

/** Úroveň rampy čelního doku v místě x, z — klesá rovnoměrně od ulice k budově. */
export function rampY(B, x, z = B.axis) {
  const r0 = streetX(B, z)
  return -B.drop * Math.min(1, Math.max(0, (x - r0) / (B.ramp[1] - r0)))
}

/** Nejsevernější místo rampy (rozšíření k točně). */
const northEdge = (B) => Math.max(...B.north.map((p) => p[1]))

/** Půdorys venkovní části rampy, body [x, z] po obvodu. */
export const rampPoly = (B) => [...B.south,
  ...B.street.filter((p) => p[1] < northEdge(B)), ...[...B.north].reverse()]

/**
 * ČELNÍ DOK (varianta F): rampa podél severní hranice klesá od ulice k budově
 * a záď návěsu zajede jen kousek pod střechu, k hraně podlahy skladu.
 * Rozměry a rezervy počítá truck.js.
 */
export function buildBay(S, groups, walls, solids) {
  const B = S.bay
  const slope = Math.atan2(B.drop, B.ramp[1] - B.ramp[0])
  const gw = B.z1 - B.z0
  const concrete = sharedMat('slab')
  const kerb = mat(0x8a8c8a)
  const steel = mat(0x6f7680); steel.metalness = 0.5; steel.roughness = 0.5
  const rubber = mat(0x1f2124)
  const yellow = mat(0xe8b21c)
  const add = (to, geo, m, x, y, z) => {
    const o = new THREE.Mesh(geo, m)
    o.position.set(x, y, z)
    o.receiveShadow = true
    o.castShadow = true
    to.add(o)
    return o
  }
  const Box = (a, b, c) => new THREE.BoxGeometry(a, b, c)

  // sjezd: venku podle stopy soupravy, uvnitř jen výřez na šířku vrat
  const y = (x, z) => rampY(B, x, z)
  groups.ground.add(worldUV(flatPoly(rampPoly(B), concrete, y)))
  groups.ground.add(worldUV(flatPoly([[0, B.z0], [0, B.z1], [B.x1, B.z1], [B.x1, B.z0]].reverse(), concrete, (x) => y(x))))

  // Opěrná stěna mezi dvěma body půdorysu: shora rovná, dole kopíruje sjezd.
  // Tloušťka jde ven z rampy (nx, nz = normála ven).
  const wall = ([xa, za], [xb, zb], nx, nz, top = 0.06) => {
    const g = Box(1, 1, 1)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const k = p.getX(i) + 0.5
      const out = (p.getZ(i) + 0.5) * 0.25
      const x = xa + (xb - xa) * k
      p.setXYZ(i, x + nx * out, p.getY(i) > 0 ? top : y(x, za + (zb - za) * k) - 0.15, za + (zb - za) * k + nz * out)
    }
    g.computeVertexNormals()
    const m = kerb.clone()
    m.side = THREE.DoubleSide
    m.userData.shared = true
    add(groups.site, g, m, 0, 0, 0)
  }
  for (const [line, out] of [[B.south, -1], [B.north, 1]]) {
    for (let i = 1; i < line.length; i++) {
      const [[xa, za], [xb, zb]] = [line[i - 1], line[i]]
      const len = Math.hypot(xb - xa, zb - za)
      wall([xa, za], [xb, zb], (out * (zb - za)) / len, (out * (xa - xb)) / len)
    }
  }
  const nz0 = B.north[0][1]                                  // severní hrana rampy u budovy
  wall([0.02, B.z1], [0.02, nz0], 1, 0, 0)               // základ průčelí vedle vrat
  wall([0, B.z0], [B.x1, B.z0], 0, -1, -0.005)
  wall([0, B.z1], [B.x1, B.z1], 0, 1, -0.005)
  wall([B.x1, B.z0], [B.x1, B.z1], 1, 0, -0.005)

  // zábradlí, kde je sráz přes půl metru
  const deep = B.ramp[0] + 0.5 / Math.tan(slope)
  const rail = (line, out) => {
    for (let i = 1; i < line.length; i++) {
      const [[xa, za], [xb, zb]] = [line[i - 1], line[i]]
      if (xa <= deep) break
      const k = xb < deep ? (deep - xa) / (xb - xa) : 1        // u ulice, kde je mělko, zábradlí končí
      const [x1, z1] = [xa + (xb - xa) * k, za + (zb - za) * k]
      const len = Math.hypot(x1 - xa, z1 - za)
      const off = out * 0.14
      for (const h of [0.55, 1.1]) {
        add(groups.site, Box(len, 0.05, 0.05), steel, (xa + x1) / 2, h, (za + z1) / 2 + off).rotation.y = -Math.atan2(z1 - za, x1 - xa)
      }
      const n = Math.max(1, Math.round(len / 1.5))
      for (let q = 0; q <= n; q++) add(groups.site, Box(0.06, 1.1, 0.06), steel, xa + ((x1 - xa) * q) / n, 0.55, za + ((z1 - za) * q) / n + off)
    }
  }
  rail([[-0.1, B.south[0][1]], ...B.south.slice(1)], -1)
  rail([[-0.1, nz0], ...B.north.slice(1)], 1)

  // žlab před vraty a na dně u nárazníků — voda z celé rampy teče k budově
  for (const x of [-0.35, B.rear - 0.12]) {
    add(groups.site, Box(0.22, 0.03, gw - 0.1), rubber, x, y(x) + 0.004, (B.z0 + B.z1) / 2).castShadow = false
  }
  // vodicí pruhy, podle kterých řidič couvá
  for (const s of [-1, 1]) {
    const len = 9
    const ln = add(groups.site, Box(len, 0.012, 0.12), yellow, -len / 2, y(-len / 2) + 0.008, B.axis + s * 1.55)
    ln.rotation.z = -slope
    ln.castShadow = false
  }

  // hrana skladu: nárazníky, výstražný pruh a vyrovnávací můstek do návěsu
  for (const s of [-1, 1]) add(groups.site, Box(B.x1 - B.rear, 0.5, 0.3), rubber, (B.x1 + B.rear) / 2, -0.33, B.axis + s * 1.1)
  add(groups.site, Box(0.12, 0.012, gw), yellow, B.x1 + 0.08, 0.048, (B.z0 + B.z1) / 2).castShadow = false
  add(groups.site, Box(1.9, 0.05, 2.1), steel, B.x1 + 0.35, 0.07, B.axis).castShadow = false

  // vrata v průčelí: rám, list vytažený pod překlad a límec, který obepne návěs
  for (const z of [B.z0 - 0.05, B.z1 + 0.05]) add(groups.site, Box(0.12, B.gateH, 0.1), yellow, -0.05, B.gateH / 2, z)
  const leaf = add(groups.shell, Box(0.06, 0.3, gw), mat(0x9aa3ad), S.wall / 2 + 0.12, B.gateH - 0.1, (B.z0 + B.z1) / 2)
  leaf.material = leaf.material.clone()
  leaf.userData.outward = new THREE.Vector3(-1, 0, 0)
  walls.push(leaf)
  const side = gw / 2 - TRAILER.w / 2 + 0.04
  const low = y(0)
  for (const s of [-1, 1]) {
    add(groups.site, Box(0.12, B.gateH - low, side), rubber, 0.08, (B.gateH + low) / 2, B.axis + s * (gw / 2 - side / 2))
  }
  const roofTop = low + 4.0 + 0.02
  add(groups.site, Box(0.12, B.gateH - roofTop, gw), rubber, 0.08, (B.gateH + roofTop) / 2, B.axis)

  // souprava v doku; celá stojí na sjezdu, takže se naklání jako jeden kus
  const rig = truckModel()
  rig.position.set(B.rear, y(B.rear), B.axis)
  rig.rotation.set(0, Math.PI, slope)
  groups.site.add(rig)
  solids.push({ x: B.rear - RIG_LENGTH / 2, z: B.axis, hx: RIG_LENGTH / 2 + 0.24, hz: 1.55, yBase: -B.drop, yTop: 4 })

  // Vlečná křivka výjezdu (= couvání pozpátku). Na rampě leží na sjezdu,
  // proto se řádky buněk dělí na hranici pozemku, kde se sklon láme.
  const { cells, edges } = sweptArea(S)
  const split = cells.flatMap(([a, b, za, zb]) => {
    const edge = streetX(B, (za + zb) / 2)
    return a < edge && b > edge ? [[a, edge, za, zb], [edge, b, za, zb]] : [[a, b, za, zb]]
  })
  const flat = (list, lift) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([x, z]) => [x, y(x, z) + lift, z]), 3))
    return g
  }
  const area = new THREE.Mesh(flat(split.flatMap(([x0, x1, z0, z1]) =>
    [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]]), 0.05),
  new THREE.MeshBasicMaterial({ color: 0xffc93c, transparent: true, opacity: 0.22, depthWrite: false }))
  area.userData.keep = true
  groups.site.add(area)
  groups.site.add(new THREE.LineSegments(flat(edges, 0.055),
    new THREE.LineBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.6 })))

  const cz = (v, d = 1) => v.toFixed(d).replace('.', ',')
  const l1 = labelSprite('Čelní dok −' + cz(B.drop, 2), `návěs zajede ${cz(B.rear)} m pod střechu, ložná plocha = podlaha skladu`)
  l1.position.set(-1.5, S.eaves + 0.9, B.axis)
  groups.labels.add(l1)
  const l2 = labelSprite(`Rampa ${cz(Math.tan(slope) * 100)} %`, 'klesá od ulice až k hraně skladu')
  l2.position.set(-6, 1.6, nz0 + 2)
  groups.labels.add(l2)
  const l3 = labelSprite('Couvání od začátku točny', 'řidič couvá obloukem na svou stranu, rovnou do doku')
  l3.position.set(-19, 1.2, 25)
  groups.labels.add(l3)
}

/**
 * Plocha, kterou souprava při couvání přejede před průčelím: řádky buněk
 * [x0, x1, z0, z1] a obrysové úsečky. Kreslí se z ní 3D i situace.
 */
export function sweptArea(S, cell = 0.15) {
  const path = bayPath(S)
  const B = S.bay
  const nx = Math.ceil((path.front + 0.4) / cell)
  const z0 = B.axis - path.south - 0.4
  const nz = Math.ceil((B.axis + path.north + 0.4 - z0) / cell)
  const hit = new Uint8Array(nx * nz)
  const inside = (poly, x, z) => {
    let s = 0
    for (let i = 0; i < 4; i++) {
      const [ax, az] = poly[i]
      const [bx, bz] = poly[(i + 1) % 4]
      s += Math.sign((bx - ax) * (z - az) - (bz - az) * (x - ax))
    }
    return Math.abs(s) === 4
  }
  for (const f of path.frames) for (const poly of [f.tractor, f.trailer]) {
    const xs = poly.map((p) => -p[0] / cell)
    const zs = poly.map((p) => (p[1] - z0) / cell)
    for (let i = Math.max(0, Math.floor(Math.min(...xs))); i < Math.min(nx, Math.ceil(Math.max(...xs))); i++) {
      for (let j = Math.max(0, Math.floor(Math.min(...zs))); j < Math.min(nz, Math.ceil(Math.max(...zs))); j++) {
        if (!hit[j * nx + i] && inside(poly, -(i + 0.5) * cell, z0 + (j + 0.5) * cell)) hit[j * nx + i] = 1
      }
    }
  }
  const at = (i, j) => (i >= 0 && i < nx && j >= 0 && j < nz ? hit[j * nx + i] : 0)
  const cells = []
  const edges = []
  for (let j = 0; j < nz; j++) {
    let run = -1
    for (let i = 0; i <= nx; i++) {
      if (at(i, j) && run < 0) run = i
      if (!at(i, j) && run >= 0) {
        cells.push([-i * cell, -run * cell, z0 + j * cell, z0 + (j + 1) * cell])
        run = -1
      }
    }
    for (let i = 0; i < nx; i++) {
      if (!at(i, j)) continue
      const [xa, xb, za, zb] = [-i * cell, -(i + 1) * cell, z0 + j * cell, z0 + (j + 1) * cell]
      if (!at(i - 1, j) && i > 0) edges.push([xa, za], [xa, zb])
      if (!at(i + 1, j)) edges.push([xb, za], [xb, zb])
      if (!at(i, j - 1)) edges.push([xa, za], [xb, za])
      if (!at(i, j + 1)) edges.push([xa, zb], [xb, zb])
    }
  }
  return { cells, edges, path }
}

/** Couvání do čelního doku podle spec — sdílí ho 3D, výkres i test. */
const paths = new Map()
export function bayPath(S) {
  const B = S.bay
  const key = JSON.stringify(B)                 // výpočet trvá desítky ms
  if (!paths.has(key)) {
    paths.set(key, exitPath({
      dockX: B.rear, axisZ: B.axis, laneW: B.z1 - B.z0 - 2 * B.margin, straight: B.straight, turn: B.turn,
    }))
  }
  return paths.get(key)
}
