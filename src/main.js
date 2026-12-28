import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TYPES, area } from './spec.js'
import { VARIANTS, variantById, DEFAULT_VARIANT } from './variants.js'
import { computeMEP, SERVICES, blockDemand } from './mep.js'
import { FURN } from './fitout.js'
import { openingsFor, partitionsFor } from './building.js'
import { buildAll, lampMat } from './building.js'
import { batchBuilding } from './batch.js'
import { buildVillage } from './village.js'
import { Cutaway } from './cutaway.js'
import { Env, MOODS } from './env.js'
import { Quality } from './quality.js'
import { summaryText, summaryVillage } from './ui.js'
import { makeCharacter } from './character.js'

// spec je živý — editace ho mění a model se z něj přegeneruje.
// Verze budovy se přepíná v panelu (a drží se v adrese za #), obsah objektu
// `spec` se přitom vymění na místě, aby zůstaly platné všechny odkazy na něj.
let variant = variantById(location.hash.slice(1) || DEFAULT_VARIANT)
const spec = structuredClone(variant.spec)
let ORIGINAL = structuredClone(variant.spec)

// ------------------------------------------------------------------ scéna
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(innerWidth, innerHeight)
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
// slunce ani dům se nehýbou → stínová mapa se kreslí jen po změně modelu
renderer.shadowMap.autoUpdate = false
document.body.appendChild(renderer.domElement)

const scene = new THREE.Scene()

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 3000)

const TOUCH = matchMedia('(pointer: coarse)').matches
const env = new Env(scene, renderer)
const quality = new Quality(renderer, scene, camera, env.sun, TOUCH)

// Kreslí se jen když je proč: model stojí, takže snímek navíc jen vybíjí
// baterii. invalidate() si řekne o pár dalších snímků.
let pending = 4
const invalidate = (shadows = false) => {
  pending = Math.max(pending, 3)
  if (shadows) renderer.shadowMap.needsUpdate = true
}
for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'click', 'change', 'touchmove']) {
  addEventListener(ev, () => invalidate(), { passive: true, capture: true })
}

const orbit = new OrbitControls(camera, renderer.domElement)
orbit.addEventListener('change', () => invalidate())
orbit.enableDamping = true
orbit.dampingFactor = 0.08
orbit.maxPolarAngle = Math.PI * 0.495
orbit.minDistance = 4
orbit.maxDistance = 220

/** Výchozí pohled a stíny podle velikosti verze (jihovýchod = −x, −z). */
function frame(moveCamera) {
  const c = new THREE.Vector3(spec.stage1 / 2, spec.eaves * 0.45, spec.depth / 2)
  env.focus(c, Math.hypot(spec.stage1, spec.depth) / 2 + 16)
  if (!moveCamera) return
  const v = spec.view ?? { pos: [-27, 19, -50] }
  camera.position.set(...v.pos)
  if (v.target) orbit.target.set(...v.target)
  else orbit.target.copy(c)
  orbit.update()
}
frame(true)

// ------------------------------------------------------------------ postava
const char = makeCharacter()
char.group.visible = false
scene.add(char.group)
let floors = []          // po čem se dá chodit (podlahy, stropy, schodiště)
let camBlockers = []     // co nesmí zaclonit kameru za postavou
let doorMeshes = []      // dveře s pantem
let solids = []          // AABB překážky pro postavu
let southDoors = []      // otvory v jižní stěně
let northDoors = []      // v severní (vrata ze dvora)
let eastDoors = []       // a ve východní (vrata čelního doku)
let partSegs = []        // vnitřní příčky pro kolizi postavy

// ------------------------------------------------------------ přegenerování
let built = null
let mep = null
let cut = null
let cutMode = 'auto'
let levelFilter = 'all'
let selectedId = null

function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose()
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
    for (const m of mats) {
      if (m.userData.shared) continue     // sdílené materiály potrubí žijí dál
      for (const t of [m.map, m.normalMap]) if (t && !t.userData.shared) t.dispose()
      m.dispose()
    }
  })
}

