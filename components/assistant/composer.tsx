"use client";

import { useRef, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { ArrowUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

import { useVoiceLanguage, VoiceButton, type VoiceHandle } from "./voice-button";

/**
 * The message box: Enter sends, Shift+Enter breaks the line, and dictation
 * writes after whatever was typed before it started.
 */
export function Composer({
  draft,
  onDraftChange,
  onSend,
  busy,
  canSend,
  placeholder,
  label,
  inputRef,
  before,
  above,
}: {
  draft: string;
  onDraftChange: (draft: string) => void;
  onSend: () => void;
  busy: boolean;
  canSend: boolean;
  placeholder: string;
  /** The box's accessible name. */
  label: string;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  /** Ahead of the box on its row (Travel's attach button). */
  before?: ReactNode;
  /** Over the row (Travel's attachments). */
  above?: ReactNode;
}): React.ReactElement {
  /** What was typed before dictation started; the transcript goes after it. */
  const voiceBase = useRef("");
  const voice = useRef<VoiceHandle>(null);
  const language = useVoiceLanguage();

  // Sending ends the dictation: left on, the microphone kept listening and
  // wrote the next thing said into a box the reader thought was done with.
  const send = (): void => {
    if (canSend) voice.current?.cancel();
    onSend();
  };
  const onSubmit = (e: FormEvent): void => {
    e.preventDefault();
    send();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-1.5 px-3 pt-1 pb-3">
      {/* One rounded field holding the text and its tools, as a search box does. */}
      <div className="flex flex-col rounded-3xl bg-secondary p-1.5 transition-shadow focus-within:ring-1 focus-within:ring-ring/60">
        {above && <div className="px-2 pt-2">{above}</div>}
        <div className="flex items-start gap-1">
        <Textarea
          ref={inputRef}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label={label}
          rows={1}
          className="max-h-40 min-h-10 flex-1 resize-none overflow-y-auto border-0 bg-transparent px-3 py-2 focus-visible:ring-0 dark:bg-transparent"
        />
        {/* Over the send arrow, in its column: beside the microphone it read
            as part of that button and was a 20px target between two others. */}
        {language.supported && (
          <button
            type="button"
            onClick={language.toggle}
            aria-label={`Dictation language: ${language.name}. Switch to ${language.otherName}`}
            title={`Dictating in ${language.name}`}
            className="size-10 shrink-0 rounded-full text-2xs font-semibold text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            {language.label}
          </button>
        )}
        </div>
        <div className="flex items-center gap-1">
          {before}
          <span className="flex-1" />
          <VoiceButton
            ref={voice}
            language={language}
            disabled={busy}
            onStart={() => {
              voiceBase.current = draft.trim() ? `${draft.trim()} ` : "";
            }}
            onTranscript={(words) => onDraftChange(voiceBase.current + words)}
          />
          <Button
            type="submit"
            size="icon"
            aria-label="Send"
            disabled={!canSend}
            className="transition-[opacity,scale,background-color] duration-200 disabled:scale-90"
          >
            <ArrowUp />
          </Button>
        </div>
      </div>
      <p className="text-center text-2xs text-muted-foreground">The assistant can get things wrong. Check what matters.</p>
    </form>
  );
}
