import { useEffect, useRef, useState } from 'react'

const bars = [
  { bass: 38, chord: [53, 57, 60, 64], melody: [69, 72, 76, 74] },
  { bass: 34, chord: [53, 57, 58, 62], melody: [74, 72, 69, 65] },
  { bass: 43, chord: [55, 58, 62, 65], melody: [67, 69, 74, 77] },
  { bass: 45, chord: [55, 57, 62, 64], melody: [76, 72, 69, 67] },
  { bass: 38, chord: [53, 57, 60, 64], melody: [69, 72, 76, 81] },
  { bass: 34, chord: [53, 57, 58, 62], melody: [77, 74, 72, 69] },
  { bass: 40, chord: [55, 59, 62, 67], melody: [67, 71, 74, 79] },
  { bass: 45, chord: [55, 57, 61, 64], melody: [76, 73, 69, 64] },
]

function renderTrack() {
  const beat = 60 / 76
  const rate = 24_000
  const loopLength = Math.round(bars.length * 4 * beat * rate)
  const audio = new OfflineAudioContext(2, loopLength + rate * 2, rate)

  function note(midi: number, time: number, duration: number, volume: number, kind: OscillatorType, pan: number) {
    const oscillator = audio.createOscillator()
    const envelope = audio.createGain()
    const stereo = audio.createStereoPanner()
    oscillator.type = kind
    oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12)
    stereo.pan.value = pan
    envelope.gain.setValueAtTime(0, time)
    envelope.gain.linearRampToValueAtTime(volume, time + Math.min(.12, duration / 3))
    envelope.gain.exponentialRampToValueAtTime(.0001, time + duration)
    envelope.gain.linearRampToValueAtTime(0, time + duration + .015)
    oscillator.connect(envelope).connect(stereo).connect(audio.destination)
    oscillator.start(time)
    oscillator.stop(time + duration + .02)
  }

  bars.forEach(({ bass, chord, melody }, index) => {
    const start = index * 4 * beat
    chord.forEach((pitch, voice) => {
      note(pitch, start + .052 * voice, 2.9, .047, 'sine', (voice - 1.5) * .23)
    })
    note(bass, start, .92, .10, 'sine', 0)
    note(bass + 12, start + 2 * beat, .65, .06, 'sine', 0)
    melody.forEach((pitch, step) => {
      const when = start + [0.5, 1.4, 2.65, 3.45][step] * beat
      note(pitch, when, .78, .073, 'triangle', -.23)
      note(pitch, when + beat * .72, .72, .021, 'sine', .37)
    })
  })

  return audio.startRendering().then(rendered => {
    const loop = new AudioBuffer({ length: loopLength, numberOfChannels: 2, sampleRate: rate })
    for (let channel = 0; channel < 2; channel++) {
      const track = rendered.getChannelData(channel)
      const output = loop.getChannelData(channel)
      output.set(track.subarray(0, loopLength))
      for (let i = 0; i < track.length - loopLength; i++) output[i] += track[loopLength + i]
    }
    return loop
  })
}

export function MusicButton() {
  const [status, setStatus] = useState<'off' | 'starting' | 'playing' | 'unavailable'>('off')
  const context = useRef<AudioContext | null>(null)
  const track = useRef<Promise<AudioBuffer> | null>(null)

  useEffect(() => () => {
    const audio = context.current
    context.current = null
    if (audio && audio.state !== 'closed') void audio.close().catch(() => {})
  }, [])

  const toggle = async () => {
    if (context.current) {
      const audio = context.current
      context.current = null
      setStatus('off')
      await audio.close().catch(() => {})
      return
    }
    let audio: AudioContext | undefined
    try {
      audio = new AudioContext()
      context.current = audio
      setStatus('starting')
      const resume = audio.resume()
      track.current ??= renderTrack()
      const [buffer] = await Promise.all([track.current, resume])
      if (context.current !== audio) return
      const source = audio.createBufferSource()
      const volume = audio.createGain()
      source.buffer = buffer
      source.loop = true
      volume.gain.value = .31
      source.connect(volume).connect(audio.destination)
      source.start()
      setStatus('playing')
    } catch {
      track.current = null
      if (audio && context.current !== audio) return
      context.current = null
      if (audio && audio.state !== 'closed') void audio.close().catch(() => {})
      setStatus('unavailable')
    }
  }

  if (typeof AudioContext === 'undefined' || typeof OfflineAudioContext === 'undefined') return null
  return <button type="button" aria-pressed={status === 'playing'} disabled={status === 'starting'}
    title="Background music on this device" onClick={() => void toggle()}>
    {status === 'playing' ? 'Mute music' : status === 'starting' ? 'Starting music…' : status === 'unavailable' ? 'Retry music' : 'Play music'}
  </button>
}
