// postfx.js — obrazové dokončení scény, převzaté z Windflightu a doplněné
// o zastínění koutů (GTAO): na budově dělá největší rozdíl, protože kvádry
// bez něj vypadají, že nad podlahou plavou.
//
// POŘADÍ JE ZÁSADNÍ. Uvnitř composeru se kreslí lineárně a v HDR; tónové
// mapování a převod do sRGB dělá až OutputPass. Záře se počítá z HDR, takže
// musí být před ním; doladění barev a FXAA pracují s tím, co uvidí oko.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js'

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uWarm: { value: 0.16 }, uVignette: { value: 0.24 } },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uWarm;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // jemná S-křivka: prohloubí stíny, přidrží světla
      c = c * c * (3.0 - 2.0 * c) * 0.3 + c * 0.7;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.08);
      // světla do tepla, stíny do chladu
      c += vec3(0.055, 0.022, -0.03) * uWarm * smoothstep(0.45, 1.0, l);
      c += vec3(-0.01, 0.0, 0.02) * uWarm * (1.0 - smoothstep(0.0, 0.5, l));
      c *= 1.0 - uVignette * smoothstep(0.35, 0.95, distance(vUv, vec2(0.5)));
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
}

export class PostFX {
  constructor(renderer, scene, camera) {
    this.renderer = renderer
    const size = renderer.getSize(new THREE.Vector2())
    // MSAA uvnitř composeru — jinak by se ztratilo vyhlazení hran z plátna
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 })
    this.composer = new EffectComposer(renderer, target)
    this.composer.addPass(new RenderPass(scene, camera))

    this.ao = new GTAOPass(scene, camera, size.x, size.y)
    this.ao.blendIntensity = 0.85
    this.ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 })
    // Do zastínění patří jen pevné povrchy: sklo by „zaclonilo“ místnost za
    // sebou a popisky (sprity) by dělaly tmavé obdélníky ve vzduchu.
    this.ao.overrideVisibility = function () {
      const cache = this._visibilityCache
      this.scene.traverse((o) => {
        cache.set(o, o.visible)
        if (o.isPoints || o.isLine || o.isSprite || (o.isMesh && (o.material.transparent || o.material.isShaderMaterial))) {
          o.visible = false
        }
      })
    }
    this.composer.addPass(this.ao)

    // práh nad 1,0: září jen slunce, odlesky a svítidla, ne každá světlá zeď
    this.bloom = new UnrealBloomPass(size.clone(), 0.26, 0.5, 1.02)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    this.grade = new ShaderPass(GradeShader)
    this.composer.addPass(this.grade)
    this.fxaa = new ShaderPass(FXAAShader)
    this.composer.addPass(this.fxaa)
    this.setSize(size.x, size.y)
  }

  setSize(w, h) {
    const pr = this.renderer.getPixelRatio()
    this.composer.setPixelRatio(pr)
    this.composer.setSize(w, h)
    this.fxaa.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr))
  }

  render() { this.composer.render() }
}
