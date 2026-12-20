const radius = 0.5
const tick = 1000 / 120

// Each digit is the number of hits needed to clear that cell.
const levels = [
  ["11111111", "11111111", "11111111", "11111111"],
  ["21111112", "11100111", "01111110", "00111100"],
  ["11200211", "11122111", "01111110", "11011011"],
  ["22111122", "10122101", "12111121", "01100110"],
  ["22222222", "21111112", "11211211", "11122111"],
]
export const levelCount = levels.length

function brickGrid(width: number, height: number, columns: number, rows: number) {
  const view = layout({ width, height }, Math.max(60, columns), Math.max(24, rows))
  const gap = Math.max(1, Math.round(view.sx))
  const rowGap = Math.max(1, Math.round(view.sy / 3))
  const cells = Math.floor((view.width - 7 * gap - 2) / 8)
  const margin = Math.floor((view.width - 8 * cells - 7 * gap) / 2)
  const lines = Math.max(1, Math.round(view.sy))
  const top = Math.max(1, Math.round(view.sy / 2))
  return {
    columns,
    rows,
    gap: (rowGap * 2) / view.sy,
    brickWidth: cells / view.sx,
    brickHeight: (lines * 2) / view.sy,
    left: Array.from({ length: 8 }, (_, col) => (margin + col * (cells + gap)) / view.sx),
    top: Array.from({ length: 4 }, (_, row) => ((top + row * (lines + rowGap)) * 2) / view.sy),
  }
}

// Heights at equally spaced points across the underside of a plate.
const ledges = [
  [0, 0.22, 0.27, 0.49, 0.24, 0.33, 0.12, 0],
  [0, 0.14, 0.38, 0.24, 0.31, 0.53, 0.19, 0],
  [0, 0.29, 0.44, 0.21, 0.35, 0.28, 0.23, 0],
]
// Interior ledges must fit between rows, including after resizing.
export function rockDepth(grid: ReturnType<typeof brickGrid>, row: number) {
  return row === 3 ? grid.brickWidth : Math.min(grid.brickWidth, grid.gap / 0.53)
}

function levelState(
  level: number,
  width: number,
  height: number,
  paddleWidth: number,
  grid: ReturnType<typeof brickGrid>,
) {
  const bricks = levels[level - 1].flatMap((row, i) =>
    row.split("").flatMap((cell, j) =>
      cell === "0"
        ? []
        : [
            {
              ledge: null as number[] | null,
              row: i,
              col: j,
              x: grid.left[j],
              y: grid.top[i],
              hits: Number(cell),
            },
          ],
    ),
  )
  // Keep one rock near the center and one inside the stack on every board.
  const attach = (choices: typeof bricks) => {
    const brick = choices[Math.floor(Math.random() * choices.length)]
    brick.ledge = ledges[Math.floor(Math.random() * ledges.length)]
  }
  const bottom = bricks.filter((b) => b.row === 3)
  const center = bottom.filter((b) => b.col >= 2 && b.col <= 5)
  attach(center)
  for (let i = 0; i < Math.ceil(level / 2); i++) attach(bottom.filter((b) => !b.ledge))
  const interior = bricks.filter((b) => b.row < 3 && b.col > 0 && b.col < 7)
  attach(interior)
  if (level >= 3) attach(interior.filter((b) => !b.ledge))
  const speed = 1 + (level - 1) * 0.08
  return {
    drop: null as { x: number; y: number } | null,
    fireTicks: 0,
    broken: 0,
    level,
    bricks,
    speed,
    phase: "ready" as Phase,
    remainder: 0,
    x: width / 2,
    y: height - 3,
    vx: 17 * speed,
    vy: -21 * speed,
    paddle: (width - paddleWidth) / 2,
  }
}

type Phase = "ready" | "playing" | "won" | "lost"

export function newGame(columns = 60, rows = 24) {
  const width = Math.max(56, Math.min(72, Math.floor((columns - 4) / 8) * 8))
  const height = Math.max(32, Math.min(44, (rows - 8) * 2))
  const paddleWidth = width === 56 ? 10 : 12
  const grid = brickGrid(width, height, columns, rows)
  return {
    width,
    height,
    paddleWidth,
    grid,
    lives: 3,
    score: 0,
    ...levelState(1, width, height, paddleWidth, grid),
  }
}

type Game = ReturnType<typeof newGame>

export function resizeGrid(game: Game, columns: number, rows: number) {
  if (game.grid.columns === columns && game.grid.rows === rows) return
  game.grid = brickGrid(game.width, game.height, columns, rows)
  for (const brick of game.bricks) {
    brick.x = game.grid.left[brick.col]
    brick.y = game.grid.top[brick.row]
  }
}

