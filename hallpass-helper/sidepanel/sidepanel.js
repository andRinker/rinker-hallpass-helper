import { HALLPASS_URL, loadSettings, saveSettings } from "../lib/storage.js";
import { alreadyListed, queueEntry, studentFromText, suggestions } from "../lib/queue.js";
import { allGoGuardianTabs, capitalize, hostOf, isGoGuardianHost } from "../lib/tabs.js";
import { METHODS, SEND_ORDER, chosenLane, endMethods, makeMethods, method, methodPlace, openerPlace } from "../lib/methods.js";
import { $, editLists, hallpassTab, h, toast } from "./shared.js";
import { installBuiltin } from "../lib/builtin.js";
import { renderGuide } from "./guide.js";
import { initTeach, renderTeach } from "./teach.js";
import { initWhosOut, renderWhosOut } from "./whos-out.js";

$("version").textContent = chrome.runtime.getManifest().version_name ?? chrome.runtime.getManifest().version;

let settings;
let destination = null;

async function refresh() {
  settings = await loadSettings();
  if (!settings.destinations.includes(destination)) destination = settings.destinations[0] ?? null;
  renderDestinations();
  renderSuggestions();
  renderQueue();
  renderTeach();
  renderWhosOut();
  renderLane();
  renderHallPass();
}

// The destinations act as one radio group: Tab reaches the chosen one, and the arrow keys move between them.
function renderDestinations() {
  const names = settings.destinations;
  $("destinations").replaceChildren(
    ...names.map((name) => {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.setAttribute("role", "radio");
      pill.textContent = name;
      pill.setAttribute("aria-checked", String(name === destination));
      pill.tabIndex = name === destination ? 0 : -1;
      pill.addEventListener("click", () => {
        destination = name;
        renderDestinations();
        $("addName").focus();
      });
      pill.addEventListener("keydown", (e) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        destination = names[(names.indexOf(name) + step + names.length) % names.length];
        renderDestinations();
        [...$("destinations").children].find((b) => b.textContent === destination)?.focus();
      });
      return pill;
    }),
  );
}

// --- adding to the queue ---

async function add({ student, label }) {
  const result = await editLists({ op: "add", entry: queueEntry({ student, label, destination }) });
  if (!result?.ok) {
    if (result?.error === "queue" || result?.error === "out") toast(result.error === "queue" ? `${label} is already in the queue.` : `${label} is already out.`);
    else toast("Couldn't add that student. Try again.");
    return;
  }
  $("addName").value = "";
  renderSuggestions();
  $("addName").focus();
}

function renderSuggestions() {
  const found = suggestions(settings.roster, $("addName").value);
  $("suggestions").replaceChildren(
    ...found.map((s) =>
      h("button", { type: "button", title: `${s.student.first} ${s.student.last}`.trim(), onclick: () => add(s) }, s.label),
    ),
  );
}

$("addName").addEventListener("input", renderSuggestions);
$("addForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const result = studentFromText(settings.roster, $("addName").value);
  if (result.ok) add(result);
  else if (result.reason === "several") toast("More than one student matches. Tap the right one below.");
});

// --- the queue itself ---

function queueStatus() {
  const { macros, queue, outPasses, queuePaused, queueProblem, maxOut, autoEndMinutes } = settings;
  if (queueProblem) return { text: queueProblem, problem: true };
  if (queuePaused) return { text: "Paused. No one is sent until you resume." };
  if (!makeMethods(macros)[chosenLane(settings)]) return { text: "The helper has no steps for the way you picked. Switch ways, or update the helper." };
  const pace = maxOut === 1 ? "one at a time" : `${maxOut} at a time`;
  if (!queue.length) return { text: `Add students and the helper sends them to HallPass ${pace}.` };
  if (outPasses.length < maxOut) return { text: `Sending ${queue[0].label}…` };
  const waitingOn =
    maxOut === 1 ? `${outPasses[0].label} is back or their ${autoEndMinutes} minutes are up` : "a spot opens";
  return { text: `${queue[0].label} goes next, when ${waitingOn}.` };
}

