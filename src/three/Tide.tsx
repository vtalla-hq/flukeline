import { useEffect, useRef, useState } from 'react'
import { sharpe } from '../app/words'
import type { Levels, Spots, Tank } from './tank'
import './three.css'

/** Keeps labels from sitting on top of each other while staying as close as possible to what they name. */
function spread(y: { key: string; y: number }[], gap: number, h: number) {
  const s = [...y].sort((a, b) => a.y - b.y)
  for (let k = 0; k < 40; k++) for (let i = 1; i < s.length; i++) { const d = s[i - 1]!.y + gap - s[i]!.y; if (d > 0) { s[i - 1]!.y -= d / 2; s[i]!.y += d / 2 } }
  return Object.fromEntries(s.map(x => [x.key, Math.max(12, Math.min(h - 12, x.y))]))
}

/** The luck line as water, the result as a post. Drawn flat first; the 3D version takes over once it has loaded. */
export function Tide({ line, mine, bar, tried }: { line: number; mine: number; bar: number; tried: number }) {
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), t3 = useRef<Tank | null>(null)
  const [solid, setSolid] = useState(false), [spots, setSpots] = useState<Spots | null>(null), [box, setBox] = useState({ w: 560, h: 420 })
  // Bars far above everything else would squash the picture, so they stop at the top edge.
  const top = Math.max(1, Number.isFinite(bar) ? Math.min(Math.max(line, mine, bar) * 1.12, Math.max(line, mine) * 5.5 || 3) : Math.max(line, mine) * 1.6), levels: Levels = { water: Math.max(0, line), post: Math.max(0, mine), ring: Number.isFinite(bar) ? bar : top * 9, top }
  const latest = useRef(levels); latest.current = levels

  useEffect(() => {
    const el = host.current; if (!el) return
    const measure = () => { setBox({ w: el.clientWidth, h: el.clientHeight }); t3.current?.size() }
    measure()
    const o = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure); o?.observe(el)
    const paint = () => t3.current?.paint(), dark = matchMedia('(prefers-color-scheme: dark)')
    addEventListener('themechange', paint); dark.addEventListener('change', paint)
    let gone = false
    const drop = () => { t3.current?.dispose(); t3.current = null; setSolid(false); setSpots(null) }
    if (typeof WebGLRenderingContext !== 'undefined') void import('./tank').then(({ tank }) => {
      if (gone || !canvas.current) return
      t3.current = tank(el, canvas.current, setSpots, drop); t3.current.set({ ...latest.current, water: 0 }, true); t3.current.set(latest.current); setSolid(true)
    }).catch(() => { /* No WebGL or no download: the flat drawing is already there. */ })
    return () => { gone = true; o?.disconnect(); removeEventListener('themechange', paint); dark.removeEventListener('change', paint); t3.current?.dispose(); t3.current = null }
  }, [])
  useEffect(() => { t3.current?.set(levels) }, [levels.water, levels.post, levels.ring, levels.top])

  const em = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1
  // With very large text on a small screen the labels go underneath instead.
  const { w, h } = box, under = w - 145 * em < 200, pad = 26, y = (v: number) => h - pad - Math.min(1, v / top) * (h - pad * 2), x0 = w * 0.18, x1 = w * 0.62, mid = (x0 + x1) / 2
  const at = solid && spots ? spots : { water: y(levels.water), post: y(levels.post), ring: y(bar), postX: mid, left: x0, right: x1, seaX: x1, seaY: y(levels.water) }
  const over = bar > top, labels = spread([{ key: 'line', y: at.water }, { key: 'mine', y: at.post }, { key: 'bar', y: over ? 14 : at.ring }], 50 * em, h)
  const lx = Math.min(w - 128 * em, Math.max(at.right + 14, w * 0.66))
  const tag = (key: string, name: string, value: string, from: number, fromX: number) => <>
    <svg className="tide-lead" aria-hidden="true" width={w} height={h}><path d={`M${fromX} ${from}L${lx - 6} ${labels[key]}`} /></svg>
    <p className="tide-tag" data-of={key} style={{ left: lx, top: labels[key] }}><b className="num">{value}</b> {name}</p></>
  return (
    <div><figure className="tide" ref={host} data-solid={solid || undefined}>
      <figcaption className="sr">{`Your yearly Sharpe is ${sharpe(mine)}. ${tried === 1 ? 'A single version' : `The best of ${tried} versions`} with no edge would typically reach ${sharpe(line)}. ${Number.isFinite(bar) ? `To look real, yours needs about ${sharpe(bar)}.` : 'No Sharpe would look real yet on a record this short.'}`}</figcaption>
      <svg className="tide-flat" width={w} height={h} aria-hidden="true">
        <rect x={x0} y={y(levels.water)} width={x1 - x0} height={h - pad - y(levels.water)} className="tide-water" />
        <rect x={mid - 15} y={y(levels.post)} width={30} height={Math.max(2, h - pad - y(levels.post))} rx={4} className="tide-post" />
        <line x1={x0} x2={x1} y1={h - pad} y2={h - pad} className="tide-floor" />
        {!over && <line x1={mid - 40} x2={mid + 40} y1={y(bar)} y2={y(bar)} className="tide-bar" />}
      </svg>
      <canvas ref={canvas} aria-hidden="true" />
      {under ? null : <div aria-hidden="true">
        {!Number.isFinite(bar) ? null : over ? <p className="tide-tag" data-of="bar" style={{ left: lx, top: labels.bar }}><b>↑ {sharpe(bar)}</b> needed, off the top</p> : tag('bar', 'needed to look real', sharpe(bar), at.ring, at.postX + 34)}
        {tag('mine', 'your Sharpe', sharpe(mine), at.post, at.postX + 12)}
        {levels.water > 0 ? tag('line', 'luck alone', sharpe(line), at.seaY, at.seaX) : <p className="tide-tag" data-of="line" style={{ left: lx, top: labels.line }}><b>0</b> luck alone</p>}
      </div>}
    </figure>
    {under && <ul className="tide-list" aria-hidden="true"><li><b>{sharpe(mine)}</b> your Sharpe, the post</li><li>{Number.isFinite(bar) ? <><b>{sharpe(bar)}</b> needed to look real, the ring</> : 'No Sharpe is enough yet'}</li><li><b>{sharpe(line)}</b> luck alone, the water</li></ul>}</div>
  )
}
