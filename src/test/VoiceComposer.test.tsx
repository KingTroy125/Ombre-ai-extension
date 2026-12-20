import { StrictMode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Input } from "../components/Input";
import { VoiceComposer } from "../components/VoiceComposer";

interface MockRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onspeechend?: (() => void) | null;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  abort: ReturnType<typeof vi.fn>;
}

describe("VoiceComposer component", () => {
  const originalSpeech = (window as unknown as Record<string, unknown>).SpeechRecognition;
  const originalWebkitSpeech = (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  const originalMediaDevices = navigator.mediaDevices;

  let lastInstance: MockRecognition | null = null;

  beforeEach(() => {
    lastInstance = null;
  });

  afterEach(() => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = originalSpeech;
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = originalWebkitSpeech;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: originalMediaDevices,
    });
    vi.useRealTimers();
  });

  function installMockSpeech() {
    function FakeSpeechRecognition(): MockRecognition {
      const instance: MockRecognition = {
        continuous: false,
        interimResults: false,
        lang: "",
        onresult: null,
        onerror: null,
        onend: null,
        start: vi.fn(),
        stop: vi.fn(),
        abort: vi.fn(),
      };
      lastInstance = instance;
      return instance;
    }

    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeSpeechRecognition;
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = undefined;
  }

  it("renders idle voice mode prompt and notice", () => {
    render(<VoiceComposer />);

    expect(screen.getByRole("region", { name: "Voice composer" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start voice input" })).toBeInTheDocument();
    expect(screen.getByText("Tap to talk")).toBeInTheDocument();
    expect(screen.getByText("Voice mode")).toBeInTheDocument();
    expect(screen.getByText("Your voice stays yours until you hit send.")).toBeInTheDocument();
  });

  it("shows fallback notice when speech recognition is unavailable", async () => {
    const user = userEvent.setup();
    (window as unknown as Record<string, unknown>).SpeechRecognition = undefined;
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = undefined;

    render(<VoiceComposer />);
    await user.click(screen.getByRole("button", { name: "Start voice input" }));

    expect(screen.getByText("Speech recognition is not available in this browser.")).toBeInTheDocument();
  });

  it("tracks listening state, timer, transcript, and invokes onSend", async () => {
    installMockSpeech();
    const user = userEvent.setup();
    const onSend = vi.fn();

    render(<VoiceComposer onSend={onSend} />);

    await user.click(screen.getByRole("button", { name: "Start voice input" }));

    expect(lastInstance?.start).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Listening...")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Listening animation" })).toBeInTheDocument();
    expect(screen.getByText("0:00")).toBeInTheDocument();

    act(() => {
      lastInstance?.onresult?.({
        resultIndex: 0,
        results: [{ 0: { transcript: "Summarize this page" }, isFinal: true }],
      });
    });

    expect(screen.getByText("Summarize this page")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Send voice message" }));

    expect(lastInstance?.stop).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith("Summarize this page");
    expect(screen.getByText("Voice message sent.")).toBeInTheDocument();
  });

  it("cancels listening, clears transcript, and calls onCancel", async () => {
    installMockSpeech();
    const user = userEvent.setup();
    const onCancel = vi.fn();

    render(<VoiceComposer onCancel={onCancel} />);

    await user.click(screen.getByRole("button", { name: "Start voice input" }));

    act(() => {
      lastInstance?.onresult?.({
        resultIndex: 0,
        results: [{ 0: { transcript: "Draft note" }, isFinal: true }],
      });
    });

    expect(screen.getByText("Draft note")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel voice input" }));

    expect(lastInstance?.abort).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Draft note")).not.toBeInTheDocument();
    expect(screen.getByText("Cancelled. Nothing was sent.")).toBeInTheDocument();
  });

  it("offers Enable microphone action on not-allowed error and retries once granted", async () => {
    installMockSpeech();
    const stopTrack = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop: stopTrack }],
    });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });

    const user = userEvent.setup();
    render(<VoiceComposer autoStart />);

    expect(lastInstance?.start).toHaveBeenCalledTimes(1);

    act(() => {
      lastInstance?.onerror?.({ error: "not-allowed" });
    });

    expect(screen.getByText("Allow microphone access to use voice mode.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Enable microphone" }));

    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(lastInstance?.start).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Listening...")).toBeInTheDocument();
  });

  it("switches Input into VoiceComposer when clicking Voice input and sends spoken message", async () => {
    installMockSpeech();
    const user = userEvent.setup();
    const onSend = vi.fn();

    render(<Input onSend={onSend} />);

    await user.click(screen.getByRole("button", { name: "Voice input" }));

    expect(screen.getByRole("region", { name: "Voice composer" })).toBeInTheDocument();
    expect(lastInstance?.start).toHaveBeenCalledTimes(1);

    act(() => {
      lastInstance?.onresult?.({
        resultIndex: 0,
        results: [{ 0: { transcript: "Explain this article" }, isFinal: true }],
      });
    });

    await user.click(screen.getByRole("button", { name: "Send voice message" }));

    expect(onSend).toHaveBeenCalledWith("Explain this article", true);
    expect(screen.getByPlaceholderText("What do you want to do today?")).toBeInTheDocument();
  });

  it("keeps listening on no-speech, restarts after pauses, and preserves transcript when paused", async () => {
    vi.useFakeTimers();
    const instances: MockRecognition[] = [];
    function FakeSpeechRecognition(): MockRecognition {
      const instance: MockRecognition = {
        continuous: false,
        interimResults: false,
        lang: "",
        onresult: null,
        onerror: null,
        onend: null,
        start: vi.fn(),
        stop: vi.fn(),
        abort: vi.fn(),
      };
      instances.push(instance);
      return instance;
    }
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeSpeechRecognition;

    const onSend = vi.fn();
    render(
      <StrictMode>
        <VoiceComposer autoStart onSend={onSend} />
      </StrictMode>,
    );

    // StrictMode mounts, aborts during simulated unmount, and starts cleanly on remount
    const active = instances[instances.length - 1];
    expect(active.start).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Listening...")).toBeInTheDocument();

    act(() => {
      active.onresult?.({
        resultIndex: 0,
        results: [{ 0: { transcript: "First sentence" }, isFinal: true }],
      });
      active.onerror?.({ error: "no-speech" });
    });

    // Ignored no-speech keeps listening active
    expect(screen.getByText("Listening...")).toBeInTheDocument();
    expect(screen.getByText("First sentence")).toBeInTheDocument();

    // Chrome ends session during pause -> auto-restarts and preserves transcript
    act(() => {
      active.onend?.();
      vi.advanceTimersByTime(160);
    });

    const restarted = instances[instances.length - 1];
    expect(restarted).not.toBe(active);
    expect(restarted.start).toHaveBeenCalledTimes(1);

    act(() => {
      restarted.onresult?.({
        resultIndex: 0,
        results: [{ 0: { transcript: "second part" }, isFinal: true }],
      });
    });

    expect(screen.getByText("First sentence second part")).toBeInTheDocument();

    // Pausing via mic keeps Send arrow visible ("Ready to send")
    act(() => {
      screen.getByRole("button", { name: "Stop listening" }).click();
    });

    expect(screen.getByText("Ready to send")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send voice message" })).toBeInTheDocument();

    act(() => {
      screen.getByRole("button", { name: "Send voice message" }).click();
    });

    expect(onSend).toHaveBeenCalledWith("First sentence second part");
  });
});
