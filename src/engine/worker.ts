import type { Parsed } from '../import/types'
import { analyze, type Settings } from './analyze'

const ctx = self as unknown as DedicatedWorkerGlobalScope
ctx.onmessage = (e: MessageEvent<{ id: number; parsed: Parsed; settings: Settings }>) => {
  const { id, parsed, settings } = e.data
  try { ctx.postMessage({ id, ok: true, analysis: analyze(parsed, settings) }) } catch (x) { ctx.postMessage({ id, ok: false, message: x instanceof Error ? x.message : 'Something went wrong while checking this.' }) }
}
