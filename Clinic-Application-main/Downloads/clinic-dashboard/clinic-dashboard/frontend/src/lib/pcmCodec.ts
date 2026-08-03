/**
 * PCM16 / Float32 / base64 conversion helpers shared by mic capture and
 * playback. The speech-to-speech server's realtime WebSocket protocol
 * carries raw PCM16 little-endian mono samples at 16000 Hz, base64-encoded
 * (no WAV header, no other container).
 */

const BASE64_CHUNK_SIZE = 32_768 // avoid call-stack blowups from String.fromCharCode(...bigArray)

export function int16ArrayToBase64(int16: Int16Array): string {
  const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength)
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(offset, offset + BASE64_CHUNK_SIZE)
    binary += String.fromCharCode(...slice)
  }
  return btoa(binary)
}

export function base64ToInt16Array(base64: string): Int16Array<ArrayBuffer> {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Int16Array(bytes.buffer)
}

export function int16ToFloat32(int16: Int16Array): Float32Array<ArrayBuffer> {
  const float32 = new Float32Array(int16.length)
  for (let i = 0; i < int16.length; i++) float32[i] = int16[i]! / 32768
  return float32
}

/** Linear resampler fallback for when the AudioContext sample rate can't be forced to 16000 Hz. */
export function linearResample(input: Float32Array<ArrayBuffer>, fromRate: number, toRate: number): Float32Array<ArrayBuffer> {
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
