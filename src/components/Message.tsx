import { lazy, Suspense, useMemo, useState } from "react";
import type { ActionPayload, ProcessableMessage } from "@a2ui/web_core";
import { AlertTriangle, Check, Copy, NoteAdd, ThumbsDown, ThumbsUp, User } from "reicon-react";
import type { ChatMessage } from "../lib/types";
import { extractA2uiFromReply, extractPlainTextFromA2ui, isA2uiMessage } from "../lib/a2ui";
import { createNote, loadNotes, noteTitleFrom, saveNotes } from "../lib/notes";
import { Markdown } from "./Markdown";
import { ThinkingIndicator } from "./ThinkingIndicator";
import { cn, formatTime, stripMarkdown } from "../lib/utils";
import avatarUrl from "../assets/avatar.svg";

const A2uiMessageSurface = lazy(() =>
  import("./a2ui/A2uiMessageSurface").then((m) => ({ default: m.A2uiMessageSurface })),
);

function AssistantAvatar() {
  return (
    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden">
      <img src={avatarUrl} alt="Ombre AI" className="h-full w-full" draggable={false} />
    </div>
  );
}

interface MessageProps {
  message: ChatMessage;
  onRate?: (messageId: string, rating: "up" | "down") => void;
  onA2uiAction?: (action: ActionPayload) => void;
}

export function Message({ message, onRate, onA2uiAction }: MessageProps) {
  const isUser = message.role === "user";
  const isError = !!message.error;
  const [copied, setCopied] = useState(false);
  const [savedToNotes, setSavedToNotes] = useState(false);

  const { text: assistantText, a2uiMessages } = useMemo(() => {
    if (isUser || isError) {
      return { text: message.content, a2uiMessages: [] as ProcessableMessage[] };
    }
    const extracted = extractA2uiFromReply(message.content);
    const attached = Array.isArray(message.a2uiMessages)
      ? message.a2uiMessages.filter(isA2uiMessage)
      : [];
    return {
      text: extracted.text,
      a2uiMessages: [...extracted.a2uiMessages, ...attached],
    };
  }, [isUser, isError, message.content, message.a2uiMessages]);

  const cleanSource =
    assistantText ||
    (a2uiMessages.length > 0 ? extractPlainTextFromA2ui(a2uiMessages) : "") ||
    message.content;

  const handleCopy = async () => {
    const clean = stripMarkdown(cleanSource);
    try {
      await navigator.clipboard.writeText(clean);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard write failure fallback
    }
  };

  const handleSaveNote = async () => {
    const clean = stripMarkdown(cleanSource).trim();
    if (!clean) return;
    const existing = await loadNotes();
    const title = `AI Response: ${noteTitleFrom(clean)}`;
    const note = createNote(clean, title);
    await saveNotes([note, ...existing]);
    setSavedToNotes(true);
    setTimeout(() => setSavedToNotes(false), 1500);
  };

  const handleRate = (rating: "up" | "down") => {
    onRate?.(message.id, rating);
  };

  return (
    <div
      className={cn(
        "flex gap-2.5 animate-fade-in",
        isUser ? "flex-row-reverse" : "flex-row"
      )}
    >
      {isUser ? (
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
          <User size={14} className="feather" />
        </div>
      ) : (
        <AssistantAvatar />
      )}

      <div
        className={cn(
          "flex min-w-0 flex-col gap-1",
          isUser ? "max-w-[82%] items-end" : "w-full max-w-[min(100%,36rem)] items-start",
        )}
      >
        <div
          className={cn(
            "w-full min-w-0 rounded-2xl px-3.5 py-2.5",
            isUser
              ? "rounded-tr-sm bg-primary text-primary-foreground"
              : "rounded-tl-sm bg-card text-card-foreground",
            isError && "border border-destructive/40 bg-destructive/10 text-destructive-foreground"
          )}
        >
          {isError && (
            <div className="mb-1 flex items-center gap-1.5 text-[12px] font-medium text-[#ff8a8f]">
              <AlertTriangle size={13} className="feather" />
              Something went wrong
            </div>
          )}
          {isUser ? (
            <p className="whitespace-pre-wrap text-[14px] leading-relaxed">{message.content}</p>
          ) : (
            <>
              {(assistantText || a2uiMessages.length === 0) && (
                <Markdown content={assistantText || message.content} />
              )}
              {a2uiMessages.length > 0 && (
                <Suspense fallback={null}>
                  <A2uiMessageSurface
                    messages={a2uiMessages}
                    onAction={onA2uiAction}
                    className={assistantText ? "mt-2.5" : undefined}
                  />
                </Suspense>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-2 px-1">
          <span className="text-[10.5px] text-muted-foreground">{formatTime(message.createdAt)}</span>

          {!isUser && !isError && (
            <div className="flex items-center gap-0.5">
              <button
                onClick={handleCopy}
                title={copied ? "Copied" : "Copy"}
                className="focus-ring flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                {copied ? <Check size={11} className="feather" /> : <Copy size={11} className="feather" />}
              </button>
              <button
                onClick={handleSaveNote}
                title={savedToNotes ? "Saved to Notes!" : "Save to Notes"}
                className="focus-ring flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                {savedToNotes ? (
                  <Check size={11} className="feather text-emerald-400" />
                ) : (
                  <NoteAdd size={11} className="feather" />
                )}
              </button>
              <button
                onClick={() => handleRate("up")}
                title="Good response"
                className={cn(
                  "focus-ring flex h-5 w-5 items-center justify-center rounded transition-colors hover:bg-secondary",
                  message.rating === "up" ? "text-primary" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <ThumbsUp size={11} className="feather" weight={message.rating === "up" ? "Filled" : "Outline"} />
              </button>
              <button
                onClick={() => handleRate("down")}
                title="Bad response"
                className={cn(
                  "focus-ring flex h-5 w-5 items-center justify-center rounded transition-colors hover:bg-secondary",
                  message.rating === "down" ? "text-destructive" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <ThumbsDown size={11} className="feather" weight={message.rating === "down" ? "Filled" : "Outline"} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ThinkingBubble({ note }: { note?: string | null }) {
  const words = note ? [note] : ["Thinking", "Reasoning", "Considering"];
  return (
    <div className="flex animate-fade-in gap-2.5">
      <AssistantAvatar />
      <div className="flex flex-col gap-1">
        <div className="flex items-center rounded-2xl rounded-tl-sm bg-card px-3.5 py-3">
          <ThinkingIndicator words={words} />
        </div>
      </div>
    </div>
  );
}
