// test_hala.mjs — kontroly varianty F (celá hala 18 × 56 m s čelním dokem).
// Spouštět: node test_hala.mjs
//
// Hlídá hlavně to nové: že hala i dvůr leží na skutečné parcele, že souprava
// 16,65 m od začátku točny opravdu zacouvá (stopa zůstane na pozemku, na rampě
// a na silnici), že se za dokem dá chystat celý návěs a že byty mají světlo
// a vlastní vstup.
import { SPEC_HALA as S, TYPES } from './src/spec-hala.js'
import { areaTotals, area, levelBase } from './src/spec.js'
import { openingsFor, partitionsFor, stairOpening, floorHole } from './src/building.js'
import { fitoutAll, FURN } from './src/fitout.js'
import { computeMEP } from './src/mep.js'
import { walkGrid, findPath } from './src/walk.js'
import { groundPatches, bayPath, rampY, rampPoly } from './src/yard.js'
import { exitPath, RIG_LENGTH, RIG_HEIGHT, TRACTOR, TRAILER } from './src/truck.js'

let fail = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ok  ' : ' FAIL '} ${msg}${extra ? '  → ' + extra : ''}`)
  if (!cond) fail++
}
const n1 = (v) => v.toFixed(1)
const n2 = (v) => v.toFixed(2)
const P = S.site.parcel
const B = S.bay
const block = (id) => S.blocks.find((b) => b.id === id)

console.log('OBÁLKA A PLOCHY')
const A = areaTotals(S)
ok(A.footprint === 1008 && S.stage1 === 56 && S.depth === 18, 'zastavěná plocha 18 × 56 m', `${A.footprint} m²`)
ok(S.length === S.stage1, 'staví se najednou, bez etapy 2')
const storeM2 = area(block('store')) + area(block('store-n'))
ok(storeM2 > 550, 'sklad', `${n1(storeM2)} m² + chystání ${n1(area(block('prep')))} m²`)
const flats = {}
for (const b of S.blocks) if (b.flat) (flats[b.flat] ??= []).push(b)
ok(Object.keys(flats).length === S.program.flats.units, 'bytů je tolik, kolik říká program', `${Object.keys(flats).length}`)
for (const [k, bs] of Object.entries(flats)) {
  const m2 = bs.reduce((s, b) => s + area(b), 0)
  ok(m2 >= 45, `byt ${k} má rozumnou plochu`, `${n1(m2)} m²`)
}

console.log('\nPOŘADÍ OD ČELA: kanceláře → byty → sklad')
const maxX = (bs) => Math.max(...bs.map((b) => b.x1))
const minX = (bs) => Math.min(...bs.map((b) => b.x0))
const off = ['lobby', 'core', 'office-gf', 'commons', 'office-1f', 'meeting'].map(block)
ok(maxX(off) <= minX(Object.values(flats).flat()) + 1e-9, 'kanceláře leží před byty')
ok(maxX(Object.values(flats).flat()) <= block('store').x0 + 1e-9, 'byty leží před skladem')

