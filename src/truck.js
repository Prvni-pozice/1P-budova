// truck.js — couvání soupravy 16,65 m do čelního doku. Čistá matematika, bez Three.
//
// Couvání se počítá POZPÁTKU: tahač s návěsem nemůže jet do strany, takže
// stopa výjezdu z doku ven je přesně stopa couvání dovnitř. Simuluje se tedy
// výjezd: kousek rovně od doku, pak plný rejd, až souprava stojí na silnici.
//
// Rozměry: tahač 4×2 + návěs 13,6 m (osy náprav a převisy běžné soupravy).
// Kontrola rozměrů: v ustálené kružnici s vnějším poloměrem 12,5 m vychází
// vnitřní hrana návěsu na 5,27 m. Zákonné mezikruží je 12,5 / 5,3 m, takže
// model odpovídá soupravě na hraně předpisu, ne příznivější. S výrobcem ani
// s normovou šablonou vlečných křivek porovnaný není.

export const TRACTOR = { wheelbase: 3.8, front: 1.4, rear: 0.9, w: 2.55, kingpin: 0.55 }
export const TRAILER = { kingpinToAxles: 7.7, front: 1.6, rear: 4.3, w: 2.55 }
const LOCK = (40 * Math.PI) / 180     // plný rejd
const STEER_RATE = 0.35               // rad natočení kol na metr jízdy
export const RIG_HEIGHT = 4.0
/** Od zadní hrany návěsu po čelo kabiny. */
export const RIG_LENGTH = TRAILER.rear + TRAILER.kingpinToAxles - TRACTOR.kingpin
  + TRACTOR.wheelbase + TRACTOR.front

const box = (x, z, a, front, rear, w) => {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [[front, w / 2], [front, -w / 2], [-rear, -w / 2], [-rear, w / 2]]
    .map(([u, v]) => [x + u * c - v * s, z + u * s + v * c])
}

/** Obrysy tahače a návěsu ve stavu { x, z, a, b } (a, b = směry). */
function outlines(s) {
  const kx = s.x + TRACTOR.kingpin * Math.cos(s.a)
  const kz = s.z + TRACTOR.kingpin * Math.sin(s.a)
  const ax = kx - TRAILER.kingpinToAxles * Math.cos(s.b)
  const az = kz - TRAILER.kingpinToAxles * Math.sin(s.b)
  return {
    tractor: box(s.x, s.z, s.a, TRACTOR.wheelbase + TRACTOR.front, TRACTOR.rear, TRACTOR.w),
    trailer: box(ax, az, s.b, TRAILER.kingpinToAxles + TRAILER.front, TRAILER.rear, TRAILER.w),
  }
}

function drive(s, ds, steer) {
  const px = s.x + TRACTOR.kingpin * Math.cos(s.a)
  const pz = s.z + TRACTOR.kingpin * Math.sin(s.a)
  s.x += ds * Math.cos(s.a)
  s.z += ds * Math.sin(s.a)
  s.a += (ds * Math.tan(steer)) / TRACTOR.wheelbase
  const dx = s.x + TRACTOR.kingpin * Math.cos(s.a) - px
  const dz = s.z + TRACTOR.kingpin * Math.sin(s.a) - pz
  s.b += (-dx * Math.sin(s.b) + dz * Math.cos(s.b)) / TRAILER.kingpinToAxles
}

/**
 * Výjezd z doku. Souřadnice modelu: průčelí x = 0, východ = −x, jih = −z.
 *   dockX    kde stojí záď návěsu (x)
 *   axisZ    osa pruhu
 *   laneW    šířka, do které se obrys musí vejít uvnitř budovy (vrata − rezervy)
 *   straight kolik metrů jede rovně, než začne točit
 *   turn     o kolik se stočí [rad], kladně na sever
 * Vrací obrysy, potřebnou hloubku před průčelím a přesah do stěn.
 */
export function exitPath({ dockX, axisZ, laneW, straight, turn }) {
  // uvnitř se počítá s osou X mířící na VÝCHOD (= −x modelu)
  const s = { x: -dockX + TRAILER.rear + TRAILER.kingpinToAxles - TRACTOR.kingpin, z: 0, a: 0, b: 0 }
  const frames = []
  const out = { front: 0, south: 0, north: 0, hit: 0, maxFold: 0, frames }
  let since = 1
  const record = (ds) => {
    const o = outlines(s)
    for (const poly of [o.tractor, o.trailer]) {
      for (let i = 0; i < 4; i++) {
        const [x1, z1] = poly[i]
        const [x2, z2] = poly[(i + 1) % 4]
        for (let k = 0; k <= 12; k++) {
          const x = x1 + ((x2 - x1) * k) / 12
          const z = z1 + ((z2 - z1) * k) / 12
          out.front = Math.max(out.front, x)
          out.south = Math.max(out.south, -z)
          out.north = Math.max(out.north, z)
          if (x < 0) out.hit = Math.max(out.hit, Math.abs(z) - laneW / 2)
        }
      }
    }
    out.maxFold = Math.max(out.maxFold, Math.abs(s.a - s.b))
    since += ds
    if (since >= 0.25) {                           // obrys po čtvrtmetru jízdy
      since = 0
      const M = (p) => p.map(([x, z]) => [-x, axisZ + z])
      frames.push({ tractor: M(o.tractor), trailer: M(o.trailer) })
    }
  }
  const DS = 0.05
  record(0)
  for (let d = 0; d < straight; d += DS) { drive(s, DS, 0); record(DS) }
  const dir = Math.sign(turn)
  let steer = 0                                      // natočení kol, vždy kladně ve směru oblouku
  for (let guard = 0; (turn - s.a) * dir > 0 && guard < 2000; guard++) {
    const unwind = ((steer / STEER_RATE) * Math.tan(steer)) / TRACTOR.wheelbase / 2
    steer = s.a * dir + unwind > turn * dir
      ? Math.max(0.02, steer - 2 * STEER_RATE * DS)
      : Math.min(LOCK, steer + STEER_RATE * DS)
    drive(s, DS, steer * dir)
    record(DS)
  }
  for (let d = 0; Math.abs(s.b - turn) > 0.05 && d < 40; d += DS) { drive(s, DS, 0); record(DS) }
  return out
}
