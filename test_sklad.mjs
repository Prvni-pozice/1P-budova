// test_sklad.mjs — kontroly varianty E (sklad + kanceláře na pozemku).
// Spouštět: node test_sklad.mjs
//
// Hlídá to, co je na téhle variantě nové oproti A–C: usazení budovy na
// konkrétní parcelu s odstupy podle zadání, zapuštěný dvůr s dokovacími
// vraty, sklon příjezdové rampy a fakt, že se souprava před doky vejde
// a za budovou má kde otočit. K tomu obvyklé kontroly dispozice.
import { SPEC_SKLAD as S, TYPES } from './src/spec-sklad.js'
import { areaTotals, area, levelBase } from './src/spec.js'
import { openingsFor, partitionsFor, stairOpening } from './src/building.js'
import { fitoutAll, FURN } from './src/fitout.js'
import { computeMEP } from './src/mep.js'
import { walkGrid, findPath } from './src/walk.js'
import { groundPatches } from './src/yard.js'

let fail = 0
const ok = (cond, msg, extra = '') => {
  console.log(`${cond ? '  ok  ' : ' FAIL '} ${msg}${extra ? '  → ' + extra : ''}`)
  if (!cond) fail++
}
const n1 = (v) => v.toFixed(1)
const P = S.site
const B = P.parcel
const YARD = -P.dockDrop

console.log('OBÁLKA A PLOCHY')
const A = areaTotals(S)
ok(S.stage1 % S.grid === 0, 'délka haly je násobek rastru', `${S.stage1} = ${S.stage1 / S.grid} × ${S.grid}`)
ok(A.footprint === S.stage1 * S.depth, 'půdorys', `${A.footprint} m²`)
ok(A.gf + A.up === A.total && A.total > 600, 'podlahová plocha', `${A.total} m² (koef. ${A.ratio.toFixed(2)}×)`)
const store = S.blocks.find((b) => b.id === 'store')
const offices = S.blocks.filter((b) => b.id !== 'store')
ok(store.level === 'full', 'sklad jde přes plnou výšku (žádné mezipatro)')
ok(area(store) > offices.filter((b) => b.level !== 1).reduce((s, b) => s + area(b), 0),
  'sklad je větší než celé přízemí kanceláří', `${area(store)} m²`)
ok(offices.every((b) => b.x1 <= store.x0 + 1e-9),
  'všechny kanceláře leží VÝCHODNĚ od skladu (x < ' + store.x0 + ')')
const gfOff = offices.filter((b) => b.level === 0).reduce((s, b) => s + area(b), 0)
const upOff = offices.filter((b) => b.level === 1).reduce((s, b) => s + area(b), 0)
ok(Math.abs(gfOff - upOff) < 0.01, 'kanceláře jsou ve dvou stejných podlažích', `2 × ${gfOff} m²`)
ok(S.eaves - (S.clearGF + S.slab) >= 2.5, 'světlá výška patra kanceláří',
  `${n1(S.eaves - S.clearGF - S.slab)} m`)

