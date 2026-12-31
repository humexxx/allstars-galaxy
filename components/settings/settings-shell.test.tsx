// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/user-preferences", () => ({ setFinanceMilestonesAction: vi.fn() }));
vi.mock("@/components/settings/ai-settings", () => ({ AiSettingsPane: () => null }));

import { ReaderRoleProvider } from "@/components/portal/reader-role";

import { SettingsLoadingShell, SettingsShell, type AiPaneData } from "./settings-shell";

const PREFERENCES = { financeMilestones: [100_000] };

describe("settings rail", () => {
  it("is not drawn for an account with one category", () => {
    render(<SettingsShell preferences={PREFERENCES} />);
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByRole("tabpanel")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Finance" })).toBeInTheDocument();
  });

  it("switches between an admin's two", () => {
    render(<SettingsShell preferences={PREFERENCES} ai={{} as AiPaneData} />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Finance", "AI"]);
  });

  it("is there while the page loads for an admin only, so the pane does not move", () => {
    const { rerender } = render(
      <ReaderRoleProvider role="admin">
        <SettingsLoadingShell>waiting</SettingsLoadingShell>
      </ReaderRoleProvider>
    );
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    rerender(
      <ReaderRoleProvider role="provider">
        <SettingsLoadingShell>waiting</SettingsLoadingShell>
      </ReaderRoleProvider>
    );
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.getByText("waiting")).toBeInTheDocument();
  });
});
