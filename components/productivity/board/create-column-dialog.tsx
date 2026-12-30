"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { createBoardColumnSchema, type CreateBoardColumnData } from "@/schemas/board";
import { toast } from "sonner";

type CreateColumnDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
  onCreate: (data: CreateBoardColumnData) => Promise<void>;
  nextOrder: number;
};

export function CreateColumnDialog({
  open,
  onOpenChange,
  onCloseAutoFocus,
  onCreate,
  nextOrder,
}: CreateColumnDialogProps): React.ReactElement {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<CreateBoardColumnData>({
    resolver: zodResolver(createBoardColumnSchema),
    defaultValues: { name: "", order: nextOrder },
  });

  const onSubmit = async (data: CreateBoardColumnData): Promise<void> => {
    try {
      await onCreate({ ...data, order: nextOrder });
      toast.success("Column created");
      onOpenChange(false);
      reset({ name: "", order: nextOrder + 1 });
    } catch {
      // parent already showed an error toast
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Create new column</DialogTitle>
          <DialogDescription>Add a new column to your board.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="column-name">Title</FieldLabel>
            <Input
              id="column-name"
              placeholder="e.g. In review…"
              aria-invalid={!!errors.name}
              {...register("name")}
            />
            <FieldError errors={[errors.name]} />
          </Field>

          <DialogFooter>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Spinner />}
              {isSubmitting ? "Creating…" : "Create column"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
