import { int16ArrayToBase64 } from '#/lib/pcmCodec'
import { RealtimePlayer } from '#/lib/realtimeAudioPlayer'
import { defaultExecuteToolCall } from '#/lib/s2sToolCall'

export type CallState = 'idle' | 'connecting' | 'active' | 'done' | 'error'

export interface TranscriptLine {
  speaker: 'ai' | 'caller'
  text: string
}

export interface RealtimeVoiceClientOptions {
  wsUrl?: string
  instructions: string
  tools?: ReadonlyArray<Record<string, unknown>>
  executeToolCall?: (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>
  onTranscript: (line: TranscriptLine) => void
  onStateChange: (state: CallState) => void
  onError: (message: string) => void
}

export interface RealtimeVoiceClient {
  start: () => Promise<void>
  stop: () => void
  setMuted: (muted: boolean) => void
}

const SAMPLE_RATE = 16000
const DEFAULT_WS_URL = 'ws://127.0.0.1:8765/v1/realtime'

export function createRealtimeVoiceClient(opts: RealtimeVoiceClientOptions): RealtimeVoiceClient {
  const executeToolCall = opts.executeToolCall ?? defaultExecuteToolCall

  let generation = 0 // guards against a stale session's callbacks firing after stop()/restart
  let ctx: AudioContext | null = null
  let mediaStream: MediaStream | null = null
  let workletNode: AudioWorkletNode | null = null
  let sourceNode: MediaStreamAudioSourceNode | null = null
  let ws: WebSocket | null = null
  let player: RealtimePlayer | null = null
  let muted = false
  let gotServerError = false // set by a server-sent `error` event; suppresses onclose's generic message so it doesn't clobber the real reason

  // response.function_call_arguments.done fires mid-response (before
  // response.done) -- sending response.create for the tool follow-up
  // immediately collides with the still-active original response
  // (conversation_already_has_active_response). Defer until it's done.
  let responseActive = false
  let pendingResponseCreate = false

  async function handleServerEvent(myGeneration: number, raw: unknown): Promise<void> {
    if (myGeneration !== generation) return
    const evt = raw as Record<string, unknown>
    const type = evt['type'] as string | undefined

    switch (type) {
      case 'session.created':
        opts.onStateChange('active')
        break

      case 'response.created':
        responseActive = true
        break

      case 'response.done':
        responseActive = false
        if (pendingResponseCreate && ws && ws.readyState === WebSocket.OPEN) {
          pendingResponseCreate = false
          ws.send(JSON.stringify({ type: 'response.create' }))
          responseActive = true
        }
        break

      case 'input_audio_buffer.speech_started':
        player?.bargeIn()
        break

      case 'conversation.item.input_audio_transcription.completed': {
        const transcript = (evt['transcript'] as string | undefined)?.trim()
        if (transcript) opts.onTranscript({ speaker: 'caller', text: transcript })
        break
      }

      case 'response.output_audio.delta': {
        const delta = evt['delta'] as string | undefined
        if (delta) player?.enqueuePcm16(delta)
        break
      }

      case 'response.output_audio_transcript.done': {
        const transcript = (evt['transcript'] as string | undefined)?.trim()
        if (transcript) opts.onTranscript({ speaker: 'ai', text: transcript })
        break
      }

      case 'response.function_call_arguments.done': {
        const name = evt['name'] as string
        const callId = evt['call_id'] as string
        const argsJson = evt['arguments'] as string
        let result: Record<string, unknown>
        try {
          const args = argsJson ? (JSON.parse(argsJson) as Record<string, unknown>) : {}
          result = await executeToolCall(name, args)
        } catch (err) {
          result = { error: err instanceof Error ? err.message : String(err) }
        }
        if (myGeneration !== generation || !ws || ws.readyState !== WebSocket.OPEN) break
        ws.send(
          JSON.stringify({
            type: 'conversation.item.create',
            item: { type: 'function_call_output', call_id: callId, output: JSON.stringify(result) },
          }),
        )
        if (responseActive) {
          pendingResponseCreate = true
        } else {
          ws.send(JSON.stringify({ type: 'response.create' }))
          responseActive = true
        }
        break
      }

      case 'error': {
        const err = evt['error'] as { type?: string; message?: string } | undefined
        if (err?.type === 'conversation_already_has_active_response') {
          // Harmless: our tool-followup response.create raced a response the
          // server had already auto-started for this turn. The conversation
          // is still healthy and already producing a reply -- don't kill the call.
          break
        }
        gotServerError = true
        opts.onError(`${err?.type ?? 'error'}: ${err?.message ?? 'unknown error'}`)
        opts.onStateChange('error')
        break
      }

      // This protocol has no natural call-end signal on response.created/done
      // beyond the responseActive tracking above -- the session stays 'active'
      // until stop() is called.
      default:
        break
    }
  }

  async function start(): Promise<void> {
    const myGeneration = ++generation
    gotServerError = false
    opts.onStateChange('connecting')

    ctx = new AudioContext({ sampleRate: SAMPLE_RATE })
    await ctx.resume()
    player = new RealtimePlayer(ctx)

    await ctx.audioWorklet.addModule('/audio-worklets/pcm-capture-worklet.js')

    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    })
    if (myGeneration !== generation) return // stopped while awaiting permission

