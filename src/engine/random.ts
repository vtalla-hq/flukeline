export type Rng = () => number
/** Small seeded generator (sfc32), so every run can be repeated. */
export function rng(seed: number): Rng {
  let a = seed >>> 0, b = (seed * 2654435761) >>> 0, c = 0x9e3779b9, d = 1
  const next = () => {
    const t = (((a + b) | 0) + d) | 0
    d = (d + 1) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); c = (c + t) | 0
    return (t >>> 0) / 4294967296
  }
  for (let i = 0; i < 20; i++) next()
  return next
}
export function normals(r: Rng): Rng {
  let spare: number | null = null
  return () => {
    if (spare !== null) { const s = spare; spare = null; return s }
    const m = Math.sqrt(-2 * Math.log(1 - r())), a = 2 * Math.PI * r()
    spare = m * Math.sin(a)
    return m * Math.cos(a)
  }
}
