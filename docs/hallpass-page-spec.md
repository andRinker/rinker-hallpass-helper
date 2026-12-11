<!-- Saved 2026-12-11 from the page spec Andrew gathered with Gemini in Chrome (names already removed). Reference only.
     Section 7 ("Recommended Automation Workflows") is Gemini's suggestion, not a request, and is not built. -->

# Sanitized UI & Functional Blueprint: Hall Pass SPA (`campus.goguardian.com`)

## Purpose & Compliance Notice for AI Coding Assistant (Antigravity)
This document is a **100% blind, sanitized UI and DOM interaction specification** of a Single-Page Application (SPA) hosted at `https://campus.goguardian.com/*`.
* **Zero PII / FERPA Safe:** Contains zero student names, staff names, school buildings, room numbers, or email addresses. All dynamic identity strings are represented by bracketed placeholders (e.g., `[REDACTED_STUDENT_NAME]`).
* **Zero Proprietary Code:** Derived strictly from visual layout, accessible ARIA roles, visible text labels, and observable user-interface state transitions.
* **Target Objective:** Build a Chrome Extension (Manifest V3 Content Script) custom floating/injected toolbar that automates multi-click workflows, monitors live timers, and intelligently handles pass creation, termination, and blocker overrides.

---

## 1. Architectural Overview & Core Engineering Constraints

### 1.1 Single-Page Application (SPA) Routing
The application updates views dynamically via the History API without full page reloads. Your content script **must** monitor route changes (using `navigation.addEventListener('navigate', ...)` or a `MutationObserver` + `location.pathname` check) to switch toolbar modes between:
* **`/hall-pass/home`** — Classroom Teacher Dashboard (Personal/Room View)
* **`/hallway`** — Building-Wide Live Monitor & Pending Approval Queue
* **`/hall-pass/room-rules`**, **`/hall-pass/recurring-passes`**, **`/hall-pass/kiosks`** — Secondary Configuration Views (out of scope for live toolbar actions)

### 1.2 Selector Strategy (CRITICAL)
Modern SPA bundlers obfuscate and rotate CSS class names (e.g., `.css-1x2y3z`) across deployments. **Never rely on generated CSS class names.**
* Locate elements using **exact visible text content** (`textContent.trim()`), **ARIA attributes** (`aria-label`, `role="dialog"`, `role="button"`, `role="checkbox"`), **input placeholders** (`placeholder="Search passes"`), and **structural hierarchy** (`h2`, `h3`, `h4`, `table`, `tr`).

### 1.3 Programmatic Input & Event Dispatching
Because the UI is managed by a reactive Virtual DOM framework (React/similar):
* **Clicks:** Use standard `element.click()` or dispatch `MouseEvent('click', { bubbles: true, cancelable: true })`.
* **Text/Number Inputs:** Direct assignment (`input.value = '10'`) will be ignored by state trackers. Always use the native prototype value setter:
  ```javascript
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value'
  ).set;
  nativeInputValueSetter.call(inputElement, newValue);
  inputElement.dispatchEvent(new Event('input', { bubbles: true }));
  inputElement.dispatchEvent(new Event('change', { bubbles: true }));
  ```
* **Custom Comboboxes:** Dropdowns (`Select student`, `Select destination room`, `Origin Room`) are **not** native `<select>` elements. They unmount their option lists when closed. To select an option programmatically:
  1. Click the combobox trigger button.
  2. Wait via `MutationObserver` or `requestAnimationFrame` for the search input / listbox popup to mount in the DOM.
  3. Filter by typing via the native input setter (if searchable) and click the matching option node.

---

## 2. Global Application Shell
Present across routes (with one key sidebar variation noted below):

### 2.1 Top Global Bar (Persistent, Full Width)
* **Top-Left App Switcher:** Brand logo dropdown menu.
* **Campus/Building Selector:** Dropdown menu showing current school site.
* **Global User Search:** Input field with dropdown (`placeholder="Search users"`).
* **Primary Action Button:** `[+ New Pass]` button (visible text: `New Pass`) — opens the `Request Pass` modal overlay from any route.
* **Overflow Menu:** `More` dropdown button.
* **Top-Right Utilities:** Notification bell icon button and Account Profile avatar dropdown (displays 2-letter user initials).

