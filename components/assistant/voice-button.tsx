"use client";

import { useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from "react";
import { Mic, Square } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/** The slice of the Web Speech API this uses; Safari only has the prefixed one. */
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** What to tell the person; null for an ending that is not a failure. */
function dictationError(code: string): string | null {
  if (code === "aborted" || code === "no-speech") return null;
  if (code === "not-allowed" || code === "service-not-allowed") {
    return "Microphone access is blocked. Allow it in the browser to dictate.";
  }
  if (code === "audio-capture") return "No microphone found.";
  if (code === "network") return "Dictation needs a connection. Check yours and try again.";
  return "Dictation stopped unexpectedly. Try again.";
}

const noop = (): (() => void) => () => undefined;
const LANGUAGES = [
  { code: "es-419", label: "ES" },
  { code: "en-US", label: "EN" },
] as const;
// Named when only Travel had dictation; kept so a choice made there carries over.
const LANG_KEY = "travel-assistant-voice-lang";

function storedLanguage(): string {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved && LANGUAGES.some((l) => l.code === saved)) return saved;
  } catch {
    // Private mode: fall through to the browser's languages.
  }
  return navigator.languages?.some((l) => l.startsWith("es")) ? "es-419" : "en-US";
}

export type VoiceLanguage = {
  /** Whether this browser can dictate at all (Firefox cannot). */
  supported: boolean;
  code: string;
  /** "ES" or "EN". */
  label: string;
  name: string;
  /** The language a press of the switch moves to. */
  otherName: string;
  toggle: () => void;
};

const NAMES: Record<string, string> = { "es-419": "Spanish", "en-US": "English" };

/**
 * The language dictation listens in, and the switch for it.
 *
 * A choice, never detected: speech recognition has to be told the language
 * before it hears a word, and listens for that one only. It starts on the
 * browser's own language and remembers what was picked.
 */
export function useVoiceLanguage(): VoiceLanguage {
  const supported = useSyncExternalStore(noop, () => recognitionClass() !== null, () => false);
  const [picked, setPicked] = useState<string | null>(null);
  const code = picked ?? (supported ? storedLanguage() : "es-419");
  const other = code === "es-419" ? "en-US" : "es-419";
  return {
    supported,
    code,
    label: LANGUAGES.find((l) => l.code === code)?.label ?? "ES",
    name: NAMES[code],
    otherName: NAMES[other],
    toggle: () => {
      setPicked(other);
      try {
        window.localStorage.setItem(LANG_KEY, other);
      } catch {
        // Remembered for this page only.
      }
    },
  };
}

export type VoiceHandle = {
  /** Stop listening and drop whatever was still being recognised. */
  cancel: () => void;
};

const BARS = 5;

/**
 * Dictation for an assistant: tap, speak, tap again.
 *
 * What is said lands in the message box as it is recognised, to read and fix
 * before sending — a misheard date is easier to see there than in a proposal.
 * The bars follow the microphone's level, so it is obvious it is listening.
 * Absent in browsers without speech recognition (Firefox).
 */
export function VoiceButton({
  language,
  onStart,
  onTranscript,
  disabled,
  ref,
}: {
  language: VoiceLanguage;
  /** For the composer: sending a message ends the dictation that wrote it. */
  ref?: Ref<VoiceHandle>;
  /** Listening begins: the moment to remember what was already typed. */
  onStart?: () => void;
  /** The words so far, replacing what this session of listening said before. */
  onTranscript: (text: string) => void;
  disabled?: boolean;
}) {
  const [listening, setListening] = useState(false);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0));
  const recognition = useRef<Recognition | null>(null);
  const stopMeter = useRef<(() => void) | null>(null);
  // Counts dictations begun and ended, so a microphone granted late knows
  // whether it is still wanted.
  const meterRun = useRef(0);

  useImperativeHandle(ref, () => ({
    cancel: () => {
      const rec = recognition.current;
      if (!rec) return;
      // Deaf first: stopping still delivers the last words, and they would
      // land in the box the message has just left.
      rec.onresult = null;
      rec.abort();
    },
  }));

  useEffect(
    () => () => {
      recognition.current?.stop();
      meterRun.current += 1;
      stopMeter.current?.();
    },
    []
  );

  async function startMeter(): Promise<void> {
    try {
      const run = ++meterRun.current;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // The grant can land after the dictation it was for has already ended
      // (or the button is gone): nothing is left to stop this microphone.
      if (meterRun.current !== run) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 64;
      context.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let frame = 0;
      const tick = (): void => {
        analyser.getByteFrequencyData(data);
        const step = Math.floor(data.length / BARS);
        setLevels(Array.from({ length: BARS }, (_, i) => data[i * step + 1] / 255));
        frame = requestAnimationFrame(tick);
      };
      tick();
      // Once only: unmounting stops it, and so does the recognition ending
      // right after, and a second close() rejects on a closed context.
      let stopped = false;
      stopMeter.current = () => {
        if (stopped) return;
        stopped = true;
        cancelAnimationFrame(frame);
        stream.getTracks().forEach((t) => t.stop());
        void context.close();
        setLevels(Array(BARS).fill(0));
      };
    } catch {
      // No level meter without a second microphone grant; dictation still works.
    }
  }

  function start(): void {
    const Class = recognitionClass();
    if (!Class) return;
    const rec = new Class();
    rec.lang = language.code;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event) => {
      const words = Array.from(event.results, (r) => r[0].transcript).join(" ");
      onTranscript(words.replace(/\s+/g, " ").trim());
    };
    rec.onend = () => {
      setListening(false);
      meterRun.current += 1;
      stopMeter.current?.();
      stopMeter.current = null;
    };
    rec.onerror = (event) => {
      rec.stop();
      const message = dictationError(event.error);
      if (message) toast.error(message);
    };
    recognition.current = rec;
    onStart?.();
    rec.start();
    setListening(true);
    if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) void startMeter();
  }

  function stop(): void {
    recognition.current?.stop();
  }

  if (!language.supported) return null;

  if (listening) {
    return (
      <Button
        type="button"
        variant="destructive"
        onClick={stop}
        aria-label="Stop dictation"
        className="h-10 gap-2 rounded-full px-3"
      >
        <span aria-hidden className="flex h-4 items-center gap-0.5">
          {levels.map((level, i) => (
            <span
              key={i}
              className="w-0.5 rounded-full bg-current transition-[height] duration-75"
              // A computed level, not a spacing choice.
              style={{ height: `${Math.max(20, Math.round(level * 100))}%` }}
            />
          ))}
        </span>
        <Square className="size-3 fill-current" />
      </Button>
    );
  }

  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      onClick={start}
      disabled={disabled}
      aria-label={`Dictate (${language.name})`}
      className="rounded-full"
    >
      <Mic />
    </Button>
  );
}
