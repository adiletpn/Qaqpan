import { speechAudio, type Lang } from '../api'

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

export function speak(text: string, lang: Lang, onEnd?: () => void) {
  const clean = text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
  stopSpeaking()
  const my = ++seq
  // created inside the tap: iPhone Safari lets an element unlocked by the tap play later, after the download
  const audio = new Audio()
  player = audio
  audio.onended = () => { if (my === seq) onEnd?.() }
  speechAudio(clean, lang)
    .then(blob => {
      if (my !== seq) return
      audio.src = URL.createObjectURL(blob)
      return audio.play()
    })
    .catch(() => { if (my === seq) { player = null; deviceVoice(clean, lang, onEnd) } })
}

export function stopSpeaking() {
  seq += 1
  if (player) { player.pause(); player = null }
  if (window.QaqpanSpeak) window.QaqpanSpeak.postMessage(JSON.stringify({ stop: true }))
  else if ('speechSynthesis' in window) window.speechSynthesis.cancel()
}
