// AudioWorkletProcessor that captures mic frames, resamples to 16000 Hz if
// needed, converts to Int16, and posts fixed-size (20ms) chunks to the main
// thread as transferable ArrayBuffers. Worklets can't reliably import ES
// modules across browsers, so the resampler is duplicated inline rather than
// imported from src/lib/pcmCodec.ts.

const TARGET_RATE = 16000
const CHUNK_SAMPLES = 320 // 20ms @ 16kHz

function linearResample(input, fromRate, toRate) {
  if (fromRate === toRate) return input
  const ratio = fromRate / toRate
  const outLength = Math.round(input.length / ratio)
  const output = new Float32Array(outLength)
  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio
    const srcIndex = Math.floor(srcPos)
    const frac = srcPos - srcIndex
    const a = input[srcIndex] ?? 0
    const b = input[srcIndex + 1] ?? a
    output[i] = a + (b - a) * frac
  }
  return output
}

class PcmCaptureWorklet extends AudioWorkletProcessor {
  constructor() {
    super()
    this._pending = new Int16Array(0)
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0]
    if (!channel || channel.length === 0) return true

    const resampled = sampleRate === TARGET_RATE ? channel : linearResample(channel, sampleRate, TARGET_RATE)

    const int16 = new Int16Array(resampled.length)
    for (let i = 0; i < resampled.length; i++) {
      const s = Math.max(-1, Math.min(1, resampled[i]))
      int16[i] = s < 0 ? s * 32768 : s * 32767
    }

    const combined = new Int16Array(this._pending.length + int16.length)
    combined.set(this._pending, 0)
    combined.set(int16, this._pending.length)

    let offset = 0
    while (combined.length - offset >= CHUNK_SAMPLES) {
      const chunk = combined.slice(offset, offset + CHUNK_SAMPLES)
      this.port.postMessage(chunk.buffer, [chunk.buffer])
      offset += CHUNK_SAMPLES
    }
    this._pending = combined.slice(offset)

    return true
  }
}

registerProcessor('pcm-capture-worklet', PcmCaptureWorklet)
