/**
 * The story's background music: an original highlife-style loop made in the
 * browser with Web Audio. Nothing to download (good on mobile data) and no
 * licence to worry about. Off if the player turned it off before.
 */

const PREF_KEY = "chesswrap-music"
const BPM = 100
const STEP = 60 / BPM / 4 // sixteenth notes
const LOOKAHEAD_S = 0.15
const VOLUME = 0.16

// C major highlife: C, Am, F, G, one bar each. Chord tones as MIDI notes.
const BARS: { bass: number; tones: [number, number, number, number] }[] = [
  { bass: 36, tones: [60, 64, 67, 72] }, // C
  { bass: 45, tones: [57, 60, 64, 69] }, // Am
  { bass: 41, tones: [53, 57, 60, 65] }, // F
  { bass: 43, tones: [55, 59, 62, 67] }, // G
]
// Guitar arpeggio: step -> chord tone index
const GUITAR: Record<number, number> = { 0: 0, 2: 2, 3: 3, 5: 1, 6: 2, 8: 0, 10: 2, 11: 1, 13: 3, 14: 2 }
// Bass: step -> semitones above the bar's root
const BASS: Record<number, number> = { 0: 0, 6: 0, 8: 7, 11: 12, 14: 7 }
const BELL = new Set([0, 3, 6, 10, 12])
const KICK = new Set([0, 8])

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noise: AudioBuffer | null = null
let timer: ReturnType<typeof setInterval> | null = null
let nextTime = 0
let step = 0

export function musicPreferred(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) !== "off"
  } catch {
    return true
  }
}

export function setMusicPreferred(on: boolean) {
  try {
    localStorage.setItem(PREF_KEY, on ? "on" : "off")
  } catch {
    // private mode: just don't remember
  }
}

function context(): AudioContext | null {
  if (ctx) return ctx
  const Ctor = typeof window === "undefined" ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
  if (!Ctor) return null
  ctx = new Ctor()
  const lowpass = ctx.createBiquadFilter()
  lowpass.type = "lowpass"
  lowpass.frequency.value = 3200
  master = ctx.createGain()
  master.gain.value = 0
  master.connect(lowpass).connect(ctx.destination)
  noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.1), ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  document.addEventListener("visibilitychange", () => {
    if (!ctx || !timer) return
    if (document.hidden) void ctx.suspend()
    else void ctx.resume()
  })
  return ctx
}

/** Call inside a tap or click, so the browser lets the music start later without another tap. */
export function unlockAudio() {
  if (!musicPreferred()) return
  const c = context()
  if (c && c.state === "suspended") void c.resume().catch(() => {})
}

function envelope(c: AudioContext, t: number, peak: number, decay: number) {
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(peak, t + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay)
  g.connect(master!)
  return g
}

function tone(c: AudioContext, type: OscillatorType, freq: number, t: number, peak: number, decay: number) {
  const o = c.createOscillator()
  o.type = type
  o.frequency.value = freq
  o.connect(envelope(c, t, peak, decay))
  o.start(t)
  o.stop(t + decay + 0.05)
}

function shaker(c: AudioContext, t: number, accent: boolean) {
  const src = c.createBufferSource()
  src.buffer = noise
  const band = c.createBiquadFilter()
  band.type = "highpass"
  band.frequency.value = 7000
  src.connect(band).connect(envelope(c, t, accent ? 0.22 : 0.09, 0.05))
  src.start(t)
  src.stop(t + 0.08)
}

function kick(c: AudioContext, t: number) {
  const o = c.createOscillator()
  o.frequency.setValueAtTime(110, t)
  o.frequency.exponentialRampToValueAtTime(45, t + 0.12)
  o.connect(envelope(c, t, 0.7, 0.18))
  o.start(t)
  o.stop(t + 0.25)
}

function schedule(c: AudioContext, s: number, t: number) {
  const bar = BARS[Math.floor(s / 16) % BARS.length]
  const i = s % 16
  if (KICK.has(i)) kick(c, t)
  shaker(c, t, i % 4 === 2)
  if (BELL.has(i)) tone(c, "sine", 1568, t, 0.05, 0.12)
  if (i in BASS) tone(c, "triangle", hz(bar.bass + BASS[i]), t, 0.5, 0.35)
  if (i in GUITAR) {
    const f = hz(bar.tones[GUITAR[i]])
    tone(c, "triangle", f, t, 0.22, 0.3)
    tone(c, "sine", f * 2, t, 0.05, 0.15)
  }
}

export function isMusicPlaying(): boolean {
  return timer !== null && ctx?.state === "running"
}

/** Starts the loop. Resolves false when the browser won't play sound yet (no tap so far). */
export async function startMusic(): Promise<boolean> {
  const c = context()
  if (!c || !master) return false
  if (c.state !== "running") {
    // Without a tap so far, browsers keep the context suspended; don't wait on it.
    const resumed = await Promise.race([c.resume().then(() => true, () => false), new Promise<boolean>((r) => setTimeout(() => r(false), 300))])
    if (!resumed || (c.state as AudioContextState) !== "running") return false
  }
  if (timer) return true
  master.gain.cancelScheduledValues(c.currentTime)
  master.gain.setValueAtTime(0, c.currentTime)
  master.gain.linearRampToValueAtTime(VOLUME, c.currentTime + 1.5)
  nextTime = c.currentTime + 0.05
  step = 0
  timer = setInterval(() => {
    while (nextTime < c.currentTime + LOOKAHEAD_S) {
      schedule(c, step, nextTime)
      nextTime += STEP
      step = (step + 1) % (16 * BARS.length)
    }
  }, 25)
  return true
}

export function stopMusic() {
  if (timer) clearInterval(timer)
  timer = null
  if (ctx && master) {
    master.gain.cancelScheduledValues(ctx.currentTime)
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime)
    master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3)
  }
}
