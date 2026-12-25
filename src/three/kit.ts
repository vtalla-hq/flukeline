import { Color, PerspectiveCamera, Scene, WebGLRenderer, type BufferGeometry, type Material, type Object3D } from 'three'

/** Reads a design token as a real colour. The browser resolves light-dark() on a throwaway element. */
export function token(name: string, near: HTMLElement): Color {
  const probe = document.createElement('i')
  probe.style.cssText = `position:absolute;color:var(--${name})`
  near.append(probe)
  const c = new Color().setStyle(getComputedStyle(probe).color)
  probe.remove()
  return c
}
export const wantsStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export interface Stage { renderer: WebGLRenderer; scene: Scene; camera: PerspectiveCamera; draw: () => void; animate: (ms: number, step: (t: number) => void) => Promise<void>; dispose: () => void }

/** Throws when WebGL is missing, so callers keep their flat version. Only draws when something changes. */
export function makeStage(canvas: HTMLCanvasElement, onLost: () => void): Stage {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
  const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.1, 200)
  let run = 0, gone = false, pending = 0
  const paint = () => { pending = 0; if (!gone) renderer.render(scene, camera) }
  canvas.addEventListener('webglcontextlost', onLost)
  return {
    renderer, scene, camera,
    draw() { if (!pending) pending = requestAnimationFrame(paint) },
    animate(ms, step) {
      const mine = ++run
      if (wantsStill() || document.hidden) { step(1); this.draw(); return Promise.resolve() }
      return new Promise(done => {
        const start = performance.now()
        const tick = (now: number) => {
          if (gone || mine !== run) return done()
          const t = Math.min(1, Math.max(0, now - start) / ms)
          step(t); paint()
          if (t < 1) requestAnimationFrame(tick); else done()
        }
        requestAnimationFrame(tick)
      })
    },
    dispose() {
      gone = true; canvas.removeEventListener('webglcontextlost', onLost)
      scene.traverse((o: Object3D) => { const m = o as Object3D & { geometry?: BufferGeometry; material?: Material }; m.geometry?.dispose(); m.material?.dispose() })
      renderer.dispose()
    },
  }
}
export const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
export const settle = (t: number) => 1 - (1 - t) ** 3
