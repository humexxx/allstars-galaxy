// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
});
