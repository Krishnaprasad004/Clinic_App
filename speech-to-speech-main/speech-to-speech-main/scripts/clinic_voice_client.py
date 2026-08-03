"""Realtime client that wires the clinic appointment tools into the voice pipeline.

Same mic/speaker plumbing as listen_and_play_realtime.py, plus the piece that
script leaves as a TODO: this repo's Realtime protocol expects the *client* to
execute tool calls and report results back, not the server. See the "Tool
result flow" section in src/speech_to_speech/api/openai_realtime/README.md.

--caller-phone is a stand-in for what a real telephony bridge (e.g. a Twilio
Media Streams handler) would supply per call from caller ID. It is never sent
to the LLM and never asked of the caller verbally -- see
src/speech_to_speech/tools/clinic_appointments.py.
"""

import argparse
import asyncio
import base64
import json
import time
from dataclasses import dataclass, field
from queue import Empty, Queue
from threading import Event, Lock
from typing import Any, Optional

from openai import AsyncOpenAI

from speech_to_speech.tools.clinic_appointments import TOOL_SCHEMAS, dispatch_tool_call

CLINIC_INSTRUCTIONS = (
    "You are the phone receptionist for the clinic. Help callers check appointment "
    "availability and book appointments using the check_availability and book_appointment "
    "tools. Always call check_availability before book_appointment to confirm the slot is "
    "open. Never ask the caller to read out their phone number -- it is already known from "
    "the call. Confirm patient name, doctor, date, and time out loud before booking."
)


@dataclass
class ClinicVoiceClientArguments:
    host: str = field(default="127.0.0.1", metadata={"help": "Realtime server host."})
    port: int = field(default=8765, metadata={"help": "Realtime server port."})
    model: str = field(default="local", metadata={"help": "Model name sent to the realtime client."})
    api_key: str = field(default="test-key", metadata={"help": "API key for the OpenAI SDK client."})
    base_url: Optional[str] = field(default=None, metadata={"help": "Optional HTTP base URL."})
    websocket_base_url: Optional[str] = field(default=None, metadata={"help": "Optional WS base URL."})
    send_rate: int = field(default=16000, metadata={"help": "Microphone sample rate in Hz."})
    recv_rate: int = field(default=16000, metadata={"help": "Speaker sample rate in Hz."})
    chunk_size: int = field(default=1024, metadata={"help": "Audio callback block size in samples."})
    input_device: Optional[int] = field(default=None, metadata={"help": "sounddevice input device index."})
    output_device: Optional[int] = field(default=None, metadata={"help": "sounddevice output device index."})
    voice: Optional[str] = field(default=None, metadata={"help": "session.audio.output.voice."})
    caller_phone: str = field(
        default="+10000000000",
        metadata={
            "help": (
                "Caller's phone number, as a real deployment would receive from Twilio caller "
                "ID. Placeholder for manual/local testing -- a telephony bridge supplies this "
                "per call, it is not asked of the caller."
            )
        },
    )
    instructions: Optional[str] = field(
        default=None,
        metadata={"help": "Override the default clinic system prompt (CLINIC_INSTRUCTIONS)."},
    )
    print_json: bool = field(default=False, metadata={"help": "Print raw event payloads."})
    block_mic_during_playback: bool = field(default=False, metadata={"help": "Pause mic capture during playback."})


def _make_client(args: ClinicVoiceClientArguments) -> AsyncOpenAI:
    base_url = args.base_url or f"http://{args.host}:{args.port}/v1"
    websocket_base_url = args.websocket_base_url or f"ws://{args.host}:{args.port}/v1"
    return AsyncOpenAI(api_key=args.api_key, base_url=base_url, websocket_base_url=websocket_base_url)


def _build_session_update(args: ClinicVoiceClientArguments) -> dict:
    def maybe_pcm_format(rate: int) -> Optional[dict]:
        if rate == 16000:
            return None
        if rate == 24000:
            return {"type": "audio/pcm", "rate": 24000}
        raise ValueError(f"Unsupported rate {rate}. Use 16000 or 24000.")

    input_cfg: dict[str, Any] = {"turn_detection": {"type": "server_vad", "interrupt_response": True}}
    output_cfg: dict[str, Any] = {}

    input_format = maybe_pcm_format(args.send_rate)
    output_format = maybe_pcm_format(args.recv_rate)
    if input_format is not None:
        input_cfg["format"] = input_format
    if output_format is not None:
        output_cfg["format"] = output_format
    if args.voice:
        output_cfg["voice"] = args.voice

    session = {
        "type": "realtime",
        "instructions": args.instructions or CLINIC_INSTRUCTIONS,
        "tools": TOOL_SCHEMAS,
        "tool_choice": "auto",
        "audio": {"input": input_cfg, "output": output_cfg},
    }
    return {"type": "session.update", "session": session}


