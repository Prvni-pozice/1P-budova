// spec-sklad.js — VARIANTA E: sklad s kancelářemi, usazený na pozemek.
//
// Zadání (7. 9. 2026): z firemní budovy zůstanou jen KANCELÁŘE, a to ve
// dvou podlažích na VÝCHODNÍM konci (do ulice). Všechno za nimi je jeden
// souvislý sklad přes plnou výšku haly. Budova se poprvé u haly kreslí
// i s pozemkem — parcela 2360/110, ul. Kouřimského, Pelhřimov, stejná jako
// u varianty D (osový obdélník 72 × 40 m = 2 880 m²).
//
// Souřadnice — stejný kompas jako u ostatních hal (pravotočivý):
//   x = 0 na VÝCHODNÍM průčelí budovy, roste na ZÁPAD
//   z = 0 na JIŽNÍ stěně (vrata a vstup), roste na SEVER
// Pozemek je proto v ZÁPORNÝCH souřadnicích na východ a na jih od budovy:
//   x −15 … 57  (72 m; x = −15 je hrana příjezdové silnice)
//   z −24 … 16  (40 m; z = 16 je severní hranice)
//
// ODSTUPY podle zadání:
//   sever   16 − 14 = 2,0 m  od severní hranice (stěna je slepá)
//   východ   0 − (−15) = 15 m od příjezdové silnice (parkoviště a vstup)
//   západ   57 − 35 = 22 m  otočka kamionů ZA budovou
//   jih      0 − (−24) = 24 m manipulační plocha před vraty
//
// PROČ HALA JEN 14 m HLUBOKÁ (ostatní varianty mají 18):
// před dokovacími vraty musí zůstat manipulační hloubka. Souprava 16,5 m
// couvá kolmo do doku a při rozteči vrat 7 m na to potřebuje ~24 m. Pozemek
// má 40 m, dva metry padnou na odstup od severní hranice → na budovu zbývá
// 14. Kdyby se hala udělala 18 m hluboká jako varianta A, zbylo by na dvůr
// 20 m a kolmé couvání by nevyšlo.
//
// DOKOVACÍ VRATA A ZAPUŠTĚNÝ DVŮR (jádro zadání):
// podlaha skladu je na ±0,000, manipulační plocha je ZAPUŠTĚNÁ o 1,20 m.
// 1,20 m je běžná výška ložné plochy návěsu — vrata pak vycházejí přímo do
// návěsu přes vyrovnávací můstek, bez rampy uvnitř skladu. Zadání mluvilo
// o „zapustit cca 1 m"; 1,20 je standard, o který se dělají můstky.
// Příjezd z ulice klesá na kótu dvora rampou 15,5 m dlouhou (7,7 %).
//
// POZOR — levnější alternativa k prověření: místo hloubení celého dvora
// o 1,20 m postavit podlahu haly na +0,30 nad rostlý terén a dvůr zapustit
// jen o 0,90. Dokovací výška zůstane 1,20 m, ale ubude třetina výkopu
// a opěrných zdí. Model drží variantu „podlaha = terén", protože ta je
// horší — když vyjde ekonomicky, vyjde i ta druhá.

import { TYPES } from './spec.js'

export { TYPES }

const DOCK_DROP = 1.2        // zapuštění dvora pod podlahu skladu [m]
const DOCKS = [17.5, 24.5, 31.5]   // osy dokovacích vrat (rozteč 7 m = rastr)
const DOOR_W = 3.0           // světlá šířka dokovacích vrat
const DOOR_H = 3.2

