import { useEffect, useRef, useState } from 'react'
import { CROWD, POINTS, type Crowd } from '../landing/crowd'
import type { Moment, Sea } from './sea'
import './three.css'

/** Flat version of the same 1,000 lines, for before the 3D arrives and for browsers without it. */
function flat(canvas: HTMLCanvasElement, crowd: Crowd, moment: Moment) {
  const w = canvas.clientWidth, h = canvas.clientHeight, g = canvas.getContext?.('2d'), dpr = Math.min(devicePixelRatio || 1, 2)
  if (!g || !w || !h) return
  canvas.width = w * dpr; canvas.height = h * dpr; g.scale(dpr, dpr)
  const css = getComputedStyle(canvas), src = moment === 'new' ? crowd.second : crowd.first
  const y = (v: number) => h * 0.66 - v * h * 0.9
  const line = (i: number) => { g.beginPath(); for (let p = 0; p < POINTS; p++) g.lineTo(p / (POINTS - 1) * w, y(src[i * POINTS + p]!)); g.stroke() }
  g.strokeStyle = css.color; g.globalAlpha = 0.16; g.lineWidth = 1
  for (let i = 0; i < CROWD; i += 3) line(i)
  if (moment === 'grow') return
  g.globalAlpha = 1; g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = css.borderTopColor; line(CROWD - 1)
}

export function Crowd3D({ crowd, moment, onShown }: { crowd: Crowd; moment: Moment; onShown: (m: Moment) => void }) {
  const host = useRef<HTMLDivElement>(null), flatRef = useRef<HTMLCanvasElement>(null), solidRef = useRef<HTMLCanvasElement>(null)
  const sea = useRef<Sea | null>(null), now = useRef({ crowd, moment, onShown }); now.current = { crowd, moment, onShown }
  const [solid, setSolid] = useState(false)
  useEffect(() => {
    const el = host.current; if (!el) return
    const redraw = () => { if (flatRef.current) flat(flatRef.current, now.current.crowd, now.current.moment); sea.current?.size() }
    const paint = () => { redraw(); sea.current?.paint() }, dark = matchMedia('(prefers-color-scheme: dark)')
    redraw()
    const o = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(redraw); o?.observe(el)
    addEventListener('themechange', paint); dark.addEventListener('change', paint)
    let gone = false
    const start = () => { if (typeof WebGLRenderingContext !== 'undefined') void import('./sea').then(m => {
      if (gone || !solidRef.current) return
      sea.current = m.sea(el, solidRef.current, now.current.crowd, () => { sea.current?.dispose(); sea.current = null; setSolid(false) })
      setSolid(true); void sea.current.show(now.current.moment)
    }).catch(() => { /* No WebGL: the flat lines stay. */ }) }
    // Wait for a quiet moment so the page is usable before the 3D code runs.
    const idle = typeof requestIdleCallback === 'function' ? requestIdleCallback(start, { timeout: 1500 }) : window.setTimeout(start, 300)
    return () => { gone = true; typeof cancelIdleCallback === 'function' ? cancelIdleCallback(idle) : clearTimeout(idle); o?.disconnect(); removeEventListener('themechange', paint); dark.removeEventListener('change', paint); sea.current?.dispose(); sea.current = null }
  }, [])
  useEffect(() => {
    let stale = false
    if (flatRef.current) flat(flatRef.current, crowd, moment)
    sea.current?.load(crowd)
    const wait = sea.current ? sea.current.show(moment) : new Promise<void>(r => setTimeout(r, moment === 'grow' ? 900 : 0))
    void wait.then(() => { if (!stale) now.current.onShown(moment) })
    return () => { stale = true }
  }, [crowd, moment])
  return <div ref={host} className="sea-host" data-solid={solid || undefined} aria-hidden="true"><canvas ref={flatRef} className="sea-flat" /><canvas ref={solidRef} className="sea-3d" /></div>
}
