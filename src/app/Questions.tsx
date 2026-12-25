import { useId, useState } from 'react'
import { change, useStore } from './store'
import { count } from './words'

const MOST = 10000
const toSlider = (n: number) => Math.round(Math.log(Math.max(1, n)) / Math.log(MOST) * 100)
const fromSlider = (v: number) => { const n = MOST ** (v / 100); return n < 10 ? Math.round(n) : n < 100 ? Math.round(n / 5) * 5 : n < 1000 ? Math.round(n / 50) * 50 : Math.round(n / 500) * 500 }
/** Used when someone has no idea. Optimisers and tweaking add up faster than people think. */
const GUESS = 50

export function Pick<T extends string>({ name, value, options, onPick }: { name: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  const id = useId()
  return <div className="pick">{options.map(([v, label]) => <label key={v}><input type="radio" name={`${name}${id}`} checked={value === v} onChange={() => onPick(v)} />{label}</label>)}</div>
}

export function TriesSlider({ label }: { label: string }) {
  const { settings, parsed, unanswered } = useStore(), least = parsed?.variants?.names.length ?? 1, id = useId()
  // What is being typed. Kept apart from the setting so the box can be empty for a moment.
  const [draft, setDraft] = useState<string | null>(null), n = Number(draft), wrong = draft !== null && draft !== '' && !(Number.isInteger(n) && n >= least)
  const say = (tried: number) => change({ tried }, { guessedTries: false, unanswered: false })
  return (
    <div className="tries">
      <label htmlFor={id}>{label}</label>
      <input className="tries-box" type="text" inputMode="numeric" autoComplete="off" aria-label={`${label}, type a number`} aria-invalid={wrong || undefined} aria-describedby={wrong ? `${id}w` : undefined} placeholder="How many?" value={draft ?? (unanswered ? '' : String(settings.tried))}
        onChange={e => { const text = e.target.value.replace(/[,\s]/g, ''), v = Number(text); setDraft(text); if (text && Number.isInteger(v) && v >= least) say(Math.min(1e6, v)) }} onBlur={() => { const left = draft; setTimeout(() => setDraft(d => (d === left ? null : d)), 250) }} />
      <input id={id} type="range" min={0} max={100} value={unanswered ? 0 : toSlider(settings.tried)} aria-valuetext={unanswered ? 'Not answered yet' : `${count(settings.tried)} versions`} onChange={e => { setDraft(null); say(Math.max(least, fromSlider(Number(e.target.value)))) }} />
      <div className="tries-ends small" aria-hidden="true">{[1, 10, 100, 1000, 10000].map((x, i) => <span key={x} style={{ '--at': i / 4 } as React.CSSProperties}>{count(x)}</span>)}</div>
      {wrong && <p id={`${id}w`} role="alert" className="small">Enter a whole number, {least > 1 ? `${count(least)} or more, since your file has that many` : '1 or more'}.</p>}
    </div>
  )
}

export function Questions() {
  const { settings: s, guessedTries, peeked, parsed } = useStore()
  return (
    <>
      <fieldset className="stack">
        <legend>How many versions did you try?</legend>
        <p className="quiet">Count every setting, filter, market and timeframe you tested, including ones you threw away. An optimiser run counts each combination.</p>
        <TriesSlider label="Versions tried" />
        <div className="row"><button type="button" className="btn" aria-pressed={guessedTries} onClick={() => change({ tried: Math.max(GUESS, parsed?.variants?.names.length ?? 1) }, { guessedTries: true, unanswered: false })}>No idea</button>{guessedTries && <p className="small quiet">We'll use {count(s.tried)}. You can see how much it matters on the next page.</p>}</div>
      </fieldset>
      <fieldset className="stack">
        <legend>Are trading costs included?</legend>
        <Pick name="costs" value={s.costsIncluded} onPick={costsIncluded => change({ costsIncluded })} options={[['yes', 'Yes, all of them'], ['no', 'No'], ['unsure', 'Not sure']]} />
      </fieldset>
      <fieldset className="stack">
        <legend>Did you keep any data back?</legend>
        <p className="quiet">Data at the end that you didn't look at until the rules were final.</p>
        <Pick name="held" value={peeked ? 'peeked' : s.held ? 'once' : 'no'} onPick={v => change({ held: v === 'once' ? s.held || 0.2 : 0 }, { peeked: v === 'peeked' })} options={[['no', 'No'], ['once', 'Yes, and I checked it once'], ['peeked', 'Yes, but I kept changing things after']]} />
        {s.held > 0 && <label className="field held"><span>The last {Math.round(s.held * 100)}% was kept back</span><input type="range" min={5} max={60} step={5} value={Math.round(s.held * 100)} aria-valuetext={`${Math.round(s.held * 100)} percent`} onChange={e => change({ held: Number(e.target.value) / 100 })} /></label>}
        {peeked && <p className="small quiet">Then it's no longer fresh, so we'll treat it like the rest.</p>}
      </fieldset>
    </>
  )
}
