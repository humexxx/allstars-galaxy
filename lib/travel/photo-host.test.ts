import { describe, expect, it } from "vitest";

import { isOptimizablePhoto } from "./photo-host";

describe("isOptimizablePhoto", () => {
  it("lets the optimiser resize a photo from a listed host", () => {
    expect(isOptimizablePhoto("https://images.unsplash.com/photo-1?w=2000")).toBe(true);
  });

  it("serves a link from any other host as it is", () => {
    expect(isOptimizablePhoto("https://example.com/beach.jpg")).toBe(false);
    expect(isOptimizablePhoto("https://unsplash.com.evil.test/a.jpg")).toBe(false);
  });

  it("serves what is not an https address as it is", () => {
    expect(isOptimizablePhoto("http://images.unsplash.com/a.jpg")).toBe(false);
    expect(isOptimizablePhoto("blob:http://localhost:3000/abc")).toBe(false);
    expect(isOptimizablePhoto("/local.jpg")).toBe(false);
    expect(isOptimizablePhoto("")).toBe(false);
  });
});
