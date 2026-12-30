// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/road-path", () => ({
  createRoadPathAction: vi.fn(),
  updateRoadPathAction: vi.fn(),
  deleteRoadPathAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import type { RoadPath } from "@/types";

import { CreateRoadPathButton } from "./create-road-path-button";
import { RoadPathMenu } from "./road-path-menu";

// Compiled once here: the first import can outlast a findBy on a busy machine.
beforeAll(async () => {
  await import("./road-path-dialog");
}, 30_000);

const PATH = {
  id: "6a1f4a52-0a9e-4c33-9a43-0f1d6a1b2c01",
  title: "Exercise",
  description: null,
  startDate: new Date("2026-12-01T00:00:00Z"),
  scheduleDays: [1, 3],
  completedAt: null,
} as RoadPath;

async function dismiss(name: string): Promise<void> {
  const dialog = await screen.findByRole("dialog", { name });
  expect(within(dialog).getByLabelText("Title")).toBeInTheDocument();
  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

describe("the road path form, fetched on demand", () => {
  it("opens from the create button and gives it the focus back", async () => {
    render(<CreateRoadPathButton />);
    const button = screen.getByRole("button", { name: "Create road path" });
    fireEvent.click(button);
    await dismiss("Create road path");
    await waitFor(() => expect(button).toHaveFocus());
  });

  it("opens from the detail page's Edit button and gives it the focus back", async () => {
    render(<RoadPathMenu roadPath={PATH} variant="header" />);
    const button = screen.getByRole("button", { name: "Edit" });
    fireEvent.click(button);
    await dismiss("Edit road path");
    await waitFor(() => expect(button).toHaveFocus());
  });

  it("opens from a card's menu and gives the menu's button the focus back", async () => {
    render(<RoadPathMenu roadPath={PATH} />);
    const menu = screen.getByRole("button", { name: "Options for Exercise" });
    fireEvent.keyDown(menu, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
    await dismiss("Edit road path");
    await waitFor(() => expect(menu).toHaveFocus());
  });
});
