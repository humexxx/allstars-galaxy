"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { MessageLanguage } from "@/lib/travel/share-message";

/** The language a message starts in: the browser's, when it is one of the two. */
export function useMessageLanguage(): [MessageLanguage, (language: MessageLanguage) => void] {
  const [language, setLanguage] = useState<MessageLanguage>(() =>
    typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("es") ? "es" : "en"
  );
  return [language, setLanguage];
}

/** A message as it will be sent, with the two ways out of the dialog: copied, or the share sheet. */
export function MessagePreview({
  message,
  onSent,
}: {
  message: string;
  /** Called once the message was copied or shared, never when either failed. */
  onSent?: () => void;
}): React.ReactElement {
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (copiedTimer.current && clearTimeout(copiedTimer.current)), []);
  // Read once: the dialog only ever renders in a browser, and mostly a phone has a share sheet.
  const [canShare] = useState(() => typeof navigator !== "undefined" && typeof navigator.share === "function");

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      onSent?.();
      toast.success("Message copied");
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy the message. Select it and copy it by hand.");
    }
  };

  const share = async (): Promise<void> => {
    try {
      await navigator.share({ text: message });
      onSent?.();
    } catch {
      // Closing the share sheet is not an error worth a toast.
    }
  };

  return (
    <>
      <pre
        role="group"
        aria-label="The message"
        tabIndex={0}
        className="max-h-64 overflow-y-auto rounded-lg border bg-muted/30 p-3 font-sans text-sm whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {message}
      </pre>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {canShare && (
          <Button type="button" variant="outline" onClick={() => void share()}>
            <Share2 />
            Send with…
          </Button>
        )}
        <Button type="button" onClick={() => void copy()}>
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy message"}
        </Button>
      </div>
    </>
  );
}