function rebuild() {
  if (built) {
    scene.remove(built.root)
    disposeTree(built.root)
  }
  const isVillage = spec.kind === 'village'
  mep = isVillage ? null : computeMEP(spec)
  built = isVillage ? buildVillage(spec) : buildAll(spec, mep)
  batchBuilding(built)
  scene.add(built.root)
  cut = new Cutaway(built.walls, built.groups.roof, built.cutSpec ?? spec)
  cut.mode = cutMode
  applyLayers()
  applyMepToggles()
  applyMood()
  document.getElementById('summary').textContent = isVillage
    ? summaryVillage(spec, built.fit)
    : summaryText(spec, mep, built.pv, built.fit)
  refreshSelection()
  floors = [
    ...built.groups.ground.children,
    ...built.groups.slabs.children.filter((c) => !c.userData.rail),
    ...built.groups.furniture.children.filter((c) =>
      c.userData.item?.kind === 'stairs' || c.userData.item?.kind === 'tramp'),
  ]
  // co zastavuje kameru (stěny, střecha, stropy) — zábradlí ne
  camBlockers = [
    ...built.groups.shell.children,
    ...built.groups.glass.children.filter((c) => c.material?.userData.tag === 'glass'),
    ...built.groups.roof.children,
    ...built.groups.slabs.children.filter((c) => !c.userData.rail),
  ]
  doorMeshes = built.groups.furniture.children.filter((c) => c.userData.doorPivot?.parent)
  // pevné překážky pro postavu: vyšší kusy nábytku; dveřmi a sítěmi se prochází
  // skla, sítě i posuvná příčka jsou PEVNÉ — projít jde jen dveřmi;
  // trampolína není překážka, ale podlaha (skáče se na ni, viz floors)
  const SOLID_SKIP = new Set(['stairs', 'door', 'double', 'glazed', 'service', 'escape',
    'entrymat', 'mat', 'floordrain', 'diffuser', 'light', 'tramp',
    'emlight', 'smoke', 'co2', 'exitsign', 'picture', 'hoist', 'aircurtain'])
  solids = built.fit.items
    .filter((it) => FURN[it.kind] && FURN[it.kind].h >= 0.55 && !SOLID_SKIP.has(it.kind))
    .map((it) => {
      const f = FURN[it.kind]
      const turned = it.rot === 90 || it.rot === 270
      return {
        x: it.x, z: it.z,
        hx: (turned ? f.d : f.w) / 2 + 0.24,
        hz: (turned ? f.w : f.d) / 2 + 0.24,
        yBase: it.y, yTop: it.y + f.h,
      }
    })
  // vesnička: pláště buněk jsou pevné AABB (dveře nechávají mezeru); hranice
  // pozemku funguje jako plot — postava zůstává na parcele
  solids.push(...(built.extraSolids ?? []))
  southDoors = openingsFor(spec, 'south').filter((h) => h.v0 === 0).map((h) => [h.x0, h.x1])
  northDoors = isVillage ? [] : openingsFor(spec, 'north').filter((h) => h.v0 === 0).map((h) => [h.x0, h.x1])
  eastDoors = isVillage ? [] : openingsFor(spec, 'east').filter((h) => h.v0 === 0).map((h) => [h.x0, h.x1])
  partSegs = partitionsFor(spec)
  camBlockers.push(...built.groups.partitions.children)
  invalidate(true)
}

// -------------------------------------------------------------------- vrstvy
const $ = (id) => document.getElementById(id)
const chk = { blocks: $('ly-blocks'), labels: $('ly-labels'), structure: $('ly-structure'),
  furniture: $('ly-furniture'), pv: $('ly-pv'), site: $('ly-site'),
  econ: $('ly-econ'), stage2: $('ly-stage2') }

function levelVisible(b) {
  if (levelFilter === 'all') return true
  if (b.level === 'full') return true
  return String(b.level) === levelFilter
}

/** Když je vidět vybavení, bloky ustoupí do pozadí — jinak by ho přebily. */
let labels = []
const blockOpacity = () => (chk.furniture.checked && chk.blocks.checked ? 0.17 : 0.42)

function applyLayers() {
  const g = built.groups
  for (const m of built.blockMeshes) {
    m.userData.baseOpacity = blockOpacity()
    if (m.userData.block.id !== selectedId) m.material.opacity = m.userData.baseOpacity
  }
  g.blocks.visible = chk.blocks.checked
  g.labels.visible = chk.labels.checked
  g.structure.visible = chk.structure.checked
  g.pv.visible = chk.pv.checked
  g.econ.visible = chk.econ.checked
  g.furniture.visible = chk.furniture.checked
  for (const c of g.partitions.children) {
    c.visible = levelFilter === 'all' || String(c.userData.level) === levelFilter
  }
  g.site.visible = chk.site.checked
  g.stage2.visible = chk.stage2.checked
  // popisky naznačených etap (sprity v obrysové vrstvě) poslouchají i vypínač
  // popisků — jinak visely nad modelem, i když byly ostatní popisky vypnuté
  for (const c of g.stage2.children) {
    if (c.isSprite) c.visible = chk.labels.checked
  }
  for (const grp of [g.blocks, g.labels, g.slabs, g.furniture, g.ground]) {
    for (const c of grp.children) {
      const b = c.userData.block
      c.visible = !b || levelVisible(b)
    }
  }
  // v pohledu na jedno podlaží nechceme strop nad hlavou
  if (levelFilter === '0') for (const c of g.slabs.children) c.visible = false
  labels = []
  for (const grp of [g.labels, g.econ, g.stage2]) {
    for (const c of grp.children) if (c.isSprite) {
      c.userData.want = c.visible
      const b = c.userData.block
      const x = b && (b.x0 + b.x1) / 2
      const z = b && (b.z0 + b.z1) / 2
      // přízemí pod zobrazeným patrem není vidět, tak se ani nepopisuje
      c.userData.covered = b?.level === 0 && levelFilter === 'all'
        && spec.blocks.some((o) => o.level === 1 && x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1)
      labels.push(c)
    }
  }
  invalidate(true)
}

for (const c of Object.values(chk)) c.addEventListener('change', applyLayers)

// ------------------------------------------------- sbalení panelu na mobilu
const HINT_ORBIT = TOUCH
  ? 'Otáčení: táhni prstem · dvěma prsty zoom a posun'
  : 'Orbit: táhni myší · kolečko = zoom · pravé tlačítko = posun'

