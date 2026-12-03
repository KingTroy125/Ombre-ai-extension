import { useState } from "react";
import { Check, Eye, EyeOff, Key, Sparkles, Stickynote } from "reicon-react";
import { useSettings } from "../hooks/useSettings";

export function Settings() {
  const { settings, update, loaded } = useSettings();
  const [showKey, setShowKey] = useState(false);
  const [saved, setSaved] = useState(false);

  const flashSaved = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 1200);
  };

  if (!loaded) {
    return <div className="p-6 text-[13px] text-muted-foreground">Loading settings…</div>;
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-5 p-6">
      <div>
        <h1 className="text-[16px] font-semibold text-foreground">Ombre AI settings</h1>
        <p className="mt-1 text-[12.5px] text-muted-foreground">
          Add your Toqan API key to start chatting from the popup, side panel, and page context menu.
        </p>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-foreground">
          <Key size={13} className="feather" /> API key
        </span>
        <div className="relative">
          <input
            type={showKey ? "text" : "password"}
            value={settings.apiKey}
            onChange={(e) => update({ apiKey: e.target.value })}
            onBlur={flashSaved}
            placeholder="sk-…"
            autoFocus
            className="focus-ring w-full rounded-lg border border-input bg-card px-3 py-2 pr-9 text-[13px] text-foreground placeholder:text-muted-foreground"
          />
          <button
            type="button"
            onClick={() => setShowKey((v) => !v)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            {showKey ? <EyeOff size={14} className="feather" /> : <Eye size={14} className="feather" />}
          </button>
        </div>
      </label>

      <div
        className={`flex items-center gap-1.5 text-[12px] text-primary transition-opacity duration-300 ${
          saved ? "opacity-100" : "opacity-0"
        }`}
      >
        <Check size={13} className="feather" /> Saved
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Stickynote size={14} className="text-muted-foreground" />
            <div>
              <div className="text-[13px] font-medium text-foreground">Ask Ombre Quick Notes</div>
              <div className="text-[11.5px] leading-[1.4] text-muted-foreground">
                Show the floating quick-notes bar at the bottom of every page
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.quickNotesEnabled}
            aria-label="Toggle Ask Ombre Quick Notes"
            onClick={() => {
              update({ quickNotesEnabled: !settings.quickNotesEnabled });
              flashSaved();
            }}
            className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full border transition-colors ${
              settings.quickNotesEnabled ? "bg-primary border-primary" : "bg-muted border-input"
            }`}
          >
            <span
              className={`inline-block h-[16px] w-[16px] rounded-full bg-white shadow transition-transform ${
                settings.quickNotesEnabled ? "translate-x-[18px]" : "translate-x-[3px]"
              }`}
            />
          </button>
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-4 border-t border-border pt-3.5">
          <div className="flex items-center gap-2">
            <Sparkles size={14} className="feather text-primary" />
            <div>
              <div className="text-[13px] font-medium text-foreground">Rich A2UI replies</div>
              <div className="text-[11.5px] leading-[1.4] text-muted-foreground">
                Ask Ombre AI to return interactive cards and actions in chat
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.a2uiEnabled}
            aria-label="Toggle Rich A2UI replies"
            onClick={() => {
              update({ a2uiEnabled: !settings.a2uiEnabled });
              flashSaved();
            }}
            className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full border transition-colors ${
              settings.a2uiEnabled ? "bg-primary border-primary" : "bg-muted border-input"
            }`}
          >
            <span
              className={`inline-block h-[16px] w-[16px] rounded-full bg-white shadow transition-transform ${
                settings.a2uiEnabled ? "translate-x-[18px]" : "translate-x-[3px]"
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
}
