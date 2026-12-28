// textures.js — procedurální povrchy počítané do canvasu, žádné externí
// soubory. Každý povrch má barvu A RELIÉF (normálová mapa ze stejné výškové
// funkce), takže spáry, vlnky plechu i zrno betonu reagují na slunce.
//
// Vzory jsou v METRECH: `period` říká, kolik metrů pokryje jedna dlaždice,
// a worldUV() dá meshi UV podle jeho skutečné polohy. Dřív se textura
// natáhla na kvádr a metrová příčka měla jiné zrno než desetimetrová.
//
// Materiály jsou sdílené (userData.shared) a přežívají přegenerování;
// disposeTree je nesmí zahodit.
import * as THREE from 'three'

const rng = (seed) => {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export { rng }

/** Dlaždicový hodnotový šum (z Windflightu): mřížka g×g, hladká interpolace. */
export function tileNoise(g, seed) {
  const r = rng(seed)
  const grid = new Float32Array(g * g)
  for (let i = 0; i < g * g; i++) grid[i] = r()
  return (u, v) => {
    const x = (u - Math.floor(u)) * g
    const y = (v - Math.floor(v)) * g
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    let tx = x - x0
    let ty = y - y0
    tx = tx * tx * (3 - 2 * tx)
    ty = ty * ty * (3 - 2 * ty)
    const x1 = (x0 + 1) % g
    const y1 = (y0 + 1) % g
    const a = grid[(y0 % g) * g + (x0 % g)]
    const b = grid[(y0 % g) * g + x1]
    const c = grid[y1 * g + (x0 % g)]
    const d = grid[y1 * g + x1]
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty
  }
}

const clamp01 = (v) => Math.min(1, Math.max(0, v))
const line = (d, w) => clamp01(1 - Math.abs(d) / w)          // 1 na ose spáry, 0 mimo
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/**
 * Povrchy: fn(u, v) → [r, g, b, výška]. Barvy jsou sRGB 0–255, výška 0–1.
 * relief = jak silně se výška propíše do normál.
 */
const SURF = {
  grass: { size: 512, period: 5, relief: 3.2, rough: 1, make() {
    const n4 = tileNoise(6, 1); const n32 = tileNoise(40, 2); const n128 = tileNoise(150, 3); const n256 = tileNoise(256, 4)
    return (u, v) => {
      const blade = n128(u, v) * 0.5 + n256(u, v) * 0.5
      const t = clamp01(0.5 + (n4(u, v) - 0.5) * 0.2 + (n32(u, v) - 0.5) * 0.7)
      const c = mixc([62, 84, 38], [106, 124, 58], t)
      const k = 0.62 + blade * 0.72
      return [c[0] * k, c[1] * k, c[2] * k, blade]
    }
  } },
  asphalt: { size: 512, period: 4, relief: 1.6, rough: 0.94, make() {
    const n5 = tileNoise(5, 11); const n24 = tileNoise(24, 12); const n256 = tileNoise(256, 13); const n128 = tileNoise(128, 14)
    return (u, v) => {
      const grit = n256(u, v) * 0.6 + n128(u, v) * 0.4
      const base = 66 + (n5(u, v) - 0.5) * 16 + (n24(u, v) - 0.5) * 9
      const chip = grit > 0.72 ? 26 * (grit - 0.72) / 0.28 : 0
      const s = base + (grit - 0.5) * 20 + chip
      return [s, s * 1.005, s * 1.03, grit]
    }
  } },
  slab: { size: 512, period: 6, relief: 1.5, rough: 0.88, make() {
    const n4 = tileNoise(4, 21); const n16 = tileNoise(18, 22); const n128 = tileNoise(140, 23)
    return (u, v) => {
      const joint = Math.max(line(u - 0.5, 0.003), line(v - 0.5, 0.003), line(((u + 0.5) % 1) - 0.5, 0.003), line(((v + 0.5) % 1) - 0.5, 0.003))
      const s = 158 + (n4(u, v) - 0.5) * 30 + (n16(u, v) - 0.5) * 18 + (n128(u, v) - 0.5) * 14
      const k = 1 - joint * 0.5
      return [s * k, s * 0.985 * k, s * 0.95 * k, (n128(u, v) * 0.18 + 0.82) * (1 - joint * 0.8)]
    }
  } },
  paving: { size: 512, period: 1.6, relief: 2.4, rough: 0.92, make() {
    const n = tileNoise(180, 31); const r = rng(32)
    const NX = 8; const NY = 16
    const tone = Array.from({ length: NX * NY }, () => r())
    return (u, v) => {
      const y = v * NY
      const row = Math.floor(y)
      const x = u * NX + (row % 2 ? 0.5 : 0)
      const i = ((Math.floor(x) % NX) + NX) % NX
      const fx = x - Math.floor(x)
      const fy = y - row
      const edge = Math.min(Math.min(fx, 1 - fx) * 2, Math.min(fy, 1 - fy))
      const j = clamp01(edge / 0.09)
      const s = (146 + (tone[(row % NY) * NX + i] - 0.5) * 34 + (n(u, v) - 0.5) * 26) * (0.55 + 0.45 * j)
      return [s, s * 0.965, s * 0.9, 0.2 + 0.7 * j + n(u, v) * 0.1]
    }
  } },
  plaster: { size: 256, period: 2, relief: 0.5, rough: 0.94, make() {
    const n = tileNoise(120, 41); const n6 = tileNoise(6, 42)
    return (u, v) => {
      const s = 226 + (n(u, v) - 0.5) * 9 + (n6(u, v) - 0.5) * 7
      return [s, s * 0.985, s * 0.955, n(u, v)]
    }
  } },
  roofSheet: { size: 256, period: 1, relief: 5, rough: 0.5, metal: 0.55, make() {
    const n = tileNoise(8, 51)
    return (u, v) => {                                        // trapéz: 4 vlny na metr
      const f = (u * 4) % 1
      const h = f < 0.42 ? 1 : f < 0.54 ? 1 - (f - 0.42) / 0.12 : f < 0.88 ? 0 : (f - 0.88) / 0.12
      const s = 96 + h * 14 + (n(u, v) - 0.5) * 8
      return [s, s * 1.03, s * 1.08, h]
    }
  } },
  wood: { size: 512, period: 1.6, relief: 0.9, rough: 0.55, make() {
    const grain = tileNoise(200, 61); const n3 = tileNoise(5, 62); const r = rng(63)
    const N = 9
    const tone = Array.from({ length: N * 2 }, () => r())
    const shift = Array.from({ length: N }, () => r())
    return (u, v) => {
      const y = v * N
      const row = Math.floor(y) % N
      const x = (u + shift[row]) % 1
      const cell = row * 2 + (x > 0.5 ? 1 : 0)
      const joint = Math.max(line(y - Math.round(y), 0.028), line(x - 0.5, 0.0025), line(x, 0.0025))
      const g = grain(u * 0.12 + tone[cell], v)
      const c = mixc([148, 108, 70], [196, 156, 110], tone[cell] * 0.6 + g * 0.3 + n3(u, v) * 0.1)
      const k = 1 - joint * 0.45
      return [c[0] * k, c[1] * k, c[2] * k, (0.8 + g * 0.2) * (1 - joint)]
    }
  } },
  tile: { size: 256, period: 1.2, relief: 1.4, rough: 0.28, make() {
    const n = tileNoise(9, 71)
    return (u, v) => {
      const e = Math.min(Math.abs(((u * 4) % 1) - 0.5), Math.abs(((v * 4) % 1) - 0.5) + 0)
      const m = Math.max(Math.abs(((u * 4) % 1) - 0.5), Math.abs(((v * 4) % 1) - 0.5))
      const j = m > 0.485 ? 1 : 0
      const s = (j ? 150 : 214 + (n(u, v) - 0.5) * 12) + e * 0
      return [s * 0.985, s, s * 1.0, 1 - j]
    }
  } },
  rubber: { size: 256, period: 1.5, relief: 0.8, rough: 0.96, make() {
    const n = tileNoise(200, 81); const m = tileNoise(130, 82)
    return (u, v) => {
      const f = n(u, v) > 0.8 ? 46 : m(u, v) > 0.84 ? -30 : 0
      return [84 + f, 100 + f, 116 + f, n(u, v)]
    }
  } },
  // hlazený drátkobeton ve skladu: lehce se leskne, dilatace po 6 m
  concrete: { size: 512, period: 6, relief: 0.6, rough: 0.42, make() {
    const n4 = tileNoise(5, 91); const n16 = tileNoise(22, 92); const n128 = tileNoise(160, 93)
    return (u, v) => {
      const joint = Math.max(line(u - 0.5, 0.0018), line(v - 0.5, 0.0018))
      const s = (168 + (n4(u, v) - 0.5) * 26 + (n16(u, v) - 0.5) * 18 + (n128(u, v) - 0.5) * 9) * (1 - joint * 0.45)
      return [s, s * 1.0, s * 0.975, (n128(u, v) * 0.2 + 0.8) * (1 - joint)]
    }
  } },
  // sendvičový panel naležato: spára po 1 m a jemná mikroprofilace
  panelDark: { size: 256, period: 1, relief: 2.2, rough: 0.5, metal: 0.35, make() {
    const n = tileNoise(90, 101); const n4 = tileNoise(4, 102)
    return (u, v) => {
      const joint = Math.max(line(v, 0.02), line(v - 1, 0.02))
      const rib = 0.5 + 0.5 * Math.cos(v * Math.PI * 2 * 16)
      const s = (58 + (n4(u, v) - 0.5) * 5 + (n(u, v) - 0.5) * 5) * (1 - joint * 0.6)
      return [s * 0.95, s * 1.02, s * 1.14, (0.86 + rib * 0.14) * (1 - joint)]
    }
  } },
}

const texCache = new Map()
function surfaceTextures(name) {
  if (texCache.has(name)) return texCache.get(name)
  const { size: N, relief, period, make } = SURF[name]
  const fn = make()
  const col = document.createElement('canvas')
  const nor = document.createElement('canvas')
  col.width = col.height = nor.width = nor.height = N
  const cg = col.getContext('2d')
  const ng = nor.getContext('2d')
  const ci = cg.createImageData(N, N)
  const ni = ng.createImageData(N, N)
  const H = new Float32Array(N * N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    // řádek 0 plátna je v = 1 (textura se překlápí), tak ať vzor sedí na UV
    const [r, g, b, h] = fn((x + 0.5) / N, 1 - (y + 0.5) / N)
    const i = y * N + x
    ci.data[i * 4] = r; ci.data[i * 4 + 1] = g; ci.data[i * 4 + 2] = b; ci.data[i * 4 + 3] = 255
    H[i] = h
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const l = H[y * N + ((x + N - 1) % N)]
    const r = H[y * N + ((x + 1) % N)]
    const t = H[((y + N - 1) % N) * N + x]
    const b = H[((y + 1) % N) * N + x]
    const nx = (l - r) * relief
    const ny = (b - t) * relief
    const k = 1 / Math.hypot(nx, ny, 1)
    const i = (y * N + x) * 4
    ni.data[i] = (nx * k * 0.5 + 0.5) * 255
    ni.data[i + 1] = (ny * k * 0.5 + 0.5) * 255
    ni.data[i + 2] = (k * 0.5 + 0.5) * 255
    ni.data[i + 3] = 255
  }
  cg.putImageData(ci, 0, 0)
  ng.putImageData(ni, 0, 0)
  const out = [col, nor].map((c, i) => {
    const t = new THREE.CanvasTexture(c)
    if (!i) t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(1 / period, 1 / period)
    t.anisotropy = 8
    t.userData.shared = true
    return t
  })
  texCache.set(name, out)
  return out
}

const matCache = new Map()
/** Sdílený materiál povrchu; UV meshe musí být v metrech (viz worldUV). */
export function sharedMat(name, opts = {}) {
  const key = name + JSON.stringify(opts)
  if (!matCache.has(key)) {
    const [map, normalMap] = surfaceTextures(name)
    const m = new THREE.MeshStandardMaterial({
      map, normalMap, roughness: opts.roughness ?? SURF[name].rough,
      metalness: opts.metalness ?? SURF[name].metal ?? 0, side: opts.side ?? THREE.FrontSide,
    })
    if (opts.tint) m.color.set(opts.tint)
    m.userData.shared = true
    if (name === 'grass') breakTiling(m)
    matCache.set(key, m)
  }
  return matCache.get(key)
}

/**
 * Trávník do dálky: přes dlaždici se násobí dvě velké vlny šumu ve světových
 * souřadnicích, jinak je z ptačí perspektivy vidět mřížka opakování.
 */
function breakTiling(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vGround;
        float gh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float gn(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y);
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        // táž textura podruhé, pootočená a větší — opakování se rozbije
        vec3 far2 = texture2D(map, mat2(0.80, -0.60, 0.60, 0.80) * vMapUv * 0.31).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, far2, 0.5);
        float big = gn(vGround * 0.018) * 0.6 + gn(vGround * 0.07 + 9.0) * 0.4;
        diffuseColor.rgb *= mix(vec3(0.80, 0.86, 0.74), vec3(1.24, 1.12, 0.92), big);`)
  }
}

/** UV v metrech podle polohy vrcholu; volat až po nastavení mesh.position. */
export function worldUV(mesh) {
  const g = mesh.geometry
  const p = g.attributes.position
  const n = g.attributes.normal
  const o = mesh.rotation.x || mesh.rotation.y || mesh.rotation.z ? new THREE.Vector3() : mesh.position
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + o.x
    const y = p.getY(i) + o.y
    const z = p.getZ(i) + o.z
    const ax = Math.abs(n.getX(i))
    const ay = Math.abs(n.getY(i))
    const az = Math.abs(n.getZ(i))
    if (ay >= ax && ay >= az) { uv[i * 2] = x; uv[i * 2 + 1] = z } else if (ax >= az) { uv[i * 2] = z; uv[i * 2 + 1] = y } else { uv[i * 2] = x; uv[i * 2 + 1] = y }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return mesh
}

/** Materiál podlahy s měřítkem vzoru podle místnosti (vesnička, UV 0–1). */
export function floorMat(name, w, d, period) {
  const mats = surfaceTextures(name).map((s) => {
    const t = s.clone()
    t.userData = { shared: false }
    t.repeat.set(w / period, d / period)
    return t
  })
  return new THREE.MeshStandardMaterial({ map: mats[0], normalMap: mats[1], roughness: SURF[name].rough })
}