const panelToggle = $('panel-toggle')
function setPanelCollapsed(v) {
  document.body.classList.toggle('panel-collapsed', v)
  panelToggle.classList.toggle('on', !v)
  panelToggle.textContent = v ? '☰' : '✕'
  panelToggle.setAttribute('aria-expanded', String(!v))
  panelToggle.setAttribute('aria-label', v ? 'Zobrazit ovládání' : 'Skrýt ovládání')
}
panelToggle.addEventListener('click', () =>
  setPanelCollapsed(!document.body.classList.contains('panel-collapsed')))
// na úzkém displeji začni sbalený, ať je vidět model a ne panel
setPanelCollapsed(innerWidth <= 640)

// ------------------------------------------------------------------ rozvody
const mepOn = Object.fromEntries(SERVICES.map((s) => [s.key, false]))
const togglesEl = $('mep-toggles')
for (const s of SERVICES) {
  const lab = document.createElement('label')
  lab.className = 'chk'
  lab.innerHTML = `<input type="checkbox" data-svc="${s.key}" ${mepOn[s.key] ? 'checked' : ''}>` +
    `<span class="sw" style="background:#${s.color.toString(16).padStart(6, '0')}"></span>` +
    `<span>${s.name}</span>`
  lab.querySelector('input').addEventListener('change', (e) => {
    mepOn[s.key] = e.target.checked
    applyMepToggles()
  })
  togglesEl.appendChild(lab)
}
function applyMepToggles() {
  for (const [key, grp] of Object.entries(built.mepByService)) grp.visible = !!mepOn[key]
  for (const el of togglesEl.querySelectorAll('input')) el.checked = !!mepOn[el.dataset.svc]
}

const setAllMep = (on) => {
  for (const s of SERVICES) mepOn[s.key] = on
  applyMepToggles()
}
$('mep-all').addEventListener('click', () => setAllMep(true))
$('mep-none').addEventListener('click', () => setAllMep(false))

