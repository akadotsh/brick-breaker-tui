import test from "node:test"
import assert from "node:assert/strict"
import { advance, ballPosition, move, newGame, layout, resizeGrid, levelCount } from "./game.ts"

const { width, height, paddleWidth } = newGame()

test("paddle stops at both edges", () => {
  const game = newGame()
  for (let i = 0; i < 30; i++) move(game, -1, 40)
  assert.equal(game.paddle, 0)
  for (let i = 0; i < 30; i++) move(game, 1, 40)
  assert.equal(game.paddle, width - paddleWidth)
})

test("paddle saves a life, a miss resets the serve", () => {
  for (const x of [25, 40]) {
    const game = { ...newGame(), x, y: height - 2.6, vy: 21 }
    game.phase = "playing"
    advance(game, 10)
    assert.equal(game.lives, x === 25 ? 3 : 2)
    assert.equal(game.phase, x === 25 ? "playing" : "ready")
    assert.ok(game.vy < 0)
  }
})

test("frame cadence does not change the trajectory", () => {
  const a = newGame(),
    b = structuredClone(a)
  a.phase = b.phase = "playing"
  for (let i = 0; i < 600; i++) {
    advance(a, 1000 / 60)
    advance(b, 1000 / 120)
    advance(b, 1000 / 120)
    assert.ok(a.x >= 0 && a.x < width && a.y >= 0 && a.y < height - 2)
  }
  assert.deepEqual(a, b)
})

test("last brick scores once and ends the level", () => {
  const game = newGame()
  game.phase = "playing"
  game.level = levelCount
  game.bricks = [{ ...game.bricks[0], x: 28, y: 8, hits: 1 }]
  game.y = 10.6
  advance(game, 50)
  advance(game, 50)
  assert.equal(game.phase, "won")
  assert.equal(game.score, 10)
  assert.ok(game.vy > 0)
})

test("last miss ends play", () => {
  const game = newGame()
  game.phase = "playing"
  game.lives = 1
  game.x = 5
  game.vy = 21
  advance(game, 100)
  assert.equal(game.phase, "lost")
})

test("held movement covers the same distance at different frame rates", () => {
  for (const fps of [30, 60, 120]) {
    const game = newGame()
    for (let i = 0; i < fps / 5; i++) move(game, 1, 1000 / fps)
    assert.ok(Math.abs(game.paddle - 32.6) < 0.001)
    assert.equal(game.x, game.paddle + paddleWidth / 2)
  }
})

test("render position follows elapsed time between physics steps", () => {
  const game = newGame()
  game.phase = "playing"
  let elapsed = 0
  for (const ms of [4, 15, 17, 16, 18]) {
    advance(game, ms)
    elapsed += ms
    const ball = ballPosition(game)
    assert.ok(Math.abs(ball.x - (28 + (17 * elapsed) / 1000)) < 1e-8)
    assert.ok(Math.abs(ball.y - (29 - (21 * elapsed) / 1000)) < 1e-8)
  }
})

test("sphere stays inside the walls and above the paddle", () => {
  const game = newGame()
  assert.deepEqual(ballPosition({ ...game, x: 0, y: 0 }), { x: 0.5, y: 0.5 })
  assert.deepEqual(ballPosition({ ...game, x: width, y: height - 2 }), {
    x: width - 0.5,
    y: height - 2.5,
  })
})

test("board fits compact, standard and tall terminals", () => {
  for (const [cols, rows, w, h] of [
    [60, 24, 56, 32],
    [80, 24, 72, 32],
    [100, 36, 72, 44],
  ]) {
    const g = newGame(cols, rows)
    assert.deepEqual([g.width, g.height], [w, h])
    assert.equal(g.x, g.paddle + g.paddleWidth / 2)
    assert.ok(g.bricks[7].x + g.grid.brickWidth < w)
  }
})

test("wall reflects the radius and preserves the remaining travel", () => {
  const g = newGame()
  g.phase = "playing"
  g.x = 0.55
  g.vx = -18
  advance(g, 10)
  assert.ok(Math.abs(g.x - 0.6) < 1e-9)
  assert.equal(g.vx, 18)
})

