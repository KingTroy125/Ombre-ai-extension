export type MicPermissionState = "granted" | "denied" | "prompt" | "unknown";

/**
 * Returns true when running inside a Chrome extension overlay (side panel or
 * toolbar popup), where Chrome suppresses permission infobars and rejects
 * first-run microphone requests with `not-allowed`.
 */
export function isExtensionOverlaySurface(): boolean {
  if (typeof chrome === "undefined" || !chrome.runtime?.id) return false;
  const path = window.location.pathname.toLowerCase();
  return path.endsWith("sidepanel.html") || path.endsWith("index.html");
}

export async function getMicrophonePermissionState(): Promise<MicPermissionState> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return "unknown";
  }
  try {
    const status = await navigator.permissions.query({
      name: "microphone" as PermissionName,
    });
    if (status.state === "granted" || status.state === "denied" || status.state === "prompt") {
      return status.state;
    }
    return "unknown";
  } catch {
    return "unknown";
  }
}

export async function requestMicrophoneAccess(): Promise<"granted" | "denied" | "unavailable"> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return "unavailable";
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const track of stream.getTracks()) {
      track.stop();
    }
    return "granted";
  } catch {
    return "denied";
  }
}

/**
 * Opens the extension's Options page in a full browser tab so Chrome can
 * display the native Allow Microphone permission prompt for the extension origin.
 */
export async function openMicrophoneSetupTab(): Promise<boolean> {
  if (typeof chrome !== "undefined" && chrome.runtime?.getURL) {
    const url = chrome.runtime.getURL("options.html?mic=1");
    if (chrome.tabs?.create) {
      try {
        await chrome.tabs.create({ url });
        return true;
      } catch {
        // Fall back to openOptionsPage / window.open below
      }
    }
    if (chrome.runtime.openOptionsPage) {
      try {
        await chrome.runtime.openOptionsPage();
        return true;
      } catch {
        // Fall back to window.open below
      }
    }
    window.open(url, "_blank", "noopener,noreferrer");
    return true;
  }
  return false;
}
