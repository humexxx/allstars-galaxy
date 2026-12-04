// @vitest-environment jsdom
import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Composer } from "./composer";

/** The browser's recogniser, as far as the button drives it. */
class FakeRecognition {
  static last: FakeRecognition | null = null;
  lang = "";
  continuous = false;
  interimResults = false;
  onresult: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn(() => this.onend?.());
  abort = vi.fn(() => this.onend?.());
  constructor() {
    FakeRecognition.last = this;
  }
  say(words: string): void {
    this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: words }], { isFinal: false })] });
  }
}

function Harness({ onSend }: { onSend: (text: string) => void }): React.ReactElement {
  const [draft, setDraft] = useState("");
  return (
    <Composer
      draft={draft}
      onDraftChange={setDraft}
      onSend={() => {
        onSend(draft);
        setDraft("");
      }}
      busy={false}
      canSend={draft.trim() !== ""}
      placeholder="Ask"
      label="Message"
    />
  );
}

beforeEach(() => {
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe("Composer dictation", () => {
  it("ends the dictation when the message is sent, and drops the words still on their way", () => {
    const onSend = vi.fn();
    render(<Harness onSend={onSend} />);

    fireEvent.click(screen.getByRole("button", { name: /^Dictate/ }));
    const rec = FakeRecognition.last!;
    act(() => rec.say("move the hotel to friday"));
    expect(screen.getByRole("button", { name: "Stop dictation" })).toBeInTheDocument();

    fireEvent.keyDown(screen.getByLabelText("Message"), { key: "Enter" });

    expect(onSend).toHaveBeenCalledWith("move the hotel to friday");
    expect(rec.abort).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Stop dictation" })).toBeNull();
    // The recogniser's parting result must not refill the box that was just sent.
    act(() => rec.say("move the hotel to friday please"));
    expect(screen.getByLabelText("Message")).toHaveValue("");
  });

  it("keeps listening when there was nothing to send", () => {
    render(<Harness onSend={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /^Dictate/ }));
    fireEvent.keyDown(screen.getByLabelText("Message"), { key: "Enter" });

    expect(FakeRecognition.last!.abort).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Stop dictation" })).toBeInTheDocument();
  });

  it("switches the dictation language from its own button, and listens in it", () => {
    render(<Harness onSend={vi.fn()} />);

    const before = screen.getByRole("button", { name: /^Dictation language/ }).textContent;
    fireEvent.click(screen.getByRole("button", { name: /^Dictation language/ }));
    const after = screen.getByRole("button", { name: /^Dictation language/ }).textContent;
    expect(new Set([before, after])).toEqual(new Set(["ES", "EN"]));

    fireEvent.click(screen.getByRole("button", { name: /^Dictate/ }));
    expect(FakeRecognition.last!.lang).toBe(after === "ES" ? "es-419" : "en-US");
  });

  it("has neither button where the browser cannot dictate", () => {
    vi.unstubAllGlobals();
    render(<Harness onSend={vi.fn()} />);

    expect(screen.queryByRole("button", { name: /^Dictat/ })).toBeNull();
  });
});