console.log('\nDISPOZICE — pokrytí a překryvy')
for (const lvl of [0, 1]) {
  const here = S.blocks.filter((b) => b.level === lvl || b.level === 'full')
  let miss = 0; let over = 0
  for (let x = 0.05; x < S.stage1; x += 0.1) for (let z = 0.05; z < S.depth; z += 0.1) {
    const n = here.filter((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1).length
    if (!n) miss++
    if (n > 1) over++
  }
  ok(miss === 0, `podlaží ${lvl}: beze zbytku pokryté`)
  ok(over === 0, `podlaží ${lvl}: bloky se nepřekrývají`)
}

console.log('\nPOZEMEK (skutečný tvar z katastru)')
const inside = (poly, x, z) => {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [[xa, za], [xb, zb]] = [poly[i], poly[j]]
    if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) c = !c
  }
  return c
}
/** Vzdálenost bodu od lomené čáry. */
const distTo = (line, x, z) => {
  let best = 1e9
  for (let i = 1; i < line.length; i++) {
    const [[xa, za], [xb, zb]] = [line[i - 1], line[i]]
    const t = Math.max(0, Math.min(1, ((x - xa) * (xb - xa) + (z - za) * (zb - za)) / ((xb - xa) ** 2 + (zb - za) ** 2)))
    best = Math.min(best, Math.hypot(x - xa - t * (xb - xa), z - za - t * (zb - za)))
  }
  return best
}
const PP = P.poly
const RP = S.site.road.poly
const ring = [...PP, PP[0]]
const m2 = Math.abs(PP.reduce((s, [x, z], i) => { const [u, v] = PP[(i + 1) % PP.length]; return s + x * v - u * z }, 0)) / 2
ok(Math.abs(m2 - P.area) < 5, 'obrys dává výměru z katastru', `${n1(m2)} / ${P.area} m²`)
ok(PP.every(([x, z]) => x >= P.x0 && x <= P.x1 && z >= P.z0 && z <= P.z1), 'obdélník kolem parcely ji celou obsahuje')
const corners = [[0, 0], [S.stage1, 0], [S.stage1, S.depth], [0, S.depth]]
const gapHall = Math.min(...corners.map(([x, z]) => (inside(PP, x, z) ? distTo(ring, x, z) : -1)))
ok(gapHall >= 2, 'hala je celá na pozemku a drží 2 m od hranic', `${n2(gapHall)} m`)
ok(-P.z0 >= 3, 'mezi jižní hranicí a fasádou je místo na schodiště a chodník', `${-P.z0} m`)
const pts = [...S.site.paving, ...S.site.bays].flatMap((r) => r.poly ?? [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]])
ok(pts.every(([x, z]) => inside(PP, x, z) || distTo(ring, x, z) < 0.05), 'zpevněné plochy a stání nepřesahují hranici')
const roadW = distTo([RP[RP.length - 4], RP[RP.length - 3], RP[RP.length - 2]], ...P.poly[1])
ok(Math.abs(roadW - S.site.road.width) < 0.1, 'šířka pásu silnice odpovídá katastru', `${n2(roadW)} m`)
const T = S.site.turnaround
const arc = RP.slice(9, 16).map(([x, z]) => Math.hypot(x - T.x, z - T.z))
ok(arc.every((r) => Math.abs(r - T.d / 2) < 0.15), 'kružnice točny sedí na body z katastru', `Ø ${T.d} m`)
ok(T.d >= 25, 'v točně se souprava otočí (stačí vnější Ø 25 m)')

console.log('\nČELNÍ DOK — geometrie')
const Z_PREP = block('prep').z0
ok(B.z1 <= S.depth && B.z0 >= Z_PREP, 'dok leží u severní stěny')
ok(B.x0 === 0 && Math.abs(B.rear - 2) <= 0.25 && B.x1 - B.rear >= 0.25 && B.x1 - B.rear <= 0.4, 'záď návěsu zajede asi 2 m pod střechu, zbytek zaberou nárazníky', `hrana skladu x ${n1(B.x1)}`)
ok(distTo(ring, ...B.street[0]) < 0.05 && B.ramp[0] === B.street[0][0] && B.ramp[1] === B.x1, 'rampa klesá rovnoměrně od ulice až k hraně skladu')
const grade = B.drop / (B.ramp[1] - B.ramp[0])
ok(grade <= 0.08, 'sklon rampy do 8 % (návěs na ní při nakládce stojí)', `${n1(grade * 100)} %`)
ok((B.drop - 0.3) / (B.ramp[1] - B.ramp[0]) <= 0.06, 'podlaha o 0,30 m nad ulicí by stačila na 6 % pro ruční vozík', `${n1(((B.drop - 0.3) / (B.ramp[1] - B.ramp[0])) * 100)} %`)
const bed = rampY(B, B.rear) + 1.2
ok(Math.abs(bed) <= 0.05, 'ložná plocha u zádě je v rovině s podlahou skladu', `${bed >= 0 ? '+' : ''}${n2(bed)} m`)
const east = openingsFor(S, 'east')
const gate = east.find((h) => h.x1 - h.x0 > 3)
const side = east.find((h) => h.x1 - h.x0 < 1.3)
ok(east.length === 2 && gate.x0 === B.z0 && gate.x1 === B.z1 && gate.v1 === B.gateH, 've východním průčelí jsou vrata doku a vedle nich dveře')
const roofAt0 = rampY(B, 0) + RIG_HEIGHT
ok(B.gateH - roofAt0 >= 0.3, 'pod překladem je rezerva nad střechou návěsu', `${n2(B.gateH - roofAt0)} m`)
ok(gate.x0 >= S.eastGlass[1] && side.x0 >= S.eastGlass[1], 'otvory nezasahují do prosklené části')
ok(Math.abs(B.axis - (B.z0 + B.z1) / 2) < 0.01 && (B.z1 - B.z0 - TRAILER.w) / 2 >= 0.5, 'osa soupravy je uprostřed vrat, po stranách aspoň 0,5 m')
ok(B.z1 <= S.depth - S.wall - 0.26, 'rohový sloup rámu nestojí ve vratech')
ok(side.x1 <= B.z0 - 0.4, 'dveře řidiče vedou na chodník, ne do rampy')