test("paddle steers left, straight and right at constant speed", () => {
  for (const aim of [-4, 0, 4]) {
    const g = newGame(80, 32)
    g.phase = "playing"
    g.x += aim
    g.y = g.height - 2.6
    g.vx = 0
    g.vy = 25
    advance(g, 10)
    assert.equal(Math.sign(g.vx), Math.sign(aim))
    assert.ok(g.vy < 0)
    assert.ok(Math.abs(Math.hypot(g.vx, g.vy) - 25) < 1e-9)
  }
})

test("brick face, corner and near miss use the ball radius", () => {
  for (const [y, hit] of [
    [9, true],
    [10.35, true],
    [10.51, false],
  ] as const) {
    const g = newGame()
    g.phase = "playing"
    g.bricks = [
      { ...g.bricks[0], x: 14, y: 8, hits: 1 },
      { ...g.bricks[1], x: 0, y: 2, hits: 1 },
    ]
    g.x = 13.48
    g.y = y
    g.vx = 24
    g.vy = 0
    advance(g, 10)
    assert.equal(g.score, hit ? 10 : 0)
    if (y === 9) assert.ok(Math.abs(g.vx + 24) < 1e-9)
    if (y === 10.35) assert.ok(g.vy > 0)
    assert.ok(Math.abs(Math.hypot(g.vx, g.vy) - 24) < 1e-9)
  }
})

test("a paddle rebound can reach the side wall in the same step", () => {
  const g = newGame()
  g.phase = "playing"
  g.paddle = 0
  g.x = 0.52
  g.y = g.height - 2.51
  g.vx = 0
  g.vy = 25
  advance(g, 10)
  assert.ok(g.x >= 0.5 && g.vx > 0 && g.vy < 0)
})

test("resizing scales one live game to the terminal and keeps the HUD visible", () => {
  const game = newGame(326, 95)
  for (const [cols, rows] of [
    [60, 24],
    [80, 24],
    [326, 95],
    [500, 40],
    [90, 120],
  ]) {
    const { x, y, width, lines, sx, sy } = layout(game, cols, rows)
    assert.equal(width, Math.floor(cols * 0.8))
    assert.equal(lines, Math.min(rows - 8, Math.floor(rows * 0.8)))
    assert.equal(x, Math.floor((cols - width) / 2))
    assert.equal(y, Math.floor((rows - lines) / 2))
    assert.ok(x >= 2 && y >= 4 && x + width <= cols - 2 && y + lines <= rows - 4)
    assert.equal(game.x * sx, width / 2)
    assert.equal(game.height * sy, lines * 2)
  }
})

test("each clear preserves lives and points and prepares a faster serve", () => {
  const g = newGame()
  g.lives = 2
  let points = 0
  for (let level = 1; level <= levelCount; level++) {
    assert.equal(g.level, level)
    assert.equal(g.phase, "ready")
    const speed = Math.hypot(g.vx, g.vy)
    assert.ok(g.bricks.length > 0)
    assert.equal(
      g.bricks.some((b) => b.hits === 2),
      level > 1,
    )
    g.phase = "playing"
    while (g.bricks.length && g.level === level) {
      const brick = g.bricks[0]
      const hits = brick.hits
      g.x = brick.x + 2
      g.y = brick.y - 0.6
      g.vy = 21
      g.vx = 0
      advance(g, 1000 / 120)
      assert.equal(brick.hits, hits - 1)
      assert.equal(g.score, (points += 10))
      assert.equal(g.lives, 2)
    }
    if (level < levelCount) assert.ok(Math.hypot(g.vx, g.vy) > speed)
  }
  assert.equal(g.phase, "won")
})

test("corner rebounds keep moving vertically at the original speed", () => {
  for (const side of [-1, 1]) {
    for (const shift of [0, 0.01, -0.01]) {
      const g = newGame()
      g.phase = "playing"
      g.bricks = [{ ...g.bricks[0], x: 14, y: 8, hits: 2 }]
      g.x = 14 - 0.3125 + shift
      g.y = (side > 0 ? 10 : 8) + side * (0.3125 + 0.2)
      g.vx = 0
      g.vy = -24 * side
      advance(g, 1000 / 120)
      assert.equal(g.score, 10)
      assert.ok(g.vx < 0)
      assert.ok(Math.abs(g.vy) >= Math.abs(g.vx))
      assert.ok(Math.abs(Math.hypot(g.vx, g.vy) - 24) < 1e-9)
      advance(g, 100)
      assert.equal(g.score, 10)
    }
  }
})