export function move(game: Game, direction: number, ms: number) {
  placePaddle(game, game.paddle + (direction * 48 * Math.min(ms, 50)) / 1000)
}

export function placePaddle(game: Game, left: number) {
  if (game.phase === "won" || game.phase === "lost") return
  const { width, paddleWidth } = game
  game.paddle = Math.max(0, Math.min(width - paddleWidth, left))
  if (game.phase === "ready") game.x = game.paddle + paddleWidth / 2
}

export type Impact = "wall" | "paddle" | "rock" | "crack" | "break" | "fire" | "miss" | "clear"
type ImpactHandler = (kind: Impact, x: number, y: number, row?: number) => void

// Sweep the ball against each nearby face and its rounded endpoints. At a seam,
// the first contact along the path wins regardless of the brick array order.
function firstContact(game: Game) {
  const { grid, vx, vy } = game
  const speed2 = vx * vx + vy * vy
  if (!speed2) return
  const reach = radius + Math.sqrt(speed2) / 120
  let best: { time: number; nx: number; ny: number; rock: boolean; brick: Game["bricks"][number] } | undefined
  for (const brick of game.bricks) {
    const x = game.x - brick.x,
      y = game.y - brick.y
    const w = grid.brickWidth,
      h = grid.brickHeight
    const depth = brick.ledge ? rockDepth(grid, brick.row) : 0
    if (x < -reach || x > w + reach || y < -reach || y > h + depth + reach) continue

    // Endpoints are ordered so the left normal points out of the plate.
    function face(ax: number, ay: number, bx: number, by: number, rock = false) {
      const dx = bx - ax,
        dy = by - ay
      const len = Math.hypot(dx, dy)
      const nx = -dy / len,
        ny = dx / len
      const u = x - ax,
        v = y - ay
      const approach = -(vx * nx + vy * ny)
      const distance = u * nx + v * ny
      if (approach > 0 && distance >= 0) {
        const time = Math.max(0, (distance - radius) / approach)
        const along = (u + vx * time) * dx + (v + vy * time) * dy
        if (time <= 1 / 120 && along >= 0 && along <= len * len && (!best || time < best.time)) {
          best = { time, nx, ny, rock, brick }
        }
      }
      const dot = u * vx + v * vy
      const disc = dot * dot - speed2 * (u * u + v * v - radius * radius)
      if (dot >= 0 || disc <= 0) return
      const time = Math.max(0, (-dot - Math.sqrt(disc)) / speed2)
      if (time > 1 / 120 || (best && time >= best.time)) return
      const ex = u + vx * time,
        ey = v + vy * time
      const length = Math.hypot(ex, ey)
      // The right wall starts at the last tip of the ledge.
      const tip = brick.ledge && ax === w && ay === h && ey > 0
      if (length > 0) best = { time, nx: ex / length, ny: ey / length, rock: rock || !!tip, brick }
    }
    face(w, 0, 0, 0)
    face(0, 0, 0, h)
    face(w, h, w, 0)
    if (brick.ledge) {
      const step = w / (brick.ledge.length - 1)
      for (let i = 0; i < brick.ledge.length - 1; i++) {
        face(i * step, h + brick.ledge[i] * depth, (i + 1) * step, h + brick.ledge[i + 1] * depth, true)
      }
    } else face(0, h, w, h)
  }
  return best
}

