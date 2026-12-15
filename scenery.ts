import { createImage } from "tui"

const letters: Record<string, number[]> = {
  B: [30, 17, 17, 30, 17, 17, 30],
  R: [30, 17, 17, 30, 20, 18, 17],
  I: [31, 4, 4, 4, 4, 4, 31],
  C: [15, 16, 16, 16, 16, 16, 15],
  K: [17, 18, 20, 24, 20, 18, 17],
  E: [31, 16, 16, 30, 16, 16, 31],
  A: [14, 17, 17, 31, 17, 17, 17],
}

function mix(a: number, b: number, t: number) {
  const u = 1 - t
  return (
    (((a >> 16) * u + (b >> 16) * t) << 16) |
    ((((a >> 8) & 255) * u + ((b >> 8) & 255) * t) << 8) |
    (((a & 255) * u + (b & 255) * t) | 0)
  )
}

// Paint the distant layers once, in pixel-art coordinates.
export function panorama(title: boolean) {
  const w = 512,
    h = 288
  const pixels = new Uint8Array(w * h * 4)
  let seed = 307
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function box(x: number, y: number, width: number, height: number, color: number) {
    for (let j = Math.max(0, y); j < Math.min(h, y + height); j++) {
      for (let i = Math.max(0, x); i < Math.min(w, x + width); i++) {
        const p = 4 * (j * w + i)
        pixels[p] = color >> 16
        pixels[p + 1] = color >> 8
        pixels[p + 2] = color
        pixels[p + 3] = 255
      }
    }
  }
  for (let y = 0; y < 202; y++) {
    const sky = y < 100 ? mix(0x19194d, 0xb55799, y / 100) : mix(0xb55799, 0xffb467, (y - 100) / 102)
    box(0, y, w, 1, sky)
    const r = Math.sqrt(36 ** 2 - (y - 158) ** 2)
    if (r > 0) box(256 - Math.floor(r), y, Math.floor(r) * 2, 1, mix(0xfff5b0, 0xff9156, (y - 122) / 72))
  }
  for (let i = 0; i < 170; i++) {
    const x = Math.floor(random() * w),
      y = Math.floor(random() * 110)
    box(x, y, 1, 1, 0xffdeb4)
    if (i % 14 === 0) {
      box(x - 1, y, 3, 1, 0xfffaf4)
      box(x, y - 2, 1, 5, 0xfffaf4)
    }
  }
  for (let i = 0; i < 25; i++) {
    const x = Math.floor(random() * w),
      y = 90 + Math.floor(random() * 70)
    box(x, y, 12 + Math.floor(random() * 60), 2, 0xff9982)
    box(x + 9, y - 2, 16, 2, 0xeb7d8b)
  }
  for (const [peak, top, span] of [
    [210, 149, 81],
    [310, 134, 92],
    [126, 102, 127],
    [397, 87, 139],
    [36, 122, 145],
    [500, 131, 142],
  ]) {
    let noise = 0
    for (let x = peak - span; x <= peak + span; x++) {
      noise = noise * 0.89 + random() * 3 - 1.5
      const edge = Math.round(top + (Math.abs(x - peak) * (209 - top)) / span + noise)
      const cap = top + 17 + 7 * Math.sin(x * 0.23) + random() * 5
      for (let y = edge; y < 202; y++) {
        const ridge = peak + 0.33 * (y - top) * Math.sin(peak) + 3 * Math.sin(y * 0.19)
        const lit = (x - ridge) * (256 - peak) > 0
        const facet = Math.sin(x * 0.15 + y * 0.14) + Math.cos(x * 0.41 - y * 0.21)
        const rock = lit ? (facet > 0 ? 0xab5788 : 0x824e8a) : facet > 0 ? 0x423d78 : 0x583e82
        const color = y < cap ? (lit ? 0xffd2ac : 0xb197d4) : mix(rock, 0x373967, (y - edge) / (204 - edge))
        box(x, y, 1, 1, color)
      }
    }
  }
  for (let y = 202; y < h; y++) {
    box(0, y, w, 1, mix(0xb6679b, 0x122552, (y - 202) / 70 > 1 ? 1 : (y - 202) / 70))
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(random() * w)
      box(x, y, 2 + Math.floor(random() * 19), 1, Math.abs(x - 250) < 28 ? 0xffba73 : 0x635493)
    }
    if (y < 248 && y % 3 === 0) box(229 + Math.floor(random() * 25), y, 28, 1, 0xffba73)
  }
  for (let layer = 0; layer < 3; layer++) {
    const ink = [0x383064, 0x19264c, 0x0b1831][layer]
    for (let x = 0; x < w; x++) {
      const side = Math.abs(x - 256) / 256
      const ground = Math.floor(223 + layer * 36 - 75 * side ** 2 + 4 * Math.sin(x * 0.06 + layer))
      box(x, ground, 1, h, ink)
      if (random() > 0.21) continue
      const size = Math.floor(4 + (10 + layer * 19) * side * random())
      for (let i = 0; i < size; i++) {
        const branch = Math.floor(i * (0.18 - (i % 6) * 0.014))
        box(x - branch, ground - size + i + 1, 2 * branch + 1, 1, ink)
      }
    }
  }
  if (!title) {
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] *= 0.46
      pixels[i + 1] *= 0.5
      pixels[i + 2] = pixels[i + 2] * 0.57 + 12
    }
  } else {
    for (const [word, top] of [
      ["BRICK", 24],
      ["BREAKER", 73],
    ] as const) {
      const unit = 6
      const left = (w - (word.length * 6 - 1) * unit) / 2
      for (const layer of [2, 1, 0]) {
        for (let n = 0; n < word.length; n++) {
          letters[word[n]].forEach((bits, row) => {
            for (let i = 0; i < 5; i++) {
              if (!(bits & (16 >> i))) continue
              const shade = row < 3 ? 0xfff3bc : row < 5 ? 0xffbf50 : 0xff7847
              box(
                left + (n * 6 + i) * unit - layer,
                top + row * unit + layer,
                unit + 2 * layer,
                unit + 2 * layer,
                layer === 2 ? 0x211541 : layer === 1 ? 0xb43657 : shade,
              )
            }
          })
        }
      }
    }
  }
  return createImage(pixels, w, h)
}

