import { base64ToInt16Array, int16ToFloat32 } from '#/lib/pcmCodec'

const SAMPLE_RATE = 16000
const SCHEDULE_LOOKAHEAD_S = 0.03 // cushion against scheduling jitter

/**
 * Schedules streamed PCM16 output audio back-to-back against a rolling
 * playhead (never setTimeout) so playback has no gaps or overlap, and
 * supports instant hard-stop on barge-in (caller starts talking mid-response).
 */
export class RealtimePlayer {
  private ctx: AudioContext
  private nextStartTime = 0
  private scheduledNodes: Array<AudioBufferSourceNode> = []

  constructor(ctx: AudioContext) {
    this.ctx = ctx
  }

  enqueuePcm16(base64: string): void {
    const int16 = base64ToInt16Array(base64)
    if (int16.length === 0) return
    const floatData = int16ToFloat32(int16)

    const buffer = this.ctx.createBuffer(1, floatData.length, SAMPLE_RATE)
    buffer.copyToChannel(floatData, 0)

    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.connect(this.ctx.destination)

    const startAt = Math.max(this.nextStartTime, this.ctx.currentTime + SCHEDULE_LOOKAHEAD_S)
    source.start(startAt)
    this.nextStartTime = startAt + buffer.duration

    this.scheduledNodes.push(source)
    source.onended = () => {
      this.scheduledNodes = this.scheduledNodes.filter((n) => n !== source)
    }
  }

  /** Hard-stop all in-flight playback and reset the playhead. Call when the caller starts talking. */
  bargeIn(): void {
    for (const node of this.scheduledNodes) {
      try {
        node.stop()
      } catch {
        // already ended — ignore
      }
    }
    this.scheduledNodes = []
    this.nextStartTime = this.ctx.currentTime
  }
}
