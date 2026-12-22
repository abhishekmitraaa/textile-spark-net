import { useCallback, useEffect, useRef, useState } from "react";

// ─────────────────────────────────────────────────────────────
// Voice search via the browser's built-in Web Speech API
// (SpeechRecognition / webkitSpeechRecognition). No library, no API key —
// works in Chrome, Edge and Safari over HTTPS after the mic permission
// prompt. Firefox has no support, hence the `supported` flag.
//
// `onResult(text, isFinal)` fires with interim transcripts as the user speaks
// (isFinal=false) and once with the final transcript (isFinal=true), so the
// caller can live-fill the input and run the search when speech ends.
// ─────────────────────────────────────────────────────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
type Recognition = any;

function getRecognitionCtor(): any {
  if (typeof window === "undefined") return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

/** Why listening stopped without words: the microphone is blocked, there is none, nothing was heard, or no connection. */
export type SpeechFailure = "blocked" | "no_mic" | "no_speech" | "failed";

export function useSpeechSearch(
  onResult: (text: string, isFinal: boolean) => void,
  onFail?: (why: SpeechFailure) => void,
) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(false);
  const recRef = useRef<Recognition | null>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const onFailRef = useRef(onFail);
  onFailRef.current = onFail;

  useEffect(() => {
    setSupported(Boolean(getRecognitionCtor()));
  }, []);

  const stop = useCallback(() => {
    try { recRef.current?.stop(); } catch { /* already stopped */ }
    setListening(false);
  }, []);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;
    // Recreate each session — some engines don't cleanly restart a reused instance.
    const rec: Recognition = new Ctor();
    rec.lang = (typeof navigator !== "undefined" && navigator.language) || "en-IN";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    // It used to stop without a word (buyer check, 2026-12-22): a tap on the microphone looked broken.
    rec.onerror = (e: any) => {
      setListening(false);
      if (e?.error === "aborted") return;
      onFailRef.current?.(
        e?.error === "not-allowed" || e?.error === "service-not-allowed" ? "blocked"
          : e?.error === "audio-capture" ? "no_mic"
          : e?.error === "no-speech" ? "no_speech" : "failed");
    };
    rec.onresult = (e: any) => {
      let interim = "";
      let final = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const transcript = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += transcript;
        else interim += transcript;
      }
      if (final.trim()) onResultRef.current(final.trim(), true);
      else if (interim.trim()) onResultRef.current(interim.trim(), false);
    };
    recRef.current = rec;
    try { rec.start(); } catch { /* start() throws if already running */ }
  }, []);

  const toggle = useCallback(() => {
    if (listening) stop();
    else start();
  }, [listening, start, stop]);

  // Clean up any active session on unmount.
  useEffect(() => () => { try { recRef.current?.abort?.(); } catch { /* noop */ } }, []);

  return { listening, supported, start, stop, toggle };
}