// Sample the scenery behind moving sprites because terminal images replace whole cells.
export function sample(scene: ReturnType<typeof createImage>, u: number, v: number) {
  const x = Math.min(scene.width - 1, Math.max(0, Math.floor(u * scene.width)))
  const y = Math.min(scene.height - 1, Math.max(0, Math.floor(v * scene.height)))
  const i = (y * scene.width + x) * 4
  return (scene.pixels[i] << 16) | (scene.pixels[i + 1] << 8) | scene.pixels[i + 2]
}

// Kitty fits images inside their placement, so match the board's pixel aspect ratio.
export function fitPanorama(
  source: ReturnType<typeof createImage>,
  columns: number,
  rows: number,
  cellAspect: number,
) {
  const density = Math.max(1, Math.round(source.width / columns))
  const width = columns * density
  const height = Math.max(1, Math.round(rows * density * cellAspect))
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = sample(source, (x + 0.5) / width, (y + 0.5) / height)
      const i = (y * width + x) * 4
      pixels[i] = color >> 16
      pixels[i + 1] = color >> 8
      pixels[i + 2] = color
      pixels[i + 3] = 255
    }
  }
  return createImage(pixels, width, height)
}

// Rasterize the same straight segments used for ball contact.
export function paintLedge(image: ReturnType<typeof createImage>, profile: number[], depth: number) {
  const step = image.width / (profile.length - 1)
  for (let x = 0; x < image.width; x++) {
    const u = (x + 0.5) / step
    const face = Math.floor(u)
    const slope = profile[face + 1] - profile[face]
    const bottom = depth * (profile[face] + (u - face) * slope)
    for (let y = 0; y + 0.5 < bottom; y++) {
      const grain = Math.sin(x * 43 + y * 51)
      const vein = Math.abs(u - face - 0.45 - Math.sin(y * 0.28) * 0.09)
      const shade = slope > 0 ? 0xab8ca4 : 0x68567d
      let color = mix(shade, 0x211934, 0.18 + (0.42 * y) / bottom + grain * 0.09)
      if (vein < 0.055 && y < bottom * 0.63) color = 0x382640
      if (bottom - y <= 2) color = slope > 0 ? 0xffcd91 : 0xb595bc
      const at = (y * image.width + x) * 4
      image.pixels[at] = color >> 16
      image.pixels[at + 1] = color >> 8
      image.pixels[at + 2] = color
    }
  }
}