console.log('\nDISPOZICE — pokrytí a překryvy')
for (const lvl of [0, 1]) {
  const here = S.blocks.filter((b) => b.level === lvl || (lvl === 0 && b.level === 'full'))
  let cells = 0; let covered = 0; let over = 0
  const xMax = lvl === 0 ? S.stage1 : 10.5
  for (let x = 0.25; x < xMax; x += 0.5) {
    for (let z = 0.25; z < S.depth; z += 0.5) {
      cells++
      const n = here.filter((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1).length
      if (n >= 1) covered++
      if (n > 1) over++
    }
  }
  ok(covered === cells, `podlaží ${lvl}: půdorys je beze zbytku pokrytý`, `${covered}/${cells}`)
  ok(over === 0, `podlaží ${lvl}: bloky se nepřekrývají`)
}

console.log('\nUSAZENÍ NA POZEMKU')
const w = B.x1 - B.x0
const d = B.z1 - B.z0
ok(w * d > 2800 && w * d < 2950, 'výměra pozemku odpovídá parcele 2360/110', `${w} × ${d} = ${w * d} m²`)
ok(Math.abs((B.z1 - S.depth) - 2) < 0.51, 'sever: ~2 m od hranice pozemku', `${n1(B.z1 - S.depth)} m`)
ok(Math.abs(-B.x0 - 15) < 0.51, 'východ: ~15 m od příjezdové silnice', `${n1(-B.x0)} m`)
ok(B.x1 - S.stage1 >= 20, 'západ: za budovou zbývá plocha na otočku', `${n1(B.x1 - S.stage1)} m`)
ok(-B.z0 >= 24, 'jih: manipulační plocha před vraty', `${n1(-B.z0)} m`)
ok(B.x0 <= 0 && B.x1 >= S.stage1 && B.z0 <= 0 && B.z1 >= S.depth, 'budova leží celá uvnitř pozemku')

console.log('\nZAPUŠTĚNÝ DVŮR A RAMPA')
ok(P.dockDrop >= 1.0 && P.dockDrop <= 1.35,
  'dvůr zapuštěn na dokovací výšku (ložná plocha návěsu)', `−${P.dockDrop.toFixed(2)} m`)
const apron = P.yard.find((r) => r.id === 'apron')
const otocka = P.yard.find((r) => r.id === 'otocka')
ok(apron && Math.abs(apron.z1) < 1e-9, 'apron přiléhá k jižní stěně skladu')
ok(apron.x0 <= store.x0 + 1e-9 && apron.x1 >= S.stage1, 'apron je pod celou délkou skladu')
ok(0 - apron.z0 >= 24, 'hloubka apronu na kolmé couvání soupravy', `${n1(-apron.z0)} m`)
ok(otocka && otocka.x0 >= S.stage1 - 1e-9, 'otočka leží ZA budovou (na západ od západního štítu)')
// Otočka není samostatná kapsa: navazuje na apron, takže plocha ZA budovou
// je souvislý pruh přes celou hloubku pozemku. Souprava se v něm otočí.
const otW = otocka.x1 - otocka.x0
const otL = otocka.z1 - apron.z0
ok(otW >= 20 && otL >= 35, 'plocha za budovou má rozměr na otáčení soupravy',
  `${otW} × ${otL} m`)
ok(P.turning && P.turning.d <= otW && P.turning.d <= otL
  && P.turning.x - P.turning.d / 2 >= otocka.x0 && P.turning.x + P.turning.d / 2 <= otocka.x1,
  'vlečná kružnice se do plochy za budovou vejde', `Ø ${P.turning?.d} m`)
ok(Math.abs(otocka.z0 - apron.z1) < 1e-9 && otocka.x0 < apron.x1,
  'apron a otočka na sebe navazují — dvůr je jedna souvislá plocha')
const R = P.ramp
const grade = P.dockDrop / (R.x1 - R.x0)
ok(grade <= 0.08, 'sklon příjezdové rampy do 8 %', `${(grade * 100).toFixed(1)} %`)
ok(R.z1 - R.z0 >= 6.0, 'šířka rampy pro soupravu', `${n1(R.z1 - R.z0)} m`)
ok(Math.abs(R.x1 - apron.x0) < 1e-9, 'rampa ústí přesně na hranu apronu')
ok(R.z1 <= apron.z1 && R.z0 >= apron.z0, 'rampa ústí do apronu, ne mimo dvůr')
// rampa nesmí procházet pod budovou ani přes předpolí kanceláří
ok(R.z1 <= 0, 'rampa vede jižně od budovy, nekříží vstup do kanceláří')
// trávník se musí kolem dvora rozpadnout přesně na jeho hranách
const patches = groundPatches(P.yard, 100)
const inYard = (x, z) => P.yard.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1)
let holeOK = true
for (const p of patches) {
  const mx = (p.x0 + p.x1) / 2
  const mz = (p.z0 + p.z1) / 2
  if (inYard(mx, mz)) holeOK = false
}
ok(holeOK, 'trávník má díru přesně tam, kde je zapuštěný dvůr', `${patches.length} dlaždic`)