test("even an edge shot returns from the ceiling within 2.2 seconds on the tallest board", () => {
  const g = newGame(326, 95)
  g.phase = "playing"
  g.bricks = []
  g.x = g.paddle
  g.y = g.height - 2.51
  g.vy = Math.hypot(g.vx, g.vy)
  g.vx = 0
  advance(g, 1000 / 120)
  assert.ok(g.vy < 0)
  for (let i = 0; i < 264 && g.vy < 0; i++) advance(g, 1000 / 120)
  assert.ok(g.vy > 0)
  for (let i = 0; i < 264 && g.vy > 0; i++) advance(g, 1000 / 120)
  assert.ok(g.vy < 0)
})

test("brick grid has uniform gaps and balanced margins after resizing", () => {
  const g = newGame(326, 95)
  for (const [cols, rows] of [
    [326, 95],
    [60, 24],
    [80, 24],
    [153, 48],
    [325, 94],
  ]) {
    resizeGrid(g, cols, rows)
    const { width, sx, sy } = layout(g, cols, rows)
    const left = g.bricks.slice(0, 8).map((b) => Math.round(b.x * sx))
    const top = g.bricks.filter((b) => b.col === 0).map((b) => Math.round((b.y * sy) / 2))
    const cells = Math.round(g.grid.brickWidth * sx)
    const lines = Math.round((g.grid.brickHeight * sy) / 2)
    assert.ok(Math.abs(left[0] - (width - left[7] - cells)) <= 1)
    for (const [edges, size] of [
      [left, cells],
      [top, lines],
    ] as const) {
      const gap = edges[1] - edges[0] - size
      assert.ok(gap > 0)
      for (let i = 1; i < edges.length; i++) assert.equal(edges[i] - edges[i - 1] - size, gap)
    }
  }
})

test("shaded surfaces keep highlights, armor bands and transparent paddle padding", async () => {
  const { shadeSurface } = await import("./surfaces.ts")
  const brick = shadeSurface(10, 4, "#59d6ff", "brick")
  const strong = shadeSurface(10, 4, "#59d6ff", "strong")
  const paddle = shadeSurface(10, 3, "#54e8db", "paddle")
  assert.ok(brick.pixels[40 * 4] > brick.pixels[(31 * 80 + 40) * 4])
  const band = (16 * 80 + 16) * 4
  assert.ok(strong.pixels[band] < brick.pixels[band])
  assert.equal(paddle.height, 32)
  assert.equal(paddle.pixels[(24 * 80 + 40) * 4 + 3], 0)
})

test("third broken plate drops a bonus that must land on the paddle", () => {
  const g = newGame()
  g.phase = "playing"
  g.broken = 2
  const target = g.bricks.find((b) => b.row === 3 && !b.ledge)!
  g.x = target.x + 2
  g.y = target.y + g.grid.brickHeight + 0.6
  advance(g, 10)
  assert.ok(g.drop)
  g.drop.y = g.height - 2.51
  const missed = structuredClone(g)
  g.paddle = Math.max(0, g.drop.x - g.paddleWidth / 2)
  missed.paddle = g.width - g.paddleWidth
  advance(g, 10)
  advance(missed, 10)
  assert.equal(g.fireTicks, 960)
  assert.equal(g.drop, null)
  assert.equal(missed.fireTicks, 0)
  assert.equal(missed.drop, null)
})

test("fire pierces a stack including armor, scores each hit and resets at the next level", () => {
  const g = newGame()
  g.phase = "playing"
  g.fireTicks = 960
  g.bricks = g.bricks.filter((b) => b.col === 1)
  for (const b of g.bricks) b.ledge = null
  g.bricks[2].hits = 2
  g.x = g.bricks[0].x + 2
  g.y = g.bricks[3].y + g.grid.brickHeight + 5
  g.vx = 0
  for (let i = 0; i < 10 && g.level === 1; i++) advance(g, 100)
  assert.equal(g.level, 2)
  assert.equal(g.score, 50)
  assert.equal(g.phase, "ready")
  assert.equal(g.fireTicks, 0)
  assert.equal(g.drop, null)
})

