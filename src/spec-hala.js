// spec-hala.js — VARIANTA F: celá budova 18 × 56 m najednou, s čelním dokem.
//
// Zadání (28. 12. 2026): rovnou ta větší budova ~1 000 m², vepředu kanceláře,
// za nimi (zatím na zkoušku) byty a zbytek normální sklad. K tomu DRUHÝ vstup
// do skladu z předního čela podél severní stěny: kamion tam couvá a stojí
// asi o metr níž, takže ložná plocha je v rovině s podlahou skladu.
//
// Upřesnění téhož dne: couvá se ZE SILNICE od začátku točny, návěs zajede asi
// 2 m pod střechu, kabina stojí na hraně pozemku a budova je co nejblíž ulici.
// Pruh podél severní stěny za dokem slouží k chystání zásilek.
//
// POZEMEK JE SKUTEČNÝ TVAR parcely 2360/110 (k. ú. Pelhřimov, 2 864 m²) i se
// silnicí a točnou — lomové body z RÚIAN (ČÚZK) staženy 28. 12. 2026. Osa x
// jde podél jižní hranice; „sever“ modelu míří asi 22° na západ od skutečného.
//
// Souřadnice jako všude: x = 0 východní průčelí (roste na západ), z = 0 jižní
// stěna (roste na sever).
//
// PROČ STOJÍ HALA NA JIHU: severovýchodní roh ukusuje točna, u severní hranice
// je pozemek dlouhý jen 48 m. Souprava 16,65 m potřebuje před vraty 14,45 m
// a hala 56 m, takže se to i s odstupem 2 m od západu vejde jen k jihu:
// 3 m od jižní hranice. Dvůr s vraty pro dodávky je proto na severu.
//
// RAMPA JE CELÁ VENKU a klesá od ulice ke hraně skladu. Návěs při nakládce
// stojí ve sklonu 7,1 % zádí dolů. Strop, který uvádějí výrobci doků, je 10 %;
// pro ruční paletový vozík se u novostaveb počítá nejvýš 6 %. Terén v modelu
// je rovina, vrstevnice ale ukazují silnici níž než budovu (viz README).
//
// Rozšíření rampy k točně kopíruje stopu soupravy z truck.js + 0,4 m.

import { SPEC_BYTY, TYPES } from './spec-byty.js'

export { TYPES }

const DROP = 1.2                    // výška ložné plochy návěsu [m]
const INSIDE = 2.2                  // jak hluboko zajede záď návěsu pod střechu [m]
const EDGE = INSIDE + 0.3           // hrana podlahy skladu, 0,3 m zaberou nárazníky
const Z_N = 11.8                    // severní pruh (chystání zásilek) začíná tady

// Skutečná parcela od JZ rohu proti směru hodin; body 2–8 jsou hrana silnice a točny
const PARCEL = [[58.1, -3], [-20.4, -3], [-14.05, 18.29], [-12.63, 21.3], [-9.4, 24.98], [-6.32, 27.18],
  [4.41, 33.06], [7.31, 35.26], [10.3, 38.92], [58, 39.17]]
// Pás silnice s točnou mezi parcelami, 13,4 m široký. Od parcely po obvodu točny
// a zpět po protější straně.
const ROAD = [[-31.13, -40.92], ...PARCEL.slice(1, 9),
  [11.46, 41.29], [12.35, 44.44], [12.37, 47.62], [11.86, 50.75], [10.72, 53.74], [8.99, 56.45], [6.72, 58.75],
  [4.1, 60.53], [0.76, 62.06], [-3.92, 62.9], [-12.17, 59.58], [-13.87, 58.35], [-15.99, 55.98], [-17.84, 53.23],
  [-20.37, 44.61], [-31.15, 8.06], [-39.41, -19.92], [-43.86, -34.93]]

const STREET = -14.3                // odsud rampa klesá (hranice pozemku u severní hrany vrat)
// hrany rampy od budovy k ulici: stopa soupravy + 0,4 m. Na sever se rozšiřuje
// oblouk k točně, na jih vybočuje záď návěsu.
const RAMP_SOUTH = [[0, 13.8], [-2, 13.8], [-9, 12.65], [STREET, 12.65]]
const RAMP_NORTH = [[0, 18.4], [-9.8, 18.4], [-11, 19.4], [-11.8, 21], [-12.19, 21.8]]
const CH = 1.8                      // chodbový pruh bytu
const RENT_2KK = 12000 * 12         // zadaný nájem 2+kk (23. 8. 2026)

const FROM_B = (id) => ({ ...SPEC_BYTY.blocks.find((b) => b.id === id) })