console.log('\nDOKOVACÍ VRATA')
const south = openingsFor(S, 'south')
const gates = south.filter((h) => h.v0 === 0 && h.x1 - h.x0 >= 2.5 && h.x0 >= store.x0)
ok(gates.length >= 3, 'vrat do skladu je víc než dosavadní dvě', `${gates.length} ks`)
ok(P.docks.length === gates.length, 'každý dok má v jižní fasádě vrata')
for (const g of gates) {
  ok(g.x0 >= store.x0 && g.x1 <= store.x1, `vrata ${n1(g.x0)}–${n1(g.x1)} leží ve stěně skladu`)
  ok(g.v1 + 0.15 <= S.eaves, `vrata ${n1(g.x0)}–${n1(g.x1)} se vejdou pod okap`, `${g.v1} < ${S.eaves} m`)
}
const xs = P.docks.map((x) => x.x).sort((a, b) => a - b)
for (let i = 1; i < xs.length; i++) {
  ok(Math.abs(xs[i] - xs[i - 1] - S.grid) < 1e-9,
    `rozteč doků ${i} sedí na rastr haly`, `${xs[i] - xs[i - 1]} m`)
}
ok(xs.every((x) => Math.abs(((x - S.grid / 2) % S.grid)) < 1e-9),
  'doky stojí v POLOVINÁCH polí, ne na rámech')
// práh vrat je na kótě podlahy, dvůr o 1,20 m níž → návěs najíždí přímo
ok(gates.every((g) => g.v0 === 0), 'práh vrat je na kótě podlahy skladu (nikoli dvora)')
ok(P.docks.every((dk) => dk.x - P.door.width / 2 > store.x0 + 0.5
  && dk.x + P.door.width / 2 < store.x1 - 0.5), 'doky nezasahují do rohů haly')
// souprava 16,5 m zacouvaná do doku se vejde do hloubky apronu
ok(16.5 <= -apron.z0, 'souprava 16,5 m se vejde před doky i s odstupem',
  `${n1(-apron.z0 - 16.5)} m rezervy`)
// před doky nesmí stát nic z ploch na kótě terénu
const clash = (P.paving ?? []).filter((p) => p.x1 > apron.x0 && p.x0 < apron.x1
  && p.z1 > apron.z0 && p.z0 < apron.z1)
ok(clash.length === 0, 'na manipulační ploše nestojí žádná plocha na kótě terénu',
  clash.map((c) => c.id).join(', '))
// úniková cesta ze skladu vede ven (a není to dokovací vrata — pod nimi je sráz)
const escape = south.find((h) => h.v0 === 0 && h.x1 - h.x0 < 1.2 && h.x0 >= store.x0)
ok(!!escape, 'sklad má vlastní únikové dveře do dvora',
  escape ? `x ${n1(escape.x0)}–${n1(escape.x1)}` : '')
ok(!!P.escapeStair && P.escapeStair.x > escape.x0 - 0.6 && P.escapeStair.x < escape.x1 + 0.6,
  'pod únikovými dveřmi stojí schodiště do dvora (1,20 m sráz)')

console.log('\nOBÁLKA — sever, střecha, FVE')
ok(openingsFor(S, 'north').length === 0, 'severní stěna je slepá (2 m od hranice)')
ok((S.blindWalls ?? []).includes('north'), 'sever je vedený jako slepá stěna i ve spec')
ok(S.pv.roofSouth && !S.pv.roofNorth, 'FVE jen na jižní rovině střechy')

console.log('\nPOŽÁRNÍ ÚSEKY')
const comp = {}
for (const [name, ids] of Object.entries(S.compartments)) for (const id of ids) comp[id] = name
ok(S.blocks.every((b) => comp[b.id]), 'každá místnost patří do požárního úseku',
  S.blocks.filter((b) => !comp[b.id]).map((b) => b.id).join(', '))
ok(comp.store === 'store' && comp.lobby === 'office' && comp.plant === 'tech',
  'sklad, kanceláře a strojovna jsou tři různé úseky')
const segs = partitionsFor(S)
const storeWalls = segs.filter((s) => s.blocks.includes('store'))
ok(storeWalls.length > 0 && storeWalls.every((s) => s.fire),
  'každá stěna mezi skladem a kancelářemi je požární', `${storeWalls.length} úseků`)
const doorsToStore = S.links.filter((l) => l.a === 'store' || l.b === 'store')
ok(doorsToStore.length === 1, 'do skladu vede zevnitř jediné dveřní propojení',
  doorsToStore.map((l) => `${l.a}→${l.b}`).join(', '))

