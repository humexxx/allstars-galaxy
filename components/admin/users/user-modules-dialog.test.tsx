// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/admin-users", () => ({
  setUserModuleAction: vi.fn(async () => ({ success: true })),
  setUserFeatureAction: vi.fn(async () => ({ success: true })),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { setUserFeatureAction } from "@/app/actions/admin-users";
import type { UserListItem } from "@/types";

import { UserModulesDialog } from "./user-modules-dialog";

const account = (over: Partial<UserListItem> = {}): UserListItem => ({
  id: "11111111-1111-4111-8111-111111111111",
  email: "client@example.com",
  fullName: "Client",
  role: "user",
  avatarUrl: null,
  disabledModules: [],
  enabledFeatures: [],
  ...over,
});

describe("UserModulesDialog — features", () => {
  it("starts with the AI assistants off, and grants them on the switch", async () => {
    render(<UserModulesDialog user={account()} onOpenChange={vi.fn()} />);

    const ai = screen.getByRole("switch", { name: "AI assistants" });
    expect(ai).not.toBeChecked();

    fireEvent.click(ai);
    expect(ai).toBeChecked();
    await waitFor(() =>
      expect(setUserFeatureAction).toHaveBeenCalledWith({
        userId: "11111111-1111-4111-8111-111111111111",
        feature: "ai",
        enabled: true,
      })
    );
  });

  it("shows what was already granted", () => {
    render(<UserModulesDialog user={account({ enabledFeatures: ["ai"] })} onOpenChange={vi.fn()} />);
    expect(screen.getByRole("switch", { name: "AI assistants" })).toBeChecked();
  });

  it("reads on for an admin and changes nothing", () => {
    vi.mocked(setUserFeatureAction).mockClear();
    render(<UserModulesDialog user={account({ role: "admin" })} onOpenChange={vi.fn()} />);

    const ai = screen.getByRole("switch", { name: "AI assistants" });
    expect(ai).toBeChecked();
    fireEvent.click(ai);
    expect(setUserFeatureAction).not.toHaveBeenCalled();
    expect(screen.getByText("Admins always have it.")).toBeInTheDocument();
  });
});
