import { useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ChatMessage, Conversation, RuntimeEvent } from "../lib/types";
import { Message } from "../components/Message";
import { Chat } from "../components/Chat";

let runtimeListener: ((event: RuntimeEvent) => void) | null = null;
const mockSendChat = vi.fn().mockResolvedValue(undefined);
const mockStopChat = vi.fn();

vi.mock("../api/toqan", () => ({
  sendChat: (...args: unknown[]) => mockSendChat(...args),
  stopChat: (...args: unknown[]) => mockStopChat(...args),
  onRuntimeEvent: (handler: (event: RuntimeEvent) => void) => {
    runtimeListener = handler;
    return () => {
      if (runtimeListener === handler) runtimeListener = null;
    };
  },
  getPageContent: vi.fn().mockResolvedValue({ success: false, error: "Not in extension" }),
}));

describe("User message edit & resend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runtimeListener = null;
    Element.prototype.scrollTo = vi.fn();
  });

  it("hides edit button when canEdit is false and toggles inline editor when canEdit is true", async () => {
    const user = userEvent.setup();
    const userMsg: ChatMessage = {
      id: "u1",
      role: "user",
      content: "Original question",
      createdAt: 1000,
    };

    const { rerender } = render(<Message message={userMsg} canEdit={false} />);
    expect(screen.queryByRole("button", { name: "Edit message" })).not.toBeInTheDocument();

    const onStartEdit = vi.fn();
    const onCancelEdit = vi.fn();
    const onSaveEdit = vi.fn();

    rerender(
      <Message
        message={userMsg}
        canEdit={true}
        isEditing={false}
        onStartEdit={onStartEdit}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit message" }));
    expect(onStartEdit).toHaveBeenCalledWith("u1");

    rerender(
      <Message
        message={userMsg}
        canEdit={true}
        isEditing={true}
        onCancelEdit={onCancelEdit}
        onSaveEdit={onSaveEdit}
      />,
    );

    const textarea = screen.getByLabelText("Edit message text");
    expect(textarea).toHaveValue("Original question");

    await user.clear(textarea);
    expect(screen.getByRole("button", { name: "Resend" })).toBeDisabled();

    await user.type(textarea, "Updated question");
    await user.click(screen.getByRole("button", { name: "Resend" }));
    expect(onSaveEdit).toHaveBeenCalledWith("u1", "Updated question");

    await user.keyboard("{Escape}");
    expect(onCancelEdit).toHaveBeenCalledTimes(1);
  });

  it("edits a sent message in Chat after bot finishes, truncates old reply, and resends", async () => {
    const user = userEvent.setup();

    function ChatHarness() {
      const [convo, setConvo] = useState<Conversation>({
        id: "c1",
        title: "Original prompt",
        createdAt: 1000,
        updatedAt: 2000,
        messages: [
          { id: "u1", role: "user", content: "Original prompt", createdAt: 1000 },
          { id: "a1", role: "assistant", content: "First bot reply", createdAt: 2000 },
        ],
      });

      return (
        <Chat
          conversation={convo}
          onUpdateConversation={(_id, patch) =>
            setConvo((prev) => ({ ...prev, ...patch }))
          }
          onEnsureConversation={() => convo}
        />
      );
    }

    render(<ChatHarness />);

    expect(screen.getByText("Original prompt")).toBeInTheDocument();
    expect(screen.getByText("First bot reply")).toBeInTheDocument();

    // Bot is done -> user can edit their sent message
    await user.click(screen.getByRole("button", { name: "Edit message" }));
    const textarea = screen.getByLabelText("Edit message text");
    await user.clear(textarea);
    await user.type(textarea, "Edited prompt{Enter}");

    // Old bot reply is removed, edited prompt is shown, and sendChat was called
    expect(screen.queryByText("First bot reply")).not.toBeInTheDocument();
    expect(screen.getByText("Edited prompt")).toBeInTheDocument();

    await waitFor(() => {
      expect(mockSendChat).toHaveBeenCalledTimes(1);
    });

    const [sentMessages, sentConvoId, requestId] = mockSendChat.mock.calls[0] as [
      ChatMessage[],
      string,
      string,
    ];
    expect(sentConvoId).toBe("c1");
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0].content).toBe("Edited prompt");

    // While bot is thinking, Edit button is hidden
    expect(screen.queryByRole("button", { name: "Edit message" })).not.toBeInTheDocument();

    // Bot finishes replying -> new reply renders and Edit button returns
    act(() => {
      runtimeListener?.({
        type: "TOQAN_REPLY",
        reply: "Updated bot reply",
        conversationId: "c1",
        requestId,
      });
    });

    expect(await screen.findByText("Updated bot reply")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit message" })).toBeInTheDocument();
  });
});
