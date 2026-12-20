# Brick Breaker

![Brick Breaker title screen over a pixel-art mountain sunset](screenshot.png)

Use Node.js 24 or newer and a terminal at least 60 columns by 24 rows.
Kitty, Ghostty and Rex support the game's image graphics.

```sh
npm install --include=optional
npm start
```

Press Enter to play, Space to launch, and use the mouse, arrow keys or A/D
to move. P pauses, M toggles sound on macOS, R resets and Q quits.

## Native build

Keep optional dependencies enabled so npm installs ScriptC's platform tools.

```sh
npm run build
./brick-breaker
```

The executable runs without Node.js. Keep the `sounds/` directory beside it
for macOS audio. Sound starts muted over SSH.

Run `npm test` for the game tests.
