import type { Analysis, Settings } from '../engine/analyze'
import type { Mapping, Parsed } from '../import/types'

/** One long-lived worker with numbered requests. Rejects with a message that can be shown. */
function line(make: () => Worker) {
  let worker: Worker | null = null, next = 0
  const waiting = new Map<number, { ok: (x: any) => void; no: (e: Error) => void }>()
  const fail = () => { for (const w of waiting.values()) w.no(new Error('That took more memory than your browser allows. Try a shorter file.')); waiting.clear(); worker?.terminate(); worker = null }
  return (message: object) => new Promise<any>((ok, no) => {
    if (!worker) {
      worker = make()
      worker.onmessage = e => { const w = waiting.get(e.data.id); waiting.delete(e.data.id); if (e.data.ok) w?.ok(e.data); else w?.no(new Error(e.data.message)) }
      worker.onerror = fail
    }
    const id = ++next
    waiting.set(id, { ok, no })
    worker.postMessage({ ...message, id })
  })
}
const importer = line(() => new Worker(new URL('../import/worker.ts', import.meta.url), { type: 'module' }))
const engine = line(() => new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' }))

export interface Source { name: string; bytes?: Uint8Array; text?: string }
export const read = (s: Source, mapping?: Mapping): Promise<Parsed> => importer({ ...s, mapping }).then(r => r.parsed)
export const check = (parsed: Parsed, settings: Settings): Promise<Analysis> => engine({ parsed, settings }).then(r => r.analysis)
