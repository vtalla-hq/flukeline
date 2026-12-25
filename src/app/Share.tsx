import { useEffect, useRef, useState } from 'react'
import type { Analysis } from '../engine/analyze'
import { useStore } from './store'
import { headline, sharpe, summary, takenOff, versions } from './words'

const W = 1200, H = 630
function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, lead: number): number {
  let line = ''
  for (const word of text.split(' ')) { const next = line ? `${line} ${word}` : word; if (g.measureText(next).width > width && line) { g.fillText(line, x, y); y += lead; line = word } else line = next }
  g.fillText(line, x, y); return y + lead
}
/** Always the same colours, so a shared card looks the same whatever theme it was made in. */
async function paint(canvas: HTMLCanvasElement, a: Analysis, line: string, example: string | null, off: string) {
  const g = canvas.getContext('2d'); if (!g) return
  await Promise.all(['700 80px "Funnel Display Variable"', '400 30px "Schibsted Grotesk Variable"', '700 30px "Schibsted Grotesk Variable"'].map(f => document.fonts?.load(f))).catch(() => { /* Falls back to system fonts. */ })
  const display = '"Funnel Display Variable", "Trebuchet MS", sans-serif', text = '"Schibsted Grotesk Variable", system-ui, sans-serif'
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H)
  const top = Math.max(1, a.luckLine, a.sharpe) * 1.18, floor = H, y = (v: number) => floor - Math.max(0, v) / top * (H - 60), px = 990
  const post = () => { g.fillStyle = '#f4511a'; g.fillRect(px - 34, y(a.sharpe), 68, floor - y(a.sharpe)) }
  g.fillStyle = '#2c7f87'; g.beginPath(); g.moveTo(780, floor)
  for (let x = 780; x <= W; x += 4) g.lineTo(x, Math.min(floor, y(a.luckLine) + (a.luckLine > 0 ? Math.sin(x / 34) * 5 : 0))); g.lineTo(W, floor); g.fill()
  // The strategy stays orange under water, with only a light tint over it.
  post(); g.save(); g.clip(); g.globalAlpha = 0.22; g.fillStyle = '#0a6670'; g.fillRect(px - 34, y(a.sharpe), 68, H); g.restore()
  g.fillStyle = '#07272d'; g.font = `700 82px ${display}`; let at = wrap(g, `${headline(a)}.`, 64, 142, 670, 84)
  g.font = `400 30px ${text}`; g.fillStyle = '#23454b'; at = wrap(g, line, 64, at + 6, 650, 42)
  g.fillStyle = '#07272d'; g.font = `700 30px ${text}`; g.fillText(`Yearly Sharpe ${sharpe(a.sharpe)}`, 64, at + 26)
  g.font = `400 26px ${text}`; g.fillStyle = '#23454b'; at = wrap(g, `${off ? `After taking off ${off}. ` : ''}Luck alone, from ${versions(a.settings.tried)}: ${sharpe(a.luckLine)}`, 64, at + 64, 650, 34)
  g.font = `700 30px ${display}`; g.fillStyle = '#07272d'; g.fillText('Flukeline', 64, H - 44)
  g.font = `400 22px ${text}`; g.fillStyle = '#44636a'; g.fillText(example ? 'Made-up example, simulated data' : 'Judges evidence. Not trading advice.', 210, H - 45)
}

export function Share({ a, onClose }: { a: Analysis; onClose: () => void }) {
  const store = useStore(), canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDialogElement>(null), [said, setSaid] = useState('')
  const line = summary(a, store), off = takenOff(a, store.parsed?.currency ?? null)
  useEffect(() => { const d = box.current; if (d && !d.open) d.showModal?.() }, [])
  useEffect(() => { if (canvas.current) void paint(canvas.current, a, line, store.example, off) }, [a, line, store.example, off])
  const png = () => new Promise<Blob>((ok, no) => canvas.current!.toBlob(b => (b ? ok(b) : no(new Error()))))
  const save = async () => { const url = URL.createObjectURL(await png()), l = document.createElement('a'); l.href = url; l.download = 'flukeline-result.png'; l.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); setSaid('Saved to your downloads.') }
  const copy = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })]); setSaid('Copied. Paste it anywhere.') } catch { setSaid("Your browser won't copy images. Save it instead.") } }
  return (
    <dialog ref={box} className="share" onClose={onClose} onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }} aria-labelledby="share-title">
      <div className="stack">
        <h2 id="share-title">Your result card</h2>
        <canvas ref={canvas} width={W} height={H} role="img" aria-label={`${headline(a)}. ${line} Yearly Sharpe ${sharpe(a.sharpe)}.`} />
        <p className="quiet">It shows the verdict, your Sharpe and the assumption. No file name, trades or dates.</p>
        <div className="row"><button className="btn solid" onClick={() => void save()}>Save image</button><button className="btn" onClick={() => void copy()}>Copy image</button><button className="btn plain" onClick={() => box.current?.close()}>Close</button></div>
        <p role="status">{said}</p>
      </div>
    </dialog>
  )
}
