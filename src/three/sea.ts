import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, SRGBColorSpace, Vector3 } from 'three'
import { CROWD, POINTS, type Crowd } from '../landing/crowd'
import { ease, makeStage, settle, token } from './kit'

export type Moment = 'grow' | 'best' | 'new'
export interface Sea { show: (m: Moment) => Promise<void>; load: (c: Crowd) => void; size: () => void; paint: () => void; dispose: () => void }

const WIDE = 20, DEEP = 15, TALL = 7.6

const vertex = /* glsl */ `
  attribute float y1; attribute float y2; attribute float row;
  uniform float swap; uniform float lift; uniform float tall;
  varying vec3 vPos; varying float vAlong; varying float vRow; varying float vY;
  void main() {
    float along = position.x / ${WIDE.toFixed(1)} + 0.5;
    float m = smoothstep(0.0, 0.35, swap * 1.35 - along);
    float y = mix(y1, y2, m) * tall + lift * along * (1.0 - m) + position.y;
    vec3 p = vec3(position.x, y, position.z);
    vPos = p; vAlong = along; vRow = row; vY = y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`
const fragment = /* glsl */ `
  uniform vec3 deep; uniform vec3 mid; uniform vec3 pale; uniform vec3 one; uniform vec3 sky; uniform float grown; uniform float solo;
  varying vec3 vPos; varying float vAlong; varying float vRow; varying float vY;
  void main() {
    if (vAlong > grown) discard;
    vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos))); if (n.y < 0.0) n = -n;
    float sun = clamp(dot(n, normalize(vec3(-0.55, 0.6, 0.5))), 0.0, 1.0);
    if (solo > 0.5) { gl_FragColor = vec4(one * (0.82 + 0.3 * sun), 1.0); }
    else {
      float h = clamp(vY * 0.22 + 0.42, 0.0, 1.0);
      vec3 c = mix(deep, mid, smoothstep(0.0, 0.55, h)); c = mix(c, pale, smoothstep(0.5, 1.0, h));
      c = mix(c * 0.72, c * 1.12, sun);
      gl_FragColor = vec4(mix(c, sky, smoothstep(0.55, 1.0, vRow) * 0.25), 1.0);
    }
    #include <colorspace_fragment>
  }`

/** One flat ribbon per strategy: time runs left to right, the best first year is at the back. `upright` turns ribbon 1 on its edge. */
function ribbons(rows: number, z: (i: number) => number, width: number, upright = false) {
  const g = new BufferGeometry(), n = rows * POINTS * 2
  const pos = new Float32Array(n * 3), row = new Float32Array(n), index: number[] = []
  let v = 0
  for (let i = 0; i < rows; i++) for (let p = 0; p < POINTS; p++) for (const side of [-0.5, 0.5]) {
    pos.set([(p / (POINTS - 1) - 0.5) * WIDE, upright && i ? side * width : 0, z(i) + (upright && i ? 0 : side * width)], v * 3); row[v] = i / rows
    if (p && side > 0) index.push(v - 3, v - 1, v - 2, v - 2, v - 1, v)
    v++
  }
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('row', new BufferAttribute(row, 1))
  g.setAttribute('y1', new BufferAttribute(new Float32Array(n), 1)); g.setAttribute('y2', new BufferAttribute(new Float32Array(n), 1))
  g.setIndex(index)
  return g
}
function heights(g: BufferGeometry, c: Crowd, from: number, rows: number, at = 0) {
  for (const [name, src] of [['y1', c.first], ['y2', c.second]] as const) {
    const a = g.getAttribute(name) as BufferAttribute, out = a.array as Float32Array
    for (let i = 0; i < rows; i++) for (let p = 0; p < POINTS; p++) { const y = src[(from + i) * POINTS + p]!, k = ((at + i) * POINTS + p) * 2; out[k] = y; out[k + 1] = y }
    a.needsUpdate = true
  }
}

export function sea(host: HTMLElement, canvas: HTMLCanvasElement, crowd: Crowd, onLost: () => void): Sea {
  const s = makeStage(canvas, onLost)
  const shared = { deep: { value: new Color() }, mid: { value: new Color() }, pale: { value: new Color() }, one: { value: new Color() }, sky: { value: new Color() }, grown: { value: 0 }, swap: { value: 0 }, tall: { value: TALL } }
  const make = (solo: number) => new ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, side: DoubleSide, uniforms: { ...shared, lift: { value: 0 }, solo: { value: solo } } })
  const gap = DEEP / CROWD, water = new Mesh(ribbons(CROWD, i => DEEP / 2 - i * gap, gap * 0.9), make(0)), best = new Mesh(ribbons(2, () => -DEEP / 2, 0.13, true), make(1))
  // Two crossed ribbons, so the winner never thins out edge-on, drawn last so the crowd can't hide it.
  best.renderOrder = 1; (best.material as ShaderMaterial).depthTest = false; (best.material as ShaderMaterial).transparent = true
  water.frustumCulled = best.frustumCulled = false
  s.scene.add(water, best); s.renderer.outputColorSpace = SRGBColorSpace
  const lift = (best.material as ShaderMaterial).uniforms.lift!
  const colours = () => { for (const [u, t] of [['deep', 'sea'], ['mid', 'sea-mid'], ['pale', 'sea-pale'], ['one', 'one'], ['sky', 'ground']] as const) shared[u].value.copy(token(t, host)) }
  const load = (c: Crowd) => { heights(water.geometry, c, 0, CROWD); heights(best.geometry, c, CROWD - 1, 1); heights(best.geometry, c, CROWD - 1, 1, 1); s.draw() }
  const size = () => {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return
    s.renderer.setSize(w, h, false)
    s.camera.aspect = w / h
    // Wide screens get a low sweeping view; narrow ones step back and look from higher up.
    const narrow = Math.min(1, Math.max(0, (1.9 - w / h) / 1.2))
    s.camera.fov = 29 + narrow * 13
    s.camera.position.set(-3 + narrow, 7.2 + narrow * 5, 23 + narrow * 7); s.camera.lookAt(new Vector3(0.4, 1.9 - narrow * 0.3, 0))
    s.camera.setViewOffset(w, h, -w * 0.13 * (1 - narrow), 0, w, h)
    s.camera.updateProjectionMatrix(); s.draw()
  }
  colours(); load(crowd); size()
  return {
    load, size, dispose: s.dispose,
    paint() { colours(); s.draw() },
    async show(m) {
      if (m === 'grow') { lift.value = 0; shared.swap.value = 0; await s.animate(1700, t => { shared.grown.value = ease(t) * 1.001 }) }
      else if (m === 'best') { shared.grown.value = 1.001; shared.swap.value = 0; await s.animate(900, t => { lift.value = settle(t) * 1.3 }) }
      else { shared.grown.value = 1.001; await s.animate(2400, t => { shared.swap.value = ease(t) }) }
    },
  }
}
