import { useEffect, useRef, useState } from "react";
import { A2uiSurface, MarkdownComponentContext } from "@a2ui/react";
import { injectStyles } from "@a2ui/react/styles";
import { MessageProcessor, type ActionPayload, type ProcessableMessage } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { basicCatalog as basicCatalogV09 } from "@a2ui/web_core/v0_9/basic_catalog";
import { cn } from "../../lib/utils";
import { Markdown } from "../Markdown";
import { ombreCatalog } from "./ombreCatalog";

const OmbreMarkdown = ({ markdown }: { markdown: string }) => (
  <Markdown content={markdown} />
);

interface A2uiMessageSurfaceProps {
  messages: ProcessableMessage[];
  onAction?: (action: ActionPayload) => void;
  className?: string;
}

export function A2uiMessageSurface({
  messages,
  onAction,
  className,
}: A2uiMessageSurfaceProps) {
  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;

  const [processor] = useState(
    () =>
      new MessageProcessor(
        [ombreCatalog, basicCatalog, basicCatalogV09],
        async (action) => {
          if (action.name === "ombre.copy") {
            const raw =
              action.context?.content ??
              action.context?.text ??
              action.context?.summary ??
              action.context?.title;
            if (typeof raw === "string" && raw.trim()) {
              try {
                await navigator.clipboard.writeText(raw.trim());
              } catch {
                // Clipboard write failure — ignore in extension UI
              }
              return;
            }
          }
          onActionRef.current?.(action);
        },
        {
          reportErrorsOnly: true,
          errorHandler: (err) => {
            console.warn("[Ombre A2UI] Surface message error:", err);
          },
        },
      ),
  );

  const [surfaces, setSurfaces] = useState(() =>
    Array.from(processor.model.surfacesMap.values()),
  );

  useEffect(() => {
    injectStyles();
  }, []);

  useEffect(() => {
    const sync = () => setSurfaces(Array.from(processor.model.surfacesMap.values()));
    const createdSub = processor.onSurfaceCreated(sync);
    const deletedSub = processor.onSurfaceDeleted(sync);
    sync();

    return () => {
      createdSub.unsubscribe();
      deletedSub.unsubscribe();
    };
  }, [processor]);

  useEffect(() => {
    if (messages.length === 0) return;
    try {
      processor.processMessages(messages);
      setSurfaces(Array.from(processor.model.surfacesMap.values()));
    } catch (err) {
      console.warn("[Ombre A2UI] Could not process A2UI messages:", err);
    }
  }, [processor, messages]);

  if (surfaces.length === 0) return null;

  return (
    <MarkdownComponentContext.Provider value={OmbreMarkdown}>
      <div className={cn("a2ui-dark chat-enter flex w-full min-w-0 flex-col gap-2.5", className)}>
        {surfaces.map((surface) => (
          <div key={surface.id} className="a2ui-surface-host w-full min-w-0 overflow-hidden">
            <A2uiSurface surface={surface} />
          </div>
        ))}
      </div>
    </MarkdownComponentContext.Provider>
  );
}
