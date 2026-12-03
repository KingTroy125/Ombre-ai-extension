import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import type { ProcessableMessage } from "@a2ui/web_core";
import { A2uiMessageSurface } from "../components/a2ui/A2uiMessageSurface";
import { Message } from "../components/Message";
import {
  OMBRE_CATALOG_ID,
  buildA2uiUserMessage,
  extractA2uiFromReply,
  extractPlainTextFromA2ui,
  formatA2uiActionPrompt,
} from "../lib/a2ui";
import type { ChatMessage } from "../lib/types";

describe("A2UI reply parsing", () => {
  it("extracts fenced a2ui blocks while preserving surrounding markdown prose", () => {
    const reply = [
      "Here is a summary of this page:",
      "",
      "```a2ui",
      JSON.stringify([
        {
          version: "1.0",
          createSurface: { surfaceId: "s-1", catalogId: OMBRE_CATALOG_ID },
        },
        {
          version: "1.0",
          updateComponents: {
            surfaceId: "s-1",
            components: [
              { id: "root", component: "OmbreCallout", title: "Note", body: "Key takeaway", tone: "accent" },
            ],
          },
        },
      ]),
      "```",
      "",
      "Let me know if you want details.",
    ].join("\n");

    const parsed = extractA2uiFromReply(reply);
    expect(parsed.a2uiMessages).toHaveLength(2);
    expect(parsed.text).toBe("Here is a summary of this page:\n\nLet me know if you want details.");
  });

  it("ignores regular json code blocks and malformed json", () => {
    const reply = [
      "Config example:",
      "```json",
      '{ "name": "ombre-ai", "version": "1.2.1" }',
      "```",
      "```a2ui",
      "{ not valid json",
      "```",
    ].join("\n");

    const parsed = extractA2uiFromReply(reply);
    expect(parsed.a2uiMessages).toEqual([]);
    expect(parsed.text).toBe(reply);
  });

  it("formats action payloads into follow-up chat prompts", () => {
    expect(
      formatA2uiActionPrompt({
        name: "explain_more",
        surfaceId: "s-1",
        sourceComponentId: "btn-1",
        timestamp: "2026-12-03T00:00:00Z",
        context: { prompt: "Explain the architecture section in detail" },
      }),
    ).toBe("Explain the architecture section in detail");

    expect(
      formatA2uiActionPrompt({
        name: "drill_down",
        surfaceId: "s-1",
        sourceComponentId: "btn-2",
        timestamp: "2026-12-03T00:00:00Z",
        context: { label: "Inspect tokens", topic: "globals.css" },
      }),
    ).toBe('Action selected: Inspect tokens\n{"topic":"globals.css"}');
  });

  it("extracts readable text from A2UI payloads and builds A2UI prompt instructions", () => {
    const msgs = [
      { version: "1.0", createSurface: { surfaceId: "s1", catalogId: OMBRE_CATALOG_ID } },
      {
        version: "1.0",
        updateComponents: {
          surfaceId: "s1",
          components: [
            { id: "root", component: "OmbreInsightCard", title: "Cancellation Email", summary: "Hi Customer, your order is cancelled." },
          ],
        },
      },
    ] as unknown as ProcessableMessage[];

    expect(extractPlainTextFromA2ui(msgs)).toBe(
      "Cancellation Email\n\nHi Customer, your order is cancelled.",
    );

    const wrapped = buildA2uiUserMessage("Summarize this page");
    expect(wrapped).toContain(OMBRE_CATALOG_ID);
    expect(wrapped).toContain("```a2ui");
    expect(wrapped).toContain("[User message]\nSummarize this page");
  });
});