console.log('\nČELNÍ DOK — couvání ze silnice (truck.js)')
// rozměry soupravy proti předpisu: vnější roh na 12,5 m → vnitřní hrana ~5,3 m
const rAxle = Math.sqrt(12.5 ** 2 - (TRACTOR.wheelbase + TRACTOR.front) ** 2) - TRACTOR.w / 2
const inner = Math.sqrt(rAxle ** 2 + TRACTOR.kingpin ** 2 - TRAILER.kingpinToAxles ** 2) - TRAILER.w / 2
ok(Math.abs(inner - 5.3) < 0.1, 'souprava odpovídá zákonnému mezikruží 12,5 / 5,3 m', `${n2(inner)} m`)
const path = bayPath(S)
ok(path.hit < 1e-6, 've vratech souprava drží rezervu řidiče na obě strany')
ok(path.maxFold < Math.PI / 2 * 0.75, 'souprava se nezlomí přes 67°', `${Math.round(path.maxFold * 57.3)}°`)
// Celá stopa po čtvrtmetrech: na vlastním pozemku musí ležet na rampě nebo
// na předpolí, mimo něj jen na silnici a točně — nikdy u souseda.
const ramp = rampPoly(B)
let gapS = 99; let gapN = 99; let stray = 0; let across = 99; let neighbour = 99; let offRamp = 0
const farSide = RP.slice(19)
const north111 = RP.slice(8, 19)
for (const f of path.frames) for (const poly of [f.tractor, f.trailer]) for (let i = 0; i < 4; i++) {
  const [[xa, za], [xb, zb]] = [poly[i], poly[(i + 1) % 4]]
  for (let k = 0; k <= 40; k++) {
    const x = xa + ((xb - xa) * k) / 40
    const z = za + ((zb - za) * k) / 40
    if (x > 0) continue
    if (inside(PP, x, z)) {
      if (x > B.ramp[0]) {
        gapS = Math.min(gapS, distTo(B.south, x, z))
        if (!inside(ramp, x, z)) offRamp = Math.max(offRamp, distTo([...ramp, ramp[0]], x, z))
        gapN = Math.min(gapN, distTo(B.north, x, z))
      }
    } else {
      if (!inside(RP, x, z) && distTo(ring, x, z) > 0.03) stray++
      across = Math.min(across, distTo(farSide, x, z)); neighbour = Math.min(neighbour, distTo(north111, x, z))
    }
  }
}
ok(stray === 0, 'mimo pozemek jede jen po silnici a točně')
ok(across >= 5, 'od protější strany silnice zbývá aspoň 5 m', `${n1(across)} m`)
ok(neighbour >= 5, 'a od sousedů za točnou taky', `${n1(neighbour)} m`)
ok(offRamp < 0.03 && gapS >= 0.35 && gapN >= 0.35, 'od opěrných stěn rampy drží aspoň 0,35 m', `jih ${n2(gapS)}, sever ${n2(gapN)} m`)
const last = path.frames[path.frames.length - 1].tractor
ok(last.every(([x, z]) => Math.hypot(x - T.x, z - T.z) < T.d / 2 + 6 && inside(RP, x, z)), 'couvat se začíná u točny', `čelo kabiny z = ${n1(Math.max(...last.map((q) => q[1])))} m`)
// zaparkovaná souprava: kabina na hraně pozemku, ne na silnici
const nose = B.rear - RIG_LENGTH
const over = [[nose, B.axis - TRAILER.w / 2], [nose, B.axis + TRAILER.w / 2]].map(([x, z]) => (inside(PP, x, z) ? -distTo(ring, x, z) : distTo(ring, x, z)))
ok(Math.max(...over) < 0.05, 'při nakládce stojí celá souprava na vlastním pozemku')
ok(Math.max(...over) > -0.3, 'a budova je tak blízko silnici, jak souprava dovolí', `kabina ${n2(-Math.max(...over))} m od hranice`)
const poly = rampPoly(B)
const trees = [...S.site.bays, ...(S.site.trees ?? []).map(([x, z]) => ({ x0: x - 1, x1: x + 1, z0: z - 1, z1: z + 1 }))]
ok(!trees.some((r) => path.frames.some((f) => [f.tractor, f.trailer].some((q) => q.some(([x, z]) => x > r.x0 - 0.5 && x < r.x1 + 0.5 && z > r.z0 - 0.5 && z < r.z1 + 0.5)))), 've stopě soupravy nestojí auta ani stromy')
ok(S.site.trees.every(([x, z]) => !inside(poly, x, z)), 'na rampě nerostou stromy')
const rampBox = { x0: B.ramp[0], x1: B.x1, z0: Math.min(...poly.map((p) => p[1])), z1: Math.max(...poly.map((p) => p[1])) }
ok(!groundPatches([rampBox]).some((p) => p.x0 < -5 && p.x1 > -5 && p.z0 < 15 && p.z1 > 15), 'trávník nezakrývá rampu')