const move = (id, by) => editLists({ op: "move", id, by });
const removeFromQueue = (id) => editLists({ op: "remove", id });

function renderQueue() {
  const { queue, queuePaused } = settings;
  const status = queueStatus();
  $("queueStatus").textContent = status.text;
  $("queueStatus").classList.toggle("problem", !!status.problem);
  $("queueCount").textContent = queue.length ? `(${queue.length})` : "";
  $("pause").textContent = queuePaused ? "Resume" : "Pause";
  $("pause").classList.toggle("primary", queuePaused);
  $("queueList").replaceChildren(
    ...queue.map((entry, i) =>
      h(
        "li",
        { class: "queue-row" },
        h("span", { class: "place" }, `${i + 1}`),
        h(
          "div",
          { class: "who" },
          h("strong", {}, entry.label),
          entry.destination ? h("span", { class: "muted" }, entry.destination) : null,
        ),
        h("button", {
          class: "link",
          type: "button",
          title: "Move up",
          "aria-label": `Move ${entry.label} up`,
          disabled: i === 0,
          onclick: () => move(entry.id, -1),
        }, "↑"),
        h("button", {
          class: "link remove",
          type: "button",
          title: "Take out of the queue",
          "aria-label": `Take ${entry.label} out of the queue`,
          onclick: () => removeFromQueue(entry.id),
        }, "×"),
      ),
    ),
  );
}

$("pause").addEventListener("click", async () => {
  const { queuePaused } = await loadSettings();
  await saveSettings(queuePaused ? { queuePaused: false, queueProblem: "" } : { queuePaused: true });
});

// --- HallPass status and the outline ---

// The lane switch: the helper makes and ends passes one way at a time, the way picked here.
function renderLane() {
  const lane = chosenLane(settings);
  const made = makeMethods(settings.macros);
  const ended = endMethods(settings.macros);
  $("lane").replaceChildren(
    h("div", { class: "lane-title" }, "Make and end passes through:"),
    ...METHODS.map((m) => {
      const input = h("input", { type: "radio", name: "lane", value: m.kind, "aria-label": `Use ${m.short}` });
      input.checked = lane === m.kind;
      input.addEventListener("change", () => saveSettings({ lane: m.kind, queueProblem: "" }));
      const missing = [made[m.kind] ? null : "making", ended[m.kind] ? null : "ending"].filter(Boolean);
      return h("label", {}, input, ` ${m.short}`, missing.length ? h("div", { class: "hint" }, `No steps for ${missing.join(" and ")} yet`) : null);
    }),
    h("p", { class: "hint" }, "The helper uses only this way and never switches by itself."),
  );
}

// Checks every page the helper was taught to make passes on. Ready beats reload beats closed.
async function taughtPages() {
  const taught = makeMethods(settings?.macros);
  const kinds = SEND_ORDER.filter((k) => taught[k] && k === chosenLane(settings));
  const pages = [];
  for (const kind of kinds) {
    const place = methodPlace(kind, taught[kind]);
    let page = { kind, place, ...(await hallpassTab(place)) };
    // With the window closed, the helper can open it from the home screen if it was taught how.
    const opener = openerPlace(taught[kind]);
    if (page.state === "closed" && opener) {
      const home = await hallpassTab(opener);
      if (home.state !== "closed") page = { kind, place: opener, ...home, viaHome: true };
    }
    pages.push({ ...page, openerHost: opener?.host });
  }
  // Nothing taught yet: report on whatever GoGuardian page is open.
  if (!pages.length) pages.push({ kind: "hallpass", place: {}, ...(await hallpassTab()) });
  return pages;
}

