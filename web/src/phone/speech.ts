import { speechUrl, type Lang } from '../api'

// Read a text aloud. First choice: the server's neural voice (Svetlana for Russian, Aigul for Kazakh) — the same on
// every phone. If the server cannot speak: the Android app's native channel (window.QaqpanSpeak, flutter_tts) or the
// browser's own Web Speech voice.
declare global { interface Window { QaqpanSpeak?: { postMessage: (m: string) => void } } }

const LOCALE: Record<Lang, string> = { ru: 'ru-RU', kk: 'kk-KZ' }
let player: HTMLAudioElement | null = null
let seq = 0

export const canSpeak = () => typeof window !== 'undefined'

function deviceVoice(clean: string, lang: Lang, onEnd?: () => void) {
  if (window.QaqpanSpeak) {
    window.QaqpanSpeak.postMessage(JSON.stringify({ text: clean, lang: LOCALE[lang] }))
    setTimeout(() => onEnd?.(), Math.min(30_000, 400 + clean.length * 70))  // the native side has no end callback here
    return
  }
  if (!('speechSynthesis' in window)) { onEnd?.(); return }
  const synth = window.speechSynthesis
  synth.cancel()
  const u = new SpeechSynthesisUtterance(clean)
  const voices = synth.getVoices()
  // Kazakh voices are rare on devices: fall back to Russian, which reads Cyrillic closely enough
  u.voice = voices.find(v => v.lang.toLowerCase().startsWith(lang)) ?? voices.find(v => v.lang.toLowerCase().startsWith('ru')) ?? null
  u.lang = u.voice?.lang ?? LOCALE[lang]
  u.rate = 0.92  // a little slower: the main listeners are 50+
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  synth.speak(u)
}

const tidy = (text: string) => text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().slice(0, 1500)
const warmed = new Set<string>()

// The voice service needs 3–8 s for a fresh text, so the server starts voicing a text as soon as its button is on
// screen; by the time the client taps «Озвучить» the file is ready and plays at once.
export function prefetchSpeech(text: string, lang: Lang) {
  const url = speechUrl(tidy(text), lang)
  if (!text || warmed.has(url)) return
  warmed.add(url)
  fetch(url).catch(() => warmed.delete(url))
}

export function speak(text: string, lang: Lang, onEnd?: () => void, onStart?: () => void) {
  const clean = tidy(text)
  stopSpeaking()
  const my = ++seq
  let fellBack = false
  const fallback = () => {
    if (my !== seq || fellBack) return
    fellBack = true
    player = null
    onStart?.()
    deviceVoice(clean, lang, onEnd)
  }
  // src set and play() called right inside the tap: iPhone Safari and Android WebView block a play() that comes
  // later, after an async download, so the voice is streamed from a plain URL instead
  const audio = new Audio(speechUrl(clean, lang))
  player = audio
  audio.onended = () => { if (my === seq) onEnd?.() }
  audio.onplaying = () => { if (my === seq) onStart?.() }
  audio.onerror = fallback
  audio.play().catch(fallback)
}

export function stopSpeaking() {
  seq += 1
  if (player) { player.pause(); player = null }
  if (window.QaqpanSpeak) window.QaqpanSpeak.postMessage(JSON.stringify({ stop: true }))
  else if ('speechSynthesis' in window) window.speechSynthesis.cancel()
}
