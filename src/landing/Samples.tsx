import { openSample, useStore } from '../app/store'
import previews from '../data/previews.json'
import { SAMPLES } from '../data/samples'

const line = (v: number[]) => v.map((y, i) => `${i ? 'L' : 'M'}${(i / (v.length - 1) * 100).toFixed(1)} ${100 - y}`).join('')

/** Ready-made strategies, so anyone can see a verdict without a file of their own. */
export function Samples() {
  const { busy } = useStore()
  return (
    <section className="wrap samples" id="samples" aria-labelledby="samples-title">
      <div className="stack"><h2 id="samples-title">See it on a sample</h2><p className="lead">{SAMPLES.length} made-up strategies. Pick one and you'll get its verdict, then how it was really built.</p></div>
      <ul>{SAMPLES.map(s => <li key={s.file}><button onClick={() => void openSample(s)} disabled={busy === 'reading'}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={line((previews as Record<string, number[]>)[s.file]!)} /></svg>
        <b>{s.name}</b><span>{s.about}</span></button></li>)}</ul>
    </section>
  )
}
