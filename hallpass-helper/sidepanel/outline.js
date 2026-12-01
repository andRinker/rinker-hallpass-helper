// The page outline: a name-free text outline of the open GoGuardian pages, to paste to Claude when the helper gets stuck.
import { allGoGuardianTabs, hostOf, popupWindowIds } from "../lib/tabs.js";
import { $, toast } from "./shared.js";

async function tabHead(tab, popups) {
  const kind = popups.has(tab.windowId) ? "pop-up window" : "browser window";
  return `${hostOf(tab.url)} (${kind}${tab.active ? ", showing" : ", in the background"})`;
}

async function showOutline() {
  const tabs = await allGoGuardianTabs();
  const popups = await popupWindowIds();
  const parts = [];
  for (const tab of tabs) {
    const result = await chrome.tabs.sendMessage(tab.id, { type: "outline" }).catch(() => null);
    parts.push({ head: await tabHead(tab, popups), text: result?.ok ? result.text : null });
  }
  if (!parts.some((p) => p.text)) {
    toast(tabs.length ? "Reload your GoGuardian tabs first." : "Open HallPass first.");
    return;
  }
  const text =
    parts.length === 1
      ? parts[0].text
      : parts.map((p, i) => `===== Page ${i + 1} of ${parts.length}: ${p.head} =====\n${p.text ?? "(the helper can't read this page. Reload it.)"}`).join("\n\n");
  $("outlineText").value = text;
  $("outlineBox").hidden = false;
}

export function initOutline() {
  $("outlineButton").addEventListener("click", showOutline);
  $("closeOutline").addEventListener("click", () => ($("outlineBox").hidden = true));
  $("copyOutline").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("outlineText").value);
    toast("Copied outline to clipboard.");
  });
}