### 2.2 Far-Left App Rail (Persistent Narrow Vertical Strip)
* **`Hall Pass`** (`https://campus.goguardian.com/hall-pass`) — Navigates to `/hall-pass/home`.
* **`Hallway`** (`https://campus.goguardian.com/hallway`) — Navigates to `/hallway`.

### 2.3 Secondary Left Sidebar (Conditional Mounting!)
* **Mounted ONLY on `/hall-pass/*` routes.** Completely unmounted on `/hallway` (allowing `/hallway` workspace to expand full-width).
* **Items when mounted:**
  * `Home` (`/hall-pass/home`)
  * `Manage` (Collapsible accordion group):
    * `Room Rules` (`/hall-pass/room-rules`)
    * `Recurring Passes` (`/hall-pass/recurring-passes`)
    * `Kiosks` (`/hall-pass/kiosks`)
  * External links (open new tab): `Help Center`, `What's New`

### 2.4 Floating Help Pill
* Fixed bottom-right viewport overlay button (`? Help`). Avoid positioning custom floating toolbar controls in the bottom-right corner where they would collide with this widget.

---

## 3. Route 1: Classroom Dashboard (`/hall-pass/home`)

### 3.1 Workspace Header
* **Left:** Current day and date heading (e.g., `DayOfWeek, Month DD`).
* **Right:** `Show Help` toggle button.

### 3.2 Module A: `Auto-approvals` Container
Controls automatic approval of incoming student pass requests for the logged-in user's room.
* **Header Bar:**
  * Status pill indicator (`Auto-approve enabled` or disabled state).
  * **Master Toggle Switch:** Pill-shaped boolean switch (`role="switch"` or checkbox input).
  * **Collapse/Expand Toggle:** Caret button (`Hide settings` / show settings).
* **Sub-Card 1 — `Active passes in use`:**
  * Displays live ratio counter formatted as `X / Y` (where `X` = current active passes, `Y` = max concurrent passes allowed).
  * Action button: `Edit`.
* **Sub-Card 2 — `Approved destinations (N)`:**
  * Header displays count `N` in parentheses + `Edit` button.
  * Body lists allowed auto-approved locations (icon + destination label).

### 3.3 Module B: `My passes` Container
* **Module Header:** Heading `My passes` on left; secondary `[+ New Pass]` button (`New Pass`) on right.

#### Subsection 1: `Active passes` (Dynamic Dual-State DOM)
This container completely swaps its child DOM tree depending on whether `X > 0` or `X === 0`:

* **STATE 1: Live Passes Active (`X >= 1`)**
  * Renders a responsive grid of **Active Pass Cards**.
  * *DOM Note:* Exactly **two** `New Pass` buttons exist on the page in this state (Top Global Bar + `My passes` header).
  * **Anatomy of an Active Pass Card:**
    * **Top-Right Arrow Button (`->`):** Opens the `Pass Details` modal.
    * **Avatar Circle:** Colored circle containing 2-letter student initials.
    * **Student Name:** Bold primary text (`[REDACTED_STUDENT_NAME]`).
    * **Destination:** Muted gray secondary text (`[Destination_Name]`).
    * **Live Timer Pill Badge:** Green pill badge with two-way arrow icon reading `Active (M:SS)` — updates text every second.
    * **Start Timestamp:** `MM/DD/YY H:MMam/pm`.
    * **Card Footer:** Light-green footer strip containing a full-width outlined button labeled **`End Pass`**.

* **STATE 2: Empty State (`X === 0`)**
  * All Active Pass Cards unmount and are replaced by a single full-width bordered Empty State Card:
    * Centered document outline icon.
    * Heading (`h3`): `No active passes`
    * Subtext: `There are currently no active passes involving you as an origin or destination`
    * Centered button: `[+ New Pass]` (`New Pass`).
  * *DOM Note:* Exactly **three** `New Pass` buttons exist in the DOM simultaneously when `0` passes are active.

