import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Voice-to-text with the browser's Web Speech API (Chrome, Edge, Safari).
 * Note: Chrome/Edge send the audio to their speech service to transcribe it.
 */

type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}

function recognitionCtor(): (new () => Recognition) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export const dictationSupported = () => typeof window !== 'undefined' && recognitionCtor() !== null

export type DictationCommand = 'bullet' | 'paragraph' | 'heading'

/** Spoken phrases that structure the note instead of being typed. */
const COMMANDS: { re: RegExp; cmd: DictationCommand }[] = [
  { re: /\b(next point|new point|bullet point|new bullet)\b/gi, cmd: 'bullet' },
  { re: /\b(new paragraph|next paragraph|new line)\b/gi, cmd: 'paragraph' },
  { re: /\b(new heading|heading)\b/gi, cmd: 'heading' },
]

export type DictationPiece = { text: string } | { command: DictationCommand }

/** "a point next point another" → text / command / text pieces, tidied up. */
export function splitCommands(transcript: string): DictationPiece[] {
  const marks: { at: number; len: number; cmd: DictationCommand }[] = []
  for (const { re, cmd } of COMMANDS) {
    re.lastIndex = 0
    for (let m = re.exec(transcript); m; m = re.exec(transcript)) marks.push({ at: m.index, len: m[0].length, cmd })
  }
  marks.sort((a, b) => a.at - b.at)
  const out: DictationPiece[] = []
  let pos = 0
  const pushText = (t: string) => {
    const clean = t.replace(/\s+/g, ' ').trim()
    if (clean) out.push({ text: clean })
  }
  for (const m of marks) {
    if (m.at < pos) continue
    pushText(transcript.slice(pos, m.at))
    out.push({ command: m.cmd })
    pos = m.at + m.len
  }
  pushText(transcript.slice(pos))
  return out
}

/** Capitalise sentence starts the recogniser leaves lowercase. */
export const sentenceCase = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

interface Options {
  lang: string
  onFinal: (transcript: string) => void
}

export function useDictation({ lang, onFinal }: Options) {
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<string | null>(null)
  const recRef = useRef<Recognition | null>(null)
  const wantRef = useRef(false)
  const onFinalRef = useRef(onFinal)
  onFinalRef.current = onFinal

  const stop = useCallback(() => {
    wantRef.current = false
    recRef.current?.stop()
    setListening(false)
    setInterim('')
  }, [])

  const start = useCallback(() => {
    const Ctor = recognitionCtor()
    if (!Ctor) {
      setError('Voice typing needs Chrome, Edge or Safari.')
      return
    }
    setError(null)
    const rec = new Ctor()
    rec.lang = lang
    rec.continuous = true
    rec.interimResults = true
    rec.onresult = (e) => {
      let live = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) onFinalRef.current(r[0].transcript)
        else live += r[0].transcript
      }
      setInterim(live)
    }
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return
      setError(
        e.error === 'not-allowed' || e.error === 'service-not-allowed'
          ? 'Microphone access was blocked. Allow it in the address bar and try again.'
          : e.error === 'network'
            ? 'Voice typing needs an internet connection.'
            : `Voice typing stopped (${e.error}).`,
      )
      wantRef.current = false
    }
    // Browsers end sessions after silence; keep going until the user stops
    rec.onend = () => {
      if (wantRef.current) {
        try {
          rec.start()
          return
        } catch {
          // fall through
        }
      }
      setListening(false)
      setInterim('')
    }
    recRef.current = rec
    wantRef.current = true
    try {
      rec.start()
      setListening(true)
    } catch {
      setError('Could not start the microphone.')
    }
  }, [lang])

  useEffect(() => () => {
    wantRef.current = false
    recRef.current?.abort()
  }, [])

  return { listening, interim, error, start, stop, supported: dictationSupported() }
}