console.log('\nCHYSTÁNÍ ZÁSILEK')
const prep = block('prep')
const fitF = fitoutAll(S).items.filter((it) => it.block === 'prep')
const pal = fitF.filter((it) => it.kind === 'pallet')
ok(pal.length === 33, 'vejde se připravit celý návěs (33 europalet)', `${pal.length} palet`)
const palTop = Math.max(...pal.map((p) => p.z + FURN.pallet.d / 2))
const aisle = S.depth - S.wall - 0.26 - palTop
ok(aisle >= 3, 'mezi paletami a sloupy zbývá ulička aspoň 3 m', `${n2(aisle)} m`)
ok(palTop <= B.axis - TRAILER.w / 2 + 0.05, 'a vede rovně do návěsu')
ok(Math.min(...pal.map((p) => p.x)) - 0.4 - B.x1 >= 2.2, 'za hranou doku je volno na otočení vozíku')
ok(prep.x1 === block('store-n').x0, 'navazuje bez stěny na sklad')

console.log('\nVRATA ZE SEVERNÍHO DVORA')
const south = openingsFor(S, 'south')
const northHoles = openingsFor(S, 'north')
const gates = northHoles.filter((h) => h.v0 === 0 && h.x1 - h.x0 >= 3.5)
ok(gates.length === 2 && gates.every((g) => g.x0 > block('store-n').x0), 'dvoje vrata v úrovni terénu do skladu')
ok(!south.some((h) => h.v0 === 0 && h.x1 - h.x0 >= 3.5), 'na jihu (3 m od souseda) vrata nejsou')
const yardPoly = S.site.paving.find((p) => p.id === 'dvur').poly
ok(gates.every((g) => inside(yardPoly, (g.x0 + g.x1) / 2, S.depth + 12)), 'před vraty je aspoň 12 m zpevněné plochy')
for (const g of gates) {
  const c = (g.x0 + g.x1) / 2
  const racks = fitoutAll(S).items.filter((it) => it.kind === 'palrack' && Math.abs(it.x - c) < 1.9 + (it.block === 'store-n' ? 1.4 : 0))
  ok(racks.length === 0, `za vraty x ${n1(c)} je volná ulička`)
}
const escapes = south.filter((h) => h.v0 === 0 && h.x0 > block('store').x0 && h.x1 - h.x0 < 1.3)
ok(escapes.length === 2 && escapes[1].x0 - escapes[0].x1 > 25, 'sklad má dva únikové východy na opačných koncích')