/** Byt 2+kk v patře, 4,67 × 11,8 m = 55 m². Ložnice má střešní okna na sever. */
function flat(letter, X0, X1, mirror) {
  const p = `p${letter}`
  const rooms = mirror ? [X0 + CH, X1] : [X0, X1 - CH]
  const strip = mirror ? [X0, X0 + CH] : [X1 - CH, X1]
  const cx = (strip[0] + strip[1]) / 2
  const B = (id, name, type, [x0, x1], z0, z1, extra) => ({
    id: `${p}-${id}`, name: `${name} — byt ${letter}`, type, level: 1, mirror,
    x0, x1, z0, z1, flat: letter, ...extra,
  })
  return {
    cx,
    blocks: [
      B('hall', 'Předsíň',            'flat', strip, 0,   2,   { layout: 'nudle-hall', entry: true }),
      B('livw', 'Obývací pokoj',      'flat', strip, 2,   6.2, { layout: 'nudle-livw' }),
      B('liv',  'Obývák + KK',        'flat', rooms, 0,   6.2, { layout: 'nudle-liv' }),
      B('corr', 'Chodba se skříní',   'flat', strip, 6.2, 9,   { layout: 'hala-corr' }),
      B('wc',   'WC',                 'wet',  rooms, 6.2, 7.5, { layout: 'nudle-wc' }),
      B('bath', 'Koupelna',           'wet',  rooms, 7.5, 9,   { layout: 'hala-bath' }),
      B('bed',  'Ložnice',            'flat', [X0, X1], 9, Z_N, { layout: 'hala-bed' }),
    ],
    links: [
      { a: `${p}-hall`, b: `${p}-livw`, type: 'door', at: cx },
      { a: `${p}-livw`, b: `${p}-corr`, type: 'door', at: cx },
      { a: `${p}-corr`, b: `${p}-bed`,  type: 'door', at: cx },
      { a: `${p}-corr`, b: `${p}-wc`,   type: 'door', at: 6.85 },
      { a: `${p}-corr`, b: `${p}-bath`, type: 'door', at: 8.25 },
    ],
    openPairs: [[`${p}-liv`, `${p}-livw`]],
  }
}

const UP = [flat('A', 7, 11.67, true), flat('B', 11.67, 16.33, false), flat('C', 16.33, 21, true)]
const GF = SPEC_BYTY.blocks.filter((b) => b.flat === 1 || b.flat === 2)
const isGF = (id) => /^f[12]-/.test(id)

const GATES = [31.5, 45.5]          // vrata ze severního dvora, v polovinách polí rastru

