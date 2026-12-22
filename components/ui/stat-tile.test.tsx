// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StatTile } from "./stat-tile";

describe("StatTile", () => {
  it("is a term and its description, read as one pair inside a list", () => {
    render(
      <dl>
        <StatTile label="Your points" value="1,240" hint="Once confirmed" />
      </dl>
    );
    expect(screen.getByRole("term")).toHaveTextContent("Your points");
    const figure = screen.getByRole("definition");
    expect(figure).toHaveTextContent("1,240");
    expect(figure).toHaveTextContent("Once confirmed");
  });

  it("sets a figure in the numeric face and words in the body face", () => {
    render(
      <dl>
        <StatTile label="Visits" value="12" />
        <StatTile label="You go" value="Every 3 weeks" words />
      </dl>
    );
    expect(screen.getByText("12")).toHaveClass("tabular-nums");
    expect(screen.getByText("Every 3 weeks")).not.toHaveClass("tabular-nums");
  });

  it("boxes itself and marks its series only when asked", () => {
    const { container } = render(
      <dl>
        <StatTile label="Protein" value="120 g" swatch="bg-chart-1" boxed />
        <StatTile label="Fat" value="60 g" />
      </dl>
    );
    const [boxed, bare] = Array.from(container.querySelectorAll("dl > div"));
    expect(boxed).toHaveClass("bg-muted/50");
    expect(boxed?.querySelector(".bg-chart-1")).not.toBeNull();
    expect(bare).not.toHaveClass("bg-muted/50");
    expect(bare?.querySelector("[aria-hidden]")).toBeNull();
  });
});