// Mezerník „kliká" na fokusované tlačítko — po klipnutí na Postavu pak skok
// postavu resetoval, protože Space znovu aktivoval režim. Tlačítka proto
// po kliknutí ztrácejí fokus a Space ve hře nescrolluje stránku.
document.addEventListener('click', (e) => {
  if (e.target instanceof HTMLButtonElement) e.target.blur()
})
addEventListener('keydown', (e) => {
  if ((walk.on || gta.on) && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault()
})

// ------------------------------------------------------------- tlačítkové skupiny
function group(ids, onPick) {
  const els = ids.map((id) => $(id))
  els.forEach((el, i) => el.addEventListener('click', () => {
    els.forEach((e) => e.classList.remove('on'))
    el.classList.add('on')
    onPick(i)
  }))
}

group(['cut-auto', 'cut-open', 'cut-solid'], (i) => {
  cutMode = ['auto', 'open', 'solid'][i]
  cut.mode = cutMode
})
group(['lvl-all', 'lvl-0', 'lvl-1'], (i) => {
  levelFilter = ['all', '0', '1'][i]
  applyLayers()
})
group(['cam-orbit', 'cam-walk', 'cam-gta'], (i) => setMode(['orbit', 'walk', 'gta'][i]))

// ------------------------------------------------------ procházka a postava
const walk = { on: false, yaw: 0, pitch: 0, keys: new Set() }
const gta = { on: false, yaw: Math.PI, pitch: 0.35, vy: 0, angle: 0, grounded: true,
  flip: 0, flipDir: 1, flipping: false }
const hint = $('hint')
hint.textContent = HINT_ORBIT

function lockPointer() {
  try {
    const p = renderer.domElement.requestPointerLock()
    if (p && p.catch) p.catch(() => {})
  } catch { /* headless nebo odmítnuto — nevadí */ }
}

function setMode(mode) {
  walk.on = mode === 'walk'
  gta.on = mode === 'gta'
  orbit.enabled = mode === 'orbit'
  char.group.visible = gta.on
  document.body.classList.toggle('touch-move', TOUCH && mode !== 'orbit')
  document.body.classList.toggle('touch-walk', TOUCH && mode === 'walk')
  document.body.classList.toggle('touch-gta', TOUCH && mode === 'gta')
  if (mode === 'walk') {
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ')
    walk.yaw = e.y
    walk.pitch = e.x
    if (camera.position.y > 6) camera.position.y = 1.7
    if (!TOUCH) lockPointer()
    hint.textContent = TOUCH
      ? 'Procházka: joystick pohyb · pravý prst rozhlížení · ▲▼ výška'
      : 'Procházka: WASD · Space/Shift výška · myš rozhlížení · Esc konec'
  } else if (mode === 'gta') {
    const st = spec.gtaStart ?? { x: 10.5, z: -5 }   // před hlavním vstupem
    char.group.position.set(st.x, 0, st.z)
    char.group.rotation.y = 0
    gta.yaw = Math.PI
    gta.pitch = 0.35
    gta.vy = 0
    // jako v GTA: uvnitř plné stěny, kamera se jim vyhne. Jde ručně přepnout.
    gta.prevCut = cutMode
    $('cut-solid').click()
    if (!TOUCH) lockPointer()
    hint.textContent = TOUCH
      ? 'Postava: joystick pohyb (naplno sprint) · pravý prst kamera · ↑ skok'
      : 'Postava: WASD · Shift sprint · Space skok · myš kamera · Esc konec'
  } else {
    if (document.pointerLockElement) document.exitPointerLock()
    if (gta.prevCut) {
      $('cut-' + gta.prevCut).click()
      gta.prevCut = null
    }
    orbit.target.set(spec.stage1 / 2, spec.eaves * 0.45, spec.depth / 2)
    hint.textContent = HINT_ORBIT
  }
}
renderer.domElement.addEventListener('click', () => {
  if (!TOUCH && (walk.on || gta.on) && !document.pointerLockElement) lockPointer()
})
document.addEventListener('pointerlockchange', () => {
  // na dotyku pointer lock neexistuje — režim se ukončuje tlačítkem, ne Escapem
  if (!TOUCH && (walk.on || gta.on) && !document.pointerLockElement) {
    $('cam-orbit').click()
  }
})
addEventListener('mousemove', (e) => {
  if (!document.pointerLockElement) return
  if (walk.on) {
    walk.yaw -= e.movementX * 0.0022
    walk.pitch = Math.max(-1.5, Math.min(1.5, walk.pitch - e.movementY * 0.0022))
  } else if (gta.on) {
    gta.yaw -= e.movementX * 0.0025
    gta.pitch = Math.max(0.02, Math.min(1.25, gta.pitch + e.movementY * 0.0025))
  }
})

// ------------------------------------------- analogový joystick a kamera
// Výchylka udává poměr směrů (dopředu i do strany současně), naplno = sprint.
const joy = { id: null, x: 0, y: 0 }         // −1..1
const lookT = { id: null, px: 0, py: 0 }
const joyEl = $('joy')
const knobEl = $('joy-knob')

function joyApply(t) {
  const r = joyEl.getBoundingClientRect()
  const dx = t.clientX - (r.left + r.width / 2)
  const dy = t.clientY - (r.top + r.height / 2)
  const max = r.width / 2 - 10
  const len = Math.hypot(dx, dy)
  const k = len > max ? max / len : 1
  joy.x = (dx * k) / max
  joy.y = (dy * k) / max
  knobEl.style.transform = `translate(${dx * k}px, ${dy * k}px)`
  joyEl.classList.toggle('sprint', Math.hypot(joy.x, joy.y) > 0.92)
}
function joyReset() {
  joy.id = null
  joy.x = 0
  joy.y = 0
  knobEl.style.transform = ''
  joyEl.classList.remove('sprint')
}

joyEl.addEventListener('touchstart', (e) => {
  e.preventDefault()
  const t = e.changedTouches[0]
  joy.id = t.identifier
  joyApply(t)
}, { passive: false })

renderer.domElement.addEventListener('touchstart', (e) => {
  if (!walk.on && !gta.on) return
  e.preventDefault()
  for (const t of e.changedTouches) {
    if (t.identifier !== joy.id && lookT.id === null) {
      lookT.id = t.identifier
      lookT.px = t.clientX
      lookT.py = t.clientY
    }
  }
}, { passive: false })

addEventListener('touchmove', (e) => {
  if (!walk.on && !gta.on) return
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) {
      e.preventDefault()
      joyApply(t)
    } else if (t.identifier === lookT.id) {
      e.preventDefault()
      const dx = t.clientX - lookT.px
      const dy = t.clientY - lookT.py
      lookT.px = t.clientX
      lookT.py = t.clientY
      if (walk.on) {
        walk.yaw -= dx * 0.006
        walk.pitch = Math.max(-1.5, Math.min(1.5, walk.pitch - dy * 0.006))
      } else {
        gta.yaw -= dx * 0.006
        gta.pitch = Math.max(0.02, Math.min(1.25, gta.pitch + dy * 0.006))
      }
    }
  }
}, { passive: false })

addEventListener('touchend', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) joyReset()
    if (t.identifier === lookT.id) lookT.id = null
  }
})
addEventListener('touchcancel', () => { joyReset(); lookT.id = null })

// tlačítka drží klávesu po dobu dotyku — zbytek jede přes stejnou logiku
for (const [id, code] of [['btn-jump', 'Space'], ['btn-up', 'Space'], ['btn-down', 'ControlLeft']]) {
  const el = $(id)
  el.addEventListener('touchstart', (e) => { e.preventDefault(); walk.keys.add(code) }, { passive: false })
  el.addEventListener('touchend', () => walk.keys.delete(code))
  el.addEventListener('touchcancel', () => walk.keys.delete(code))
}

// --------------------------------------------------------------- GTA smyčka
const downRay = new THREE.Raycaster()
const DOWN = new THREE.Vector3(0, -1, 0)
const GTA_WALK = 2.4
const GTA_RUN = 5.4

