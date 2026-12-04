// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { itemPayers } from "@/lib/travel/discount";

import { DiscountField } from "./discount-field";

function Field({ full, start = "" }: { full: number | null; start?: string }): React.ReactElement {
  const [value, setValue] = useState(start);
  return (
    <>
      <DiscountField value={value} onChange={setValue} full={full} currency="USD" who="Ana" />
      <output>{value}</output>
    </>
  );
}

const percentBox = (): HTMLInputElement => screen.getByLabelText("Discount for Ana, in percent");
const paidBox = (): HTMLInputElement => screen.getByLabelText("What Ana really pays");

describe("DiscountField", () => {
  it("works the percentage out from what was really paid", () => {
    render(<Field full={230} />);
    fireEvent.focus(paidBox());
    fireEvent.change(paidBox(), { target: { value: "184" } });
    expect(percentBox().value).toBe("20");
    expect(screen.getByRole("status").textContent).toBe("20");
    // The box being typed in keeps the keystrokes; it settles on leaving.
    expect(paidBox().value).toBe("184");
    fireEvent.blur(paidBox());
    expect(paidBox().value).toBe("184.00");
  });

  it("shows what a typed percentage leaves to pay", () => {
    render(<Field full={200} />);
    fireEvent.focus(percentBox());
    fireEvent.change(percentBox(), { target: { value: "12.5" } });
    expect(paidBox().value).toBe("175.00");
  });

  it("clears the discount when either box is emptied", () => {
    render(<Field full={200} start="25" />);
    expect(paidBox().value).toBe("150.00");
    fireEvent.focus(paidBox());
    fireEvent.change(paidBox(), { target: { value: "" } });
    expect(screen.getByRole("status").textContent).toBe("");
    expect(percentBox().value).toBe("");
  });

  it("offers the percentage alone while there is no single price to measure against", () => {
    render(<Field full={null} />);
    expect(percentBox()).toBeDefined();
    expect(screen.queryByLabelText("What Ana really pays")).toBeNull();
  });
});

describe("itemPayers", () => {
  const travellers = [
    { id: "ana", name: "Ana" },
    { id: "bea", name: "Bea" },
    { id: "cid", name: "Cid" },
  ];
  const form = {
    price: "300",
    priceMax: "",
    priceUnit: "total" as const,
    scheduledOn: null,
    endsOn: null,
    payerIds: [] as string[],
    attendeeIds: [] as string[],
  };

  it("gives each payer the part a discount is measured against", () => {
    expect(itemPayers(travellers, form).map((t) => [t.id, t.full?.low])).toEqual([
      ["ana", 100],
      ["bea", 100],
      ["cid", 100],
    ]);
    expect(itemPayers(travellers, { ...form, payerIds: ["bea"] }).map((t) => [t.id, t.full?.low])).toEqual([
      ["bea", 300],
    ]);
  });

  it("charges a per-person fare whole to each person it is for", () => {
    const out = itemPayers(travellers, { ...form, priceUnit: "per_person", attendeeIds: ["ana", "cid"] });
    expect(out.map((t) => [t.id, t.full?.low])).toEqual([
      ["ana", 300],
      ["cid", 300],
    ]);
  });

  it("still names who would pay an item nobody has priced", () => {
    const out = itemPayers(travellers, { ...form, price: "", attendeeIds: ["ana"] });
    expect(out.map((t) => [t.id, t.full])).toEqual([["ana", null]]);
  });
});
