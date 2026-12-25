import { parseFile, parseText } from './index'
import { ImportError, type Mapping, type Parsed } from './types'

export interface WorkerRequest {
  id: number
  bytes?: Uint8Array
  text?: string
  name?: string
  mapping?: Mapping
}

export type WorkerResponse =
  | { id: number; ok: true; parsed: Parsed }
  | { id: number; ok: false; message: string }

const scope = self as unknown as {
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null
  postMessage: (msg: WorkerResponse) => void
}

scope.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data
  try {
    let parsed: Parsed
    if (req.bytes !== undefined) {
      parsed = parseFile(req.bytes, req.name ?? '', req.mapping)
    } else if (req.text !== undefined) {
      parsed = parseText(req.text, req.mapping)
    } else {
      throw new ImportError('Nothing was provided to parse.')
    }
    scope.postMessage({ id: req.id, ok: true, parsed })
  } catch (err) {
    const message =
      err instanceof ImportError
        ? err.message
        : "Couldn't read that file. It may be damaged or in an unsupported format."
    scope.postMessage({ id: req.id, ok: false, message })
  }
}
