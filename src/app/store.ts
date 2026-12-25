import { useSyncExternalStore } from 'react'
import { rejudge, SETTINGS, type Analysis, type Settings } from '../engine/analyze'
import { NO_EXTRAS } from '../engine/prepare'
import type { Mapping, Parsed } from '../import/types'
import { check, read, type Source } from './work'

export interface State {
  source: Source | null
  parsed: Parsed | null
  settings: Settings
  /** True once the visitor has said they don't know how many versions they tried. */
  guessedTries: boolean
  /** Said yes to held-out data but kept tuning afterwards, so it can't count. */
  peeked: boolean
  analysis: Analysis | null
  busy: 'reading' | 'checking' | null
  error: string | null
  /** Set for the built-in, made-up examples. */
  example: string | null
}
const blank: State = { source: null, parsed: null, settings: SETTINGS, guessedTries: false, peeked: false, analysis: null, busy: null, error: null, example: null }
let state = blank
const listeners = new Set<() => void>()
const set = (s: Partial<State>) => { state = { ...state, ...s }; listeners.forEach(f => f()) }
export const useStore = () => useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f) }, () => state)
export const getState = () => state
export const reset = () => { job++; set(blank) }

let job = 0
const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')
export const go = (to: string) => { location.hash = to }

export async function open(source: Source, example: { name: string; settings: Partial<Settings> } | null = null): Promise<boolean> {
  const mine = ++job
  set({ ...blank, source, busy: 'reading' })
  try {
    const parsed = await read(source)
    if (mine !== job) return false
    set({ parsed, busy: null, example: example?.name ?? null, settings: { ...SETTINGS, tried: parsed.variants?.names.length ?? 1, ...example?.settings } })
    void refresh()
    return true
  } catch (e) { if (mine === job) set({ busy: null, error: message(e), source: null }); return false }
}
export const openFile = async (file: File) => {
  if (file.size > 60 * 1024 * 1024) { job++; set({ ...blank, error: 'That file is over 60 MB. Export daily results or the trade list instead of every tick.' }); return false }
  return open({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })
}

export async function remap(mapping: Mapping) {
  if (!state.source) return
  const mine = ++job
  set({ busy: 'reading', error: null })
  try {
    const parsed = await read(state.source, mapping)
    if (mine !== job) return
    // Costs were typed in the old unit, so they no longer mean anything.
    set({ parsed, busy: null, settings: { ...state.settings, ...NO_EXTRAS } })
    void refresh()
  } catch (e) { if (mine === job) set({ busy: null, error: message(e), analysis: null }) }
}
export const editParsed = (p: Partial<Parsed>) => { if (state.parsed) { set({ parsed: { ...state.parsed, ...p } }); later() } }

let timer = 0
const later = () => { clearTimeout(timer); timer = window.setTimeout(() => void refresh(), 250) }

/** Light changes update the verdict at once. The worker then redoes everything that depends on them. */
export function change(s: Partial<Settings>, extra: Partial<Pick<State, 'guessedTries' | 'peeked'>> = {}) {
  const settings = { ...state.settings, ...s }, a = state.analysis
  const light = Object.keys(s).every(k => ['tried', 'similar', 'prior', 'edgeScale', 'costsIncluded'].includes(k))
  set({ settings, ...extra, analysis: a && light ? { ...a, ...rejudge(a, settings), settings } : a })
  later()
}
export async function refresh() {
  if (!state.parsed) return
  const mine = ++job
  set({ busy: 'checking', error: null })
  try { const analysis = await check(state.parsed, state.settings); if (mine === job) set({ analysis, busy: null }) } catch (e) { if (mine === job) set({ busy: null, error: message(e), analysis: null }) }
}