function gtaTick(dt) {
  const pos = char.group.position
  const old = pos.clone()
  const f = new THREE.Vector3(-Math.sin(gta.yaw), 0, -Math.cos(gta.yaw))
  const r = new THREE.Vector3(-f.z, 0, f.x)
  let ix = 0
  let iz = 0
  if (walk.keys.has('KeyW')) iz += 1
  if (walk.keys.has('KeyS')) iz -= 1
  if (walk.keys.has('KeyD')) ix += 1
  if (walk.keys.has('KeyA')) ix -= 1
  ix += joy.x
  iz -= joy.y
  const move = f.multiplyScalar(iz).addScaledVector(r, ix)
  const moving = move.lengthSq() > 0.01
  const speed = walk.keys.has('ShiftLeft') || Math.hypot(joy.x, joy.y) > 0.92 ? GTA_RUN : GTA_WALK
  if (moving) {
    if (move.lengthSq() > 1) move.normalize()
    pos.addScaledVector(move, speed * dt)
  }
  // postava kouká vždy po směru kamery — A/D jsou úskoky do stran, ne zatáčení
  // (f je po výpočtu pohybu zmutované, směr se bere přímo z yaw)
  const target = Math.atan2(-Math.sin(gta.yaw), -Math.cos(gta.yaw))
  const da = Math.atan2(Math.sin(target - gta.angle), Math.cos(target - gta.angle))
  gta.angle += da * Math.min(1, dt * 10)
  char.group.rotation.y = gta.angle

  // obvodový plášť: ven jen dveřmi a vraty
  const t = 0.28
  const inX = pos.x > -t && pos.x < spec.stage1 + t
  const inZ = pos.z > -t && pos.z < spec.depth + t
  if (inX && Math.abs(pos.z - spec.depth) < t
      && !northDoors.some((o) => pos.x > o[0] + 0.05 && pos.x < o[1] - 0.05)) pos.z = old.z
  if (inX && Math.abs(pos.z) < t
      && !southDoors.some((o) => pos.x > o[0] + 0.05 && pos.x < o[1] - 0.05)) pos.z = old.z
  if (inZ && Math.abs(pos.x) < t
      && !eastDoors.some((o) => pos.z > o[0] + 0.05 && pos.z < o[1] - 0.05)) pos.x = old.x
  if (inZ && Math.abs(pos.x - spec.stage1) < t) pos.x = old.x

  // vnitřní příčky: projít jde jen dveřním otvorem
  for (const sg of partSegs) {
    if (pos.y + 1.2 < sg.base || pos.y > sg.top) continue
    const along = sg.axis === 'z' ? pos.z : pos.x
    if (along < sg.from - 0.2 || along > sg.to + 0.2) continue
    const perp = sg.axis === 'z' ? pos.x : pos.z
    if (Math.abs(perp - sg.at) >= 0.3) continue
    if (sg.gaps.some(([g0, g1]) => along > g0 + 0.1 && along < g1 - 0.1)) continue
    if (sg.axis === 'z') pos.x = old.x
    else pos.z = old.z
  }

  // nábytek: postava do něj naráží, neprochází jím
  for (const sB of solids) {
    if (pos.y > sB.yTop - 0.1 || pos.y + 1.7 < sB.yBase) continue
    const dx = pos.x - sB.x
    const dz = pos.z - sB.z
    if (Math.abs(dx) < sB.hx && Math.abs(dz) < sB.hz) {
      if (sB.hx - Math.abs(dx) < sB.hz - Math.abs(dz)) pos.x = sB.x + Math.sign(dx || 1) * sB.hx
      else pos.z = sB.z + Math.sign(dz || 1) * sB.hz
    }
  }

  // podlaha pod nohama. Limit 0,45 m nade dnem kroku je důležitý: bez něj
  // raycast na schodech chytil STROP nad hlavou a postava se teleportovala
  // na něj — přesně to „procházení stropem".
  downRay.set(new THREE.Vector3(pos.x, pos.y + 1.2, pos.z), DOWN)
  downRay.far = 60
  let floorY = 0
  let onTramp = false
  for (const h of downRay.intersectObjects(floors, true)) {
    if (h.point.y <= pos.y + 0.45) {
      floorY = h.point.y
      let o = h.object
      while (o && !o.userData.item) o = o.parent
      onTramp = o?.userData.item?.kind === 'tramp'
      break
    }
  }

  gta.vy -= 18 * dt
  pos.y += gta.vy * dt
  if (pos.y <= floorY + 0.02) {
    if (onTramp) {
      // trampolína: odraz se saltem, směr se střídá dopředu/dozadu
      pos.y = floorY
      gta.vy = 8.2
      gta.flipping = true
      gta.flip = 0
      gta.flipDir = -gta.flipDir
      gta.grounded = false
    } else {
      pos.y = floorY
      gta.vy = 0
      gta.grounded = true
      gta.flipping = false
      char.group.rotation.x = 0
    }
  } else {
    gta.grounded = false
  }
  if (gta.grounded && walk.keys.has('Space')) gta.vy = 6

  // salto: otočka o 360° během letu z trampolíny
  if (gta.flipping) {
    gta.flip = Math.min(1, gta.flip + dt / 0.85)
    char.group.rotation.x = gta.flipDir * Math.PI * 2 * gta.flip
    if (gta.flip >= 1) {
      char.group.rotation.x = 0
      gta.flipping = false
    }
  }

  char.update(dt, moving, speed)

  // dveře se otevřou, když postava přijde — a zase se zavřou
  for (const dm of doorMeshes) {
    const ddx = pos.x - dm.position.x
    const ddz = pos.z - dm.position.z
    const near = ddx * ddx + ddz * ddz < 2.9 && Math.abs(pos.y - dm.position.y) < 2.2
    const p = dm.userData.doorPivot
    p.rotation.y += ((near ? 1.8 : 0) - p.rotation.y) * Math.min(1, dt * 6)
  }

  // sekční vrata se zvednou, když k nim někdo přijde
  for (const l of built.lifts ?? []) {
    const near = Math.abs(pos.x - l.position.x) < 4 && Math.abs(pos.z) < 5
    l.position.y += ((near ? l.userData.lift : 0) - l.position.y) * Math.min(1, dt * 2.5)
  }

  // kamera jako v GTA: sleduje postavu a nikdy neskáče skrz stěnu ani strop —
  // když je něco v cestě, přitáhne se před překážku
  const cp = gta.pitch
  const head = new THREE.Vector3(pos.x, pos.y + 1.4, pos.z)
  const dir = new THREE.Vector3(
    Math.sin(gta.yaw) * Math.cos(cp), 0.0 + Math.sin(cp), Math.cos(gta.yaw) * Math.cos(cp),
  ).normalize()
  let dist = 4.3
  downRay.set(head, dir)
  downRay.far = dist + 0.4
  const block = downRay.intersectObjects(camBlockers, false)[0]
  if (block) dist = Math.max(0.7, block.distance - 0.35)
  camera.position.copy(head).addScaledVector(dir, dist)
  camera.position.y = Math.max(camera.position.y, pos.y + 0.35)
  camera.lookAt(head)
}
addEventListener('keydown', (e) => walk.keys.add(e.code))
addEventListener('keyup', (e) => walk.keys.delete(e.code))

