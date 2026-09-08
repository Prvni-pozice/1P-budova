// yard.js — AREÁL varianty E: pozemek, zapuštěný dvůr, doky a rampa.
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
export function groundPatches(yard, box = 200) {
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
  const yard = S.site?.yard ?? []
  for (const p of groundPatches(yard)) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.x1 - p.x0, p.z1 - p.z0), grassMat)
    m.rotation.x = -Math.PI / 2
    m.position.set((p.x0 + p.x1) / 2, -0.02, (p.z0 + p.z1) / 2)
    m.receiveShadow = true
    group.add(m)
  }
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

export function buildYard(S, groups, siteMat) {
  const P = S.site
  const drop = P.dockDrop
  const yardY = -drop
  const add = (m, shadow = true) => {
    m.receiveShadow = true
    if (shadow) m.castShadow = true
    groups.site.add(m)
    return m
  }

  const asphalt = siteMat(0x4a4a4a)
  const concrete = mat(0x8d8f8c)
  const kerb = mat(0x6f7276)
  const paint = mat(0xd8d2b8)
  const steel = mat(0x6f7680)
  const rubber = mat(0x24262a)

  // ---------------------------------------------------- zpevněné plochy
  const PAVE = { asphalt, paving: siteMat(0x9a948a), deck: siteMat(0xb0793f) }
  for (const p of P.paving) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(p.x1 - p.x0, 0.04, p.z1 - p.z0), PAVE[p.mat] ?? asphalt)
    m.position.set((p.x0 + p.x1) / 2, 0.015, (p.z0 + p.z1) / 2)
    m.receiveShadow = true
    groups.ground.add(m)                  // po zpevněných plochách se chodí
  }
  for (const b of P.bays) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(P.parkX1 - P.parkX0 - 0.1, b.bf ? 0.05 : 0.04, b.z1 - b.z0 - 0.12),
      b.bf ? siteMat(0x2f6fa8) : siteMat(0x565656))
    m.position.set((P.parkX0 + P.parkX1) / 2, b.bf ? 0.03 : 0.02, (b.z0 + b.z1) / 2)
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
    groups.ground.add(m)
  }

  // opěrné zdi — všude, kde dvůr sousedí s rostlým terénem
  for (const w of P.retaining) {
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
  const rl = R.x1 - R.x0
  const rw = R.z1 - R.z0
  const slope = Math.atan2(drop, rl)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(rl, drop), 0.12, rw), asphalt)
  deck.position.set((R.x0 + R.x1) / 2, -drop / 2, (R.z0 + R.z1) / 2)
  deck.rotation.z = -slope
  deck.receiveShadow = true
  groups.ground.add(deck)
  for (const z of [R.z0, R.z1]) {
    const w = wedge(rl, drop, 0.3, kerb)
    w.position.set(R.x0, 0, z)
    w.castShadow = true
    groups.site.add(w)
  }

  // ------------------------------------------------------------------ doky
  // Každý dok: nárazníky, vyrovnávací můstek, těsnicí límec kolem vrat
  // a vodicí pruh na desce, podle kterého řidič couvá.
  const dw = P.door.width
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
  const truckMat = mat(0x9aa2ad)
  const dock2 = P.docks[Math.floor(P.docks.length / 2)]
  const trailer = new THREE.Mesh(new THREE.BoxGeometry(2.55, 2.9, 13.6), truckMat)
  trailer.position.set(dock2.x, yardY + drop + 1.45, -6.9)
  add(trailer)
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.5, 3.2, 5.6), mat(0x6d7986))
  cab.position.set(dock2.x, yardY + 2.0, -13.8)
  add(cab)
  const tl = labelSprite('Souprava 16,5 m', 'zacouvaná do doku — před ní zbývá 7,4 m')
  tl.position.set(dock2.x, 5.6, -13.8)
  groups.labels.add(tl)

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
  const trunkM = mat(0x6b4a2a)
  const leafM = mat(0x3f7d3a)
  for (const [tx, tz] of P.trees ?? []) {
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.2, 8), trunkM)
    tr.position.set(tx, 1.1, tz)
    add(tr)
    const cr = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 8), leafM)
    cr.position.set(tx, 3.1, tz)
    add(cr)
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
  const gateGaps = (P.gates ?? []).map((g) => [g.z0, g.z1])
  run(B.z0, B.z1, () => B.x0, (q) => q, gateGaps)              // východ — ulice
  run(B.z0, B.z1, () => B.x1, (q) => q)                        // západ
  run(B.x0, B.x1, (q) => q, () => B.z0)                        // jih
  run(B.x0, B.x1, (q) => q, () => B.z1)                        // sever

  // ------------------------------------------------------------- popisky
  const w = B.x1 - B.x0
  const dp = B.z1 - B.z0
  const plot = labelSprite(`Pozemek ${w} × ${dp} m`, `${(w * dp).toLocaleString('cs-CZ')} m² · parcela 2360/110`)
  plot.position.set(B.x0 + 6, 5.5, B.z1 - 5)
  groups.labels.add(plot)
  const apron = labelSprite('Manipulační plocha −1,20', `hloubka ${(0 - P.yard[0].z0).toFixed(0)} m před doky`)
  apron.position.set(24, yardY + 3.2, -18)
  groups.labels.add(apron)
  const rl2 = labelSprite(`Rampa ${((drop / rl) * 100).toFixed(1).replace('.', ',')} %`,
    `${rl.toFixed(1).replace('.', ',')} m na ${drop.toFixed(2).replace('.', ',')} m`)
  rl2.position.set((R.x0 + R.x1) / 2, 2.6, (R.z0 + R.z1) / 2)
  groups.labels.add(rl2)
}