export function advance(game: Game, ms: number, impact?: ImpactHandler) {
  if (game.phase !== "playing") return
  const { width, height, paddleWidth, grid } = game
  const contact = height - 2 - radius
  // Limit catch-up after sleep or a stalled terminal.
  game.remainder += Math.min(ms, 100)
  while (game.remainder >= tick) {
    game.remainder -= tick
    if (game.fireTicks) game.fireTicks--
    if (game.drop) {
      const drop = game.drop
      drop.y += height / (120 * 3)
      if (drop.y >= contact) {
        if (drop.x >= game.paddle && drop.x < game.paddle + paddleWidth) {
          game.fireTicks = 120 * 8
          impact?.("fire", drop.x, contact)
        }
        game.drop = null
      }
    }
    const hit = firstContact(game)
    const travel = hit?.time ?? 1 / 120
    game.x += game.vx * travel
    game.y += game.vy * travel
    if (hit) {
      const { brick, nx: dx, ny: dy, rock } = hit
      const px = game.x - dx * radius,
        py = game.y - dy * radius
      if (!game.fireTicks || rock) {
        const dot = game.vx * dx + game.vy * dy
        const incomingX = game.vx
        game.vx -= 2 * dot * dx
        game.vy -= 2 * dot * dy
        // Keep glancing returns from getting stuck in sideways rallies.
        if (rock && dy > 0) {
          // Steer away from the face even when a steep slope would flatten the rebound.
          const speed = Math.hypot(game.vx, game.vy)
          const side = Math.sign(dx || px - brick.x - grid.brickWidth / 2 || -incomingX || 1)
          const tilt = Math.abs(dx)
          let angle = ((20 + 25 * tilt) * Math.PI) / 180
          if (Math.abs(incomingX / speed - side * Math.sin(angle)) < 0.18) {
            angle = Math.abs(incomingX / speed) > 0.53 ? Math.PI / 9 : Math.PI / 4
          }
          game.vx = side * speed * Math.sin(angle)
          game.vy = speed * Math.cos(angle)
        } else if (dx !== 0 && dy !== 0 && Math.abs(game.vx) > Math.abs(game.vy)) {
          const component = Math.hypot(game.vx, game.vy) / Math.SQRT2
          game.vy = Math.sign(dy) * component
          game.vx = Math.sign(game.vx) * component
        }
      }
      game.x += game.vx * (1 / 120 - travel)
      game.y += game.vy * (1 / 120 - travel)
      if (rock) impact?.("rock", px, py)
      else {
        const damage = game.fireTicks ? brick.hits : 1
        brick.hits -= damage
        game.score += damage * 10
        impact?.(brick.hits ? "crack" : "break", px, py, brick.row)
        if (brick.hits === 0) {
          game.bricks.splice(game.bricks.indexOf(brick), 1)
          game.broken++
          if (game.broken % 7 === 3 && !game.drop && !game.fireTicks && game.bricks.length) {
            game.drop = { x: brick.x + grid.brickWidth / 2, y: brick.y + grid.brickHeight }
          }
        }
        if (!game.bricks.length) {
          impact?.("clear", px, py)
          if (game.level === levelCount) game.phase = "won"
          else Object.assign(game, levelState(game.level + 1, width, height, paddleWidth, grid))
          return
        }
      }
    }
    if (game.y < radius) {
      game.y = 2 * radius - game.y
      game.vy *= -1
      impact?.("wall", game.x, 0)
    }
    if (game.y >= contact && game.vy > 0) {
      const remaining = (game.y - contact) / game.vy
      const projected = game.x - game.vx * remaining
      const impactX = Math.max(radius, Math.min(width - radius, projected))
      const offset = impactX - game.paddle
      if (offset < 0 || offset >= paddleWidth) {
        impact?.("miss", impactX, contact)
        game.y = height - 3
        game.fireTicks = 0
        game.drop = null
        game.lives--
        game.phase = game.lives ? "ready" : "lost"
        game.x = game.paddle + paddleWidth / 2
        game.vy = -21 * game.speed
        game.vx = (game.x > width / 2 ? -17 : 17) * game.speed
        game.remainder = 0
        return
      }
      // Steer up to 45 degrees from vertical without changing ball speed.
      const angle = (((2 * offset) / paddleWidth - 1) * Math.PI) / 4
      const speed = Math.hypot(game.vx, game.vy)
      game.vx = speed * Math.sin(angle)
      game.vy = -speed * Math.cos(angle)
      impact?.("paddle", impactX, contact)
      game.x = impactX + game.vx * remaining
      game.y = contact + game.vy * remaining
    }
    if (game.x < radius || game.x > width - radius) {
      const wall = game.x < radius ? radius : width - radius
      game.x = 2 * wall - game.x
      game.vx *= -1
      impact?.("wall", wall, game.y)
    }
  }
}

// Render between fixed physics steps without changing collision timing.
export function ballPosition(game: Game) {
  const dt = game.phase === "playing" ? game.remainder / 1000 : 0
  return {
    x: Math.max(0.5, Math.min(game.width - 0.5, game.x + game.vx * dt)),
    y: Math.max(0.5, Math.min(game.height - 2.5, game.y + game.vy * dt)),
  }
}

// Keep the simulation in its original coordinates across terminal resizes.
export function layout(game: { width: number; height: number }, columns: number, rows: number) {
  const width = Math.floor(columns * 0.8)
  const lines = Math.min(rows - 8, Math.floor(rows * 0.8))
  return {
    width,
    lines,
    x: Math.floor((columns - width) / 2),
    y: Math.floor((rows - lines) / 2),
    sx: width / game.width,
    sy: (lines * 2) / game.height,
  }
}
