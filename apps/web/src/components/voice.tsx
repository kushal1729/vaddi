'use client'
import { Mic, Square, Volume2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Say, useI18n } from '@/i18n'
import { callAi } from './ai-access'

const LIMIT = 60 // seconds

/** Records a question and turns it into text the person can check before sending. */
export function MicButton({ allowed, onText, onStatus, onProblem }: { allowed: boolean; onText: (text: string) => void; onStatus: (status: string) => void; onProblem: (problem?: Say) => void }) {
  const { t, lang } = useI18n()
  const [state, setState] = useState<'idle' | 'recording' | 'writing'>('idle')
  const recorder = useRef<MediaRecorder>(null)
  const timer = useRef<ReturnType<typeof setInterval>>(undefined)
  const left = useRef(false)
  useEffect(() => {
    left.current = false
    return () => { left.current = true; clearInterval(timer.current); if (recorder.current?.state === 'recording') recorder.current.stop() }
  }, [])

  async function write(audio: Blob) {
    setState('writing')
    onStatus(t('writingDown'))
    try {
      const { text } = await callAi(`/api/transcribe?lang=${lang}`, { method: 'POST', body: audio })
      if (!text) throw new Say('heardNothing')
      onText(text)
    } catch (e) {
      onProblem(e instanceof Say ? e : new Say('aiFailed'))
    }
    onStatus('')
    setState('idle')
  }
  async function start() {
    onProblem()
    if (!allowed) return onProblem(new Say('aiNoVoice'))
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (e) {
      return onProblem(new Say((e as Error).name === 'NotFoundError' ? 'noMic' : 'micBlocked'))
    }
    const parts: Blob[] = []
    const now = new MediaRecorder(stream, { audioBitsPerSecond: 32_000 })
    recorder.current = now
    now.ondataavailable = (event) => parts.push(event.data)
    now.onstop = () => {
      clearInterval(timer.current)
      stream.getTracks().forEach((track) => track.stop())
      if (!left.current) void write(new Blob(parts, { type: now.mimeType }))
    }
    now.start()
    setState('recording')
    let seconds = 0
    onStatus(t('listening', { seconds }))
    timer.current = setInterval(() => {
      onStatus(t('listening', { seconds: ++seconds }))
      if (seconds >= LIMIT) now.stop()
    }, 1000)
  }
  const recording = state === 'recording'
  return (
    <button type="button" disabled={state === 'writing'} aria-label={t(recording ? 'stopSpeaking' : 'speak')} title={t(recording ? 'stopSpeaking' : 'speak')} onClick={() => (recording ? recorder.current!.stop() : void start())} className={`icon-button rounded-full ${recording ? 'bg-owe! text-surface!' : ''}`}>
      {recording ? <Square aria-hidden size={18} fill="currentColor" /> : <Mic aria-hidden size={22} />}
    </button>
  )
}

/** Reads an answer aloud with the device's own voice, when it has one for this language. */
export function ListenButton({ text }: { text: string }) {
  const { t, lang } = useI18n()
  const [voice, setVoice] = useState<SpeechSynthesisVoice>()
  const [speaking, setSpeaking] = useState(false)
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const find = () => {
      const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith(lang))
      setVoice(voices.find((v) => v.lang.endsWith('IN')) ?? voices[0])
    }
    find()
    speechSynthesis.addEventListener('voiceschanged', find)
    return () => { speechSynthesis.removeEventListener('voiceschanged', find); speechSynthesis.cancel() }
  }, [lang])
  if (!voice) return null
  function toggle() {
    speechSynthesis.cancel()
    if (speaking) return setSpeaking(false)
    const words = new SpeechSynthesisUtterance(text)
    words.voice = voice!
    words.lang = voice!.lang
    words.onend = words.onerror = () => setSpeaking(false)
    speechSynthesis.speak(words)
    setSpeaking(true)
  }
  return <button type="button" className="link inline-flex items-center gap-1.5 text-sm" onClick={toggle}>{speaking ? <Square aria-hidden size={14} /> : <Volume2 aria-hidden size={16} />}{t(speaking ? 'stopListening' : 'listen')}</button>
}