console.log('\nSVĚTLO A VSTUPY BYTŮ')
for (const [k, bs] of Object.entries(flats)) {
  const lvl = bs[0].level
  const base = levelBase(S, lvl)
  const entry = bs.find((b) => b.entry)
  ok(south.some((h) => Math.abs(h.v0 - base) < 1e-6 && h.x0 >= entry.x0 && h.x1 <= entry.x1), `byt ${k}: vlastní vchod zvenku`)
  const living = bs.filter((b) => b.type === 'flat' && !b.entry && b.z0 < 0.01)
  ok(living.some((b) => south.some((h) => h.v0 > base + 0.5 && h.x0 >= b.x0 && h.x1 <= b.x1)), `byt ${k}: obytná místnost má okno na jih`)
}
const items = fitoutAll(S).items
for (const k of ['A', 'B', 'C']) {
  ok(items.some((it) => it.kind === 'skylight' && it.block === `p${k}-bed`), `byt ${k}: ložnice má střešní okno`)
}

console.log('\nPOŽÁRNÍ ÚSEKY')
const comp = {}
for (const [name, ids] of Object.entries(S.compartments)) for (const id of ids) comp[id] = name
ok(S.blocks.every((b) => comp[b.id]), 'každá místnost patří do úseku', S.blocks.filter((b) => !comp[b.id]).map((b) => b.id).join(', '))
const segs = partitionsFor(S)
const isStore = (id) => comp[id] === 'store'
const border = segs.filter((s) => isStore(s.blocks[0]) !== isStore(s.blocks[1]))
ok(border.length > 5 && border.every((s) => s.fire), 'sklad i chystání odděluje od zbytku všude požární stěna', `${border.length} úseků`)
const flatLinks = S.links.filter((l) => !!block(l.a).flat !== !!block(l.b).flat)
ok(flatLinks.length === 0, 'z bytů nevedou dveře do kanceláří ani do skladu')

console.log('\nVYBAVENÍ, SCHODIŠTĚ, ROZVODY')
const fit = fitoutAll(S)
ok(fit.dropped === 0, 'nic z místností nevypadlo', `${fit.items.length} kusů`)
const stairs = fit.items.filter((it) => it.kind === 'stairs')
ok(stairs.length === 1, 'jedno schodiště do patra kanceláří')
const hole = stairOpening(stairs[0], FURN)
ok(S.blocks.some((b) => b.level === 1 && TYPES[b.type].label === 'Komunikace'
  && hole.x0 >= b.x0 - 0.11 && hole.x1 <= b.x1 + 1e-9 && hole.z0 >= b.z0 - 1e-9 && hole.z1 <= b.z1 + 1e-9),
  'prostup schodiště ústí celý do komunikace')
const upper = S.blocks.find((b) => b.id === 'core-1f')
const drawn = floorHole(hole, upper)
ok(Math.abs(upper.z1 - drawn.v1 - Math.max(hole.z0, upper.z0)) < 1e-9 && Math.abs(upper.z1 - drawn.v0 - Math.min(hole.z1, upper.z1)) < 1e-9,
  'díra ve stropě se kreslí nad schody, ne zrcadlově')
ok(fit.counts.palrack >= 20, 'paletové regály', `${fit.counts.palrack} polí`)
const mep = computeMEP(S)
ok(mep.totals.vzt > 0 && mep.totals.elecCalc > 0, 'dimenze se spočítaly')
const lowInStore = mep.routes.filter((r) => r.kind === 'spine')
  .flatMap((r) => r.points.map((p) => ({ ...p, s: r.service })))
  .filter((p) => p.x > S.spineRise.x + 0.1 && p.s !== 'drain' && p.y < 4.5)
const inLane = mep.routes.filter((r) => r.service !== 'drain').flatMap((r) => r.points.map((p, i) => [p, r.points[i + 1], r]))
  .filter(([a, b]) => b && Math.min(a.y, b.y) < 4.2
    && Math.max(a.x, b.x) > 0 && Math.min(a.x, b.x) < prep.x1 && Math.max(a.z, b.z) > B.axis - 1.2 && Math.min(a.z, b.z) < B.axis + 1.5)
