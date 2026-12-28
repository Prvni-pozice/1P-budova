// env.js — obloha, slunce, mraky, opar a odrazy. Techniky z Windflightu
// (HDR obloha se správnou správou barev, opar při zemi) v měřítku pozemku.
//
// Osy: x+ = západ, z+ = sever. Slunce je vždy na jižní straně, protože tam
// jsou vstupy i vrata a severní stěna je slepá.
import * as THREE from 'three'
import { installHaze } from './haze.js'
import { rng } from './textures.js'

const sunAt = (elev, towardsWest) => {
  const e = (elev * Math.PI) / 180
  const a = (towardsWest * Math.PI) / 180                      // 0 = jih, 90 = západ
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e))
}
const c3 = (r, g, b) => new THREE.Color(r, g, b)               // lineární HDR

/** Denní doby. Barvy oblohy jsou lineární, převod dělá tónové mapování. */
export const MOODS = {
  zlata: {
    sun: sunAt(21, 38), light: 0xffd9ad, power: 4.0,
    zenith: c3(0.075, 0.20, 0.52), horizon: c3(0.98, 0.76, 0.55), haze: c3(0.66, 0.60, 0.56),
    glow: c3(1.0, 0.62, 0.30), sky: 0xe4e6ea, ground: 0x7a7264, hemi: 1.0, env: 0.6,
    fog: 0.0011, exposure: 1.0, cloud: c3(1.25, 1.0, 0.82), shade: c3(0.50, 0.48, 0.56), lamps: 1.5,
  },
  den: {
    sun: sunAt(46, 14), light: 0xfff3e2, power: 4.2,
    zenith: c3(0.10, 0.27, 0.64), horizon: c3(0.60, 0.75, 0.92), haze: c3(0.55, 0.67, 0.80),
    glow: c3(0.9, 0.85, 0.7), sky: 0xe3e9f0, ground: 0x77705c, hemi: 0.7, env: 0.75,
    fog: 0.0008, exposure: 0.95, cloud: c3(1.3, 1.3, 1.3), shade: c3(0.62, 0.68, 0.78), lamps: 1.2,
  },
  vecer: {
    sun: sunAt(7, 62), light: 0xff9a62, power: 0.9,
    zenith: c3(0.018, 0.035, 0.11), horizon: c3(0.52, 0.27, 0.20), haze: c3(0.17, 0.13, 0.17),
    glow: c3(0.9, 0.35, 0.12), sky: 0x6f7fae, ground: 0x2b2a30, hemi: 0.42, env: 0.55,
    fog: 0.0015, exposure: 1.12, cloud: c3(0.50, 0.27, 0.24), shade: c3(0.07, 0.07, 0.13), lamps: 5,
  },
}

