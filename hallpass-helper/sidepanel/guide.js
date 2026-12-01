// The setup guide card: shows which GoGuardian pages the helper can see and the next step to do.
import { guide } from "../lib/guide.js";
import { METHODS, chosenLane } from "../lib/methods.js";
import { saveSettings } from "../lib/storage.js";
import { allGoGuardianTabs, pageKind, popupWindowIds } from "../lib/tabs.js";
import { $, h } from "./shared.js";

const PAGE_STATE = { ready: "✓ Helper can see it", stale: "Reload it so the helper can see it", closed: "Not open", off: "Asleep: not the way you picked" };
let expanded = null; // null: follow the setup progress. true/false: the teacher chose.
let lastComplete = null;
let wired = false;

async function scanPages() {
  const pages = { hallpass: "closed", home: "closed", create: "closed" };
  const popups = await popupWindowIds();
  for (const tab of await allGoGuardianTabs()) {
    const kind = pageKind(tab, popups);
    const pong = await chrome.tabs.sendMessage(tab.id, { type: "ping" }).catch(() => null);
    if (pong?.ok) pages[kind] = "ready";
    else if (pages[kind] === "closed") pages[kind] = "stale";
  }
  return pages;
}

let latest = 0;

export async function renderGuide(settings, teaching) {
  if (!settings) return;
  const ticket = ++latest;
  const g = guide({ settings, pages: await scanPages(), teaching });
  if (ticket !== latest) return; // a newer render started while this one was looking at the pages
  // Remember that a student has been sent, so step 3 stays ticked even if the history is cleared later.
  if (g.sentStudent && !settings.sentStudent) saveSettings({ sentStudent: true }).catch(() => {});
  const setup = $("setup");
  // Open while setting up, fold away once it's done. Once the teacher opens or closes it, that sticks.
  if (!wired) {
    wired = true;
    // The click lands before the panel flips, so the teacher's choice is the opposite of how it is now.
    setup.querySelector("summary").addEventListener("click", () => (expanded = !setup.open));
  }
  if (expanded === null && g.complete !== lastComplete) setup.open = !g.complete;
  lastComplete = g.complete;
  const way = METHODS.find((m) => m.kind === chosenLane(settings))?.short;
  $("setupSummary").textContent = g.complete ? `Setup and help${way ? ` · ${way}` : ""}` : `Getting set up (${g.doneCount} of ${g.steps.length})`;

  const body = h(
    "div",
    { class: "guide-body" },
    h("h3", {}, "Pages the helper can see"),
    h(
      "ul",
      { class: "guide-pages" },
      g.pages.map((p) => h("li", { "data-state": p.state }, h("strong", {}, p.label), h("span", {}, PAGE_STATE[p.state]))),
    ),
    h("h3", {}, g.complete ? "All set up" : `Setup: ${g.doneCount} of ${g.steps.length} done`),
    h(
      "ol",
      { class: "guide-steps" },
      g.steps.map((s) =>
        h(
          "li",
          { class: s.done ? "done" : s.active ? "active" : "later" },
          h("div", { class: "guide-title" }, `${s.done ? "✓ " : ""}${s.title}`),
          s.active ? h("ul", {}, s.lines.map((line) => h("li", {}, line))) : null,
        ),
      ),
    ),
    h(
      "div",
      { class: "guide-stuck" },
      h("h3", {}, "Stuck? Send Claude what the helper sees"),
      h(
        "ol",
        {},
        h("li", {}, "Open the page that's giving trouble. For the Create Pass window, click Create Pass first so it's open."),
        h("li", {}, "Click Copy outline of open GoGuardian pages at the bottom of this panel."),
        h("li", {}, "Look it over (names are hidden), click Copy, and paste it into your chat with Claude."),
      ),
    ),
  );

  $("guide").replaceChildren(body);
}
