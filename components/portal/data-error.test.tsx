// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DataError } from "./data-error";

vi.mock("next/link", () => ({
  default: ({ children }: { children: React.ReactNode }) => <a href="#">{children}</a>,
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

function renderError(message: string, cause?: Error) {
  return render(
    <DataError
      error={Object.assign(new Error(message, { cause }), { digest: "abc123" })}
      reset={vi.fn()}
      title="Couldn't load Portfolio"
      backHref="/portal"
      backLabel="Back to dashboard"
    />
  );
}

describe("DataError", () => {
  it("names a DNS failure as connectivity rather than a bug", () => {
    renderError("getaddrinfo ENOTFOUND aws-1-us-east-2.pooler.supabase.com");

    expect(screen.getByText(/couldn't reach the database/i)).toBeInTheDocument();
    expect(screen.getByText(/the app is fine/i)).toBeInTheDocument();
  });

  it("does not call a failed query a connectivity problem", () => {
    // Drizzle words every failure "Failed query: …", a bad statement included.
    renderError('Failed query: select "role" from "users" where "users"."id" = $1');

    expect(screen.getByText(/couldn't load portfolio/i)).toBeInTheDocument();
    expect(screen.queryByText(/the app is fine/i)).not.toBeInTheDocument();
  });

  it("recognises a Drizzle failure whose cause is the network", () => {
    renderError(
      'Failed query: select "role" from "users" where "users"."id" = $1',
      new Error("getaddrinfo ENOTFOUND aws-1-us-east-2.pooler.supabase.com")
    );

    expect(screen.getByText(/couldn't reach the database/i)).toBeInTheDocument();
  });

  it("points at the diagnostic in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    renderError("fetch failed");

    expect(screen.getByText(/diagnose-dns\.sh/)).toBeInTheDocument();
  });

  it("keeps the diagnostic script out of production", () => {
    vi.stubEnv("NODE_ENV", "production");
    renderError("fetch failed");

    expect(screen.getByText(/the app is fine/i)).toBeInTheDocument();
    expect(screen.queryByText(/diagnose-dns\.sh/)).not.toBeInTheDocument();
  });

  it("keeps the generic message for a real bug", () => {
    renderError("Cannot read properties of undefined (reading 'map')");

    expect(screen.getByText(/couldn't load portfolio/i)).toBeInTheDocument();
    expect(screen.queryByText(/the app is fine/i)).not.toBeInTheDocument();
  });

  it("always surfaces the digest so a production report can be traced", () => {
    renderError("boom");

    expect(screen.getByText(/abc123/)).toBeInTheDocument();
  });
});