const SKY_VERT = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const SKY_FRAG = /* glsl */`
  varying vec3 vDir;
  uniform vec3 uSun, uZenith, uHorizon, uHaze, uGlow, uCloud, uShade;
  uniform float uDisk;
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 6; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.5; }
    return s;
  }
  void main() {
    vec3 d = normalize(vDir);
    float t = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, 1.0 - pow(1.0 - t, 4.2));
    float s = max(dot(d, uSun), 0.0);
    // rozptyl kolem slunce: úzká koruna a široká teplá záře při obzoru
    col += uGlow * (pow(s, 8.0) * 0.30 + pow(s, 90.0) * 0.55) * (1.0 - 0.45 * t);
    // kupovitá oblačnost v ploché vrstvě; k obzoru řídne do oparu
    if (d.y > 0.015) {
      vec2 p = d.xz / (d.y + 0.10) * 0.95;
      float n = fbm(p + 4.0);
      float m = smoothstep(0.53, 0.80, n) * smoothstep(0.015, 0.16, d.y);
      // osvětlená hrana: hustota o kousek blíž ke slunci
      float lit = clamp((n - fbm(p + 4.0 + uSun.xz * 0.22)) * 3.0 + 0.55, 0.0, 1.0);
      vec3 cl = mix(uShade, uCloud, lit) + uGlow * pow(s, 14.0) * 0.6;
      col = mix(col, cl, m * 0.88);
    }
    col += vec3(1.0, 0.86, 0.66) * smoothstep(0.99955, 0.99985, s) * uDisk;
    // pod obzorem a těsně nad ním barva oparu, ať terén splyne s oblohou
    col = mix(uHaze, col, smoothstep(-0.01, 0.09, d.y));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export class Env {
  constructor(scene, renderer) {
    installHaze(60)
    this.scene = scene
    this.renderer = renderer
    const u = (v) => ({ value: v })
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false,
      uniforms: { uSun: u(new THREE.Vector3()), uZenith: u(c3()), uHorizon: u(c3()), uHaze: u(c3()),
        uGlow: u(c3()), uCloud: u(c3()), uShade: u(c3()), uDisk: u(14) },
    })
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1400, 48, 24), this.skyMat)
    this.dome.frustumCulled = false
    this.dome.renderOrder = -10
    scene.add(this.dome)
    scene.fog = new THREE.FogExp2(0xffffff, 0.002)

    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1)
    this.sun = new THREE.DirectionalLight(0xffffff, 3)
    this.sun.castShadow = true
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.035
    scene.add(this.hemi, this.sun, this.sun.target)
    this.center = new THREE.Vector3()
    this.radius = 50
    this.backdrop = buildBackdrop()
    scene.add(this.backdrop)
    this.setMood('zlata')
  }

  setMood(key) {
    const m = MOODS[key] ?? MOODS.zlata
    this.mood = m
    const U = this.skyMat.uniforms
    U.uSun.value.copy(m.sun)
    for (const [k, v] of [['uZenith', m.zenith], ['uHorizon', m.horizon], ['uHaze', m.haze],
      ['uGlow', m.glow], ['uCloud', m.cloud], ['uShade', m.shade]]) U[k].value.copy(v)
    this.sun.color.set(m.light)
    this.sun.intensity = m.power
    this.hemi.color.set(m.sky)
    this.hemi.groundColor.set(m.ground)
    this.hemi.intensity = m.hemi
    this.scene.fog.color.copy(m.haze)
    this.scene.fog.density = m.fog
    this.renderer.toneMappingExposure = m.exposure
    // odrazy ve skle a plechu = tatáž obloha (bez kotouče, ten by v rozmazané
    // mapě udělal bílé fleky)
    U.uDisk.value = 0
    // Nasycená modrá z nadhlavníku by obarvila všechno ve stínu (beton v doku
    // vycházel modrý), odrazy proto dostávají oblohu napůl odbarvenou.
    const z = m.zenith
    const grey = z.r * 0.3 + z.g * 0.5 + z.b * 0.2
    U.uZenith.value.setRGB(grey, grey, grey).multiplyScalar(1.25).lerp(z, 0.4)
    const pm = new THREE.PMREMGenerator(this.renderer)
    const s = new THREE.Scene()
    s.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), this.skyMat))
    const old = this.scene.environment
    this._rt?.dispose()
    this._rt = pm.fromScene(s, 0)
    this.scene.environment = this._rt.texture
    if (old && old !== this.scene.environment) old.dispose()
    this.scene.environmentIntensity = m.env
    pm.dispose()
    U.uDisk.value = 14
    U.uZenith.value.copy(z)
    this._aim()
  }

  /** Stínová kamera obepne stavbu — čím menší záběr, tím ostřejší stíny. */
  focus(center, radius) {
    this.center.copy(center)
    this.radius = radius
    this._aim()
  }

  _aim() {
    const s = this.sun
    s.position.copy(this.mood.sun).multiplyScalar(180).add(this.center)
    s.target.position.copy(this.center)
    s.target.updateMatrixWorld()
    const c = s.shadow.camera
    const r = this.radius
    c.left = -r; c.right = r; c.top = r * 0.8; c.bottom = -r * 0.8; c.near = 20; c.far = 180 + r * 2.4
    c.updateProjectionMatrix()
  }

  update(camera) { this.dome.position.copy(camera.position) }
}

/**
 * Kulisa kolem pozemku: smrkové a listnaté pásy a vzdálené hřebeny. Není to
 * zaměření okolí — jen aby budova nestála na zeleném talíři.
 */
function buildBackdrop() {
  const g = new THREE.Group()
  const r = rng(20261228)
  const spots = []
  for (let guard = 0; spots.length < 1100 && guard < 16000; guard++) {
    const a = r() * Math.PI * 2
    const d = 95 + Math.pow(r(), 0.8) * 420
    const x = 22 + Math.cos(a) * d
    const z = Math.sin(a) * d
    if (x < -14 && x > -40) continue                            // koridor silnice na východě
    // pásy: les roste jen v části okolí, ne rovnoměrně
    const belt = Math.sin(a * 3 + 1.2) + Math.sin(a * 5 - 0.6) * 0.7 + (d - 200) / 260
    if (belt < 0.75 + r() * 0.35) continue
    spots.push([x, z, 0.8 + r() * 0.75, r() * 6.28, r()])
  }
  const kinds = treeKinds(1)
  const mtx = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const col = new THREE.Color()
  kinds.forEach((geo, k) => {
    const mine = spots.filter((_, i) => (i % 5 < 3 ? 1 : 0) === k)
    const im = new THREE.InstancedMesh(geo, treeMat(), mine.length)
    mine.forEach(([x, z, s, rot, t], i) => {
      mtx.compose(new THREE.Vector3(x, -0.1, z), q.setFromAxisAngle(up, rot), new THREE.Vector3(s * 1.7, s * 1.9, s * 1.7))
      im.setMatrixAt(i, mtx)
      im.setColorAt(i, col.setRGB(0.8 + t * 0.4, 0.85 + t * 0.25, 0.75 + (1 - t) * 0.3))
    })
    im.frustumCulled = false
    g.add(im)
  })

  // vzdálené hřebeny Vysočiny — dvě vrstvy, barvu jim dá opar
  for (const [dist, h, seed, c] of [[760, 46, 5, 0x3e5138], [1050, 92, 9, 0x4a5a55]]) {
    const n = 160
    const pos = []
    const q2 = rng(seed)
    const ph = Array.from({ length: 6 }, () => q2() * 6.28)
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2
      const y = h * (0.45 + 0.22 * Math.sin(a * 3 + ph[0]) + 0.17 * Math.sin(a * 7 + ph[1]) + 0.09 * Math.sin(a * 13 + ph[2]) + 0.05 * Math.sin(a * 29 + ph[3]))
      pos.push(Math.cos(a) * dist, -4, Math.sin(a) * dist, Math.cos(a) * dist * 1.05, Math.max(4, y), Math.sin(a) * dist * 1.05)
    }
    const idx = []
    for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    g.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide })))
  }
  return g
}

let _treeMat = null
export function treeMat() {
  if (!_treeMat) {
    _treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.5 })
    _treeMat.userData = { shared: true, keep: true }
  }
  return _treeMat
}

/** Zvlní povrch tělesa; shodné vrcholy posune stejně, ať se neroztrhne. */
function lump(geo, amp, seed) {
  const q = rng(seed)
  const p = geo.attributes.position
  const off = new Map()
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join()
    if (!off.has(k)) off.set(k, 1 + (q() - 0.5) * amp)
    const s = off.get(k)
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s)
  }
  geo.computeVertexNormals()
  return geo
}

const _kinds = {}
/** Dvě geometrie stromů (listnáč, smrk) s barvou ve vrcholech, výška ~5 m. */
/** detail 1 = kulisa v dálce, 2 = strom na pozemku */
export function treeKinds(detail = 2) {
  if (_kinds[detail]) return _kinds[detail]
  const paint = (geo, low, high, y0, y1) => {
    const g = geo.index ? geo.toNonIndexed() : geo
    g.deleteAttribute('uv')
    const p = g.attributes.position
    const a = new Float32Array(p.count * 3)
    const c = new THREE.Color()
    const lo = new THREE.Color(low)
    const hi = new THREE.Color(high)
    for (let i = 0; i < p.count; i++) c.lerpColors(lo, hi, Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0)))).toArray(a, i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(a, 3))
    return g
  }
  const join = (list) => {
    const n = list.reduce((s, g) => s + g.attributes.position.count, 0)
    const out = new THREE.BufferGeometry()
    for (const k of ['position', 'normal', 'color']) {
      const arr = new Float32Array(n * 3)
      let o = 0
      for (const g of list) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length }
      out.setAttribute(k, new THREE.BufferAttribute(arr, 3))
    }
    return out
  }
  const trunk = (h, r) => paint(new THREE.CylinderGeometry(r * 0.6, r, h, 7).translate(0, h / 2, 0), 0x3b2d20, 0x5a4632, 0, h)
  const blob = (x, y, z, s, seed) => {
    const g = lump(new THREE.IcosahedronGeometry(s, detail), 0.26, seed)
    g.translate(x, y, z)
    return paint(g, 0x3d5426, 0x86a048, 1.6, 5.2)
  }
  const leafy = join([trunk(2.2, 0.17), blob(0, 3.4, 0, 1.35, 1), blob(0.8, 3.0, 0.35, 0.95, 2),
    blob(-0.75, 3.05, 0.4, 0.98, 3), blob(0.1, 2.9, -0.8, 0.95, 4), blob(0.05, 4.35, 0.1, 0.88, 5)])
  const cones = []
  for (let i = 0; i < 6; i++) {
    const y = 0.9 + i * 0.78
    const w = 1.45 * (1 - i / 6.6)
    const c = lump(new THREE.ConeGeometry(w, 1.5, detail * 5 + 1, detail), 0.18, 20 + i)
    c.translate(0, y + 0.6, 0)
    cones.push(paint(c, 0x223822, 0x4f6b45, 0.6, 5.8))
  }
  _kinds[detail] = [leafy, join([trunk(1.2, 0.14), ...cones])]
  return _kinds[detail]
}
