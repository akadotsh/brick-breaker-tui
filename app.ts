import {
  type StyleInput,
  createImage,
  drawShader,
  updateImage,
  drawImage,
  freeImage,
  runApp,
  text,
  matchesShortcut,
} from "tui"
import * as sound from "./sound.ts"
import {
  type Impact,
  advance,
  ballPosition,
  move,
  placePaddle,
  newGame,
  layout,
  resizeGrid,
  rockDepth,
  levelCount,
} from "./game.ts"
import { fitPanorama, paintLedge, panorama, sample } from "./scenery.ts"
import { shadeSurface } from "./surfaces.ts"

const surfaces = new Map<string, ReturnType<typeof createImage>>()

let lastPaddle: { image: ReturnType<typeof createImage>; left: number } | undefined
let home = true
const cover = panorama(true)
const valley = panorama(false)
const orb = createImage(new Uint8Array(0), 0, 0)
const scale = 6
const banner = { fg: "#ffe5a3", bg: "#241738", bold: true } as const

const colors = ["#ff647c", "#ffa65c", "#a69bff", "#59d6ff"] as const
let game = newGame(process.stdout.columns, process.stdout.rows)
const cyan = { fg: "#54e8db", bold: true } as const
const particles: { x: number; y: number; vx: number; vy: number; life: number; color: StyleInput["fg"] }[] =
  []
let flash = 0
let flashColor: StyleInput["fg"]
const accents = {
  wall: "#a3c8ff",
  paddle: "#54e8db",
  rock: "#ffcc88",
  crack: "#ffdbb0",
  break: "#fff5d8",
  fire: "#ff7317",
  miss: "#ff536b",
  clear: "#ffdb53",
} as const

function impact(kind: Impact, x: number, y: number, row?: number) {
  sound.play(kind)
  const color = row === undefined ? accents[kind] : colors[row]
  if (kind !== "wall") {
    flash = kind === "clear" || kind === "miss" ? 0.22 : 0.09
    flashColor = color
  }
  const count = { wall: 4, paddle: 8, rock: 12, crack: 8, break: 18, fire: 24, miss: 18, clear: 38 }[kind]
  for (let i = 0; i < count; i++) {
    const angle = ((i + Math.random()) * Math.PI * 2) / count
    const speed = 5 + Math.random() * 14
    particles.push({
      x,
      y,
      vx: speed * Math.cos(angle),
      vy: speed * Math.sin(angle) - 4,
      life: 0.17 + Math.random() * 0.24,
      color: i % 4 === 0 ? "#fff7ce" : color,
    })
  }
  if (particles.length > 96) particles.splice(0, particles.length - 96)
}

let paused = false
let tooSmall = false
let inputAt: number | undefined
let direction = 0
let movementKey = ""
let moveUntil = 0
let inputMs = "—"
let intervals: number[] = []
let timing = "Measuring…"
let lastReport = 0

