// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ConfirmAction } from "./confirm-action";

afterEach(cleanup);

describe("ConfirmAction", () => {
  it("runs nothing on the first click, and the action on the confirmation", () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmAction title="Delete “Rent”?" onConfirm={onConfirm}>
        <button type="button">Remove</button>
      </ConfirmAction>
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Delete “Rent”?" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("keeps it when cancelled", () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmAction title="Revoke the link?" confirmLabel="Revoke" onConfirm={onConfirm}>
        <button type="button">Revoke</button>
      </ConfirmAction>
    );

    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("paints the confirmation destructive unless the tone says otherwise", () => {
    const { unmount } = render(
      <ConfirmAction title="Delete it?" open onConfirm={vi.fn()} />
    );
    expect(screen.getByRole("button", { name: "Delete" }).className).toContain("bg-destructive/10");
    unmount();

    render(<ConfirmAction title="Send it?" open tone="default" confirmLabel="Send" onConfirm={vi.fn()} />);
    const send = screen.getByRole("button", { name: "Send" });
    expect(send.className).toContain("bg-primary-fill");
    expect(send.className).not.toContain("bg-destructive");
  });

  it("stays open while pending and shows the pending label", () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmAction title="Clear?" open pending onConfirm={onConfirm} pendingLabel="Clearing…" />
    );
    const action = screen.getByRole("button", { name: /Clearing…/ });
    expect((action as HTMLButtonElement).disabled).toBe(true);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("holds the question while a held action runs, and closes it once the action settles", async () => {
    let settle!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (settle = resolve)));
    render(
      <ConfirmAction title="Cancel this appointment?" confirmLabel="Cancel appointment" pending={false} onConfirm={onConfirm}>
        <button type="button">Ask</button>
      </ConfirmAction>
    );

    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel appointment" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    await act(async () => settle());
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("closes a held question even when the action throws", async () => {
    const onConfirm = vi.fn(() => Promise.reject(new Error("down")));
    const swallow = (event: PromiseRejectionEvent): void => event.preventDefault();
    window.addEventListener("unhandledrejection", swallow);
    process.on("unhandledRejection", noop);
    render(
      <ConfirmAction title="Remove it?" confirmLabel="Remove" pending={false} onConfirm={onConfirm}>
        <button type="button">Ask</button>
      </ConfirmAction>
    );

    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    window.removeEventListener("unhandledrejection", swallow);
    process.off("unhandledRejection", noop);
  });

  it("leaves a controlled question to its caller", async () => {
    const onConfirm = vi.fn(async () => {});
    render(<ConfirmAction title="Delete the trip?" open pending={false} onConfirm={onConfirm} />);

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await act(async () => {});
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });
});

function noop(): void {}
