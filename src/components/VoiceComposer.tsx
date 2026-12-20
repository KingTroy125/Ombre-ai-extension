"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Mic, X } from "reicon-react";
import {
  getMicrophonePermissionState,
  isExtensionOverlaySurface,
  openMicrophoneSetupTab,
  requestMicrophoneAccess,
} from "../lib/microphone";
import { cn } from "../lib/utils";

type SpeechAlternative = { transcript: string };
type SpeechResult = { 0: SpeechAlternative; isFinal: boolean };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type SpeechRecognitionInstance = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onspeechend?: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

const WAVEFORM_BARS = [7, 12, 9, 17, 11, 22, 14, 26, 16, 10, 18, 12, 8, 14, 6, 10];

function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function joinTranscriptParts(parts: string[]): string {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface VoiceComposerProps {
  /** Called with the captured transcript when the user sends a voice message. */
  onSend?: (transcript: string) => void;
  /** Called when the user cancels an active voice capture. */
  onCancel?: () => void;
  /** Automatically starts listening on mount (useful when toggled from a mic button). */
  autoStart?: boolean;
  /** Disables starting or sending voice input. */
  disabled?: boolean;
  className?: string;
}

export function VoiceComposer({
  onSend,
  onCancel,
  autoStart = false,
  disabled = false,
  className,
}: VoiceComposerProps) {
  const [listening, setListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [notice, setNotice] = useState("");
  const [needsMicPermission, setNeedsMicPermission] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const shouldListenRef = useRef(false);
  const committedTranscriptRef = useRef("");
  const sessionTranscriptRef = useRef("");
  const restartTimerRef = useRef<number | null>(null);
  const speakingTimerRef = useRef<number | null>(null);
  const autoStartedRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (speakingTimerRef.current !== null) {
      window.clearTimeout(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
  }, []);

  const teardownRecognition = useCallback(
    (mode: "stop" | "abort") => {
      clearTimers();
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (!rec) return;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.onspeechstart = null;
      rec.onspeechend = null;
      try {
        if (mode === "abort") rec.abort();
        else rec.stop();
      } catch {
        // Ignore errors if recognition is already stopped
      }
    },
    [clearTimers],
  );

  useEffect(() => {
    if (!listening) return;
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [listening]);

  useEffect(() => {
    return () => {
      shouldListenRef.current = false;
      autoStartedRef.current = false;
      teardownRecognition("abort");
    };
  }, [teardownRecognition]);

  const startRecognitionSession = useCallback(() => {
    const speechWindow = window as SpeechWindow;
    const SpeechRecognition =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      shouldListenRef.current = false;
      setListening(false);
      setIsSpeaking(false);
      setNotice("Speech recognition is not available in this browser.");
      return;
    }

    teardownRecognition("abort");

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = navigator.language || "en-US";
    sessionTranscriptRef.current = "";

    const pulseSpeaking = () => {
      setIsSpeaking(true);
      if (speakingTimerRef.current !== null) {
        window.clearTimeout(speakingTimerRef.current);
      }
      speakingTimerRef.current = window.setTimeout(() => {
        setIsSpeaking(false);
        speakingTimerRef.current = null;
      }, 700);
    };

    recognition.onspeechstart = () => {
      setIsSpeaking(true);
    };

    recognition.onspeechend = () => {
      setIsSpeaking(false);
    };

    recognition.onresult = (event) => {
      pulseSpeaking();
      const results = Array.from(event.results);
      const sessionText = joinTranscriptParts(results.map((result) => result[0]?.transcript ?? ""));
      sessionTranscriptRef.current = sessionText;
      const combined = joinTranscriptParts([committedTranscriptRef.current, sessionText]);
      setTranscript(combined);
    };

    recognition.onerror = (event) => {
      // Chrome fires `no-speech` during natural pauses; keep listening instead of failing.
      if (event.error === "no-speech" || event.error === "aborted") {
        return;
      }

      shouldListenRef.current = false;
      setListening(false);
      setIsSpeaking(false);

      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setNeedsMicPermission(true);
        setNotice(
          isExtensionOverlaySurface()
            ? "Chrome blocks mic prompts inside the side panel. Allow it once in a browser tab."
            : "Allow microphone access to use voice mode.",
        );
        return;
      }

      if (event.error === "audio-capture") {
        setNotice("No microphone found. Check your audio input and try again.");
        return;
      }

      if (event.error === "network") {
        setNotice("Speech service unavailable. Check your connection and try again.");
        return;
      }

      setNotice("Could not hear you. Tap the mic to try again.");
    };

    recognition.onend = () => {
      if (sessionTranscriptRef.current) {
        committedTranscriptRef.current = joinTranscriptParts([
          committedTranscriptRef.current,
          sessionTranscriptRef.current,
        ]);
        sessionTranscriptRef.current = "";
      }

      setIsSpeaking(false);

      if (!shouldListenRef.current) {
        recognitionRef.current = null;
        setListening(false);
        return;
      }

      // Chrome ends a recognition session on pauses even with continuous=true.
      // Auto-restart seamlessly while the user still expects voice mode to listen.
      restartTimerRef.current = window.setTimeout(() => {
        restartTimerRef.current = null;
        if (!shouldListenRef.current) return;
        startRecognitionSession();
      }, 150);
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
      setListening(true);
    } catch {
      shouldListenRef.current = false;
      recognitionRef.current = null;
      setListening(false);
      setIsSpeaking(false);
      setNotice("Could not start voice mode. Please try again.");
    }
  }, [teardownRecognition]);

  const startListening = useCallback(() => {
    if (disabled) return;
    setNotice("");
    setNeedsMicPermission(false);
    if (!committedTranscriptRef.current && !transcript.trim()) {
      setElapsed(0);
    }
    shouldListenRef.current = true;
    startRecognitionSession();
  }, [disabled, startRecognitionSession, transcript]);

  useEffect(() => {
    if (!autoStart || autoStartedRef.current || disabled) return;
    autoStartedRef.current = true;
    startListening();
  }, [autoStart, disabled, startListening]);

  const stopListening = useCallback(() => {
    shouldListenRef.current = false;
    if (sessionTranscriptRef.current) {
      committedTranscriptRef.current = joinTranscriptParts([
        committedTranscriptRef.current,
        sessionTranscriptRef.current,
      ]);
      sessionTranscriptRef.current = "";
    }
    teardownRecognition("stop");
    setListening(false);
    setIsSpeaking(false);
  }, [teardownRecognition]);

  const cancelListening = () => {
    shouldListenRef.current = false;
    committedTranscriptRef.current = "";
    sessionTranscriptRef.current = "";
    teardownRecognition("abort");
    setListening(false);
    setIsSpeaking(false);
    setNeedsMicPermission(false);
    setTranscript("");
    setElapsed(0);
    setNotice("Cancelled. Nothing was sent.");
    onCancel?.();
  };

  const sendTranscript = () => {
    if (disabled) return;
    if (listening || shouldListenRef.current) {
      stopListening();
    }
    const finalMessage =
      transcript.trim() ||
      joinTranscriptParts([committedTranscriptRef.current, sessionTranscriptRef.current]);
    if (finalMessage) {
      committedTranscriptRef.current = "";
      sessionTranscriptRef.current = "";
      setTranscript("");
      setElapsed(0);
      setNotice("Voice message sent.");
      onSend?.(finalMessage);
    } else {
      setNotice("No speech captured yet.");
    }
  };

  const handleEnableMicrophone = async () => {
    if (isExtensionOverlaySurface()) {
      const state = await getMicrophonePermissionState();
      if (state === "granted") {
        startListening();
        return;
      }
      await openMicrophoneSetupTab();
      setNotice("Allow microphone access in the tab that opened, then tap the mic again.");
      return;
    }

    const result = await requestMicrophoneAccess();
    if (result === "granted") {
      startListening();
    } else {
      setNotice("Microphone is blocked in browser settings for this site.");
    }
  };

  const hasTranscript = transcript.trim().length > 0;
  const showSendButton = listening || hasTranscript;

  return (
    <section
      aria-label="Voice composer"
      className={cn("w-full min-w-0 max-w-[430px]", className)}
    >
      {transcript && (
        <div
          aria-live="polite"
          className="chat-enter mb-2 rounded-[20px] border border-border bg-card px-3.5 py-2.5 text-[14px] font-medium leading-relaxed text-foreground shadow-hairline"
        >
          {transcript}
        </div>
      )}

      <div
        className={cn(
          "flex min-h-[56px] w-full min-w-0 items-center gap-2.5 rounded-full border border-border bg-[#111115] px-2 py-2 shadow-hairline transition-[border-color,background-color,box-shadow] duration-300 sm:gap-3",
          listening && "voice-shell-listening",
        )}
      >
        <button
          type="button"
          onClick={listening ? stopListening : startListening}
          disabled={disabled}
          aria-label={listening ? "Stop listening" : "Start voice input"}
          aria-pressed={listening}
          className={cn(
            "focus-ring flex size-9 shrink-0 items-center justify-center rounded-full transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-40",
            listening
              ? "bg-primary/20 text-primary shadow-[0_0_12px_rgba(108,99,255,0.3)] hover:bg-primary/30"
              : "border border-white/5 bg-secondary text-foreground hover:bg-hover-2 active:scale-95",
          )}
        >
          <Mic size={17} className="feather" aria-hidden="true" />
        </button>

        <div aria-live="polite" className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold leading-tight text-foreground sm:text-[14px]">
            {listening ? "Listening..." : hasTranscript ? "Ready to send" : "Tap to talk"}
          </p>
          <p className="mt-0.5 text-[11.5px] leading-tight text-muted-foreground sm:text-[12px]">
            {listening
              ? formatDuration(elapsed)
              : hasTranscript
                ? "Tap mic to add more"
                : "Voice mode"}
          </p>
        </div>

        {listening ? (
          <div
            className="flex h-8 shrink-0 items-center gap-[2px]"
            role="img"
            aria-label="Listening animation"
          >
            {WAVEFORM_BARS.map((height, index) => (
              <span
                key={index}
                className={cn(
                  "w-[2px] rounded-full transition-colors duration-150",
                  isSpeaking
                    ? "voice-wave-bar-active bg-primary"
                    : "voice-wave-bar bg-primary/65",
                )}
                style={{ height: `${height}px`, animationDelay: `${index * -75}ms` }}
              />
            ))}
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="h-px w-10 shrink-0 border-t border-dashed border-muted-foreground/35 sm:w-[68px]"
          />
        )}

        {(listening || hasTranscript || onCancel) && (
          <button
            type="button"
            onClick={cancelListening}
            aria-label="Cancel voice input"
            className="focus-ring flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-hover-2 hover:text-foreground active:scale-95"
          >
            <X size={15} className="feather" aria-hidden="true" />
          </button>
        )}

        {showSendButton && (
          <button
            type="button"
            onClick={sendTranscript}
            disabled={disabled}
            aria-label="Send voice message"
            className="focus-ring flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6D5CFF] to-[#CF4DFF] text-white shadow-[0_2px_12px_rgba(109,92,255,0.4)] transition-all duration-150 hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowUp size={16} className="feather" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="mt-2.5 flex min-h-5 flex-col items-center gap-1.5 text-center">
        <p
          aria-live="polite"
          className={cn(
            "text-[11.5px] leading-relaxed sm:text-[12px]",
            needsMicPermission ? "text-[#ff8a8f]" : "text-muted-foreground",
          )}
        >
          {notice ||
            (listening
              ? "Tap the mic to pause; the arrow sends."
              : hasTranscript
                ? "Tap the arrow to send, or the mic to keep talking."
                : "Your voice stays yours until you hit send.")}
        </p>

        {needsMicPermission && (
          <button
            type="button"
            onClick={() => void handleEnableMicrophone()}
            className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/15 px-3 py-1 text-[11.5px] font-medium text-[#d5d1ff] transition-colors hover:bg-primary/25"
          >
            <Mic size={12} className="feather" aria-hidden="true" />
            Enable microphone
          </button>
        )}
      </div>
    </section>
  );
}
