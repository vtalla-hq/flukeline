import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import './charts.css'

/** Draws at the element's real width, so text and lines never stretch. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(640)
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return
    const read = () => setW(Math.max(240, el.clientWidth)); read()
    if (typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(read); o.observe(el); return () => o.disconnect()
  }, [])
  return [ref, w] as const
}
const thin = (n: number, most: number) => { const step = Math.max(1, Math.ceil(n / most)); return Array.from({ length: Math.ceil(n / step) }, (_, i) => i * step).concat((n - 1) % step ? [n - 1] : []) }

/** One line over time, with a readout that follows the pointer or the arrow keys. */
export function LineChart({ values, label, format, at, mark, height = 200, zero }: { values: number[]; label: string; format: (v: number) => string; at: (i: number) => string; mark?: { index: number; text: string }; height?: number; zero?: number }) {
  const [ref, w] = useWidth(), [on, setOn] = useState<number | null>(null), n = values.length
  const lo = Math.min(...thinValues(values), zero ?? Infinity), hi = Math.max(...thinValues(values), zero ?? -Infinity), top = 12, bottom = 26, h = height - top - bottom
  const x = (i: number) => 5 + i / Math.max(1, n - 1) * (w - 10), y = (v: number) => top + (1 - (v - lo) / (hi - lo || 1)) * h
  const path = thin(n, w).map((i, k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(values[i]!).toFixed(1)}`).join('')
  const i = on ?? n - 1, near = (e: React.PointerEvent) => { const b = e.currentTarget.getBoundingClientRect(); setOn(Math.max(0, Math.min(n - 1, Math.round((e.clientX - b.left - 5) / (w - 10) * (n - 1))))) }
  return (
    <div ref={ref} className="chart">
      <p className="chart-read num"><b>{format(values[i]!)}</b> <span className="quiet">{at(i)}</span></p>
      <svg width={w} height={height} role="slider" tabIndex={0} aria-label={`${label}. Use the arrow keys to read values.`} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={i} aria-valuetext={`${format(values[i]!)}, ${at(i)}`}
        onPointerMove={near} onPointerDown={near} onPointerLeave={() => setOn(null)} onBlur={() => setOn(null)}
        onKeyDown={e => { const step = Math.max(1, Math.round(n / 50)), d = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, Home: -n, End: n }[e.key]; if (d) { e.preventDefault(); setOn(Math.max(0, Math.min(n - 1, i + d))) } }}>
        {zero !== undefined && <line x1={0} x2={w} y1={y(zero)} y2={y(zero)} className="axis" />}
        {mark && <><rect x={x(mark.index)} y={top} width={Math.max(0, w - x(mark.index))} height={h} className="washed" /><text x={Math.min(w - 4, x(mark.index) + 6)} y={top + 15} textAnchor={x(mark.index) > w - 120 ? 'end' : 'start'}>{mark.text}</text></>}
        <path d={path} className="one-line" />
        {on !== null && <line x1={x(i)} x2={x(i)} y1={top} y2={top + h} className="hair" />}
        <circle cx={x(i)} cy={y(values[i]!)} r={5} className="one-dot" />
        <text x={0} y={height - 6}>{at(0)}</text><text x={w} y={height - 6} textAnchor="end">{at(n - 1)}</text>
      </svg>
    </div>
  )
}
/** Min and max without spreading a huge array into a function call. */
function thinValues(v: number[]): number[] { let a = Infinity, b = -Infinity; for (const x of v) { if (x < a) a = x; if (x > b) b = x } return [a, b] }

/** Horizontal bars from a shared zero line. `one` marks the visitor's own result. */
export function Bars({ rows, format, label }: { rows: { name: string; value: number; one?: boolean }[]; format: (v: number) => string; label: string }) {
  const lo = Math.min(0, ...rows.map(r => r.value)), hi = Math.max(0, ...rows.map(r => r.value)), size = hi - lo || 1
  return (
    <table className="bars"><caption className="sr">{label}</caption><tbody>
      {rows.map(r => <tr key={r.name}><th scope="row">{r.name}</th><td aria-hidden="true"><i style={{ left: `${(Math.min(0, r.value) - lo) / size * 100}%`, width: `${Math.abs(r.value) / size * 100}%` }} data-one={r.one || undefined} data-neg={r.value < 0 || undefined} /></td><td className="num">{format(r.value)}</td></tr>)}
    </tbody></table>
  )
}

/** Chance of luck against versions tried, with the verdict bands named on the plot. */
export function FlipChart({ points, now, label }: { points: { tried: number; chance: number }[]; now: { tried: number; chance: number }; label: string }) {
  const [ref, w] = useWidth(), id = useId(), H = 250, left = 44, right = 14, top = 12, bottom = 46, h = H - top - bottom
  const max = Math.log(points[points.length - 1]!.tried), x = (n: number) => left + Math.log(Math.max(1, n)) / max * (w - left - right), y = (p: number) => top + (1 - p) * h
  const all = [...points.filter(p => p.tried !== now.tried), now].sort((a, b) => a.tried - b.tried)
  const ticks = w < 420 ? [1, 10, 100, 1000, 10000] : [1, 3, 10, 30, 100, 300, 1000, 3000, 10000]
  return (
    <div ref={ref} className="chart">
      <svg width={w} height={H} role="img" aria-labelledby={id}>
        <title id={id}>{label}</title>
        <rect x={left} y={y(0.1)} width={w - left - right} height={y(0) - y(0.1)} className="washed" />
        {[0, 0.1, 0.7, 1].map(p => <g key={p}><line x1={left} x2={w - right} y1={y(p)} y2={y(p)} className="axis" /><text x={left - 8} y={y(p) + 4} textAnchor="end">{p * 100}%</text></g>)}
        <text x={w - right - 4} y={y(0.7) - 7} textAnchor="end">Probably luck above this line</text>
        <text x={w - right - 4} y={y(0.1) - 7} textAnchor="end">Looks real below this line</text>
        <path d={all.map((p, i) => `${i ? 'L' : 'M'}${x(p.tried).toFixed(1)} ${y(p.chance).toFixed(1)}`).join('')} className="sea-line" />
        <line x1={x(now.tried)} x2={x(now.tried)} y1={y(now.chance)} y2={y(0)} className="hair" />
        <circle cx={x(now.tried)} cy={y(now.chance)} r={7} className="one-dot" />
        {ticks.map(t => <text key={t} x={x(t)} y={H - 26} textAnchor={t === 1 ? 'start' : t === 10000 ? 'end' : 'middle'}>{t.toLocaleString('en-US')}</text>)}
        <text x={left} y={H - 6}>Versions tried</text>
      </svg>
    </div>
  )
}
export const Note = ({ children }: { children: ReactNode }) => <p className="quiet small">{children}</p>
