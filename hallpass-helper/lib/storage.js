// Everything lives in this browser's own storage. Nothing is sent anywhere.

export const HALLPASS_URL = "https://campus.goguardian.com/";

export const DEFAULTS = {
  school: "",
  teacherName: "",
  origin: "",
  destinations: [],
  rosterText: "",
  roster: [],
  // How many of my students can be out (or waiting in HallPass) at once before the next one is sent.
  maxOut: 1,
  // Notices that pop up on screen leave out student names unless this is turned off in Settings.
  hideNamesInNotifications: true,
  // Passes are ended in HallPass after this many minutes.
  autoEndMinutes: 7,
  // Own time for some destinations, e.g. { "water": 3 }. Keys are the destination in lower case.
  // A destination not listed here uses autoEndMinutes.
  endMinutesByDestination: {},
  // The steps for making and ending passes (built in, see lib/builtin.js): { make, endVia, create, end }
  macros: {},
  // Which way passes are made AND ended: "hallpass" or "create" (home screen -> pop-up). Empty: the first one taught.
  lane: "",
  // On: when the chosen way gets stuck before anything was made or ended, the other way is tried. Off by default.
  fallback: false,
  // What the helper did on its last try (no names): { goal, lane, at, ok, notes: [...] }
  lastRun: null,
  // Students waiting their turn, in order: [{ id, student, label, destination, addedAt }]
  queue: [],
  queuePaused: false,
  // Why the queue stopped, shown in the side panel until it's resumed.
  queueProblem: "",
  // Set once the first student has been sent, so the setup guide keeps step 3 ticked. Not shown anywhere else.
  sentStudent: false,
  // Passes the helper made that haven't ended: [{ id, student, label, destination, lane?, status?, startedAt, queuedInHallPassAt?, blockerLabel?, etaText?, endFailed? }]
  outPasses: [],
  // What happened to each pass, newest first (no more than 100): [{ id, at, kind, ok, label, destination, why?, minutes?, by? }]
  passHistory: [],
  // Students automatically skipped because of a hard HallPass blocker (e.g. daily pass limit): [{ id, student, label, destination, blockers, at }]
  skippedPasses: [],
};

export function loadSettings() {
  return chrome.storage.local.get(DEFAULTS);
}

export function saveSettings(patch) {
  return chrome.storage.local.set(patch);
}