console.log('\nSCHODIŠTĚ A STROP')
const fit = fitoutAll(S)
const stairs = fit.items.filter((it) => it.kind === 'stairs')
ok(stairs.length === 1, 'jedno schodiště do patra')
const hole = stairOpening(stairs[0], FURN)
const above = S.blocks.filter((b) => b.level === 1
  && hole.x0 >= b.x0 - 1e-9 && hole.x1 <= b.x1 + 1e-9
  && hole.z0 >= b.z0 - 1e-9 && hole.z1 <= b.z1 + 1e-9)
ok(above.length === 1, 'prostup schodiště leží celý v jednom bloku patra',
  above.map((b) => b.id).join(', ') || 'NIKDE')
ok(above[0] && TYPES[above[0].type].label === 'Komunikace',
  'nahoře se vystupuje do komunikace, ne do místnosti')
ok(fit.dropped === 0, 'žádné vybavení nevypadlo z místností', `${fit.items.length} kusů`)

console.log('\nROZVODY')
const t = computeMEP(S).totals
ok(S.spineZ > S.depth - 1.5 && S.spineZ < S.depth,
  'servisní páteř běží u slepé severní stěny', `z = ${S.spineZ}`)
ok(t.vzt > 0 && t.heat > 0 && t.elecCalc > 0, 'dimenze se spočítaly',
  `VZT ${Math.round(t.vzt)} m³/h · ztráta ${n1(t.heat)} kW · ${n1(t.elecCalc)} kW`)
const plant = S.blocks.find((b) => b.type === 'plant')
ok(plant.z0 === 0 || plant.z1 === S.depth, 'strojovna sedí na obvodové stěně (sání a výfuk)')
ok(plant.z0 === 0, 'a je to JIŽNÍ stěna — severní je slepá, tam se VZT nenadechne')
const louvres = openingsFor(S, 'south').filter((h) => h.v0 >= 1.4 && h.v1 <= S.clearGF
  && h.x0 >= plant.x0 - 2 && h.x1 <= plant.x1 + 2)
ok(louvres.length === 2, 'sání i výfuk mají žaluzii pod stropem strojovny', `${louvres.length} ks`)

console.log('\nPRŮCHODNOST (walk test)')
const wg0 = walkGrid(S, 0, 0.3)
const vstup = { x: 3.15, z: 0.6 }
for (const [name, c] of Object.entries({
  'pata schodiště': { x: 8.4, z: 4.0 },
  'výtah': { x: 9.7, z: 4.6 },
  'kuchyňka': { x: 3.15, z: 8.5 },
  'kancelář expedice': { x: 3.15, z: 11.8 },
  'šatna a WC': { x: 7.0, z: 11.0 },
  'strojovna': { x: 7.0, z: 3.0 },
  'sklad — u dveří': { x: 12.0, z: 5.5 },
  'sklad — západní konec': { x: 33.5, z: 7.0 },
  'sklad — u prostředního doku': { x: 24.5, z: 2.0 },
})) {
  const dist = findPath(wg0, vstup, c)
  ok(dist !== null, `od vstupu: ${name}`, dist !== null ? `${n1(dist)} m` : 'CESTA NEEXISTUJE')
}
const wg1 = walkGrid(S, 1, 0.3)
const podesta = { x: 7.0, z: 10.5 }
for (const [name, c] of Object.entries({
  'kanceláře 1P': { x: 3.15, z: 3.0 },
  'zasedačka': { x: 5.7, z: 8.7 },
  'klidová místnost': { x: 3.15, z: 12.2 },
  'WC patra': { x: 8.0, z: 2.0 },
})) {
  const dist = findPath(wg1, podesta, c)
  ok(dist !== null, `z podesty: ${name}`, dist !== null ? `${n1(dist)} m` : 'CESTA NEEXISTUJE')
}
// úniková vzdálenost ze západního konce skladu k nejbližšímu východu
const escDist = findPath(wg0, { x: 33.5, z: 7.0 }, { x: 13.15, z: 0.6 })
ok(escDist !== null && escDist < 40, 'ze západního konce skladu k únikovým dveřím',
  escDist === null ? 'CESTA NEEXISTUJE' : `${n1(escDist)} m`)

console.log(fail === 0 ? '\n✓ vše prošlo\n' : `\n✗ ${fail} selhalo\n`)
process.exit(fail ? 1 : 0)
