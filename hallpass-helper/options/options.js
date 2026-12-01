import { loadSettings, saveSettings } from "../lib/storage.js";
import { parseRoster, shortLabels } from "../lib/names.js";
import { destinationKey } from "../lib/queue.js";

const $ = (id) => document.getElementById(id);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const lines = (text) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

function renderRosterPreview() {
  const roster = parseRoster($("roster").value);
  if (!roster.length) {
    $("rosterPreview").replaceChildren();
    return;
  }
  const labels = shortLabels(roster);
  const groups = new Map();
  roster.forEach((s, i) => {
    const key = s.period ?? "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(labels[i]);
  });
  const periodCount = [...groups.keys()].filter(Boolean).length;
  const summary = document.createElement("div");
  summary.className = "muted";
  summary.textContent = `${plural(roster.length, "student")}${
    periodCount ? ` in ${plural(periodCount, "period")}` : ""
  }. Names will show like this:`;
  const groupNodes = [...groups].map(([period, names]) => {
    const group = document.createElement("div");
    group.className = "group";
    if (period) {
      const title = document.createElement("strong");
      title.textContent = `Period ${period}`;
      group.append(title);
    }
    const chips = document.createElement("div");
    chips.className = "names";
    chips.append(
      ...names.map((n) => {
        const chip = document.createElement("span");
        chip.textContent = n;
        return chip;
      }),
    );
    group.append(chips);
    return group;
  });
  $("rosterPreview").replaceChildren(summary, ...groupNodes);
}

const whole = (value, min, max, fallback) => Math.min(max, Math.max(min, Math.round(Number(value) || fallback)));

// Own end time per destination. Typed values are kept here so they survive editing the destinations list.
const destMinutes = new Map();

function renderDestTimes() {
  const seen = new Set();
  const dests = lines($("destinations").value).filter((d) => {
    const key = destinationKey(d);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  $("destTimes").hidden = !dests.length;
  const usual = whole($("autoEndMinutes").value, 1, 60, 7);
  $("destTimeRows").replaceChildren(
    ...dests.map((name) => {
      const key = destinationKey(name);
      const input = document.createElement("input");
      input.type = "number";
      input.min = "1";
      input.max = "60";
      input.step = "1";
      input.className = "short";
      input.placeholder = String(usual);
      input.value = destMinutes.get(key) ?? "";
      input.setAttribute("aria-label", `Minutes for ${name}`);
      input.addEventListener("input", () => destMinutes.set(key, input.value));
      const label = document.createElement("span");
      label.textContent = name;
      const unit = document.createElement("span");
      unit.className = "muted";
      unit.textContent = "minutes";
      const row = document.createElement("label");
      row.className = "dest-time";
      row.append(label, input, unit);
      return row;
    }),
  );
}

// Only destinations still on the list keep a time; blank or invalid means "use the usual time".
function destTimesToSave() {
  const out = {};
  for (const name of lines($("destinations").value)) {
    const key = destinationKey(name);
    const raw = destMinutes.get(key);
    if (raw === undefined || String(raw).trim() === "" || !(Number(raw) > 0)) continue;
    out[key] = whole(raw, 1, 60, 7);
  }
  return out;
}

async function save() {
  const rosterText = $("roster").value;
  const maxOut = whole($("maxOut").value, 1, 10, 1);
  const autoEndMinutes = whole($("autoEndMinutes").value, 1, 60, 7);
  const endMinutesByDestination = destTimesToSave();
  await saveSettings({
    school: $("school").value.trim(),
    teacherName: $("teacherName").value.trim(),
    origin: $("origin").value.trim(),
    destinations: lines($("destinations").value),
    maxOut,
    autoEndMinutes,
    endMinutesByDestination,
    hideNamesInNotifications: $("hideNames").checked,
    rosterText,
    roster: parseRoster(rosterText),
  });
  $("maxOut").value = maxOut;
  $("autoEndMinutes").value = autoEndMinutes;
  for (const [key, mins] of Object.entries(endMinutesByDestination)) destMinutes.set(key, String(mins));
  renderDestTimes();
  $("saved").textContent = "Saved";
  setTimeout(() => ($("saved").textContent = ""), 2000);
}

async function load() {
  const s = await loadSettings();
  $("school").value = s.school;
  $("teacherName").value = s.teacherName;
  $("origin").value = s.origin;
  $("destinations").value = s.destinations.join("\n");
  $("maxOut").value = s.maxOut;
  $("autoEndMinutes").value = s.autoEndMinutes;
  for (const [key, mins] of Object.entries(s.endMinutesByDestination ?? {})) destMinutes.set(key, String(mins));
  renderDestTimes();
  $("roster").value = s.rosterText;
  $("hideNames").checked = s.hideNamesInNotifications;
  renderRosterPreview();
}

// Two presses, so it can't happen by accident.
let sure = false;
$("clearStudents").addEventListener("click", async () => {
  if (!sure) {
    sure = true;
    $("clearStudents").textContent = "Press again to clear everything";
    setTimeout(() => {
      sure = false;
      $("clearStudents").textContent = "Clear all saved students";
    }, 5000);
    return;
  }
  sure = false;
  await saveSettings({ roster: [], rosterText: "", queue: [], outPasses: [], queueProblem: "" });
  $("roster").value = "";
  renderRosterPreview();
  $("clearStudents").textContent = "Clear all saved students";
  $("cleared").textContent = "Cleared";
  setTimeout(() => ($("cleared").textContent = ""), 3000);
});

$("roster").addEventListener("input", renderRosterPreview);
$("destinations").addEventListener("input", renderDestTimes);
$("autoEndMinutes").addEventListener("input", renderDestTimes);
$("save").addEventListener("click", save);
load();
