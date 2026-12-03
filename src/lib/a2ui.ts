import type { ActionPayload, ProcessableMessage } from "@a2ui/web_core";

export const OMBRE_CATALOG_ID = "https://ombre.local/catalogs/v1.json";

const A2UI_ENVELOPE_KEYS = [
  "createSurface",
  "updateComponents",
  "updateDataModel",
  "deleteSurface",
  // Legacy v0.8 keys supported by MessageProcessor for backward compatibility
  "beginRendering",
  "surfaceUpdate",
  "dataModelUpdate",
] as const;

const FENCED_A2UI_BLOCK_RE = /```(a2ui|json)\s*\r?\n([\s\S]*?)```/gi;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Returns true if a parsed JSON value looks like a single A2UI protocol envelope. */
export function isA2uiMessage(value: unknown): value is ProcessableMessage {
  if (!isPlainObject(value)) return false;
  return A2UI_ENVELOPE_KEYS.some((key) => isPlainObject(value[key]));
}

/** Normalizes a parsed JSON payload (single message, array, or `{ messages }`) into A2UI messages. */
export function normalizeA2uiPayload(parsed: unknown): ProcessableMessage[] | null {
  if (isA2uiMessage(parsed)) {
    return [parsed];
  }

  if (Array.isArray(parsed) && parsed.length > 0 && parsed.every(isA2uiMessage)) {
    return parsed;
  }

  if (
    isPlainObject(parsed) &&
    Array.isArray(parsed.messages) &&
    parsed.messages.length > 0 &&
    parsed.messages.every(isA2uiMessage)
  ) {
    return parsed.messages;
  }

  return null;
}

function tryParseA2uiJson(raw: string): ProcessableMessage[] | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;

  try {
    const parsed: unknown = JSON.parse(trimmed);
    return normalizeA2uiPayload(parsed);
  } catch {
    return null;
  }
}

export interface ExtractedA2uiReply {
  /** Remaining Markdown prose after stripping valid A2UI payload blocks. */
  text: string;
  /** Validated A2UI protocol messages extracted from the reply. */
  a2uiMessages: ProcessableMessage[];
}

/**
 * Extracts A2UI protocol messages from an assistant reply (either a raw JSON
 * payload or fenced ```` ```a2ui ```` / ```` ```json ```` blocks) while leaving
 * regular Markdown prose and non-A2UI code blocks intact.
 */
export function extractA2uiFromReply(raw: string): ExtractedA2uiReply {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { text: "", a2uiMessages: [] };
  }

  const direct = tryParseA2uiJson(trimmed);
  if (direct) {
    return { text: "", a2uiMessages: direct };
  }

  const extracted: ProcessableMessage[] = [];
  const textParts: string[] = [];
  let lastIndex = 0;

  FENCED_A2UI_BLOCK_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FENCED_A2UI_BLOCK_RE.exec(raw)) !== null) {
    const [fullMatch, , body] = match;
    const parsed = tryParseA2uiJson(body);
    if (!parsed) {
      continue;
    }

    textParts.push(raw.slice(lastIndex, match.index));
    extracted.push(...parsed);
    lastIndex = match.index + fullMatch.length;
  }

  if (extracted.length === 0) {
    return { text: raw, a2uiMessages: [] };
  }

  textParts.push(raw.slice(lastIndex));
  const cleanedText = textParts
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { text: cleanedText, a2uiMessages: extracted };
}

/** Formats an interactive A2UI surface action into a readable follow-up chat prompt. */
export function formatA2uiActionPrompt(action: ActionPayload): string {
  const ctx = action.context ?? {};
  if (typeof ctx.prompt === "string" && ctx.prompt.trim()) {
    return ctx.prompt.trim();
  }

  const label = typeof ctx.label === "string" && ctx.label.trim() ? ctx.label.trim() : action.name;
  const entries = Object.entries(ctx).filter(([key]) => key !== "prompt" && key !== "label");
  if (entries.length === 0) {
    return action.userMessage?.trim() || `Action selected: ${label}`;
  }

  return `${action.userMessage?.trim() || `Action selected: ${label}`}\n${JSON.stringify(Object.fromEntries(entries))}`;
}

/** Extracts readable plain text from A2UI messages for Copy fallbacks. */
export function extractPlainTextFromA2ui(messages: ProcessableMessage[]): string {
  const lines: string[] = [];
  for (const msg of messages) {
    if (!isPlainObject(msg) || !("updateComponents" in msg)) continue;
    const updateComponents = msg.updateComponents;
    if (isPlainObject(updateComponents) && Array.isArray(updateComponents.components)) {
      for (const comp of updateComponents.components) {
        if (!isPlainObject(comp)) continue;
        for (const field of ["title", "summary", "body", "text", "label"] as const) {
          const val = comp[field];
          if (typeof val === "string" && val.trim()) {
            lines.push(val.trim());
          }
        }
      }
    }
  }
  return lines.join("\n\n").trim();
}

const A2UI_SYSTEM_INSTRUCTION = `[Ombre UI capability]
You are replying inside Ombre AI's React chat panel, which supports A2UI v1.0 rich UI cards.
When a structured card, summary, draft (e.g. email/message), checklist, comparison, or interactive follow-up would help the user, include ONE fenced \`\`\`a2ui JSON array block using catalogId "${OMBRE_CATALOG_ID}".
Do not duplicate the card text in markdown outside the block (a short 1-line intro is fine). Skip A2UI only if the user explicitly asks for raw plain text or code only.

Schema & components:
- Root component id MUST be "root".
- Custom components:
  - "OmbreInsightCard": { "id": "root", "component": "OmbreInsightCard", "title": string, "summary": string, "badge"?: string, "allowCopy"?: boolean, "actionLabel"?: string, "onAction"?: { "event": { "name": string, "context": { "prompt": string } } } }
  - "OmbreCallout": { "id": "...", "component": "OmbreCallout", "title"?: string, "body": string, "tone"?: "accent"|"info"|"warning"|"error" }
- Basic v1.0 layout/content components also available: Column, Row, Text, Button, Divider, List, Card.
- Prefer allowCopy for draft/email/summary cards so the user can copy text; do not emit save-to-notes actions.

Minimal example:
\`\`\`a2ui
[
  { "version": "1.0", "createSurface": { "surfaceId": "reply-1", "catalogId": "${OMBRE_CATALOG_ID}" } },
  { "version": "1.0", "updateComponents": { "surfaceId": "reply-1", "components": [
    { "id": "root", "component": "OmbreInsightCard", "title": "Summary", "summary": "...", "badge": "Ombre", "allowCopy": true, "actionLabel": "Shorten", "onAction": { "event": { "name": "shorten", "context": { "prompt": "Make this shorter" } } } }
  ] } }
]
\`\`\``;

/** Appends Ombre's A2UI v1.0 catalog guidance for Toqan calls originating from React surfaces. */
export function buildA2uiUserMessage(userMessage: string): string {
  return `${A2UI_SYSTEM_INSTRUCTION}\n\n[User message]\n${userMessage}`;
}
