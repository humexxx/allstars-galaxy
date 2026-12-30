// @vitest-environment jsdom
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { deferred, useDeferredMount, useReturnFocus } from "./deferred";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog";

afterEach(() => vi.useRealTimers());

describe("useDeferredMount", () => {
  it("mounts on the first open and stays mounted once closed", () => {
    const load = vi.fn(async () => ({}));
    const { result, rerender } = renderHook(({ open }) => useDeferredMount(load, open), {
      initialProps: { open: false },
    });
    expect(result.current.mounted).toBe(false);

    rerender({ open: true });
    expect(result.current.mounted).toBe(true);
    rerender({ open: false });
    expect(result.current.mounted).toBe(true);
  });

  it("mounts closed once the code is fetched, when the page is idle", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => ({}));
    const { result } = renderHook(() => useDeferredMount(load, false));
    expect(load).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(load).toHaveBeenCalledTimes(1);
    expect(result.current.mounted).toBe(true);
  });

  it("keeps quiet and unmounted when fetching ahead fails", async () => {
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    const { result } = renderHook(() => useDeferredMount(load, false));

    await act(() => result.current.warm());
    expect(result.current.mounted).toBe(false);
  });
});

type LateDialogProps = { open: boolean; onOpenChange: (open: boolean) => void; onCloseAutoFocus: (event: Event) => void };

const LateDialog = deferred<LateDialogProps>(async () => function LateDialog({ open, onOpenChange, onCloseAutoFocus }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogTitle>Late</DialogTitle>
        <DialogDescription>Fetched on use</DialogDescription>
      </DialogContent>
    </Dialog>
  );
});

function TwoOpeners(): React.ReactElement {
  const [open, setOpen] = useState(false);
  const { rememberOpener, onCloseAutoFocus } = useReturnFocus();
  const show = (event: React.MouseEvent<HTMLButtonElement>): void => {
    rememberOpener(event.currentTarget);
    setOpen(true);
  };
  return (
    <>
      <button onClick={show}>First</button>
      <button onClick={show}>Second</button>
      <LateDialog open={open} onOpenChange={setOpen} onCloseAutoFocus={onCloseAutoFocus} />
    </>
  );
}

describe("deferred", () => {
  it("draws at once, without fetching again, when its code is already here", async () => {
    const load = vi.fn(async () => function Here() { return <p>Here</p>; });
    const Late = deferred(load);
    const first = render(<Late />);
    await screen.findByText("Here");
    first.unmount();

    render(<Late />);
    expect(screen.getByText("Here")).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("leaves the page standing when the fetch fails", async () => {
    const Late = deferred(() => Promise.reject(new Error("offline")));
    render(
      <>
        <p>The page</p>
        <Late />
      </>
    );
    await act(async () => undefined);
    expect(screen.getByText("The page")).toBeInTheDocument();
  });
});

describe("useReturnFocus", () => {
  it("gives the focus back to the button that opened the dialog this time", async () => {
    render(<TwoOpeners />);
    for (const name of ["First", "Second"]) {
      const button = screen.getByRole("button", { name });
      fireEvent.click(button);
      fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
      await waitFor(() => expect(button).toHaveFocus());
    }
  });
});
