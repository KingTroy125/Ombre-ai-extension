import { useState } from "react";
import { z } from "zod";
import { createComponentImplementation } from "@a2ui/react";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { CommonSchemas } from "@a2ui/web_core/v1_0";
import { AlertTriangle, Check, Copy, InfoCircle, Sparkles } from "reicon-react";
import { OMBRE_CATALOG_ID } from "../../lib/a2ui";
import { cn } from "../../lib/utils";

export const OmbreInsightCardApi = {
  name: "OmbreInsightCard",
  schema: z.object({
    title: CommonSchemas.DynamicString,
    summary: CommonSchemas.DynamicString,
    badge: CommonSchemas.DynamicString.optional(),
    actionLabel: CommonSchemas.DynamicString.optional(),
    onAction: CommonSchemas.Action.optional(),
    allowCopy: CommonSchemas.DynamicBoolean.optional(),
    accessibility: CommonSchemas.AccessibilityAttributes.optional(),
  }),
};

export const OmbreInsightCard = createComponentImplementation(
  OmbreInsightCardApi,
  ({ props }) => {
    const [copied, setCopied] = useState(false);

    const handleCopy = async () => {
      const body = [props.title, props.summary].filter(Boolean).join("\n\n").trim();
      if (!body) return;
      try {
        await navigator.clipboard.writeText(body);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      } catch {
        // Clipboard write failure — ignore in extension UI
      }
    };

    return (
      <div className="flex w-full min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface/80 p-3 shadow-hairline">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px] font-semibold text-foreground">
            <Sparkles size={14} className="feather shrink-0 text-primary" />
            <span className="break-words">{props.title}</span>
          </div>
          {props.badge && (
            <span className="shrink-0 rounded-full border border-primary/30 bg-primary/15 px-2 py-0.5 text-[10.5px] font-medium text-primary">
              {props.badge}
            </span>
          )}
        </div>

        <p className="min-w-0 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-secondary-foreground">
          {props.summary}
        </p>

        {(props.onAction || props.allowCopy) && (
          <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
            {props.allowCopy && (
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="focus-ring inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-secondary px-2.5 py-1.5 text-[12px] font-medium text-secondary-foreground transition-colors hover:bg-hover-2 hover:text-foreground sm:w-auto"
              >
                {copied ? (
                  <Check size={12} className="feather text-emerald-400" />
                ) : (
                  <Copy size={12} className="feather" />
                )}
                {copied ? "Copied" : "Copy"}
              </button>
            )}

            {props.onAction && props.actionLabel && (
              <button
                type="button"
                onClick={() => void props.onAction?.()}
                className="focus-ring inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[12px] font-medium text-primary-foreground transition-colors hover:brightness-110 sm:w-auto"
              >
                {props.actionLabel}
              </button>
            )}
          </div>
        )}
      </div>
    );
  },
);

const CALLOUT_TONES = {
  accent: {
    container: "border-primary/35 bg-primary/10 text-foreground",
    iconColor: "text-primary",
    Icon: Sparkles,
  },
  info: {
    container: "border-border bg-secondary/70 text-secondary-foreground",
    iconColor: "text-muted-foreground",
    Icon: InfoCircle,
  },
  warning: {
    container: "border-amber-500/35 bg-amber-500/10 text-foreground",
    iconColor: "text-amber-400",
    Icon: AlertTriangle,
  },
  error: {
    container: "border-destructive/40 bg-destructive/10 text-destructive-foreground",
    iconColor: "text-[#ff8a8f]",
    Icon: AlertTriangle,
  },
} as const;

type CalloutTone = keyof typeof CALLOUT_TONES;

function resolveCalloutTone(tone?: string): CalloutTone {
  if (tone && tone in CALLOUT_TONES) {
    return tone as CalloutTone;
  }
  return "info";
}

export const OmbreCalloutApi = {
  name: "OmbreCallout",
  schema: z.object({
    title: CommonSchemas.DynamicString.optional(),
    body: CommonSchemas.DynamicString,
    tone: CommonSchemas.DynamicString.optional(),
    accessibility: CommonSchemas.AccessibilityAttributes.optional(),
  }),
};

export const OmbreCallout = createComponentImplementation(
  OmbreCalloutApi,
  ({ props }) => {
    const tone = CALLOUT_TONES[resolveCalloutTone(props.tone)];
    const ToneIcon = tone.Icon;

    return (
      <div
        className={cn(
          "flex w-full min-w-0 items-start gap-2 rounded-xl border px-3 py-2.5 text-[13px] leading-relaxed",
          tone.container,
        )}
      >
        <ToneIcon size={14} className={cn("feather mt-0.5 shrink-0", tone.iconColor)} />
        <div className="min-w-0 flex-1 break-words">
          {props.title && (
            <div className="mb-0.5 text-[12.5px] font-semibold text-foreground">
              {props.title}
            </div>
          )}
          <p className="whitespace-pre-wrap">{props.body}</p>
        </div>
      </div>
    );
  },
);

export const ombreCatalog = basicCatalog.derive({
  catalogId: OMBRE_CATALOG_ID,
  components: [
    ...basicCatalog.components.keys(),
    OmbreInsightCard,
    OmbreCallout,
  ],
});
