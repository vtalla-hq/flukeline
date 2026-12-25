import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import previews from '../src/data/previews.json'
import { SAMPLES } from '../src/data/samples'
import { analyze, SETTINGS } from '../src/engine/analyze'
import { parseFile } from '../src/import'

const run = (file: string) => { const s = SAMPLES.find(x => x.file === file)!; return analyze(parseFile(readFileSync(`public/examples/${file}`), file), { ...SETTINGS, ...s.settings }) }
describe('samples', () => {
  test('every file is listed and has a preview', () => { expect(readdirSync('public/examples').sort()).toEqual(SAMPLES.map(s => s.file).sort()); for (const s of SAMPLES) expect((previews as Record<string, number[]>)[s.file]).toHaveLength(60) })
  for (const s of SAMPLES) test(`${s.name} gets the verdict it is there to show`, () => { const a = run(s.file); expect(a.verdict).toBe(s.verdict); if (s.why) expect(a.why).toBe(s.why) })
})