async function renderHallPass() {
  const pages = await taughtPages();
  const best = pages.find((p) => p.state === "ready") ?? pages.find((p) => p.state === "stale") ?? pages[0];
  const names = pages.map((p) => method(p.kind).name);
  const state = best?.state ?? "closed";
  const openable = pages.filter((p) => p.kind !== "create" || p.openerHost);
  const messages = {
    ready: `${best?.name ? capitalize(best.name) : "HallPass"} is open.`,
    stale: `Reload ${best?.name} so the helper can see it.`,
    // The Create Pass window can only be opened from the GoGuardian home screen, so there's no button for it.
    closed: names.length
      ? `${names.length > 1 ? `None of ${names.join(", ")} is` : `${capitalize(best.name)} isn't`} open. ${pages.some((p) => p.kind === "create") ? "Open the GoGuardian home screen or HallPass. " : ""}The queue waits until one is.`
      : "HallPass isn't open. The queue waits until it is.",
  };
  const target = state === "stale" ? best : openable[0];
  $("hallpass").dataset.state = state;
  $("hallpass").querySelector(".text").textContent = messages[state];
  $("openHallpass").hidden = state === "ready" || !target;
  $("openHallpass").textContent = state === "stale" ? "Reload it" : `Open ${target?.name ?? "HallPass"}`;
  renderGuide(settings, false);
  await renderWindowNote(best);
}

// While the helper clicks through HallPass it brings that tab forward for a moment. Alone in its own window,
// nothing the teacher is showing changes; sharing a window with other tabs, a projector would show HallPass.
async function renderWindowNote(best) {
  let shared = false;
  if (best?.state === "ready" && best.tab) {
    const [win, tabs] = await Promise.all([
      chrome.windows.get(best.tab.windowId).catch(() => null),
      chrome.tabs.query({ windowId: best.tab.windowId }).catch(() => []),
    ]);
    shared = win?.type === "normal" && tabs.length > 1;
  }
  $("windowNote").hidden = !shared;
}

// Outlines every open GoGuardian tab, pop-up windows included. A pop-up (like the Create Pass window)
// has no side panel of its own, so open it, then click the button here in the main window.
async function showOutline() {
  const tabs = await allGoGuardianTabs();
  const parts = [];
  for (const tab of tabs) {
    const result = await chrome.tabs.sendMessage(tab.id, { type: "outline" }).catch(() => null);
    const win = await chrome.windows.get(tab.windowId).catch(() => null);
    const kind = win?.type === "popup" ? "pop-up window" : "browser window";
    parts.push({ head: `${hostOf(tab.url)} (${kind}${tab.active ? ", showing" : ", in the background"})`, text: result?.ok ? result.text : null });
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

$("settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
// Reloads or opens the same site the status line is talking about: the one the steps were taught on.
$("openHallpass").addEventListener("click", async () => {
  const pages = await taughtPages();
  const stale = pages.find((p) => p.state === "stale");
  if (stale) chrome.tabs.reload(stale.tab.id);
  else {
    const page = pages.find((p) => p.kind !== "create" || p.openerHost);
    const host = page?.kind === "create" ? page.openerHost : page?.place.host;
    chrome.tabs.create({ url: host ? `https://${host}/` : HALLPASS_URL, pinned: true });
  }
});
$("outlineButton").addEventListener("click", showOutline);

$("closeOutline").addEventListener("click", () => ($("outlineBox").hidden = true));
$("copyOutline").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("outlineText").value);
  toast("Copied. Paste it into your chat with Claude.");
});

chrome.storage.onChanged.addListener(refresh);
chrome.tabs.onRemoved.addListener(renderHallPass);
chrome.tabs.onUpdated.addListener((_id, info, tab) => info.status === "complete" && isGoGuardianHost(hostOf(tab.url)) && renderHallPass());
setInterval(() => {
  renderWhosOut();
  renderHallPass();
}, 15000);

await installBuiltin();
settings = await loadSettings();
const getSettings = () => settings;
initWhosOut(getSettings);
initTeach(getSettings);
refresh();