runApp({
  fps: 60,
  heldKeys: true,
  mouse: true,
  keys(key, frame) {
    if (key.event === "release") return false
    if (matchesShortcut(key, "q") || matchesShortcut(key, "ctrl+c")) process.exit(0)
    if (matchesShortcut(key, "m") && key.event !== "repeat") {
      sound.toggleSound()
      return true
    }
    if (home) {
      if (
        tooSmall ||
        !(matchesShortcut(key, "space") || matchesShortcut(key, "enter") || key.mouse?.action === "press")
      )
        return false
      home = false
      return true
    }
    if (key.mouse) {
      if (paused || tooSmall || !["move", "drag", "press"].includes(key.mouse.action)) return false
      const { x, sx } = layout(game, frame.rect.columns, frame.rect.rows)
      direction = 0
      placePaddle(game, (key.mouse.x - x + 0.5) / sx - game.paddleWidth / 2)
      return true
    }
    if (key.event === "repeat" && key.base !== movementKey) return false
    if (matchesShortcut(key, "escape") || matchesShortcut(key, "r")) {
      particles.length = 0
      flash = 0
      home = matchesShortcut(key, "escape")
      inputAt = undefined
      direction = 0
      game = newGame(frame.rect.columns, frame.rect.rows)
      paused = false
      return true
    }
    if (tooSmall || game.phase === "won" || game.phase === "lost") return false
    if (matchesShortcut(key, "space") && game.phase === "ready") {
      game.phase = "playing"
      sound.play("launch")
      return true
    }
    if (matchesShortcut(key, "p") && game.phase === "playing") {
      direction = 0
      paused = !paused
      return true
    }
    const left = matchesShortcut(key, "left") || matchesShortcut(key, "a")
    const right = matchesShortcut(key, "right") || matchesShortcut(key, "d")
    if (paused || !(left || right)) return false
    inputAt ??= performance.now()
    movementKey = key.base
    direction = left ? -1 : 1
    // Legacy terminals send repeated presses without releases. Keep taps short.
    moveUntil = key.event === "repeat" ? Infinity : performance.now() + 65
    return true
  },
  view(frame) {
    const { columns, rows } = frame.rect
    tooSmall = columns < 60 || rows < 24
    if (tooSmall) {
      text(frame, 0, 0, "Paused · Resize to 60 × 24", cyan)
      return
    }
    if (columns !== game.grid.columns || rows !== game.grid.rows) {
      for (const image of surfaces.values()) freeImage(frame, image)
      surfaces.clear()
    }
    resizeGrid(game, columns, rows)
    const { width, lines, x, y, sx, sy } = layout(game, columns, rows)
    const rail = "─".repeat(width)
    if (!home && !paused) {
      if (direction && (!frame.held(movementKey) || performance.now() >= moveUntil)) direction = 0
      if (direction || inputAt !== undefined) {
        const tap = movementKey === "left" || movementKey === "a" ? -1 : 1
        move(game, direction || tap, inputAt === undefined ? frame.delta : 1000 / 48)
      }
      const dt = Math.min(frame.delta, 100) / 1000
      flash = Math.max(0, flash - dt)
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        p.life -= dt
        if (p.life <= 0) particles.splice(i, 1)
        else {
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.vy += 42 * dt
        }
      }
      advance(game, frame.delta, impact)
    }
    const edge = { fg: flash ? flashColor : ("#627495" as const) }
    const audioLabel = sound.available ? `M Sound ${sound.muted ? "off" : "on"}` : ""
    const textTitle = !!process.env.NO_COLOR || (!frame.graphics && (width < 125 || lines < 38))
    let scene = home && !textTitle ? cover : valley
    const area = { x, y, columns: width, rows: lines }
    if (!process.env.NO_COLOR) {
      const aspect = frame.cellSize ? frame.cellSize.height / frame.cellSize.width : 2
      const key = `scene:${scene.id}:${home ? 0 : game.level}:${game.width}:${game.height}:${width}:${lines}:${aspect}`
      const cached = surfaces.get(key)
      if (cached) scene = cached
      else {
        scene = fitPanorama(scene, width, lines, aspect)
        surfaces.set(key, scene)
      }
      if (frame.graphics && width <= 290 && lines <= 290) drawImage(frame, area, scene)
      else drawShader(frame, area, (i, j) => sample(scene, (i + 0.5) / width, (j + 0.5) / (2 * lines)))
    }
    if (home) {
      const center = (row: number, label: string, style: StyleInput = banner) =>
        text(frame, x + Math.floor((width - label.length) / 2), y + row, label, style)
      if (textTitle) center(Math.floor(lines * 0.23), "  B R I C K   B R E A K E R  ")
      const start = Math.floor(lines * 0.72)
      center(start, "   ▶   PLAY   ·   ENTER OR SPACE   ", { fg: "#281535", bg: "#ffbe52", bold: true })
      center(start + 2, "  Catch ◆ for 8 seconds of fireball  ")
      center(start + 3, `  ← → / A D / Mouse   ${audioLabel}   Q Quit  `)
      return
    }
    if (frame.delta > 0) intervals.push(frame.delta)
    if (frame.time - lastReport >= 1000 && intervals.length) {
      intervals.sort((a, b) => a - b)
      const p95 = intervals[Math.ceil(intervals.length * 0.95) - 1]
      timing = `${frame.fps} fps   p95 ${p95.toFixed(1)} ms`
      intervals = []
      lastReport = frame.time
    }

    text(frame, x, y - 3, `BRICK BREAKER  /  ${game.level} OF ${levelCount}`, cyan)
    text(
      frame,
      x + width - 20,
      y - 3,
      `Score ${String(game.score).padStart(3, "0")}    Lives ${game.lives}`,
      frame.theme.muted,
    )
    text(frame, x - 1, y - 1, "╭" + rail + "╮", edge)
    for (let row = 0; row < lines; row++) {
      text(frame, x - 1, y + row, "│", edge)
      text(frame, x + width, y + row, "│", edge)
    }
    function surface(
      left: number,
      top: number,
      cols: number,
      halfRows: number,
      color: string,
      kind: "brick" | "strong" | "paddle",
    ) {
      if (process.env.NO_COLOR) {
        const bar = (kind === "strong" ? "▓" : "█").repeat(cols)
        for (let i = 0; i < halfRows; i += 2) {
          text(frame, x + left, y + top + i / 2, i + 1 < halfRows ? bar : "▀".repeat(cols))
        }
        return
      }
      const key = `${kind}:${color}:${cols}:${halfRows}`
      let image = surfaces.get(key)
      if (!image) {
        image = shadeSurface(cols, halfRows, color, kind)
        surfaces.set(key, image)
      }
      if (kind === "paddle" && halfRows % 2 && (image !== lastPaddle?.image || left !== lastPaddle.left)) {
        // The unoccupied half-cell below the paddle would otherwise show the terminal color.
        for (let i = image.width * (image.height - 8); i < image.width * image.height; i++) {
          const color = sample(
            scene,
            (left + (i % image.width) / 8) / width,
            (top + Math.floor(i / image.width) / 16) / lines,
          )
          image.pixels.set([color >> 16, color >> 8, color, 255], i * 4)
        }
        updateImage(image)
        lastPaddle = { image, left }
      }
      drawImage(frame, { x: x + left, y: y + top, columns: cols, rows: Math.ceil(halfRows / 2) }, image)
      return image
    }
    // Draw behind the plates and ball so debris never hides a target.
    for (const p of particles) {
      const col = Math.floor(p.x * sx),
        row = Math.floor((p.y * sy) / 2)
      if (col < 0 || col >= width || row < 0 || row >= lines) continue
      const bg = sample(scene, (col + 0.5) / width, (row + 0.5) / lines)
      text(frame, x + col, y + row, p.life > 0.29 ? "✦" : p.life > 0.14 ? "▪" : "·", {
        fg: p.color,
        bg: `#${bg.toString(16).padStart(6, "0")}`,
        bold: true,
      })
    }
    const bricks = game.bricks.map((b) => {
      const left = Math.round(b.x * sx)
      const right = Math.round((b.x + game.grid.brickWidth) * sx)
      const top = Math.round((b.y * sy) / 2)
      const bottom = Math.round(((b.y + game.grid.brickHeight) * sy) / 2)
      const strong = b.hits > 1
      const image = surface(
        left,
        top,
        right - left,
        2 * (bottom - top),
        colors[b.row],
        strong ? "strong" : "brick",
      )
      return { left, right, top, bottom, strong, image }
    })
    for (const [index, brick] of game.bricks.entries()) {
      if (!brick.ledge) continue
      const { left, right, bottom } = bricks[index]
      const depth = (rockDepth(game.grid, brick.row) * sy) / 2
      const rows = Math.ceil(Math.max(...brick.ledge) * depth - 1e-9)
      if (process.env.NO_COLOR) {
        for (let i = 0; i < right - left; i++) {
          const u = ((i + 0.5) * (brick.ledge.length - 1)) / (right - left)
          const k = Math.floor(u)
          const h = (brick.ledge[k] + (brick.ledge[k + 1] - brick.ledge[k]) * (u - k)) * depth
          for (let j = 0; j < h; j++) text(frame, x + left + i, y + bottom + j, h - j < 0.6 ? "▀" : "▓")
        }
        continue
      }
      const key = `ledge:${scene.id}:${brick.row}:${brick.col}:${brick.ledge.join(",")}`
      let image = surfaces.get(key)
      if (!image) {
        const w = (right - left) * 8,
          h = rows * 16
        const pixels = new Uint8Array(w * h * 4)
        for (let j = 0; j < h; j++) {
          for (let i = 0; i < w; i++) {
            const color = sample(scene, (left + (i + 0.5) / 8) / width, (bottom + (j + 0.5) / 16) / lines)
            pixels.set([color >> 16, color >> 8, color, 255], (j * w + i) * 4)
          }
        }
        image = createImage(pixels, w, h)
        paintLedge(image, brick.ledge, depth * 16)
        surfaces.set(key, image)
      }
      drawImage(frame, { x: x + left, y: y + bottom, columns: right - left, rows }, image)
      bricks.push({ left, right, top: bottom, bottom: bottom + rows, strong: false, image })
    }
    if (bricks.some((b) => b.strong))
      text(
        frame,
        x,
        y - 2,
        process.env.NO_COLOR ? "▓ 2 hits   █ 1 hit" : "Banded bricks take 2 hits",
        frame.theme.muted,
      )
    const message = paused
      ? "PAUSED"
      : {
          ready: `LEVEL ${game.level}  ·  SPACE TO LAUNCH`,
          playing: "",
          won: "ALL LEVELS CLEAR  ·  R TO REPLAY",
          lost: "GAME OVER  ·  R TO RETRY",
        }[game.phase]
    if (message)
      text(
        frame,
        x + Math.floor((width - message.length) / 2) - 2,
        y + Math.floor(lines / 2) + 1,
        "  " + message + "  ",
        banner,
      )
    if (game.drop) {
      const col = Math.max(0, Math.min(width - 3, Math.round(game.drop.x * sx) - 1))
      text(frame, x + col, y + Math.floor((game.drop.y * sy) / 2), " ◆ ", {
        fg: "#fff784",
        bg: "#e53b14",
        bold: true,
      })
    }
    if (game.fireTicks || game.drop) {
      const label = game.fireTicks ? ` FIREBALL  ${Math.ceil(game.fireTicks / 120)}s ` : " CATCH ◆ "
      text(frame, x + width - label.length, y - 2, label, { fg: "#fff784", bg: "#bc3315", bold: true })
    }
    const ball = ballPosition(game)
    const paddleRow = Math.round(((game.height - 2) * sy) / 2)
    const radius = Math.max(1, Math.round((Math.min(sx, sy) * scale) / 2))
    const cx = Math.max(radius, Math.min(width * scale - radius, Math.round(ball.x * sx * scale)))
    const cy = Math.max(radius, Math.min(paddleRow * 2 * scale - radius, Math.round(ball.y * sy * scale)))
    const fire = game.fireTicks > 0
    const size = radius * (fire ? 1.6 : 1.15)
    // Slide the full sprite inside the board instead of resizing its terminal image at a wall.
    const cols = Math.min(width, Math.ceil((2 * size) / scale) + 1)
    const orbRows = Math.min(paddleRow, Math.ceil(size / scale) + 1)
    const left = Math.max(0, Math.min(width - cols, Math.round(cx / scale - cols / 2)))
    const top = Math.max(0, Math.min(paddleRow - orbRows, Math.round(cy / (2 * scale) - orbRows / 2)))
    const rect = { x: x + left, y: y + top, columns: cols, rows: orbRows }
    function shade(i: number, j: number) {
      const px = left + i
      const py = top + j / 2
      const nx = (px * scale - cx) / radius,
        ny = (py * 2 * scale - cy) / radius
      const d = nx * nx + ny * ny
      if (d < 1) {
        const light = Math.max(0, 0.8 * Math.sqrt(1 - d) - 0.36 * nx - 0.48 * ny)
        if (fire) return d < 0.54 ? 0xfffbd4 : 0xffb116
        return (
          (Math.round(210 + 45 * light) << 16) |
          (Math.round(105 + 150 * light) << 8) |
          Math.round(20 + 60 * light + 175 * light ** 18)
        )
      }
      if (fire && d < 1.8 + 0.6 * Math.sin(9 * Math.atan2(ny, nx) + game.fireTicks * 0.12)) return 0xff4914
      const brick = bricks.find((b) => py >= b.top && py < b.bottom && px >= b.left && px < b.right)
      if (brick?.image) {
        return sample(
          brick.image,
          (px - brick.left) / (brick.right - brick.left),
          (py - brick.top) / (brick.bottom - brick.top),
        )
      }
      return sample(scene, px / width, py / lines)
    }
    if (process.env.NO_COLOR || (!frame.graphics && radius < scale)) {
      text(frame, x + Math.floor(cx / scale), y + Math.floor(cy / (2 * scale)), fire ? "✹" : "●", {
        fg: "#ffec55",
        bg: "#261943",
        bold: true,
      })
    } else if (frame.graphics) {
      const w = cols * 8,
        h = orbRows * 16
      const pixels = orb.pixels.length === w * h * 4 ? orb.pixels : new Uint8Array(w * h * 4)
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const color = shade((i + 0.5) / 8, (j + 0.5) / 8)
          const at = 4 * (j * w + i)
          pixels[at] = color >> 16
          pixels[at + 1] = color >> 8
          pixels[at + 2] = color
          pixels[at + 3] = 255
        }
      }
      updateImage(orb, pixels, w, h)
      drawImage(frame, rect, orb)
    } else {
      drawShader(frame, rect, (i, j) => shade(i + 0.5, j + 0.5))
    }
    surface(
      Math.round(game.paddle * sx),
      paddleRow,
      Math.round(game.paddleWidth * sx),
      Math.max(1, Math.round(sy)),
      cyan.fg,
      "paddle",
    )
    if (inputAt !== undefined) {
      inputMs = (performance.now() - inputAt).toFixed(2)
      inputAt = undefined
    }
    const bottom = y + lines
    text(frame, x - 1, bottom, "╰" + rail + "╯", edge)
    text(frame, x + width - audioLabel.length, bottom + 2, audioLabel, cyan)
    text(frame, x, bottom + 1, `${timing}   Key → draw ${inputMs} ms`, frame.theme.muted)
    text(
      frame,
      x,
      bottom + 3,
      `← → / A D / Mouse   P ${paused ? "Resume" : "Pause"}   R Reset   Esc Home   Q Quit`,
      cyan,
    )
  },
})
