"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, QrCode } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Text } from "@/components/ui/typography";

/** A share link as its owner reads it: the address, a copy button and its QR code. */
export function ShareLinkField({
  url,
  label,
}: {
  url: string;
  /** The field's accessible name. */
  label: string;
}): React.ReactElement {
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The "copied" tick outlives a closed dialog otherwise.
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Failed to copy the link");
    }
  };

  return (
    <>
      {/* Announced, because the copy button only swaps its own icon. */}
      <span role="status" className="sr-only">
        {copied ? "Link copied" : ""}
      </span>
      {/* One control instead of a box that looks like a field sitting next to
          a button that is not part of it. The link stays selectable, and the
          thing you actually want — copy — is inside it. */}
      {/* 40px on a phone like every other control, so the copy and QR
          buttons inside it are something a thumb can hit. */}
      <InputGroup className="h-10 sm:h-8">
        <InputGroupInput
          readOnly
          value={url}
          aria-label={label}
          // Both steps pinned: `Input` sets `md:pointer-fine:text-sm`, which
          // outranks a bare size from `md` up and printed the link larger on
          // a desktop than on a phone. Read-only, so iOS has nothing to zoom
          // in on.
          className="font-mono text-xs md:pointer-fine:text-xs"
        />
        <InputGroupAddon align="inline-end">
          {/* A phone cannot be handed a URL. The code is the way this link
              crosses to a device that is not this one. */}
          <InputGroupButton
            type="button"
            size="icon-sm"
            className="sm:size-6"
            onClick={() => setShowQr((v) => !v)}
            aria-label={showQr ? "Hide QR code" : "Show QR code"}
            aria-expanded={showQr}
          >
            <QrCode />
          </InputGroupButton>
          <InputGroupButton
            type="button"
            size="icon-sm"
            className="sm:size-6"
            onClick={() => void copy()}
            aria-label={copied ? "Copied" : "Copy link"}
          >
            {copied ? <Check /> : <Copy />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>

      {showQr && (
        <div className="flex flex-col items-center gap-2 rounded-md border bg-card p-3">
          {/* The code is a link, not a picture of one. A phone cannot scan
              its own screen, so on the device holding this the useful gesture
              is a long press — which only offers "open" and "copy" when the
              thing pressed is an anchor. */}
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open this link"
            // White behind the code whatever the theme: a dark surface
            // inverts the quiet zone and most scanners give up.
            className="rounded bg-white p-2 outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
          >
            <QRCodeSVG value={url} size={132} level="M" marginSize={0} />
          </a>
          <Text className="text-center text-2xs text-muted-foreground">
            Point a camera at this — or hold it down to open it here
          </Text>
        </div>
      )}
    </>
  );
}
