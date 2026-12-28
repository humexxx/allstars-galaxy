"use client";

import { useState } from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useWarm } from "@/components/ui/deferred";

import { preloadOn, useReturnFocus } from "../dialog-opener";
import { loadRoadPathDialog, RoadPathDialog } from "./lazy-road-path-dialog";

export function CreateRoadPathButton(): React.ReactElement {
  const [open, setOpen] = useState(false);
  // Mounted on the first click and kept, so closing it still animates.
  const [mounted, setMounted] = useState(false);
  const { rememberOpener, onCloseAutoFocus } = useReturnFocus();
  useWarm(loadRoadPathDialog);

  return (
    <>
      <Button
        aria-haspopup="dialog"
        aria-expanded={open}
        {...preloadOn(loadRoadPathDialog)}
        onClick={(e) => {
          rememberOpener(e.currentTarget);
          setMounted(true);
          setOpen(true);
        }}
      >
        <Plus />
        Create road path
      </Button>
      {mounted ? (
        <RoadPathDialog open={open} onOpenChange={setOpen} onCloseAutoFocus={onCloseAutoFocus} />
      ) : null}
    </>
  );
}