// ------------------------------------------------------------------- editace
let editMode = false
const editBtn = $('edit-toggle')
editBtn.addEventListener('click', () => {
  editMode = !editMode
  editBtn.classList.toggle('on', editMode)
  editBtn.textContent = editMode ? 'Editace zapnuta' : 'Editace vypnuta'
  // v editaci se chytají funkční bloky, takže musí být vidět
  if (editMode && !chk.blocks.checked) { chk.blocks.checked = true; applyLayers() }
  hint.textContent = editMode
    ? 'Editace: klikni na blok a táhni · krok 0,5 m · rozvody se přepočtou po puštění'
    : HINT_ORBIT
})

const ray = new THREE.Raycaster()
const ndc = new THREE.Vector2()
const plane = new THREE.Plane()
const hitPt = new THREE.Vector3()
const dragStart = new THREE.Vector3()
let dragging = null

function pick(ev) {
  ndc.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1)
  ray.setFromCamera(ndc, camera)
  const vis = built.blockMeshes.filter((m) => m.visible && m.parent.visible)
  return ray.intersectObjects(vis, false)[0] ?? null
}

function movablesOf(id) {
  const out = []
  for (const grp of [built.groups.blocks, built.groups.labels, built.groups.slabs]) {
    for (const c of grp.children) if (c.userData.block?.id === id) out.push({ o: c, p: c.position.clone() })
  }
  return out
}

renderer.domElement.addEventListener('pointerdown', (ev) => {
  if (walk.on || gta.on || ev.button !== 0) return
  const hit = pick(ev)
  if (!hit) return
  selectedId = hit.object.userData.block.id
  refreshSelection()
  // vesnička: bloky jsou svázané s obálkou buňky ze spec.units — tažení by
  // odtrhlo interiér od pláště, editují se jen kóty ve spec
  if (!editMode || spec.kind === 'village') return
  orbit.enabled = false
  plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), hit.point)
  dragStart.copy(hit.point)
  dragging = { id: selectedId, items: movablesOf(selectedId) }
  ev.preventDefault()
})

addEventListener('pointermove', (ev) => {
  if (!dragging) return
  ndc.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1)
  ray.setFromCamera(ndc, camera)
  if (!ray.ray.intersectPlane(plane, hitPt)) return
  const dx = Math.round((hitPt.x - dragStart.x) * 2) / 2
  const dz = Math.round((hitPt.z - dragStart.z) * 2) / 2
  dragging.dx = dx
  dragging.dz = dz
  for (const it of dragging.items) it.o.position.set(it.p.x + dx, it.p.y, it.p.z + dz)
})

addEventListener('pointerup', () => {
  if (!dragging) return
  const { id, dx = 0, dz = 0 } = dragging
  dragging = null
  orbit.enabled = !walk.on
  if (dx === 0 && dz === 0) return
  const b = spec.blocks.find((x) => x.id === id)
  b.x0 += dx; b.x1 += dx; b.z0 += dz; b.z1 += dz
  rebuild()   // tady se přepočtou plochy i rozvody
})