* **Live State Transition (`Active` -> `Ended`):**
  Clicking `End Pass` immediately triggers an asynchronous state update without page reload:
  1. `Active passes in use` counter decrements (`1 / 1` -> `0 / 1`).
  2. Active Pass Card unmounts (swapping to `No active passes` card if count reaches `0`).
  3. Ended pass prepends as the top `<tr>` in the `Past and upcoming passes` table below with `Status` = `Ended` and updated timestamp.

#### Subsection 2: `Past and upcoming passes`
* **Controls Bar:**
  * **Status Filter Dropdown:** Defaults to `All statuses`.
  * **Date Range Picker:** Formatted `MM/DD/YYYY - MM/DD/YYYY`.
  * **Search Input:** `placeholder="Search passes"`.
  * **Layout Toggle Buttons:** `Table` (default) | `Grid`.
* **Data Table Columns (`Table` mode):**
  1. `Student` (2-letter avatar + `[REDACTED_STUDENT_NAME]`)
  2. `Origin` (`[REDACTED_STAFF_OR_ROOM]`)
  3. `Destination` (`[Destination_Name]`)
  4. `Status` (e.g., `Ended`)
  5. `Timestamp` (`MM/DD/YY H:MMam/pm`)
  6. `Actions` (`View` button on each row)

---

## 4. Route 2: Live Building Monitor (`/hallway`)

### 4.1 Workspace Header
* **Left:** Bold `Hallway` heading + `[Writeup]` button immediately adjacent.
* **Right:** `Show Help` button.

### 4.2 Module A: Pending Approval Queue (`N Passes waiting for approval`)
A pale-yellow container box mounted at the top of the main white workspace card.
* **Queue Header:**
  * Dynamic heading (`h4`): `N Passes waiting for approval` (where `N` is the integer count of pending requests).
  * Collapse toggle: `Hide requests`.
* **2-Column Pending Pass Card Grid:**
  Each **Pending Request Card** (white background, amber/yellow border) contains:
  * **Top-Right Details Arrow (`->`):** Opens `Pass Details` modal.
  * **Avatar Circle:** Large colored circle with 2-letter initials.
  * **Primary Text:** `[REDACTED_STUDENT_NAME]` (bold, centered).
  * **Secondary Text:** `[Destination_Location]` (muted gray, centered).
  * **Status Pill Badge:** Amber/brown badge with hourglass icon reading `Waiting for Approval`.
  * **Request Timestamp:** `MM/DD/YY H:MMam/pm`.
  * **Dual-Button Action Footer (2 equal-width buttons):**
    1. **Left Button (Solid Blue Primary):** **`Show Blockers`** (opens `Pass Details` modal to inspect/override blockers; may display `Approve` if zero blockers exist).
    2. **Right Button (Outlined Secondary):** **`Reject`** (immediately rejects the request).

### 4.3 Module B: Building-Wide Live Hallway Log
Directly below the yellow pending queue container.
* **Controls Bar:**
  * **Left:** Search input (`placeholder="Search passes"`). *(Note: No Status dropdown or Date Range picker exists on `/hallway`).*
  * **Right:** View switcher buttons (`Table` | `Grid`).
* **Live Data Table (`Table` mode — 6 columns):**
  1. `Student` — 2-letter initials badge + `[REDACTED_STUDENT_NAME]`
  2. `Origin` — `[REDACTED_ORIGIN_STAFF_OR_ROOM]`
  3. `Destination` — `[Destination_Location]`
  4. `Status` — Live status pill badge:
     * **Green Pill:** Two-way arrows icon + `Active (M:SS)` ticking timer.
     * **Red Pill:** Slashed-circle prohibition icon + `Expired` static text (pass exceeded allotted duration).
  5. `Timestamp` — Sortable header (`Timestamp` with sort arrow); formatted `MM/DD/YY H:MMam/pm`.
  6. `Actions` (unlabeled column header) — Outlined `View` button on every row.

