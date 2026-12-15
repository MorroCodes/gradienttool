/**
 * Void-and-cluster blue noise (Ulichney 1993). Returns n*n ranks scaled to 0..255.
 * Takes ~100ms for 64x64, so callers should generate it lazily.
 */
export function generateBlueNoise(n = 64, sigma = 1.9): Uint8Array {
  const total = n * n
  const radius = Math.ceil(sigma * 3)
  const kernel: [number, number, number][] = []
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      kernel.push([dx, dy, Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma))])
    }
  }

  const energy = new Float32Array(total)
  const binary = new Uint8Array(total)

  const splat = (idx: number, sign: number) => {
    const x = idx % n
    const y = (idx - x) / n
    for (const [dx, dy, k] of kernel) {
      energy[((y + dy + n) % n) * n + ((x + dx + n) % n)] += sign * k
    }
  }
  const set = (idx: number) => {
    binary[idx] = 1
    splat(idx, 1)
  }
  const clear = (idx: number) => {
    binary[idx] = 0
    splat(idx, -1)
  }
  const tightestCluster = () => {
    let best = -1
    let max = -Infinity
    for (let i = 0; i < total; i++) {
      if (binary[i] && energy[i] > max) {
        max = energy[i]
        best = i
      }
    }
    return best
  }
  const largestVoid = () => {
    let best = -1
    let min = Infinity
    for (let i = 0; i < total; i++) {
      if (!binary[i] && energy[i] < min) {
        min = energy[i]
        best = i
      }
    }
    return best
  }

  let seed = 0x9e3779b9
  const rand = () => {
    seed = (Math.imul(seed ^ (seed >>> 15), 0x85ebca6b) + 0x6d2b79f5) | 0
    return ((seed ^ (seed >>> 13)) >>> 0) / 4294967296
  }

  const initial = Math.floor(total * 0.1)
  let placed = 0
  while (placed < initial) {
    const i = Math.floor(rand() * total)
    if (!binary[i]) {
      set(i)
      placed++
    }
  }

  for (let guard = 0; guard < total * 4; guard++) {
    const c = tightestCluster()
    clear(c)
    const v = largestVoid()
    if (v === c) {
      set(c)
      break
    }
    set(v)
  }

  const rank = new Float32Array(total)
  const snapshotBinary = binary.slice()
  const snapshotEnergy = energy.slice()

  for (let r = initial - 1; r >= 0; r--) {
    const c = tightestCluster()
    clear(c)
    rank[c] = r
  }

  binary.set(snapshotBinary)
  energy.set(snapshotEnergy)
  for (let r = initial; r < total; r++) {
    const v = largestVoid()
    set(v)
    rank[v] = r
  }

  const out = new Uint8Array(total)
  for (let i = 0; i < total; i++) out[i] = Math.round((rank[i] / (total - 1)) * 255)
  return out
}
