"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Pencil } from "lucide-react";

import { ConfirmAction } from "@/components/ui/confirm-action";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deleteRoadPathAction } from "@/app/actions/road-path";
import { runAction } from "@/lib/actions/run";
import type { RoadPath } from "@/types";

import { RoadPathDialog } from "./road-path-dialog";

type RoadPathMenuProps = {
  roadPath: RoadPath;
  /** `header`: an Edit button beside the menu, for the detail page. `phone`: the menu alone, for the top bar. */
  variant?: "card" | "header" | "phone";
  /** Where to go once it is deleted; the list page needs nowhere. */
  afterDeleteHref?: string;
  /** Moving the card one place without dragging it; a missing side is the list's end. */
  move?: { up?: () => void; down?: () => void };
};

export function RoadPathMenu({ roadPath, variant = "card", afterDeleteHref, move }: RoadPathMenuProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async (): Promise<void> => {
    setDeleting(true);
    const { ok } = await runAction(deleteRoadPathAction(roadPath.id), {
      success: "Road path deleted",
      failure: "Failed to delete road path",
    });
    setDeleting(false);
    if (!ok) return;
    setConfirmingDelete(false);
    if (afterDeleteHref) router.push(afterDeleteHref);
  };

  return (
    <>
      <div className="flex items-center gap-2">
        {variant === "header" ? (
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil />
            Edit
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant={variant === "header" ? "outline" : "ghost"}
              size={variant === "card" ? "icon-sm" : "icon"}
              aria-label={`Options for ${roadPath.title}`}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditing(true)}>Edit</DropdownMenuItem>
            {move?.up && <DropdownMenuItem onSelect={move.up}>Move up</DropdownMenuItem>}
            {move?.down && <DropdownMenuItem onSelect={move.down}>Move down</DropdownMenuItem>}
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirmingDelete(true)}>
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <RoadPathDialog roadPath={roadPath} open={editing} onOpenChange={setEditing} />

      <ConfirmAction
        open={confirmingDelete}
        onOpenChange={setConfirmingDelete}
        title={<>Delete “{roadPath.title}”?</>}
        description="Its milestones, progress entries and the record of the days it was done go with it. Its tasks stay on the board. This cannot be undone."
        pending={deleting}
        onConfirm={handleDelete}
      />
    </>
  );
}
