// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";

import { PlanDebtEditor } from "./plan-debt-editor";

describe("PlanDebtEditor", () => {
  it("opens the add form from the phone's Add button, and closes it", async () => {
    const adder = createRef<() => void>();
    render(
      <PlanDebtEditor adder={adder} debts={[]} onAdd={vi.fn()} onUpdate={vi.fn()} onDelete={vi.fn()} />
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    act(() => adder.current?.());
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: "Add debt" })).toHaveFocus());
  });
});
