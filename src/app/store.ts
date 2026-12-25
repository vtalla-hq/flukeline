import { useSyncExternalStore } from 'react'
import { rejudge, SETTINGS, type Analysis, type Settings } from '../engine/analyze'
import { NO_EXTRAS } from '../engine/prepare'
import type { Mapping, Parsed } from '../import/types'
import type { Sample } from '../data/samples'
import { check, read, type Source } from './work'

export interface State {
  source: Source | null
  parsed: Parsed | null
  settings: Settings
  /** True once the visitor has said they don't know how many versions they tried. */
  guessedTries: boolean
  /** Nobody has said how many versions they tried yet. We never assume 1, the most flattering answer. */
  unanswered: boolean
  /** Pressed on without answering. */
  nagged: boolean
  /** Asked for the verdict on this file. */
  asked: boolean
  /** Said yes to held-out data but kept tuning afterwards, so it can't count. */
  peeked: boolean
  analysis: Analysis | null
  busy: 'reading' | 'checking' | null
  error: string | null
  /** Set for the built-in, made-up examples. */
  example: string | null
}
const blank: State = { source: null, parsed: null, settings: SETTINGS, guessedTries: false, unanswered: false, nagged: false, asked: false, peeked: false, analysis: null, busy: null, error: null, example: null }
let state = blank
const listeners = new Set<() => void>()
const set = (s: Partial<State>) => { state = { ...state, ...s }; listeners.forEach(f => f()) }
export const useStore = () => useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f) }, () => state)
export const getState = () => state

let job = 0
const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')
export const answered = () => !state.unanswered
/** Called on the way to the verdict. False, with a message on screen, until the versions question is answered. */
export const want = () => { set(state.unanswered ? { nagged: true } : { asked: true }); if (state.unanswered) document.querySelector<HTMLElement>('.tries-box')?.focus(); return !state.unanswered }
export const clearError = () => { if (state.error) set({ error: null }) }
export const lost = () => { if (!state.parsed) set({ error: "Your file was only in this tab's memory, so it's gone. Choose it again." }) }
export const go = (to: string) => { location.hash = to }

export async function open(source: Source, example: { name: string; settings: Partial<Settings> } | null = null): Promise<boolean> {
  const mine = ++job
  // The last result stays until the new file has been read, so Back still works.
  set({ busy: 'reading', error: null })
  try {
    const parsed = await read(source)
    if (mine !== job) return false
    set({ ...blank, source, parsed, unanswered: !example && !parsed.variants, asked: !!example, example: example?.name ?? null, settings: { ...SETTINGS, tried: parsed.variants?.names.length ?? 1, ...example?.settings } })
    void refresh()
    return true
  } catch (e) { if (mine === job) set({ busy: null, error: message(e) }); return false }
}
/** Opens a built-in sample and goes straight to its verdict. The answers come with it. */
export async function openSample(s: Sample) {
  let bytes: Uint8Array
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}examples/${s.file}`)
    if (!r.ok) throw new Error()
    bytes = new Uint8Array(await r.arrayBuffer())
  } catch { set({ error: "That sample wouldn't load. Check your connection and try again." }); go('#/start'); return }
  if (await open({ name: s.file, bytes }, { name: s.name, settings: s.settings })) { go('#/result'); scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }) }
}
export const openFile = async (file: File) => {
  if (file.size > 60 * 1024 * 1024) { job++; set({ busy: null, error: 'That file is over 60 MB. Export daily results or the trade list instead of every tick.' }); return false }
  return open({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })
}

export async function remap(mapping: Mapping) {
  if (!state.source) return
  const mine = ++job
  // A check still waiting to run would wipe the message if this reading fails.
  clearTimeout(timer)
  set({ busy: 'reading', error: null })
  try {
    const parsed = await read(state.source, mapping)
    if (mine !== job) return
    // Costs were typed in the old unit, so they no longer mean anything. A count that only came from the columns has to be asked again.
    const many = parsed.variants?.names.length ?? 1, had = !!state.parsed?.variants
    set({ parsed, busy: null, unanswered: parsed.variants ? false : state.unanswered || had, settings: { ...state.settings, ...NO_EXTRAS, tried: Math.max(state.settings.tried, many) } })
    void refresh()
  } catch (e) { if (mine === job) set({ busy: null, error: `${message(e)} We kept the last reading that worked.` }); if (mine === job) void refresh(true) }
}
export const editParsed = (p: Partial<Parsed>) => { if (state.parsed) { set({ parsed: { ...state.parsed, ...p } }); later() } }

let timer = 0
const later = () => { clearTimeout(timer); timer = window.setTimeout(() => void refresh(), 250) }

/** Light changes update the verdict at once. The worker then redoes everything that depends on them. */
export function change(s: Partial<Settings>, extra: Partial<Pick<State, 'guessedTries' | 'peeked' | 'unanswered'>> = {}) {
  const settings = { ...state.settings, ...s }, a = state.analysis
  const light = Object.keys(s).every(k => ['tried', 'similar', 'prior', 'edgeScale', 'costsIncluded'].includes(k))
  set({ settings, ...extra, analysis: a && light ? { ...a, ...rejudge(a, settings), settings } : a })
  later()
}
/** `keep` leaves a message about something else on screen. */
export async function refresh(keep = false) {
  if (!state.parsed) return
  const mine = ++job
  set(keep ? { busy: 'checking' } : { busy: 'checking', error: null })
  try { const analysis = await check(state.parsed, state.settings); if (mine === job) set({ analysis, busy: null }) } catch (e) { if (mine === job) set({ busy: null, error: message(e), analysis: null }) }
}
