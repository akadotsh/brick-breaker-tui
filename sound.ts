import { spawn, type ChildProcess } from "node:child_process"
import { dirname, join } from "node:path"
import type { Impact } from "./game.ts"

export const available = process.platform === "darwin"
export let muted = !available || !!process.env.SSH_CONNECTION
const voices = new Set<ChildProcess>()
// ScriptC freezes import.meta.dirname at build time. Ship sounds beside the binary.
const root = process.argv[0] === "scriptc" ? dirname(process.execPath) : import.meta.dirname

export function toggleSound() {
  if (!available) return
  muted = !muted
  if (muted) for (const voice of voices) voice.kill()
  else play("launch")
}

export function play(cue: Impact | "launch") {
  if (muted || voices.size >= 4) return
  const path = join(root, "sounds", `${cue}.wav`)
  const voice = spawn("/usr/bin/afplay", [path], { stdio: "ignore" })
  voices.add(voice)
  voice.on("error", () => {
    muted = true
  })
  voice.on("close", (code) => {
    voices.delete(voice)
    if (code) muted = true
  })
}
