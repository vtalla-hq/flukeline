import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, EdgesGeometry, HemisphereLight, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three'
import { makeStage, settle, token } from './kit'

/** Levels in yearly Sharpe. `top` is the highest value the picture has to show. */
export interface Levels { water: number; post: number; ring: number; top: number }
export interface Spots { water: number; post: number; ring: number; postX: number; left: number; right: number; seaX: number; seaY: number }
export interface Tank { set: (l: Levels, instant?: boolean) => void; size: () => void; paint: () => void; dispose: () => void }

const SIDE = 4.4, HIGH = 6, CELLS = 44

/** A block of sea with a post standing in it. The water comes up to the luck line; the post is as tall as the result. */
export function tank(host: HTMLElement, canvas: HTMLCanvasElement, onSpots: (s: Spots) => void, onLost: () => void): Tank {
  const s = makeStage(canvas, onLost), { scene, camera } = s
  const sky = new HemisphereLight(0xffffff, 0xbfd8d6, 2.1), sun = new DirectionalLight(0xffffff, 2.4)
  sun.position.set(-4, 9, 6); scene.add(sky, sun)

  const surface = new BufferGeometry(), side = CELLS + 1, pos = new Float32Array(side * side * 3), index: number[] = []
  for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) {
    pos.set([(i / CELLS - 0.5) * SIDE, 0, (j / CELLS - 0.5) * SIDE], (i * side + j) * 3)
    if (i < CELLS && j < CELLS) { const a = i * side + j; index.push(a, a + 1, a + side, a + 1, a + side + 1, a + side) }
  }
  surface.setAttribute('position', new BufferAttribute(pos, 3)); surface.setIndex(index)
  const top = new Mesh(surface, new MeshStandardMaterial({ roughness: 0.35, side: DoubleSide, transparent: true, opacity: 0.5 }))
  // Walls follow the ripples along their top edge.
  const wallGeo = new BufferGeometry(), wallPos = new Float32Array(4 * side * 2 * 3), wallIndex: number[] = []
  for (let w = 0; w < 4; w++) for (let i = 0; i < CELLS; i++) { const a = (w * side + i) * 2; wallIndex.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  wallGeo.setAttribute('position', new BufferAttribute(wallPos, 3)); wallGeo.setIndex(wallIndex)
  const walls = new Mesh(wallGeo, new MeshBasicMaterial({ transparent: true, opacity: 0.32, side: DoubleSide, depthWrite: false }))
  const post = new Mesh(new CylinderGeometry(0.34, 0.34, 1, 48), new MeshStandardMaterial({ roughness: 0.5, emissiveIntensity: 0.8 }))
  const ring = new Mesh(new TorusGeometry(0.72, 0.035, 12, 72), new MeshStandardMaterial({ roughness: 0.6 }))
  ring.rotation.x = Math.PI / 2
  const frame = new LineSegments(new EdgesGeometry(new BoxGeometry(SIDE, 0.001, SIDE)), new LineBasicMaterial())
  walls.renderOrder = 1; top.renderOrder = 2
  scene.add(post, ring, frame, walls, top)

  const now: Levels = { water: 0, post: 0, ring: 0, top: 3 }
  const place = (l: Levels, slosh: number, phase: number) => {
    const k = HIGH / l.top, level = Math.max(0.02, l.water * k), wave = (x: number, z: number) => slosh * (Math.sin(x * 1.7 + phase) * 0.6 + Math.sin(z * 2.3 - phase * 1.3) * 0.4) + 0.045 * (Math.sin(x * 2.9 + 1) + Math.sin(z * 3.7 + x))
    const y = (x: number, z: number) => Math.max(0.01, level + wave(x, z) * Math.min(1, level))
    for (let i = 0; i < side * side; i++) pos[i * 3 + 1] = y(pos[i * 3]!, pos[i * 3 + 2]!)
    for (let w = 0; w < 4; w++) for (let i = 0; i < side; i++) {
      const t = (i / CELLS - 0.5) * SIDE, h = SIDE / 2, [x, z] = ([[t, h], [t, -h], [h, t], [-h, t]] as const)[w]!, v = (w * side + i) * 6
      wallPos.set([x, 0, z, x, y(x, z), z], v)
    }
    surface.getAttribute('position').needsUpdate = true; surface.computeVertexNormals(); wallGeo.getAttribute('position').needsUpdate = true
    const tall = Math.max(0.03, l.post * k); post.scale.y = tall; post.position.y = tall / 2
    ring.position.y = l.ring * k; ring.visible = l.ring <= l.top
    top.visible = walls.visible = l.water > 0.001
  }
  const spots = (l: Levels) => {
    const k = HIGH / l.top, h = host.clientHeight, w = host.clientWidth
    const at = (x: number, y: number, z: number) => { const p = new Vector3(x, y, z).project(camera); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h] as const }
    const post3 = at(0, Math.max(0, l.post) * k, 0)
    // Heights are all read at the middle of the block, where the post stands. Read at a corner, perspective would put them out of order.
    const side = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).setLength(1.75), sea = at(side.x, l.water * k, side.z)
    onSpots({ water: at(0, l.water * k, 0)[1], post: post3[1], postX: post3[0], ring: at(0, l.ring * k, 0)[1], left: at(-SIDE / 2, l.water * k, SIDE / 2)[0], right: at(SIDE / 2, l.water * k, SIDE / 2)[0], seaX: sea[0], seaY: sea[1] })
  }
  const paint = () => {
    const c = (n: string) => token(n, host)
    for (const [m, n] of [[top, 'sea-mid'], [walls, 'sea'], [post, 'one'], [ring, 'ink'], [frame, 'edge']] as const) (m.material as unknown as { color: Color }).color.copy(c(n))
    post.material.emissive.copy(c('one'))
    s.draw()
  }
  const size = () => {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return
    s.renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = 26
    // Steps back until the block fits beside the labels, which need about 145px on the right at normal text size.
    const need = 145 * (parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1), room = w - need < 200 ? 0 : need, far = Math.max(19, 19 * 0.7 * h / Math.max(120, w - room))
    camera.setViewOffset(w, h, room / 2, 0, w, h)
    camera.position.set(far * 0.42, far * 0.3 + 3, far * 0.86); camera.lookAt(0, HIGH / 2 - 0.1, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld()
    spots(now); s.draw()
  }
  paint(); size()
  return {
    size, paint, dispose: s.dispose,
    set(l, instant) {
      const from = { ...now }, jump = Math.abs(l.water / l.top - from.water / from.top)
      void s.animate(instant ? 1 : 1100, t => {
        const e = settle(t)
        for (const key of ['water', 'post', 'ring', 'top'] as const) now[key] = from[key] + (l[key] - from[key]) * e
        place(now, (1 - t) ** 2 * Math.min(0.35, jump * 1.6 + 0.03), t * 11); spots(now)
      })
    },
  }
}