export const SPEC_HALA = {
  ...Object.fromEntries(['grid', 'depth', 'eaves', 'pitch', 'wall', 'slab', 'clearGF', 'pv']
    .map((k) => [k, SPEC_BYTY[k]])),
  length: 56,
  stage1: 56,                       // staví se naráz, žádná etapa 2

  // Páteř rozvodů nemůže k severní stěně jako u A–C, tam se jezdí s paletami.
  // Vede podél vnitřní stěny a ve skladu stoupá pod střechu nad regály.
  spineZ: 11.1,
  spineRise: { x: 21.4, y: 5.35 },

  gate: { width: 4.0, height: 4.2 },
  utilities: { elecConnectionArea: 1008, mainBreaker: 'stage', retention: 'stage' },

  // Prosklené průčelí končí u kanceláří, severní pole je plný panel s vraty.
  eastGlass: [0, Z_N],
  midColumns: [[7, 4.6], [7, 9], [14, 7], [14, 9.6], [21, 7]],
  gtaStart: { x: -10, z: 3 },
  view: { pos: [-47, 22, -23], target: [10, 0, 11] },    // vidět je čelo, dok i začátek točny
  blindWalls: [],                   // na severu je dvůr, ne hranice

  // ------------------------------------------------------------- čelní dok
  // x0…x1, z0…z1 je výřez v podlaze haly, do kterého zajede záď návěsu
  bay: {
    x0: 0, x1: EDGE, z0: 13.8, z1: 17.4, drop: DROP,
    rear: INSIDE, axis: 15.6,
    ramp: [STREET, EDGE],
    street: [[STREET, 17.4], ...PARCEL.slice(2, 4)],  // hranice u ulice, kde je rampa ještě v rovině
    south: RAMP_SOUTH, north: RAMP_NORTH,            // půdorys rampy venku
    gateH: 3.4,                                      // vrata nad úrovní podlahy skladu
    straight: 3,                                     // poslední metry se couvá rovně
    turn: (106.6 * Math.PI) / 180,                   // oblouk z osy silnice (od točny) do osy doku
    margin: 0.3,                                     // rezerva řidiče na každou stranu
  },

  openings: [
    { side: 'east', x0: 13.8, x1: 17.4, v0: 0, v1: 3.4, note: 'vrata čelního doku' },
    { side: 'east', x0: 12.2, x1: 13.2, v0: 0, v1: 2.0, door: 'escape', note: 'únik z chystání, vstup řidiče' },
    ...GATES.map((x) => ({ side: 'north', x0: x - 2, x1: x + 2, v0: 0, v1: 4.2, door: 'sectional',
      note: 'vrata 4,0 × 4,2 m ze dvora v úrovni terénu — dodávky a sólo vozy' })),
    { side: 'north', x0: 28.3, x1: 29.3, v0: 0, v1: 2.0, door: 'escape', note: 'vstup personálu ze dvora' },
    { side: 'south', x0: 22.4, x1: 23.4, v0: 0, v1: 2.0, door: 'escape', note: 'únik ze skladu' },
    { side: 'south', x0: 53.8, x1: 54.8, v0: 0, v1: 2.0, door: 'escape', note: 'únik ze skladu' },
    // pásové okno pod okapem — denní světlo skladu z jihu
    ...[24.5, 31.5, 38.5, 45.5, 52.5].map((x) => ({ side: 'south', x0: x - 2.6, x1: x + 2.6, v0: 4.6, v1: 5.6 })),
  ],

  // --------------------------------------------------------------- pozemek
  site: {
    parcel: { poly: PARCEL, area: 2864, x0: -20.4, x1: 58.1, z0: -3, z1: 39.17 },
    road: { poly: ROAD, width: 13.4 },
    turnaround: { x: -3.25, z: 46.7, d: 31.3 },      // kružnice proložená body z katastru
    yard: [],
    docks: [],
    paving: [
      { id: 'predpoli',  mat: 'asphalt', poly: [[-20.4, -3], [-1.6, -3], [-1.6, 13.8], ...RAMP_SOUTH.slice(1), [STREET, 17.4]] },
      { id: 'chodnik-v', mat: 'paving',  x0: -1.6, x1: 0,  z0: -3, z1: 13.8 },
      { id: 'chodnik-j', mat: 'paving',  x0: 0,    x1: 56, z0: -3, z1: 0 },
      // dvůr: vjezd rovnou z točny, vrata skladu a parkování u severní hranice
      { id: 'dvur',      mat: 'asphalt', poly: [[-2, 29.55], [4.41, 33.06], [5.8, 34.1], [49.5, 34.1], [49.5, 18], [28, 18], [28, 27.4], [2, 27.4]] },
    ],
    bays: [
      // před kancelářemi: návštěvy a byty
      { x0: -6.8, x1: -1.8, z0: -2.9, z1: 0.6, bf: true },
      ...Array.from({ length: 4 }, (_, i) => ({ x0: -6.8, x1: -1.8, z0: 0.6 + i * 2.5, z1: 3.1 + i * 2.5 })),
      ...Array.from({ length: 14 }, (_, i) => ({ x0: 14 + i * 2.5, x1: 16.5 + i * 2.5, z0: 34, z1: 38.9 })),
    ],
    // plot; otevřené je předpolí, rampa a vjezd do dvora
    fence: [
      [[-20.4, -3], [58.1, -3], [58, 39.17], [10.3, 38.92], [7.31, 35.26], [6.3, 34.5]],
      [[-2.6, 29.22], [-6.32, 27.18], [-9.4, 24.98], [-11.9, 22.13]],
    ],
    trees: [[53.5, 22], [54, 28.5], [53.5, 34.5], [9, 22.6], [18, 22.6], [-4, 24]],
    binstore: { x: -11, z: 11.3 },
  },

  program: {
    office:  { staff: 8, staffTarget: 10, desks: 10 },
    meeting: { seats: 8 },
    flats:   { units: 5, layout: '2+kk', persons: 2 },
    store:   { forklifts: 2 },
  },

  // Sklad a chystání jsou jeden prostor i jeden úsek, všechno k bytům
  // a kancelářím je požární stěna.
  compartments: {
    office: ['lobby', 'core', 'office-gf', 'commons', 'hall-gf', 'wc-gf', 'expedice',
             'office-1f', 'wc-1f', 'core-1f', 'meeting'],
    tech:   ['plant'],
    store:  ['store', 'store-n', 'prep'],
    byt1:   GF.filter((b) => b.flat === 1).map((b) => b.id),
    byt2:   GF.filter((b) => b.flat === 2).map((b) => b.id),
    ...Object.fromEntries(UP.map((u, i) => [`byt${'ABC'[i]}`, u.blocks.map((b) => b.id)])),
  },

  exterior: {
    walkway: { x0: 7.3, x1: 18.0, depth: 1.5, level: 1 },
    stairs: { x0: 7.3, x1: 13.5, z0: -2.7, z1: -1.5, landing: 0.9 },
  },

  wallGaps: [],

  openPairs: [
    ['lobby', 'core'], ['office-gf', 'commons'],
    ['store', 'store-n'], ['store', 'prep'], ['prep', 'store-n'],
    ...SPEC_BYTY.openPairs.filter((p) => p.every(isGF)),
    ...UP.flatMap((u) => u.openPairs),
  ],

  links: [
    { a: 'lobby',   b: 'office-gf', type: 'door',    at: 1.5 },
    { a: 'core',    b: 'commons',   type: 'door',    at: 5.8 },
    { a: 'core',    b: 'hall-gf',   type: 'door',    at: 7.7,  note: 'z kanceláří do zázemí a skladu' },
    { a: 'hall-gf', b: 'wc-gf',     type: 'door',    at: 8.0 },
    { a: 'hall-gf', b: 'plant',     type: 'service', at: 13.4 },
    { a: 'hall-gf', b: 'expedice',  type: 'door',    at: 19.0 },
    { a: 'hall-gf', b: 'store',     type: 'service', at: 7.7,  note: 'požární dveře do skladu' },
    { a: 'expedice', b: 'prep',     type: 'service', at: 19.7, note: 'požární dveře z expedice rovnou k zásilkám' },
    { a: 'core-1f', b: 'office-1f', type: 'door',    at: 4.5 },
    { a: 'core-1f', b: 'wc-1f',     type: 'door',    at: 5.0 },
    { a: 'core-1f', b: 'meeting',   type: 'double',  at: 5.8 },
    ...SPEC_BYTY.links.filter((l) => isGF(l.a) && isGF(l.b)),
    ...UP.flatMap((u) => u.links),
  ],

  // Nájem se zadává za byt, náklady celé budovy neznáme → ekonomika se tu
  // schválně nepočítá (viz README), jen se drží zadaná sazba.
  rentPerFlat: RENT_2KK,

  blocks: [
    // ------------------------------------------ kanceláře, přízemí (x 0–7)
    FROM_B('lobby'),
    FROM_B('core'),
    { id: 'office-gf', name: 'Kanceláře 1P',          type: 'office', level: 0, x0: 0,   x1: 3.2, z0: 3.2, z1: Z_N, layout: 'hala-office' },
    { id: 'commons',   name: 'Kuchyňka',              type: 'lobby',  level: 0, x0: 3.2, x1: 7,   z0: 9,   z1: Z_N, layout: 'hala-kuchyn' },
    // ------------------------------- zázemí za byty (bez světla, x 7–21)
    { id: 'hall-gf',   name: 'Chodba do skladu',      type: 'circ',   level: 0, x0: 7,    x1: 21,   z0: 7,   z1: 8.4, layout: 'hala-chodba' },
    { id: 'wc-gf',     name: 'Šatna, sprcha a WC',    type: 'wet',    level: 0, x0: 7,    x1: 12.5, z0: 8.4, z1: Z_N,  layout: 'hala-wc' },
    { id: 'plant',     name: 'Technická místnost',    type: 'plant',  level: 0, x0: 12.5, x1: 17,   z0: 8.4, z1: Z_N,  layout: 'hala-plant' },
    { id: 'expedice',  name: 'Expedice',              type: 'office', level: 0, x0: 17,   x1: 21,   z0: 8.4, z1: Z_N,  layout: 'hala-expedice' },
    ...GF.map((b) => ({ ...b })),
    // ------------------------------------------------------ kanceláře, patro
    { ...FROM_B('office-1f'), name: 'Kanceláře — patro', layout: 'hala-office-1f' },
    FROM_B('wc-1f'),
    FROM_B('core-1f'),
    { id: 'meeting',   name: 'Zasedačka',             type: 'meeting', level: 1, x0: 0,  x1: 7,    z0: 9,   z1: Z_N, layout: 'hala-meeting' },
    ...UP.flatMap((u) => u.blocks),
    // -------------------------------------------------- chystání a sklad
    { id: 'prep',      name: 'Chystání zásilek',      type: 'storage', level: 'full', enclosed: true, x0: 0,  x1: 28, z0: Z_N, z1: 18, layout: 'hala-chystani' },
    { id: 'store',     name: 'Sklad',                 type: 'storage', level: 'full', enclosed: true, x0: 21, x1: 56, z0: 0,  z1: Z_N, layout: 'hala-sklad' },
    { id: 'store-n',   name: 'Sklad — severní pruh', type: 'storage', level: 'full', enclosed: true, x0: 28, x1: 56, z0: Z_N, z1: 18, layout: 'hala-sever' },
  ],
}