---

## 5. Modal Overlay 1: `Request Pass` Dialog
Triggered by clicking any `New Pass` button. Renders as a centered modal overlay (`role="dialog"`) without changing the browser URL.

### 5.1 Header
* **Title (`h2`):** `Request Pass`
* **Close Button (Top-Right):** `×` icon button (`aria-label="Close"`).
* **Accessible Subtitle (Visually Hidden):** `Select the origin and destination rooms for your pass request`

### 5.2 Form Controls (Top to Bottom)
1. **`Schedule for Later` Card:**
   * Label: `Schedule for Later` (`Schedule this pass to start at a later date or time.`)
   * Boolean toggle switch (defaults to **OFF**). Toggling ON dynamically mounts date/time inputs.
2. **`Student` Group:**
   * Label: `Student`
   * Searchable custom combobox button (`Select student` with `^v` chevrons).
   * Adjacent square icon button on right: `aria-label="Show student's pass summary"`.
   * Inline action buttons below dropdown: `+ Add Multiple Students` and `Upload CSV`.
3. **Room Routing Group (`Origin Room` & `Destination Room`):**
   * **`Origin Room` Combobox:** Pre-filled with `[LOGGED_IN_STAFF_NAME]` + `You` badge.
   * **`Destination Room` Combobox:** Placeholder `Select destination room`.
   * **Swap Button (Right margin spanning both fields):** Square icon button (`↑↓`) with `aria-label="Swap origin and destination"`. One click swaps Origin and Destination values.
4. **`Travel Type` Radio Cards:**
   * **`Round-trip` (Default Active):** `Go to destination and return to origin room`
   * **`One-way`:** `Go to destination without returning to origin room`
5. **`Duration (minutes)` Input:**
   * Standard `<input>` pre-filled with value `5`.
6. **Optional Note Button:**
   * Centered blue text button `Add Comment` (expands comment input field).

### 5.3 Modal Footer
* **Left:** Checkbox + label `Create another pass` (keeps modal open and resets student field after submission for rapid batch entry).
* **Right:** `Cancel` (outlined button) and `Submit` (solid blue primary button).

---

## 6. Modal Overlay 2: `Pass Details` & Blocker Override Engine
Triggered by clicking `Show Blockers`, `View`, or a card's top-right `->` arrow. Wide 2-column modal dialog (`role="dialog"`).

### 6.1 Modal Header
* **Accessible Title (`h2`, visually hidden):** `Pass Details` (`View pass details.`)
* **Left Identity Block:** 2-letter avatar circle + clickable link `[REDACTED_STUDENT_NAME]` + muted `[REDACTED_STUDENT_EMAIL]`.
* **Top-Right Icon Buttons (Left to Right):**
  1. `aria-label="Create Writeup"` (square outlined icon button)
  2. `aria-label="Share Pass"` (square outlined icon button)
  3. `aria-label="Close"` (`×` dismiss button)

### 6.2 Left Column: Pass Route & Dual-Category Blocker Engine
* **Pass Summary Header:**
  * Destination title (bold) + `Waiting for Approval` amber pill badge.
  * Sub-row metadata: `From [REDACTED_ORIGIN]` • Stopwatch icon + clickable duration link (e.g., `5 m`) • Travel type (`Round-trip` / `One-way`).

* **Yellow Warning Box (`Pass has blockers`):**
  * **Header:** Warning icon + `h3` `Pass has blockers`
  * **Subtext:** `Select blockers to override, or wait for them to clear.`
  * Contains **one or both** of the following structural sub-categories separated by horizontal dividers:

  1. **Sub-Category A: `Requires your action` (Manual Blockers)**
     * **Heading:** `Requires your action`
     * **Subtext:** `These won't clear automatically.`
     * **Items:** Standard `<input type="checkbox">` + descriptive label, e.g.:
       * `Origin approval required ([REDACTED_STAFF_NAME])`
       * *(Also houses manual restrictions such as student no-contact conflicts or exceeded daily pass limits).*

  2. **Sub-Category B: `Will clear automatically` (Capacity / Time Blockers)**
     * **Heading:** `Will clear automatically`
     * **Subtext:** `These will resolve at the time shown. Select to override now.`
     * **Items:** Standard `<input type="checkbox">` + descriptive label (e.g., `Destination room is at capacity`) + right-aligned estimated wait pill badge (e.g., `< 5m`).

