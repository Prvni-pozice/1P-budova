// quality.js — kvalita obrazu podle toho, co zařízení utáhne.
//   2 = zastínění koutů + záře + doladění barev, stíny 4096
//   1 = záře + doladění barev, stíny 2048
//   0 = přímé kreslení bez stínů (starý telefon, softwarové vykreslování)
// V režimu Auto se sjíždí dolů při pomalém obrazu. Na stupeň, který zařízení
// jednou neutáhlo, se už nevrací — dřív se to houpalo tam a zpátky a obraz
// po pár vteřinách blikal.
import { PostFX } from './postfx.js'

const TIERS = [
  { dpr: 1, pixels: 2.2e6, shadow: 0, post: false, ao: false },
  { dpr: 1.5, pixels: 3.2e6, shadow: 2048, post: true, ao: false },
  { dpr: 2, pixels: 6.5e6, shadow: 4096, post: true, ao: true },
]

export class Quality {
  constructor(renderer, scene, camera, sun, touch) {
    Object.assign(this, { renderer, scene, camera, sun })
    this.start = touch ? 1 : 2
    this.max = 2
    this.mode = 'auto'
    this.fps = 60
    this.lowT = 0
    this.highT = 0
    this.apply(this.start)
  }

  setMode(mode) {
    this.mode = mode
    this.max = 2
    this.fps = 60
    this.lowT = this.highT = 0
    this.apply(mode === 'nizka' ? 0 : mode === 'vysoka' ? 2 : this.start)
  }

  apply(tier) {
    this.tier = tier
    const q = TIERS[tier]
    const s = this.sun.shadow
    this.sun.castShadow = q.shadow > 0
    if (q.shadow && s.mapSize.x !== q.shadow) {
      s.mapSize.set(q.shadow, q.shadow)
      if (s.map) { s.map.dispose(); s.map = null }
    }
    this.resize()
    this.renderer.shadowMap.needsUpdate = true
  }

  resize() {
    const q = TIERS[this.tier]
    // strop na počet bodů: 4K monitor by jinak počítal 8 milionů pixelů
    const fit = Math.sqrt(q.pixels / (innerWidth * innerHeight))
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q.dpr, Math.max(fit, 0.75)))
    this.renderer.setSize(innerWidth, innerHeight)
    if (q.post) {
      this.fx ??= new PostFX(this.renderer, this.scene, this.camera)
      this.fx.ao.enabled = q.ao
      this.fx.setSize(innerWidth, innerHeight)
    }
  }

  render() {
    if (TIERS[this.tier].post) this.fx.render()
    else this.renderer.render(this.scene, this.camera)
  }

  /** Volat jen pro snímky, které se opravdu kreslily hned po sobě. */
  update(dt) {
    if (this.mode !== 'auto') return
    this.fps = this.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05
    this.lowT = this.fps < 38 && this.tier > 0 ? this.lowT + dt : 0
    this.highT = this.fps > 56 && this.tier < this.max ? this.highT + dt : 0
    if (this.lowT > 1.5) {
      this.max = this.tier - 1
      this.apply(this.tier - 1)
      this.lowT = 0
      this.fps = 60
    } else if (this.highT > 6) {
      this.apply(this.tier + 1)
      this.highT = 0
    }
  }
}