ok(inLane.length === 0, 'uličkou k doku nevede pod 4,2 m žádné potrubí ani kabel',
  inLane.slice(0, 3).map(([, , r]) => `${r.service}/${r.block}`).join(', '))
ok(lowInStore.length === 0, 'páteř ve skladu vede nad regály, ne přes uličky')

console.log('\nPRŮCHODNOST (walk test)')
const wg0 = walkGrid(S, 0, 0.3)
const go = (g, from, to, msg, max = 99) => {
  const d = findPath(g, from, to)
  ok(d !== null && d <= max, msg, d === null ? 'CESTA NEEXISTUJE' : `${n1(d)} m`)
}
// cílem je místnost, ne její střed — uprostřed stojí postel nebo stůl
const reach = (g, from, b, msg) => {
  let best = null
  for (let x = b.x0 + 0.4; x < b.x1 - 0.3 && best === null; x += 0.4) {
    for (let z = b.z0 + 0.4; z < b.z1 - 0.3 && best === null; z += 0.4) {
      if (!g.blocked[g.idx(Math.floor(x / 0.1), Math.floor(z / 0.1))]) best = findPath(g, from, { x, z })
    }
  }
  ok(best !== null, msg, best === null ? 'CESTA NEEXISTUJE' : `${n1(best)} m`)
}
const vstup = { x: 3.5, z: 0.6 }
go(wg0, vstup, { x: 2.6, z: 10.5 }, 'vstup → kanceláře v přízemí')
go(wg0, vstup, { x: 5.8, z: 10.9 }, 'vstup → kuchyňka')
go(wg0, vstup, { x: 10, z: 9.4 }, 'vstup → šatna a WC')
go(wg0, vstup, { x: 19, z: 9.6 }, 'vstup → expedice')
go(wg0, vstup, { x: 24, z: 10.9 }, 'vstup → sklad')
go(wg0, vstup, { x: 3, z: 15.6 }, 'vstup → hrana čelního doku')
go(wg0, { x: 19, z: 9.6 }, { x: 19.5, z: 15 }, 'expedice → chystání zásilek', 8)
go(wg0, { x: 28.8, z: 17.6 }, { x: 19, z: 9.6 }, 'vstup ze dvora → expedice', 30)
go(wg0, { x: 31.5, z: 17.6 }, { x: 31.5, z: 2 }, 'vrata ze dvora → ulička mezi regály')
go(wg0, vstup, { x: 54, z: 14 }, 'vstup → západní konec skladu')
go(wg0, { x: 20, z: 15.6 }, { x: 0.6, z: 12.7 }, 'únik z chystání na východ', 40)
ok(wg0.blocked[wg0.idx(6, 156)] === 1, 'do výřezu doku se nedá spadnout cestou')
go(wg0, { x: 54, z: 17 }, { x: 54.3, z: 0.6 }, 'únik ze západního konce skladu', 40)
go(wg0, { x: 38, z: 14 }, { x: 54.3, z: 0.6 }, 'únik ze středu skladu', 40)
for (const [k, bs] of [['1', flats[1]], ['2', flats[2]]]) {
  const e = bs.find((b) => b.entry)
  for (const b of bs.filter((x) => !x.entry)) {
    reach(wg0, { x: (e.x0 + e.x1) / 2, z: 0.6 }, b, `byt ${k}: předsíň → ${b.name}`)
  }
}
const wg1 = walkGrid(S, 1, 0.25)
for (const k of ['A', 'B', 'C']) {
  const e = flats[k].find((b) => b.entry)
  for (const b of flats[k].filter((x) => !x.entry)) {
    reach(wg1, { x: (e.x0 + e.x1) / 2, z: 0.6 }, b, `byt ${k}: předsíň → ${b.name}`)
  }
}
reach(wg1, { x: 5.8, z: 8.4 }, block('meeting'), 'schodiště → zasedačka')
reach(wg1, { x: 5.8, z: 8.4 }, block('office-1f'), 'schodiště → kanceláře v patře')

console.log(fail === 0 ? '\n✓ vše prošlo\n' : `\n✗ ${fail} selhalo\n`)
process.exit(fail ? 1 : 0)