describe("A2uiMessageSurface & Message integration", () => {
  it("renders basicCatalog v1.0 surfaces with @path bindings and Markdown", async () => {
    const messages = [
      {
        version: "1.0",
        createSurface: { surfaceId: "basic-s1", catalogId: basicCatalog.id },
      },
      {
        version: "1.0",
        updateComponents: {
          surfaceId: "basic-s1",
          components: [
            { id: "root", component: "Column", children: ["heading", "body"] },
            { id: "heading", component: "Text", text: { "@path": "/title" } },
            { id: "body", component: "Text", text: { "@path": "/body" } },
          ],
        },
      },
      {
        version: "1.0",
        updateDataModel: {
          surfaceId: "basic-s1",
          path: "/",
          value: {
            title: "Hello from A2UI",
            body: "Rendered inside **Ombre AI**.",
          },
        },
      },
    ] as unknown as ProcessableMessage[];

    const { container } = render(<A2uiMessageSurface messages={messages} />);

    // basicCatalog Text portals Ombre's <Markdown /> inside <a2ui-react-markdown>
    await waitFor(() => {
      expect(container.textContent).toContain("Hello from A2UI");
      expect(container.textContent).toContain("Rendered inside Ombre AI.");
      const bold = Array.from(container.querySelectorAll("strong"));
      expect(bold.some((node) => node.textContent === "Ombre AI")).toBe(true);
    });
  });

  it("renders OmbreInsightCard and OmbreCallout and copies card text", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const messages = [
      {
        version: "1.0",
        createSurface: { surfaceId: "ombre-s1", catalogId: OMBRE_CATALOG_ID },
      },
      {
        version: "1.0",
        updateComponents: {
          surfaceId: "ombre-s1",
          components: [
            { id: "root", component: "Column", children: ["card", "callout"] },
            {
              id: "card",
              component: "OmbreInsightCard",
              title: "Page Highlights",
              summary: "Summarized from the active tab.",
              badge: "Toqan",
              allowCopy: true,
              actionLabel: "Ask follow-up",
              onAction: {
                event: {
                  name: "follow_up",
                  context: { prompt: "Give me 3 action items from this page" },
                },
              },
            },
            {
              id: "callout",
              component: "OmbreCallout",
              title: "Security",
              body: "Declarative JSON only — no scripts executed.",
              tone: "accent",
            },
          ],
        },
      },
    ] as unknown as ProcessableMessage[];

    render(<A2uiMessageSurface messages={messages} onAction={onAction} />);

    expect(await screen.findByText("Page Highlights")).toBeInTheDocument();
    expect(screen.getByText("Toqan")).toBeInTheDocument();
    expect(screen.getByText("Declarative JSON only — no scripts executed.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        "Page Highlights\n\nSummarized from the active tab.",
      );
    });
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ask follow-up" }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0][0]).toMatchObject({
      name: "follow_up",
      context: { prompt: "Give me 3 action items from this page" },
    });
  });

  it("renders mixed markdown and A2UI surfaces inside Message", async () => {
    const user = userEvent.setup();
    const onA2uiAction = vi.fn();

    const msg: ChatMessage = {
      id: "msg-1",
      role: "assistant",
      createdAt: Date.now(),
      content: [
        "Introductory markdown reply.",
        "",
        "```a2ui",
        JSON.stringify([
          {
            version: "1.0",
            createSurface: { surfaceId: "msg-s1", catalogId: OMBRE_CATALOG_ID },
          },
          {
            version: "1.0",
            updateComponents: {
              surfaceId: "msg-s1",
              components: [
                {
                  id: "root",
                  component: "OmbreInsightCard",
                  title: "Interactive Card",
                  summary: "Click below to continue.",
                  actionLabel: "Continue",
                  onAction: {
                    event: { name: "continue", context: { prompt: "Continue analysis" } },
                  },
                },
              ],
            },
          },
        ]),
        "```",
      ].join("\n"),
    };

    render(<Message message={msg} onA2uiAction={onA2uiAction} />);

    expect(screen.getByText("Introductory markdown reply.")).toBeInTheDocument();
    expect(await screen.findByText("Interactive Card")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(onA2uiAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "continue",
        context: { prompt: "Continue analysis" },
      }),
    );
  });
});