* **Note Field:** Text `<input>` (`placeholder="Include a note"`).
* **Footer Action Buttons (2 equal-width buttons):**
  1. **Left (`Override Blockers`):** Solid orange/amber button (`✓ Override Blockers`).
     * **CRITICAL STATE RULE:** Rendered **DISABLED** by default! It only becomes enabled after the user checks one or more blocker `<input type="checkbox">` elements inside `Pass has blockers`.
  2. **Right (`Reject Pass`):** Outlined button (`× Reject Pass`) — always enabled.

### 6.3 Right Column: Context Cards
* **Top Card (`[FirstName]'s Pass Summary`):** 3-column usage counter grid displaying pass count `N` and total minutes `(Nm)` for `Today`, `This Week`, and `This Month`.
* **Bottom Card (`Pass Timeline (N)`):** Collapsible accordion showing pass event timestamps + `placeholder="Add a comment"` input.

---

## 7. Recommended Automation Workflows for Antigravity to Implement

Use the DOM mechanics above to build a non-intrusive top or collapsible side toolbar offering these high-efficiency workflows:

### Workflow 1: 1-Click "Smart Approve" vs. "Force Override All" on `/hallway`
Eliminates the tedious 4-click approval loop (`Show Blockers` -> check box -> `Override Blockers` -> wait for close):
* **"Force Approve" Button (Injected directly onto each Pending Card or Toolbar Batch Action):**
  1. Programmatically `.click()` `Show Blockers` on the target card.
  2. Wait via `MutationObserver` for the `Pass Details` modal (`h3` containing `"Pass has blockers"`) to mount.
  3. Query all `input[type="checkbox"]` inside the yellow blocker box.
  4. **Safety Check Mode (Recommended Default):** Inspect each checkbox's label text:
     * **Safe Auto-Override Mode ("Teacher Approval Only"):** Check ONLY checkboxes matching `/approval required/i`, leaving `/at capacity/i` unchecked (or aborting/alerting the user if an unfamiliar restriction like a student conflict/daily limit appears).
     * **Force Override Mode:** Click all unchecked checkboxes (`if (!cb.checked) cb.click()`).
  5. Wait one animation frame / microtask until the `Override Blockers` button has `disabled === false`, then `.click()` `Override Blockers`.

### Workflow 2: Overdue / `Expired` Pass Management & Auto-Cleanup
* On `/hall-pass/home`, parse live `Active (M:SS)` badges on Active Pass Cards to highlight passes exceeding a user-configured threshold (e.g., > 7 minutes) in red, with a **1-Click "End All Overdue Passes"** toolbar button that triggers `.click()` on each matching card's `End Pass` button sequentially.
* On `/hallway`, add a **1-Click "Filter to Expired Only"** toggle on the toolbar that hides non-expired `<tr>` rows or sorts `Expired` red-badge rows to the top.

### Workflow 3: 1-Click Preset Pass Templates on `/hall-pass/home`
* Allow the teacher to configure preset toolbar buttons (e.g., `[Quick Restroom - 5m]`, `[Water - 2m]`, `[Call Student To My Room]`).
* Clicking a preset clicks `New Pass`, waits for `h2` `"Request Pass"`, auto-selects the saved `Destination Room` combobox option, sets `Duration (minutes)` via the native prototype value setter, optionally clicks `aria-label="Swap origin and destination"` (if calling a student *to* the room), and focuses the `Select student` search input immediately so the teacher only types 2–3 letters of a name and hits Enter.