    sourceNode = ctx.createMediaStreamSource(mediaStream)
    workletNode = new AudioWorkletNode(ctx, 'pcm-capture-worklet')
    sourceNode.connect(workletNode) // not connected to ctx.destination — capture-only, no feedback

    workletNode.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
      if (muted || myGeneration !== generation || !ws || ws.readyState !== WebSocket.OPEN) return
      const int16 = new Int16Array(e.data)
      ws.send(JSON.stringify({ type: 'input_audio_buffer.append', audio: int16ArrayToBase64(int16) }))
    }

    const wsUrl = opts.wsUrl ?? (import.meta.env['VITE_S2S_WS_URL'] as string | undefined) ?? DEFAULT_WS_URL
    ws = new WebSocket(wsUrl)

    ws.onopen = () => {
      if (myGeneration !== generation || !ws) return
      ws.send(
        JSON.stringify({
          type: 'session.update',
          session: {
            type: 'realtime',
            instructions: opts.instructions,
            tools: opts.tools ?? [],
            tool_choice: 'auto',
            // 16kHz is the local pipeline's implicit default when the audio
            // format is omitted entirely (matches scripts/listen_and_play_realtime.py's
            // maybe_pcm_format) -- the schema only validates 24kHz "audio/pcm"
            // explicitly, so sending a 16kHz format object fails validation.
            audio: { input: {}, output: {} },
          },
        }),
      )
    }

    ws.onmessage = (e: MessageEvent<string>) => {
      void handleServerEvent(myGeneration, JSON.parse(e.data))
    }

    ws.onerror = () => {
      if (myGeneration !== generation) return
      opts.onError('WebSocket connection error')
      opts.onStateChange('error')
    }

    ws.onclose = (e: CloseEvent) => {
      if (myGeneration !== generation) return
      if (!e.wasClean && !gotServerError) {
        opts.onError(`Connection closed unexpectedly (code ${e.code})`)
        opts.onStateChange('error')
      }
    }
  }

  function stop(): void {
    generation++ // invalidate any in-flight callbacks from this session

    if (ws) {
      try {
        ws.close(1000)
      } catch {
        // already closed — ignore
      }
      ws = null
    }

    workletNode?.disconnect()
    workletNode = null
    sourceNode?.disconnect()
    sourceNode = null

    mediaStream?.getTracks().forEach((track) => track.stop())
    mediaStream = null

    player?.bargeIn()
    player = null

    void ctx?.close()
    ctx = null

    muted = false
  }

  function setMuted(next: boolean): void {
    muted = next
  }

  return { start, stop, setMuted }
}