// pole s kótami vybraného bloku
const fields = ['f-x0', 'f-x1', 'f-z0', 'f-z1'].map((id) => $(id))
for (const f of fields) {
  f.addEventListener('change', () => {
    const b = spec.blocks.find((x) => x.id === selectedId)
    if (!b) return
    if (spec.kind === 'village') { refreshSelection(); return }   // buňky se editují ve spec
    const [x0, x1, z0, z1] = fields.map((el) => parseFloat(el.value))
    if ([x0, x1, z0, z1].some(Number.isNaN) || x1 <= x0 || z1 <= z0) { refreshSelection(); return }
    Object.assign(b, { x0, x1, z0, z1 })
    rebuild()
  })
}

function refreshSelection() {
  const b = spec.blocks.find((x) => x.id === selectedId)
  const info = $('sel')
  const box = $('sel-fields')
  for (const m of built.blockMeshes) {
    m.material.opacity = m.userData.block.id === selectedId ? 0.72 : m.userData.baseOpacity
  }
  if (!b) {
    info.textContent = editMode ? 'Klikni na blok.' : 'Nic není vybráno.'
    box.style.display = 'none'
    return
  }
  const d = blockDemand(b)
  info.innerHTML = `<b>${b.name}</b> — ${TYPES[b.type].label}<br>` +
    `${area(b).toFixed(0)} m² · ${Math.round(d.vzt)} m³/h · ${d.elec.toFixed(1)} kW`
  box.style.display = 'grid'
  const vals = [b.x0, b.x1, b.z0, b.z1]
  fields.forEach((el, i) => { el.value = vals[i] })
}

$('btn-reset').addEventListener('click', () => {
  spec.blocks = structuredClone(ORIGINAL.blocks)
  selectedId = null
  rebuild()
})

// ------------------------------------------------------------ verze budovy
const variantRow = $('variant-row')
const variantBtns = VARIANTS.map((v) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = v.label
  b.addEventListener('click', () => setVariant(v.id))
  variantRow.appendChild(b)
  return [v.id, b]
})

function syncVariantUI() {
  for (const [id, b] of variantBtns) b.classList.toggle('on', id === variant.id)
  $('variant-sub').textContent = variant.sub
  $('head-sub').textContent = spec.kind === 'village'
    ? `Pozemek 2360/110 · ${spec.stage1} × ${spec.depth} m · kontejnerové buňky`
    : spec.site?.parcel
      ? `Pozemek 2360/110 · hala ${spec.depth} × ${spec.stage1} m · okap ${spec.eaves} m`
      : `Etapa 1 · ${spec.depth} × ${spec.stage1} m · okap ${spec.eaves} m`
  $('ly-stage2-label').textContent = spec.kind === 'village'
    ? 'Etapy 2–3 (obrys)' : 'Etapa 2 (obrys)'
}

function setVariant(id) {
  const v = variantById(id)
  if (v.id === variant.id) return
  // stejně velké verze se porovnávají ze stejného místa, jinak nový záběr
  const moved = v.spec.stage1 !== spec.stage1 || v.spec.depth !== spec.depth
  variant = v
  // obsah se vymění na místě — `spec` je const a drží ho spousta closures
  for (const k of Object.keys(spec)) delete spec[k]
  Object.assign(spec, structuredClone(v.spec))
  ORIGINAL = structuredClone(v.spec)
  selectedId = null
  history.replaceState(null, '', `#${v.id}`)
  syncVariantUI()
  frame(moved && orbit.enabled)
  rebuild()
}

addEventListener('hashchange', () => setVariant(location.hash.slice(1) || DEFAULT_VARIANT))
syncVariantUI()

$('btn-export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'budova-spec.json'
  a.click()
  URL.revokeObjectURL(a.href)
})

// -------------------------------------------------------------------- smyčka
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  quality.resize()
  invalidate()
})

// ------------------------------------------------------------- světlo a kvalita
let mood = 'zlata'
const nightLights = new THREE.Group()
scene.add(nightLights)

/** Svítidla, okna a venkovní lampy podle denní doby. */
function applyMood() {
  const night = mood === 'vecer'
  lampMat.emissiveIntensity = MOODS[mood].lamps
  for (const w of built.walls) {
    if (w.material.userData.tag !== 'glass') continue
    w.material.emissive.set(night ? 0xffb765 : 0x000000)
    w.material.emissiveIntensity = night ? 0.85 : 0
  }
  nightLights.clear()
  if (night && spec.kind !== 'village') {
    const lamp = (x, y, z, power, reach) => {
      const l = new THREE.PointLight(0xffc987, power, reach, 1.8)
      l.position.set(x, y, z)
      nightLights.add(l)
    }
    for (const h of openingsFor(spec, 'south').filter((o) => o.v0 === 0 && o.x1 - o.x0 > 2.5).slice(0, 4)) {
      lamp((h.x0 + h.x1) / 2, h.v1 + 0.5, -1.6, 38, 17)
    }
    for (const h of openingsFor(spec, 'north').filter((o) => o.v0 === 0 && o.x1 - o.x0 > 2.5)) {
      lamp((h.x0 + h.x1) / 2, h.v1 + 0.5, spec.depth + 1.6, 38, 17)
    }
    if (spec.bay) for (const x of [-2.5, 9, 22]) lamp(x, 4.9, spec.bay.axis, 60, 18)
  }
  invalidate(true)
}