test("fire timer stops on a ready screen and expires after eight seconds of play", () => {
  const g = newGame()
  g.fireTicks = 960
  advance(g, 100)
  assert.equal(g.fireTicks, 960)
  g.phase = "playing"
  g.vx = g.vy = 0
  for (let i = 0; i < 959; i++) advance(g, 1000 / 120)
  assert.equal(g.fireTicks, 1)
  advance(g, 1000 / 120)
  assert.equal(g.fireTicks, 0)
})

test("mountain scenes fill the board with opaque sky and foreground at both edges", async () => {
  const { fitPanorama, panorama } = await import("./scenery.ts")
  for (const title of [true, false]) {
    const source = panorama(title)
    for (const [columns, rows, aspect] of [
      [256, 76, 2],
      [260, 76, 2],
      [64, 16, 1.75],
    ]) {
      const image = fitPanorama(source, columns, rows, aspect)
      assert.equal(image.width / image.height, columns / (rows * aspect))
      for (const row of [0, image.height - 1]) {
        for (let x = 0; x < image.width; x++) {
          assert.equal(image.pixels[(row * image.width + x) * 4 + 3], 255)
        }
      }
    }
  }
})

test("sloped rock faces steer opposite ways without damaging the plate", () => {
  for (const side of [-1, 1]) {
    const g = newGame(326, 95)
    const brick = g.bricks.find((b) => b.ledge && b.row === 3)!
    assert.equal(brick.row, 3)
    const profile = brick.ledge!
    const i = side === -1 ? 0 : profile.length - 2
    g.x = brick.x + ((i + 0.5) * g.grid.brickWidth) / (profile.length - 1)
    g.y = brick.y + g.grid.brickHeight + Math.max(...profile) * g.grid.brickWidth + 1
    g.vx = 0
    g.vy = -24
    g.phase = "playing"
    for (let tick = 0; tick < 35 && g.vy < 0; tick++) advance(g, 1000 / 120)
    assert.equal(Math.sign(g.vx), side)
    assert.ok(Math.abs(Math.hypot(g.vx, g.vy) - 24) < 1e-8)
    assert.ok(g.bricks.includes(brick))
    assert.equal(brick.hits, 1)
    assert.equal(g.score, 0)
  }
})

test("a clear path through the former floating boulder stays clear", () => {
  const g = newGame(326, 95)
  g.phase = "playing"
  g.x = g.width * 0.2
  g.y = g.height * 0.7
  g.vx = 0
  g.vy = -24
  for (let i = 0; i < 4; i++) advance(g, 100)
  assert.equal(g.vy, -24)
  assert.equal(g.score, 0)
})

test("random layouts include center and interior ledges and remain stable through resize", (t) => {
  const random = t.mock.method(Math, "random", () => 0)
  const g = newGame()
  const locations = (game: typeof g) => game.bricks.filter((b) => b.ledge).map((b) => [b.row, b.col])
  const before = locations(g)
  assert.ok(before.some(([row, col]) => row === 3 && col >= 2 && col <= 5))
  assert.ok(before.some(([row, col]) => row < 3 && col > 0 && col < 7))
  resizeGrid(g, 326, 95)
  assert.deepEqual(locations(g), before)
  random.mock.mockImplementation(() => 0.99)
  assert.notDeepEqual(locations(newGame()), before)
})

test("rock hits redirect regular and powered shots without losing speed", () => {
  for (const fireTicks of [0, 120]) {
    for (const vx of [-17, 0, 17]) {
      const g = newGame(326, 95)
      const b = g.bricks.find((b) => b.ledge && b.row === 3)!
      b.ledge = [0, 0.25, 0.5, 0.25, 0]
      g.phase = "playing"
      g.fireTicks = fireTicks
      g.vx = vx
      g.vy = -21
      g.x = b.x + g.grid.brickWidth * 0.25 - vx / 120
      g.y = b.y + g.grid.brickHeight + g.grid.brickWidth * 0.25 + 0.78
      advance(g, 1000 / 120)
      assert.ok(g.vy > 0 && g.vx < 0)
      assert.ok(Math.abs(g.vx - vx) > 3)
      assert.ok(Math.abs(Math.hypot(g.vx, g.vy) - Math.hypot(vx, 21)) < 1e-8)
      assert.ok(g.bricks.includes(b))
      assert.equal(b.hits, 1)
      assert.equal(g.score, 0)
      assert.equal(g.broken, 0)
    }
  }
})

