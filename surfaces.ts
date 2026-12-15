import { createImage } from "tui"

export function shadeSurface(
  columns: number,
  halfRows: number,
  color: string,
  kind: "brick" | "strong" | "paddle",
) {
  const width = columns * 8
  const height = halfRows * 8
  const pixels = new Uint8ClampedArray(width * (height + (height % 16)) * 4)
  const rgb = parseInt(color.slice(1), 16)
  const base = [rgb >> 16, (rgb >> 8) & 255, rgb & 255]
  const paddle = kind === "paddle"
  const radius = paddle ? height / 2 : Math.min(height * 0.15, width * 0.12)
  const bevel = paddle ? radius : Math.max(2, radius * 0.8)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const side = Math.min(x, width - 1 - x) + 0.5
      const end = Math.min(y, height - 1 - y) + 0.5
      const dx = Math.max(0, radius - side)
      const dy = Math.max(0, radius - end)
      const grain = Math.sin(Math.floor(x / 3) * 43 + Math.floor(y / 3) * 137)
      const chip = paddle ? 0 : Math.max(0, grain) * Math.min(2, height * 0.06)
      const distance = radius - Math.hypot(dx, dy) - chip
      if (distance < 0) {
        pixels.set([18, 22, 50, 255], (y * width + x) * 4)
        continue
      }
      const v = (y + 0.5) / height
      const rim = Math.max(0, 1 - distance / bevel)
      const light = (dx * (x < width / 2 ? 0.4 : -0.55) + dy * (v < 0.5 ? 0.85 : -1)) / radius
      let tone = 0.15 - 0.33 * v + rim * light * 0.65
      if (paddle) tone += 0.52 * Math.exp(-160 * (v - 0.24) ** 2)
      if (!paddle) {
        const seam = width * 0.38 + y * 0.38 + Math.floor(Math.sin(y * 0.37) * 2)
        const facet = Math.sin(Math.floor((x + y * 0.5) / 9) * 17 + Math.floor((y - x * 0.26) / 7) * 37)
        tone += grain * 0.075 + facet * 0.09
        if (y < height * 0.59 && Math.abs(x - seam) < 1) tone -= 0.56
        if (y > height * 0.65 && Math.abs(width - x - seam) < 1) tone -= 0.45
      }
      if (kind === "strong" && side >= width * 0.16 && side < width * 0.28) tone -= 0.5
      const at = (y * width + x) * 4
      for (let c = 0; c < 3; c++) {
        pixels[at + c] = base[c] + tone * (tone > 0 ? 255 - base[c] : base[c])
      }
      pixels[at + 3] = 255
    }
  }
  return createImage(new Uint8Array(pixels.buffer), width, pixels.length / (4 * width))
}