export const SPEC_SKLAD = {
  grid: 7,
  length: 35,       // bez etapy 2 — délku určuje otočka za budovou
  stage1: 35,       // 5 rámů à 7 m
  depth: 14,        // rozpon S–J (viz komentář výše)
  eaves: 6.0,
  pitch: 10,
  wall: 0.25,
  slab: 0.3,
  clearGF: 3.0,
  spineZ: 13.1,     // servisní páteř u slepé severní stěny

  // Sever je 2 m od hranice pozemku → slepá stěna, žádné otvory.
  blindWalls: ['north'],

  gate: { width: DOOR_W, height: DOOR_H },

  // Velká souvislá střecha bez vestaveb je nejlepší, co v celém projektu
  // pro FVE bylo — jižní rovina 35 × 7,1 m.
  pv: { roofSouth: true, roofNorth: false, facadeSouth: true, wp: 210, coverage: 0.85 },

  utilities: {
    elecConnectionArea: 490,
    mainBreaker: 'stage',
    retention: 'stage',
  },

  // Sloupy pod stropem kanceláří — stojí v osách příček, ne v místnostech.
  midColumns: [[3.15, 6.5], [3.15, 10.5]],

  gtaStart: { x: 3.15, z: -3 },

  // ------------------------------------------------------------ otvory
  // Co openingsFor neumí odvodit z typu provozu (sklad okna nemá), stojí tady.
  // Práh dokovacích vrat je na kótě podlahy skladu; dvůr je o 1,20 m níž,
  // takže zvenku vrata „visí" přesně ve výšce ložné plochy návěsu.
  openings: [
    ...DOCKS.map((x) => ({
      side: 'south', x0: x - DOOR_W / 2, x1: x + DOOR_W / 2, v0: 0, v1: DOOR_H,
      note: `dokovací vrata ${DOOR_W} × ${DOOR_H} m, práh 1,20 m nad dvorem`,
    })),
    // Nadsvětlík nad vraty v jednotném pásu — jediné denní světlo skladu
    // z jihu (sever je slepý, střešní světlíky jsou nad regály).
    ...DOCKS.map((x) => ({
      side: 'south', x0: x - 1.4, x1: x + 1.4, v0: 4.3, v1: 5.6,
    })),
    // Úniková cesta ze skladu: dveře na venkovní schodiště do dvora.
    // Dokovací vrata únikovou cestou nejsou — pod nimi je 1,20 m sráz.
    { side: 'south', x0: 13.2, x1: 14.1, v0: 0, v1: 2.0, note: 'únik ze skladu na schodiště do dvora' },
  ],

  // ------------------------------------------------------------ pozemek
  site: {
    parcel: { x0: -15, x1: 57, z0: -24, z1: 16 },
    dockDrop: DOCK_DROP,

    // Zapuštěná manipulační plocha (kóta −1,20). Apron je pás před vraty,
    // otočka je plocha ZA budovou — obě na sebe navazují, souprava se tedy
    // otáčí na ploše ve tvaru L, ne v uzavřené kapse.
    yard: [
      { id: 'apron',  x0: 10.5, x1: 57, z0: -24, z1: 0,  note: 'manipulační plocha před doky, hloubka 24 m' },
      { id: 'otocka', x0: 35,   x1: 57, z0: 0,   z1: 16, note: 'otočka za budovou, 22 × 40 m' },
    ],

    // Sjezd z ulice na kótu dvora. 15,5 m na 1,20 m = 7,7 % — pod 8 %,
    // což souprava vyjede i s nákladem a v zimě.
    ramp: { x0: -5, x1: 10.5, z0: -20, z1: -13 },

    // Opěrné zdi tam, kde zapuštěný dvůr sousedí s rostlým terénem.
    // (Boční zdi rampy si dopočítá renderer z rampy samotné.)
    retaining: [
      { x0: 10.5, x1: 10.5, z0: -24, z1: -20, note: 'čelo vany jižně od rampy' },
      { x0: 10.5, x1: 10.5, z0: -13, z1: 0,   note: 'čelo vany pod předpolím kanceláří' },
      { x0: 10.5, x1: 57,   z0: -24, z1: -24, note: 'jižní hranice pozemku' },
      { x0: 57,   x1: 57,   z0: -24, z1: 16,  note: 'západní hranice pozemku' },
      { x0: 35,   x1: 57,   z0: 16,  z1: 16,  note: 'severní hranice u otočky' },
      { x0: 35,   x1: 35,   z0: 14,  z1: 16,  note: 'přechod k pásu za severní stěnou' },
    ],

    // Doky: vyrovnávací můstek, nárazníky, těsnicí límec a vodicí pruhy.
    docks: DOCKS.map((x, i) => ({ x, name: `Dok ${i + 1}` })),
    door: { width: DOOR_W, height: DOOR_H },

    // Únikové schodiště ze skladu do dvora (u dveří x 13,2–14,1).
    escapeStair: { x: 13.65, z0: -4.2, z1: 0 },

    // Zpevněné plochy na kótě terénu (±0,000).
    paving: [
      { id: 'vjezd-os',   mat: 'asphalt', x0: -15,   x1: -8.5, z0: 9,   z1: 15 },
      { id: 'ulicka',     mat: 'asphalt', x0: -8.5,  x1: -2.5, z0: -6,  z1: 15 },
      { id: 'chodnik',    mat: 'paving',  x0: -2.5,  x1: 10.5, z0: -4.5, z1: 0 },
      { id: 'vjezd-nakl', mat: 'asphalt', x0: -15,   x1: -5,   z0: -20, z1: -13 },
    ],

    // Parkování kolmo na uličku, bezbariérové nejblíž vstupu.
    parkX0: -13.5, parkX1: -8.5,
    bays: [
      { z0: 10.5, z1: 14.0, bf: true },
      { z0: 8.0, z1: 10.5 }, { z0: 5.5, z1: 8.0 }, { z0: 3.0, z1: 5.5 },
      { z0: 0.5, z1: 3.0 }, { z0: -2.0, z1: 0.5 }, { z0: -4.5, z1: -2.0 },
    ],

    // Brány v plotu na východní hranici (x = −15).
    gates: [
      { z0: 9, z1: 15, name: 'osobní' },
      { z0: -20, z1: -13, name: 'nákladní' },
    ],

    // Vlečná křivka: kružnice, do které se souprava otočí jedním obloukem.
    // Ø 22 m se do otočky vejde; plný oblouk soupravy 16,5 m chce ~24 m,
    // takže na jeden zátah to je těsné a řidič si pomůže couvnutím. Apron
    // (24 m) na otočku navazuje, takže místa je fakticky dost.
    turning: { x: 46, z: -4, d: 22 },

    trees: [[-11.5, 15.5], [-4.5, -8], [-11.5, -6]],
    binstore: { x: -1.5, z: -3.2 },
    retentionTank: { x: 2, z: -8.5, w: 8, d: 3 },
  },

  program: {
    office:  { staff: 8, staffTarget: 10, desks: 10 },
    meeting: { seats: 8 },
    store:   { racks: 21, forklifts: 2 },
  },

  // Sklad je samostatný požární úsek — dělicí stěna ke kancelářím i ke
  // strojovně je požární (v modelu tlustší a tónovaná).
  compartments: {
    office: ['lobby', 'commons', 'office-gf', 'core', 'wc-gf',
             'office-1f', 'meeting', 'reserve', 'corridor', 'wc-1f'],
    tech:   ['plant'],
    store:  ['store'],
  },

  // Zádveří a schodišťová hala jsou jeden prostor — od vstupu je vidět
  // na schody a recepce obsluhuje obojí.
  openPairs: [['lobby', 'core']],

  wallGaps: [],

  links: [
    // --- přízemí ---
    { a: 'lobby',    b: 'commons',   type: 'door',    at: 5.0,  note: 'z recepce do denní místnosti — u západní stěny, kudy vede průchod' },
    { a: 'commons',  b: 'office-gf', type: 'door',    at: 4.6 },
    // Dveře v servisním pruhu drží VÝCHODNÍ okraj (x ≈ 7,0): kolem schodiště
    // a výtahu vede průchod jen tam, uprostřed by je zavřely.
    { a: 'core',     b: 'plant',     type: 'service', at: 7.0 },
    { a: 'core',     b: 'wc-gf',     type: 'door',    at: 7.0,  note: 'šatna a WC ze schodišťové haly' },
    { a: 'core',     b: 'store',     type: 'double',  at: 5.5,  note: 'JEDINÝ vnitřní vstup do skladu — požární dveře mezi úseky' },
    // --- patro ---
    { a: 'corridor', b: 'office-1f', type: 'double',  at: 5.5 },
    { a: 'corridor', b: 'meeting',   type: 'door',    at: 8.7 },
    { a: 'corridor', b: 'reserve',   type: 'door',    at: 12.2 },
    { a: 'corridor', b: 'wc-1f',     type: 'door',    at: 8.4 },
  ],

  blocks: [
    // ---- přízemí kanceláří (x 0–10,5 = 147 m²) ----
    // Pás x 0–6,3 je u světla (jižní fasáda + prosklený východní štít),
    // pás x 6,3–10,5 je servisní: strojovna, schodiště, sanita — a zároveň
    // dělá požární předěl ke skladu. Mokré provozy ani technika schválně
    // NEsedí na prosklený štít.
    // Servisní pruh je 4,2 m široký, ne 3,5: do 3,5 m se schodiště, výtah
    // a PRŮCHOD kolem nich nevejdou (walk test to našel — od vstupu se
    // nedalo dojít nikam).
    { id: 'lobby',     name: 'Zádveří a recepce',         type: 'lobby',  level: 0, x0: 0,   x1: 6.3,  z0: 0,    z1: 6.5,  layout: 'sk-vstup' },
    { id: 'commons',   name: 'Kuchyňka a denní místnost', type: 'lobby',  level: 0, x0: 0,   x1: 6.3,  z0: 6.5,  z1: 10.5, layout: 'sk-denni' },
    { id: 'office-gf', name: 'Kancelář expedice',         type: 'office', level: 0, x0: 0,   x1: 6.3,  z0: 10.5, z1: 14,   layout: 'sk-expedice' },
    // Strojovna sedí u JIŽNÍ stěny, protože jinde by se nenadechla:
    // severní stěna je 2 m od hranice (požárně dělicí, bez otvorů),
    // západ i východ bloku jsou vnitřní. Sání a výfuk jdou do jižní fasády.
    { id: 'plant',     name: 'Technická místnost',        type: 'plant',  level: 0, x0: 6.3, x1: 10.5, z0: 0,    z1: 3.5,  layout: 'sk-plant' },
    { id: 'core',      name: 'Schodišťová hala',          type: 'circ',   level: 0, x0: 6.3, x1: 10.5, z0: 3.5,  z1: 10,   layout: 'sk-core' },
    { id: 'wc-gf',     name: 'Šatna a WC',                type: 'wet',    level: 0, x0: 6.3, x1: 10.5, z0: 10,   z1: 14,   layout: 'sk-wc-gf' },

    // ---- patro kanceláří (147 m²) ----
    { id: 'office-1f', name: 'Kanceláře 1P',              type: 'office',  level: 1, x0: 0,   x1: 6.3,  z0: 0,    z1: 7,    layout: 'sk-office' },
    { id: 'meeting',   name: 'Zasedačka',                 type: 'meeting', level: 1, x0: 0,   x1: 6.3,  z0: 7,    z1: 10.5, layout: 'sk-meeting' },
    { id: 'reserve',   name: 'Klidová místnost a archiv', type: 'office',  level: 1, x0: 0,   x1: 6.3,  z0: 10.5, z1: 14,   layout: 'sk-quiet' },
    { id: 'wc-1f',     name: 'WC patra',                  type: 'wet',     level: 1, x0: 6.3, x1: 10.5, z0: 0,    z1: 4,    layout: 'sk-wc-1f' },
    { id: 'corridor',  name: 'Chodba a podesta',          type: 'circ',    level: 1, x0: 6.3, x1: 10.5, z0: 4,    z1: 14,   layout: 'sk-corridor' },

    // ---- sklad (343 m², přes plnou výšku) ----
    { id: 'store',     name: 'Sklad',                     type: 'storage', level: 'full', enclosed: true, x0: 10.5, x1: 35, z0: 0, z1: 14, layout: 'sk-sklad' },
  ],
}