test("repeated hits on a rock leave it intact until its exposed brick breaks", () => {
  const g = newGame(326, 95)
  const brick = g.bricks.find((b) => b.ledge && b.row === 3)!
  const profile = brick.ledge!
  g.bricks = [brick]
  g.phase = "playing"
  for (const fireTicks of [0, 120, 0]) {
    g.fireTicks = fireTicks
    g.x = brick.x + (profile.indexOf(Math.max(...profile)) * g.grid.brickWidth) / (profile.length - 1)
    g.y = brick.y + g.grid.brickHeight + Math.max(...profile) * g.grid.brickWidth + 0.6
    g.vx = 0
    g.vy = -24
    advance(g, 1000 / 120)
    assert.ok(g.vy > 0)
    assert.equal(g.bricks[0], brick)
    assert.equal(brick.ledge, profile)
    assert.equal(g.score, 0)
    assert.equal(g.level, 1)
  }
  g.y = brick.y - 0.6
  g.vy = 24
  advance(g, 1000 / 120)
  assert.equal(g.score, 10)
  assert.equal(g.level, 2)
})

test("a grazing corner hit between ticks triggers one impact at the corner", () => {
  const g = newGame()
  g.phase = "playing"
  g.bricks = [{ ...g.bricks[0], x: 14, y: 8, hits: 2 }]
  // Both ends of the step are outside the rounded corner.
  g.x = 13.9
  g.y = 10.495
  g.vx = 24
  g.vy = 0
  const impacts: unknown[] = []
  advance(g, 1000 / 120, (kind, x, y) => impacts.push([kind, x, y]))
  assert.deepEqual(impacts, [["crack", 14, 10]])
  assert.equal(g.bricks[0].hits, 1)
  assert.ok(g.vy > 0)
})

test("rock impacts report sparks without a brick break", () => {
  const g = newGame()
  const b = g.bricks.find((b) => b.row === 3 && b.ledge)!
  g.phase = "playing"
  g.x = b.x + (g.grid.brickWidth * b.ledge!.indexOf(Math.max(...b.ledge!))) / (b.ledge!.length - 1)
  g.y = b.y + g.grid.brickHeight + Math.max(...b.ledge!) * g.grid.brickWidth + 0.6
  g.vx = 0
  g.vy = -24
  const impacts: string[] = []
  advance(g, 100, (kind) => impacts.push(kind))
  assert.deepEqual(impacts, ["rock"])
  assert.equal(g.score, 0)
})

test("arcade cues are short mono PCM sounds", async () => {
  const { readFileSync } = await import("node:fs")
  for (const cue of ["launch", "wall", "paddle", "rock", "crack", "break", "fire", "miss", "clear"]) {
    const wav = readFileSync(new URL(`./sounds/${cue}.wav`, import.meta.url))
    assert.equal(wav.toString("ascii", 8, 12), "WAVE")
    assert.equal(wav.readUInt16LE(20), 1)
    assert.equal(wav.readUInt16LE(22), 1)
    assert.equal(wav.readUInt32LE(40), wav.length - 44)
    assert.ok(wav.length - 44 < wav.readUInt32LE(28))
    assert.ok(wav.subarray(44).some((n) => n))
  }
})

test("the first plate along a shot wins even when it comes last in the array", () => {
  const g = newGame()
  g.phase = "playing"
  const early = { ...g.bricks[0], x: 14, y: 8 }
  const late = { ...early, x: early.x + g.grid.brickWidth + 0.2 }
  g.bricks = [late, early]
  g.x = late.x - 0.35
  g.y = 10.55
  g.vx = 0
  g.vy = -30
  advance(g, 1000 / 120)
  assert.deepEqual(g.bricks, [late])
  assert.equal(g.vx, 0)
  assert.equal(g.vy, 30)
})
