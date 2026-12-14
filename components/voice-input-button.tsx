"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Mic, RotateCcw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { transcribeVoiceMessage } from "@/app/chat/actions";
import {
  VOICE_MAX_SECONDS,
  VOICE_MIN_SECONDS,
  VOICE_NOTHING_HEARD_MESSAGE,
  VOICE_TOO_SHORT_MESSAGE,
  VOICE_UNAVAILABLE_MESSAGE,
} from "@/lib/voice-limits";

type Status = "idle" | "starting" | "recording" | "transcribing";

// Recording formats in order of preference. Chrome/Edge record WebM, Firefox
// Ogg, Safari only MP4 (AAC). The server checks the real format itself.
const PREFERRED_TYPES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"];

// Loudness (RMS, 0 to 1) a recording must reach at least once to be sent.
// Normal speech is well above it, a quiet room well below. Recordings that
// never reach it are not uploaded: that saves a paid call, and silence is
// where the transcription model tends to make up text.
const SPEECH_LEVEL = 0.015;

type Recording = {
  recorder: MediaRecorder;
  stream: MediaStream;
  audioContext: AudioContext;
  chunks: Blob[];
  startedAt: number;
  peak: number;
  meter: number;
  timer: number;
};

type VoiceInputButtonProps = {
  /** Gets the transcript. It goes into the message box; it is never sent from here. */
  onTranscript: (text: string) => void;
  /** Shows (or, with null, clears) a message for the user. */
  onError: (message: string | null) => void;
};

/**
 * Microphone button for the chat. Records in the browser, sends the recording
 * to the server for transcription and hands back the text. The recording is
 * kept in this tab only until it was transcribed, so a failed attempt can be
 * retried without speaking again; it is never stored anywhere.
 */
export function VoiceInputButton({ onTranscript, onError }: VoiceInputButtonProps) {
  const [supported, setSupported] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [seconds, setSeconds] = useState(0);
  const [canRetry, setCanRetry] = useState(false);
  const recordingRef = useRef<Recording | null>(null);
  const failedRecordingRef = useRef<Blob | null>(null);

  // Checked after the first render, so server and browser render the same.
  useEffect(() => {
    setSupported(
      typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia),
    );
    return () => {
      // Leaving the page mid-recording: release the microphone, send nothing.
      const recording = recordingRef.current;
      if (recording) {
        recording.recorder.onstop = null;
        if (recording.recorder.state !== "inactive") recording.recorder.stop();
        release(recording);
      }
    };
  }, []);

  if (!supported) return null;

  async function start() {
    failedRecordingRef.current = null;
    setCanRetry(false);
    onError(null);
    setStatus("starting");

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      setStatus("idle");
      const name = (error as Error)?.name;
      onError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Microphone access is blocked. Allow it in your browser settings to use voice input."
          : name === "NotFoundError"
            ? "No microphone was found."
            : "The microphone could not be started. Please type your message.",
      );
      return;
    }

    try {
      startRecording(stream);
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      console.error("Voice recording could not start", { name: (error as Error)?.name });
      setStatus("idle");
      onError("The microphone could not be started. Please type your message.");
    }
  }

  function startRecording(stream: MediaStream) {
    const mimeType = PREFERRED_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);

    // Measures loudness while recording, to tell speech from silence.
    const audioContext = new AudioContext();
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 2048;
    audioContext.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);

    const recording: Recording = {
      recorder,
      stream,
      audioContext,
      chunks: [],
      startedAt: Date.now(),
      peak: 0,
      meter: 0,
      timer: 0,
    };
    recording.meter = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      recording.peak = Math.max(recording.peak, Math.sqrt(sum / samples.length));
    }, 100);
    recording.timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - recording.startedAt) / 1000);
      setSeconds(elapsed);
      if (elapsed >= VOICE_MAX_SECONDS) stop();
    }, 250);

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) recording.chunks.push(event.data);
    };
    recorder.onstop = () => finish(recording);

    recordingRef.current = recording;
    recorder.start();
    setSeconds(0);
    setStatus("recording");
  }

  function stop() {
    const recording = recordingRef.current;
    if (recording && recording.recorder.state !== "inactive") recording.recorder.stop();
  }

  function finish(recording: Recording) {
    recordingRef.current = null;
    release(recording);
    const duration = (Date.now() - recording.startedAt) / 1000;
    const blob = new Blob(recording.chunks, { type: recording.recorder.mimeType });

    if (duration < VOICE_MIN_SECONDS) {
      setStatus("idle");
      onError(VOICE_TOO_SHORT_MESSAGE);
      return;
    }
    if (recording.peak < SPEECH_LEVEL || blob.size === 0) {
      setStatus("idle");
      onError(VOICE_NOTHING_HEARD_MESSAGE);
      return;
    }
    void transcribe(blob);
  }

  async function transcribe(blob: Blob) {
    setStatus("transcribing");
    setCanRetry(false);
    const formData = new FormData();
    formData.append("audio", blob, "voice-message");

    let result: Awaited<ReturnType<typeof transcribeVoiceMessage>>;
    try {
      result = await transcribeVoiceMessage(formData);
    } catch {
      // The request itself failed (for example, the connection dropped).
      result = { ok: false, error: VOICE_UNAVAILABLE_MESSAGE };
    }
    setStatus("idle");

    if (result.ok) {
      failedRecordingRef.current = null;
      onError(null);
      onTranscript(result.text);
      return;
    }
    // Only an outage is worth retrying with the same recording.
    if (result.error === VOICE_UNAVAILABLE_MESSAGE) {
      failedRecordingRef.current = blob;
      setCanRetry(true);
    }
    onError(result.error);
  }

  function retry() {
    const blob = failedRecordingRef.current;
    if (blob) void transcribe(blob);
  }

  const recording = status === "recording";
  const busy = status === "starting" || status === "transcribing";
  const label = recording
    ? "Stop recording"
    : status === "starting"
      ? "Starting microphone"
      : status === "transcribing"
        ? "Transcribing voice input"
        : "Start voice input";
  const elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <>
      {canRetry && status === "idle" && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Retry voice input"
          className="shrink-0 rounded-full"
          onClick={retry}
        >
          <RotateCcw aria-hidden="true" />
        </Button>
      )}
      {recording && (
        <span className="self-center text-xs tabular-nums text-muted-foreground" aria-hidden="true">
          {elapsed}
        </span>
      )}
      <Button
        type="button"
        size="icon"
        variant={recording ? "destructive" : "ghost"}
        aria-label={label}
        className="shrink-0 rounded-full"
        disabled={busy}
        onClick={recording ? stop : start}
      >
        {recording ? (
          <Square aria-hidden="true" className="fill-current" />
        ) : busy ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        ) : (
          <Mic aria-hidden="true" />
        )}
      </Button>
      <span role="status" className="sr-only">
        {recording ? "Recording…" : status === "transcribing" ? "Transcribing…" : ""}
      </span>
    </>
  );
}

/** Turns the microphone off and stops measuring. */
function release(recording: Recording) {
  window.clearInterval(recording.meter);
  window.clearInterval(recording.timer);
  recording.stream.getTracks().forEach((track) => track.stop());
  void recording.audioContext.close();
}