const pickOne = (map, onPick) => (key) => {
  for (const [k, id] of Object.entries(map)) $(id).classList.toggle('on', k === key)
  onPick(key)
}
const setMood = pickOne({ zlata: 'mood-zlata', den: 'mood-den', vecer: 'mood-vecer' }, (k) => {
  mood = k
  env.setMood(k)
  applyMood()
})
const setQuality = pickOne({ auto: 'gfx-auto', nizka: 'gfx-nizka', vysoka: 'gfx-vysoka' }, (k) => {
  quality.setMode(k)
  try { localStorage.setItem('budova-grafika', k) } catch { /* soukromé okno */ }
  invalidate(true)
})
for (const k of ['zlata', 'den', 'vecer']) $('mood-' + k).addEventListener('click', () => setMood(k))
for (const k of ['auto', 'nizka', 'vysoka']) $('gfx-' + k).addEventListener('click', () => setQuality(k))

rebuild()

// ?svetlo=vecer&grafika=vysoka — odkaz rovnou na konkrétní vzhled
const qs = new URLSearchParams(location.search)
let saved = null
try { saved = localStorage.getItem('budova-grafika') } catch { /* soukromé okno */ }
const wantGfx = qs.get('grafika') ?? saved
if (['nizka', 'vysoka'].includes(wantGfx)) setQuality(wantGfx)
if (Object.hasOwn(MOODS, qs.get('svetlo') ?? '')) setMood(qs.get('svetlo'))

/**
 * Popisky se nesmí krýt: kreslí se od nejbližšího a co by se překrylo, zmizí.
 * Popisky místností se navíc neukazují, dokud je střecha zavřená.
 */
const _p = new THREE.Vector3()
function declutter() {
  const inside = cut.inside
  const closed = cut.roofShown > 0.35 && !inside
  const px = camera.projectionMatrix.elements[0] / 2
  const py = camera.projectionMatrix.elements[5] / 2
  const list = []
  for (const s of labels) {
    s.visible = false
    if (!s.userData.want || (!inside && (s.userData.covered || (closed && s.userData.block)))) continue
    // zvenku se popisky kreslí přes konstrukci (vazníky je přeškrtávaly),
    // uvnitř je naopak musí schovat stěna, jinak visí názvy všech místností
    s.material.depthTest = inside
    s.getWorldPosition(_p)
    const d = _p.distanceTo(camera.position)
    _p.project(camera)
    if (_p.z > 1 || Math.abs(_p.x) > 1.1 || Math.abs(_p.y) > 1.1) continue
    list.push({ s, d, x: _p.x, y: _p.y, w: s.scale.x * px, h: s.scale.y * py })
  }
  list.sort((a, b) => a.d - b.d)
  const shown = []
  for (const l of list) {
    if (shown.some((o) => Math.abs(o.x - l.x) < o.w + l.w + 0.006 && Math.abs(o.y - l.y) < o.h + l.h + 0.01)) continue
    l.s.visible = true
    shown.push(l)
  }
}

// ladicí přístup pro skriptované screenshoty (a rychlé zkoušení v konzoli)
window.__view = { char, renderer, quality, env, invalidate, camera, orbit, scene, spec, gta, walk, joy, lookT, get mep() { return mep }, get built() { return built }, get cut() { return cut }, declutter, rebuild }

const clock = new THREE.Clock()
let lastDraw = 0
let streak = 0
renderer.setAnimationLoop((now) => {
  const dt = Math.min(clock.getDelta(), 0.1)

  if (walk.on) {
    camera.quaternion.setFromEuler(new THREE.Euler(walk.pitch, walk.yaw, 0, 'YXZ'))
    const sp = (walk.keys.has('ShiftLeft') ? 14 : 5) * dt
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    fwd.y = 0; fwd.normalize()
    right.y = 0; right.normalize()
    if (walk.keys.has('KeyW')) camera.position.addScaledVector(fwd, sp)
    if (walk.keys.has('KeyS')) camera.position.addScaledVector(fwd, -sp)
    if (walk.keys.has('KeyA')) camera.position.addScaledVector(right, -sp)
    if (walk.keys.has('KeyD')) camera.position.addScaledVector(right, sp)
    if (joy.id !== null) {
      camera.position.addScaledVector(fwd, -joy.y * sp)
      camera.position.addScaledVector(right, joy.x * sp)
    }
    if (walk.keys.has('Space')) camera.position.y += sp
    if (walk.keys.has('KeyC') || walk.keys.has('ControlLeft')) camera.position.y -= sp
  } else if (gta.on) {
    gtaTick(dt)
  } else {
    orbit.update()
  }

  const busy = cut.update(camera, dt)          // ještě se otevírá nebo zavírá
  if (busy) invalidate(busy === 'visibility')
  if (walk.on) invalidate()
  if (gta.on) invalidate(true)                 // postava vrhá stín
  // občasný snímek i v klidu — obrázky na stěnách se načítají na pozadí
  if (now - lastDraw > 1500) pending = Math.max(pending, 1)
  if (pending <= 0) { streak = 0; return }
  pending--
  declutter()
  env.update(camera)
  quality.render()
  if (streak++ > 5) quality.update(dt)
  lastDraw = now
})
