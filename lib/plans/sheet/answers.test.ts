import { describe, expect, it } from "vitest";

import { mergeAnswers } from "./answers";

describe("a sheet's answers", () => {
  it("are left as they are when nothing new was said", () => {
    const kept = ["What is A?: rent"];
    expect(mergeAnswers(kept, [])).toBe(kept);
  });

  it("take the new ones, a question answered again replacing its old answer", () => {
    expect(
      mergeAnswers(["What is A?: rent", "What is B?: a loan"], [
        { question: "What is A?", answer: "the mortgage" },
        { question: "What is C?", answer: "savings" },
      ])
    ).toEqual(["What is B?: a loan", "What is A?: the mortgage", "What is C?: savings"]);
  });

  it("keep only the newest thirty", () => {
    const kept = Array.from({ length: 30 }, (_, i) => `Q${i}?: a`);
    const merged = mergeAnswers(kept, [{ question: "New?", answer: "yes" }]);
    expect(merged).toHaveLength(30);
    expect(merged[0]).toBe("Q1?: a");
    expect(merged[29]).toBe("New?: yes");
  });
});