async def clinic_voice_client(args: ClinicVoiceClientArguments) -> None:
    import sounddevice as sd

    client = _make_client(args)

    mic_queue: Queue[bytes] = Queue(maxsize=128)
    stop_event = Event()
    playback_buffer = bytearray()
    playback_lock = Lock()
    speaker_active_until = [0.0]

    # response.function_call_arguments.done fires mid-response (before
    # response.done) -- sending response.create for the tool follow-up
    # immediately collides with the still-active original response
    # (conversation_already_has_active_response). Defer until it's done.
    response_state = {"active": False, "pending_create": False}

    def clear_playback_buffer() -> None:
        speaker_active_until[0] = 0.0
        with playback_lock:
            playback_buffer.clear()

    def callback_recv(outdata, _frames, _time_info, status):
        if status:
            print(f"Speaker status: {status}", flush=True)
        needed = len(outdata)
        with playback_lock:
            available = min(needed, len(playback_buffer))
            if available:
                outdata[:available] = playback_buffer[:available]
                del playback_buffer[:available]
            if available < needed:
                outdata[available:] = b"\x00" * (needed - available)

    def callback_send(indata, _frames, _time_info, status):
        if status:
            print(f"Mic status: {status}", flush=True)
        if args.block_mic_during_playback:
            with playback_lock:
                speaker_active = bool(playback_buffer)
            if speaker_active or time.monotonic() < speaker_active_until[0]:
                return
        try:
            mic_queue.put_nowait(bytes(indata))
        except Exception:
            pass

    async def send_audio(conn):
        while not stop_event.is_set():
            try:
                chunk = await asyncio.to_thread(mic_queue.get, True, 0.1)
            except Empty:
                continue
            await conn.send({"type": "input_audio_buffer.append", "audio": base64.b64encode(chunk).decode("ascii")})

    async def handle_tool_call(conn, name: str, call_id: str, arguments_json: str) -> None:
        try:
            arguments = json.loads(arguments_json) if arguments_json else {}
        except json.JSONDecodeError as exc:
            result: dict[str, Any] = {"error": "bad_arguments", "message": str(exc)}
        else:
            print(f"TOOL CALL: {name} call_id={call_id} arguments={arguments}", flush=True)
            try:
                # Supabase calls are blocking network I/O -- keep them off the event loop.
                result = await asyncio.to_thread(
                    dispatch_tool_call, name, arguments, caller_phone=args.caller_phone
                )
            except Exception as exc:
                result = {"error": "tool_execution_failed", "message": str(exc)}
        print(f"TOOL RESULT: {name} call_id={call_id} -> {result}", flush=True)

        await conn.send(
            {
                "type": "conversation.item.create",
                "item": {
                    "type": "function_call_output",
                    "call_id": call_id,
                    "output": json.dumps(result),
                },
            }
        )
        if response_state["active"]:
            response_state["pending_create"] = True
        else:
            await conn.send({"type": "response.create"})
            response_state["active"] = True

    async def receive_events(conn):
        while not stop_event.is_set():
            event = await conn.recv()

            if args.print_json:
                try:
                    print(f"EVENT: {event.model_dump_json()}", flush=True)
                except Exception:
                    print(f"EVENT: {event}", flush=True)

            if event.type == "session.created":
                print("Connected.", flush=True)
            elif event.type == "input_audio_buffer.speech_started":
                clear_playback_buffer()
            elif event.type == "conversation.item.input_audio_transcription.completed":
                print(f"USER: {event.transcript.strip()}", flush=True)
            elif event.type == "response.created":
                response_state["active"] = True
            elif event.type == "response.output_audio.delta":
                audio = base64.b64decode(event.delta)
                with playback_lock:
                    playback_buffer.extend(audio)
                speaker_active_until[0] = time.monotonic() + max(0.15, len(audio) / (2 * args.recv_rate))
            elif event.type == "response.output_audio_transcript.done":
                print(f"ASSISTANT: {event.transcript}", flush=True)
            elif event.type == "response.function_call_arguments.done":
                asyncio.create_task(handle_tool_call(conn, event.name, event.call_id, event.arguments))
            elif event.type == "response.done":
                response_state["active"] = False
                if response_state["pending_create"]:
                    response_state["pending_create"] = False
                    await conn.send({"type": "response.create"})
                    response_state["active"] = True
                if event.response.status == "cancelled":
                    clear_playback_buffer()
                print(f"ASSISTANT: <response {event.response.status}>", flush=True)
            elif event.type == "error":
                print(f"ERROR: {event.error.type}: {event.error.message}", flush=True)

    async def wait_for_stop():
        await asyncio.to_thread(input, "Press Enter to stop...\n")
        stop_event.set()

    input_stream = sd.RawInputStream(
        samplerate=args.send_rate,
        channels=1,
        dtype="int16",
        blocksize=args.chunk_size,
        callback=callback_send,
        device=args.input_device,
    )
    output_stream = sd.RawOutputStream(
        samplerate=args.recv_rate,
        channels=1,
        dtype="int16",
        blocksize=args.chunk_size,
        callback=callback_recv,
        device=args.output_device,
    )

    input_stream.start()
    output_stream.start()

    try:
        async with client.realtime.connect(model=args.model) as conn:
            await conn.send(_build_session_update(args))  # type: ignore[arg-type]

            sender_task = asyncio.create_task(send_audio(conn))
            receiver_task = asyncio.create_task(receive_events(conn))
            stopper_task = asyncio.create_task(wait_for_stop())

            done, pending = await asyncio.wait(
                {sender_task, receiver_task, stopper_task}, return_when=asyncio.FIRST_COMPLETED
            )

            stop_event.set()
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)

            for task in done:
                exc = task.exception()
                if exc is not None:
                    raise exc
    finally:
        stop_event.set()
        input_stream.stop()
        output_stream.stop()
        input_stream.close()
        output_stream.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Talk to the clinic voice pipeline with booking tools wired in.")
    defaults = ClinicVoiceClientArguments()
    parser.add_argument("--host", default=defaults.host)
    parser.add_argument("--port", type=int, default=defaults.port)
    parser.add_argument("--model", default=defaults.model)
    parser.add_argument("--api-key", default=defaults.api_key)
    parser.add_argument("--base-url", default=defaults.base_url)
    parser.add_argument("--websocket-base-url", default=defaults.websocket_base_url)
    parser.add_argument("--send-rate", type=int, default=defaults.send_rate)
    parser.add_argument("--recv-rate", type=int, default=defaults.recv_rate)
    parser.add_argument("--chunk-size", type=int, default=defaults.chunk_size)
    parser.add_argument("--input-device", type=int, default=defaults.input_device)
    parser.add_argument("--output-device", type=int, default=defaults.output_device)
    parser.add_argument("--voice", default=defaults.voice)
    parser.add_argument("--caller-phone", default=defaults.caller_phone)
    parser.add_argument("--instructions", default=defaults.instructions, help="Override the clinic system prompt.")
    parser.add_argument("--print-json", action="store_true", default=defaults.print_json)
    parser.add_argument("--block-mic-during-playback", action="store_true", default=defaults.block_mic_during_playback)
    namespace = parser.parse_args()
    args = ClinicVoiceClientArguments(
        host=namespace.host,
        port=namespace.port,
        model=namespace.model,
        api_key=namespace.api_key,
        base_url=namespace.base_url,
        websocket_base_url=namespace.websocket_base_url,
        send_rate=namespace.send_rate,
        recv_rate=namespace.recv_rate,
        chunk_size=namespace.chunk_size,
        input_device=namespace.input_device,
        output_device=namespace.output_device,
        voice=namespace.voice,
        caller_phone=namespace.caller_phone,
        instructions=namespace.instructions,
        print_json=namespace.print_json,
        block_mic_during_playback=namespace.block_mic_during_playback,
    )
    try:
        asyncio.run(clinic_voice_client(args))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
