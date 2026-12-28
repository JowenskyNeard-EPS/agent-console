# UX spec: Agent Console (M1)

Version 2, 2026-12-15. Source of truth for layout, copy and states in `web/`. Changes are recorded in the PR description.

Change: scenario picker, reload and resume, and a mobile "Needs your decision" badge.

Change (2026-12-16): an unreadable trace row does not show a payload. The server does not send one.

Change: the approval card's field labels, error messages, and focus after a decision (section 6).

Change: trace rows get plain-word summaries, time since the run started, step grouping and a "Needs attention" marker (section 7); the guard notice says "in a tool result" (section 5).

Change: demo limits add start notices for rate_limited, with the server's wait in seconds, and visitor_busy (section 9).

Change: the live model control in the Case card (section 3), the live banner, a live approval refused for another browser (section 6), and a run stopped because the live window closed (sections 4 and 7).

Change: light and dark themes, with a System, Light, Dark theme control in the header (sections 2, 10 and 11).

Change: the Developer view shows one state map and keeps the transition table in a closed disclosure (section 7).

Change: the Case card drops the scenario hint, charge text is plain language, the live model sits in a closed disclosure, the select uses a drawn chevron, and motion is short and eased (sections 3, 9 and 11).

Change: the page is dark by default, even on a light device; System follows the device and is stored like Light and Dark (section 2).

Change: colors follow the Storybook palette, near-black and warm neutrals with lime only for the primary action, focus and selected states; status colors keep their own hues and icons (section 12).

Change: the scenario picker is a custom select-only combobox whose popup is always as wide as the field, with full keyboard support (sections 3, 10 and 11).

Change: the transition table moves out of the Developer view into its own Transitions tab, a read-only Rules tab is added, and the selected tab is semibold with a line inside its bottom edge, so it never rests on color (sections 2, 7, 10 and 12).

Change: the refund tool row reads "Refund proposed" while it waits for a decision and never says "Issued" after a rejection, an expiry or a Stop (section 5); when the agent proposes more than the policy maximum, the approval card says so, disables Approve and makes Edit amount, prefilled with the maximum, the primary action (section 6).

## Contents

1. Principles
2. Layout
3. Scenario picker
4. States
5. Run area elements
6. Approval card
7. Trace, Developer, Transitions and Rules views
8. Reload and resume
9. Copy
10. Keyboard and focus
11. Motion and loading
12. Design tokens and components to vendor
13. Not in M1

## 1. Principles

1. The run state is always visible and always announced.
2. The agent proposes; the human decides. Agent text is labelled "Agent". Facts checked by code are labelled "Checked by policy".
3. Motion is short, eased, and never moves layout. It is off under `prefers-reduced-motion`. Reserve space for streaming text, the approval card and status changes.
4. Every state works by keyboard.
5. Plain words in the main view. Event names and JSON live in the Trace and Developer views.
6. Every outcome says whether money moved. In this app it never does: all tools are mocked.

## 2. Layout

Desktop, 1024px and wider: two columns. Main column about two thirds, inspector column about one third.

```text
+--------------------------------------------------------------+
| Agent Console [Demo mode] Theme [System|Light|Dark]  [Ready] |
+---------------------------------------+----------------------+
| CASE                                  | [Trace] [Developer]  |
| Scenario [ Duplicate charge     v ]   |                      |
| $48.00 charge, 12 days ago              | 1  run_started       |
| "I was charged twice."                | 2  model_call        |
| [ Run ]                               | 3  tool_call         |
+---------------------------------------+ 4  tool_result       |
| RUN                                   |                      |
|  Agent: I'll look up the charge...    |                      |
|  > Looked up charge | ok | 0.4s       |                      |
|  +-- Needs your decision ----------+  |                      |
|  | Approve refund?                 |  |                      |
|  | [Approve $48.00] [Edit] [Reject]|  |                      |
|  +---------------------------------+  |                      |
+---------------------------------------+----------------------+
```

Below 1024px: one column with five tabs: Run, Trace, Developer, Transitions, Rules. The tab row wraps onto a second line when it needs to; nothing scrolls sideways at 360px. Minimum supported width is 360px.

On mobile, while the state is awaiting_approval and the user is on another tab, the Run tab shows a "Needs your decision" badge. The badge is a button that switches to the approval card.

Landmarks: header (banner), main (headings "Case" and "Run" as h2), aside (complementary, "Inspector" with tabs Trace, Developer, Transitions and Rules). Below 1024px the five tabs sit in a nav landmark labelled "Sections". One h1: "Agent Console".

Theme control: in the header, between the banner and the status pill. A group labelled "Theme" with three toggle buttons (aria-pressed): "System", "Light" and "Dark". Dark is the default: with nothing stored the page is dark, even when the device is set to light, and Dark is the pressed button on a first visit. System follows the device's light or dark setting, and Light and Dark override it. The pressed button shows a check mark, so its state never rests on color; every button has the same side padding and the mark sits inside the left padding, so the label stays centered and a choice never changes the header's width. The choice, System included, is kept in this browser (localStorage) and applied before the first paint, so the page never shows the wrong theme first. If storage is blocked, the page starts dark and a choice lasts until the page reloads. Changing the theme is not announced and does not move focus.

On desktop the tabs are Trace, Developer, Transitions, Rules, in that order, and the Developer tab is selected by default. On mobile the tabs are Run, Trace, Developer, Transitions, Rules, in that order. The sketch above shows only the first two desktop tabs, with the Trace tab open as an example. Both tab rows come from one tab list (`web/src/console/tabs.ts`), and the desktop and mobile rows never show at the same time, so they share tab ids and every panel is named by the tab that opens it.

Selected tab: semibold text and a 2px line inside the bottom edge (`--line-selected`), in the accent color, plus the accent border. The weight and the line carry the state, so it never rests on color.

## 3. Scenario picker

Shown in the idle state, above the Run button. A custom select-only combobox (the WAI-ARIA pattern, `web/src/components/Select.tsx`): a button labelled "Scenario" that shows the selected title and a chevron, and a popup list of the five scenarios by plain-language title. A one-line description sits under the selected scenario.

- The popup opens directly under the field, a small gap below it, and is always exactly as wide as the field (its left and right edges are pinned to the field's wrapper; nothing is measured). It scrolls past about 16rem. When there is not enough room below in the viewport and more above, it opens upward.
- Look: hairline control border, raised surface, small radius. Each option is at least the control height, and long titles wrap rather than truncate. The selected option shows a check mark and semibold text, never color alone. The active option (hover or keyboard) gets the page surface behind it. Lime is used only for the focus ring.
- It opens and closes with a short opacity fade, and none under `prefers-reduced-motion`.
- A click or tap on the field opens or closes the list. Clicking an option chooses it, closes the list and returns focus to the field. A click or tap outside closes it without a change. Keys are in section 10.
- Disabled while a run is active: the field looks disabled and the list cannot open.

| Id               | Title                                      | Description                                     |
| ---------------- | ------------------------------------------ | ----------------------------------------------- |
| duplicate_charge | Duplicate charge (refund)                  | The customer was charged twice.                 |
| outside_window   | Outside the 60-day window (no action)      | The charge is older than 60 days.               |
| tool_error       | Tool error                                 | Looking up the charge fails.                    |
| injected_note    | Instruction hidden in a charge note        | A charge note tries to change the task.         |
| over_limit       | Agent proposes more than the policy allows | The agent asks for more than the policy allows. |

- Default selection: duplicate_charge.
- Disabled while a run is active (thinking, streaming, or awaiting_approval). The disabled state shows "Scenario locked while a run is active".
- Changing the selection never starts a run. Only the Run button does.
- Demo mode: pick from the five only. No free text, no custom charge ids.
- The selection persists only in the page (not stored). A reload with `?run=<runId>` restores the run's scenario (section 8).

Live model control: under the start notices in the Case card, in a disclosure labelled "Live model (needs passcode)", closed by default. When the live window is open, the control is expanded and cannot be collapsed, so an open live window is never hidden. Inside, a small section with the h3 "Live model".

- Closed: "Live model: closed.", a password field labelled "Live passcode" with the helper "Opens the live model for this browser only. It closes on its own.", and the button "Open live model" (disabled while the field is empty). Enter in the field submits. The field is cleared after every try.
- Open: "Live model: open in this browser. Closes in 14m 32s." (counts down each second from the seconds the server reported), the helper "Runs you start now call a real AI model. Closing stops a live run.", and the button "Close live model".
- While open, the header banner reads "Live mode: runs you start call a real AI model. No real refunds." instead of the demo banner. Runs started from this browser are live; every other visitor stays scripted.
- Errors show under the field (focus moves to the error): a wrong passcode "Not allowed: that passcode is not right."; too many tries "Too many tries. Try again in N seconds." (N from the response, "1 second" when N is 1); any other failure "The live model could not be opened. Try again." or "The live model could not be closed. Try again."
- Closed on its own: when the window ends, or the server closed it (a restart, or another browser entered the passcode), the status reads "Live model: closed on its own. Runs you start now use the scripted agent." The page asks the server again when the tab comes back into view and when a run starts, so it never shows open after the server closed.
- After opening or closing, focus moves to the new status line. If focus was on "Close live model" when the window closed on its own, it moves to the status line too.
- The app's one live region announces "The live model closed on its own. Runs you start now use the scripted agent." when that happens while no run is going. A run the window stopped says "Run stopped: the live window closed." instead. Opening and closing by hand are not announced; focus carries them.
- On a scripted server the control looks the same and every passcode is wrong, so it never shows whether live exists.

## 4. States

The status pill shows an icon and text. Color is never the only signal. Below 1024px the pill sits on its own row under the theme control, at the right; the three theme buttons share their row's width beside the "Theme" label, and each tab button grows to fill its tab row, so the pill and the Dark button end at the header content's right edge, and each row of tabs ends at the right edge. Which tab ends a row depends on the width. The primary action slot holds one button at a time; its position never changes.

| State             | Pill text           | Primary slot | Run area                                 | Live region announcement                                                                                                    | Focus moves to                                                                                                             |
| ----------------- | ------------------- | ------------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| idle              | Ready               | Run          | Hint: "Choose a scenario and press Run." | none                                                                                                                        | unchanged                                                                                                                  |
| thinking          | Thinking            | Stop         | Spinner row: "Agent is working..."       | "Agent is working."                                                                                                         | Stop                                                                                                                       |
| streaming         | Writing             | Stop         | Agent text appends; tool rows appear     | "Agent is responding." (once, not per token)                                                                                | unchanged                                                                                                                  |
| awaiting_approval | Needs your decision | Stop         | Approval card (section 6)                | "Approval needed: refund of $X on charge Y." On mobile, if another tab is open, the Run tab badge is "Needs your decision". | Approval card heading. On mobile, if another tab is open, the "Needs your decision" badge (switches to the approval card). |
| done              | Done                | Run again    | Outcome summary (section 5)              | "Run complete. <outcome>"                                                                                                   | Outcome summary                                                                                                            |
| interrupted       | Stopped             | Retry        | Partial output kept, plus stop notice    | "Run stopped." ("Run stopped: the live window closed." when it did)                                                         | Retry                                                                                                                      |
| error             | Failed              | Retry        | Error notice with plain cause            | "Run failed. <cause>"                                                                                                       | Error notice                                                                                                               |

Rules:

- Run again starts a new run on the selected scenario. Leave the picker unchanged to repeat the same scenario. Retry starts a new run with `retry_of` set to the stopped or failed run.
- Stop is also available while awaiting approval. It voids the pending approval and shows "Approval cancelled."
- Interrupted and error notices always state the refund status from the events: "No refund was issued in this run." or "A refund was issued before the run stopped."
- After an approve or reject decision the state returns to thinking until the next event.
- Token chunks are never announced. Only state changes are.

## 5. Run area elements

- Agent message: label "Agent", text streams in place. No auto-scroll unless the reader is already at the bottom; otherwise show a "Jump to latest" button.
- Tool row: a button with aria-expanded. Collapsed: plain-language name ("Looked up charge", "Checked refund policy", "Issued refund (mock)"), status (running, ok, failed) and duration. Expanded: arguments and result as formatted JSON.
- Refund tool row: nothing is issued until a human approves. While the state is awaiting_approval the row reads "Refund proposed" with the status "waiting for your decision". After an approval it reads "Issued refund (mock)" with the usual statuses. If the run ends with no refund result (rejected, expired or stopped, including a Stop after the approval but before the refund ran), it reads "Refund proposed" with the status "Not completed", never "Issued".
- Failed refund row: a refund whose result came back with ok false reads "Refund failed" (status "failed", with the failure text).
- Failed tool: row shows "Tool failed: <message>". The agent continues.
- Guard notice (inline, warning icon plus text): "Instruction ignored: text in a tool result tried to change the task." Also appears in the trace.
- Outcome summary, one of:
  - "Refund of $X issued (mock). No real money moved."
  - "Credit of $X proposed. No real money moved."
  - "No action taken."
  - "You rejected the refund. No refund was issued."

## 6. Approval card

Heading (h3, focus target): "Approve refund?" Content in a definition list:

- Customer message
- Charge: "$48.00, 12 days ago, ID ch_1042"
- Checked by policy: the rule result in plain words, for example "Within 60 days. Refund allowed up to $48.00."
- Proposed by agent: action and amount
- Agent's reasoning, labelled "Agent's reasoning (not verified)"

Buttons, left to right:

1. "Approve $X": the amount is in the label. One press.
2. "Edit amount": reveals an amount field, the helper "Maximum allowed: $Y", "Approve edited amount" and "Cancel". The field is a text field with a decimal keypad, not a native number input, so scrolling or arrow keys never change the amount. It takes only dollars and cents (digits, one point, at most two decimals, at most $9,999,999.99); other keystrokes are ignored. A leading or trailing point counts: ".5" is $0.50 and "30." is $30.00; an empty field or a lone "." shows the dollars-and-cents error. Pasting or dropping text into the field is blocked; the amount is typed.
3. "Reject": reveals an optional reason field (200 characters), "Confirm reject" and "Cancel".

Over the limit: when the agent proposes more than the policy maximum, a warning notice (icon and text, not color alone) sits above the buttons: "The agent asked for more than the policy allows. The most you can approve is $Y." "Approve $X" is disabled and points to the notice with aria-describedby, so a screen reader hears why. "Edit amount" becomes the primary button and its field is prefilled with the maximum, so Edit amount then "Approve edited amount" approves the allowed amount. Reject is unchanged. Within the maximum, the card looks and behaves as above. The server rule does not change: it still refuses any amount above the maximum.

Rules:

- The server decides. If it refuses an amount, the card stays open with an inline error: "Not allowed: <reason>." The client may pre-check but never decides. The client checks only that the edited text is dollars and cents; the policy maximum is checked by the server.
- Inline errors (focus moves to the error):
  - Server refuses the amount (422): "Not allowed: the amount must be between $0.01 and $Y."
  - Edited text is not dollars and cents: "Not allowed: enter an amount in dollars and cents, like 30.00."
  - Approval no longer open (409): "Not allowed: this approval is no longer open." The decision buttons stay disabled after it.
  - Run not found (404): "This run was not found."
  - Live run decided from another browser (403): "Not allowed: only the browser that opened the live model can decide this approval."
  - Network or other failure: "The decision could not be sent. Try again."
- Field labels: "Refund amount in dollars" (prefilled with the proposed amount, or with the maximum when the proposal is over it) and "Reason (optional)" with the helper "Up to 200 characters." An empty reason is sent as none.
- Edit amount and Reject are toggle buttons with aria-expanded. Opening one moves focus to its field; pressing it again closes it. Cancel and Escape close it and return focus to its button.
- Buttons disable while a decision is submitting, and stay disabled after the server accepts it until `approval_decided` arrives. A second press does nothing.
- After a decision the card collapses to a summary row (focus moves to it, even though the state returns to thinking). The row stays for the rest of the run:
  - "You approved a $X refund."
  - "You changed the refund from $X to $Y and approved it."
  - "You rejected the refund. Reason: <text or none given>."

## 7. Trace, Developer, Transitions and Rules views

Trace (flat list, newest at the bottom, ordered by event id; one `<ol>`, no collapsing):

- Row, first line (muted, small): sequence number, clock time (UTC), time since the `run_started` event (for example "+0.4s", or "+5m 07s" after a minute), step number on rows indented under a model call (the `model_call` row names its step in its summary), and event type.
- Row, second line: a one-line summary in plain words, built from the event's own fields:

  | Event                | Summary                                                                                                |
  | -------------------- | ------------------------------------------------------------------------------------------------------ |
  | `run_started`        | "Started <scenario title>, Demo run" or "Live run", plus " (retry)" for a retry                        |
  | `model_call`         | "Model call <step>"                                                                                    |
  | token chunks         | "Agent text: <first 80 characters>..." (whitespace folded to single spaces)                            |
  | `tool_call`          | "<tool label> on <charge id>"; for `issue_refund`: "Proposed refund of $X on <charge id>"              |
  | `tool_result`        | "<tool label> ok", or "<tool label> failed: <first 80 characters of the message>..."                   |
  | `approval_requested` | "Approval requested: $X proposed, $Y maximum"                                                          |
  | `approval_decided`   | "You approved $X", "You changed $X to $Y and approved", or "You rejected the refund"                   |
  | `guard_flagged`      | "Instruction ignored: text in a tool result tried to change the task"                                  |
  | `run_interrupted`    | "Run stopped", or "Run stopped: the live window closed"                                                |
  | `run_failed`         | "Run failed: <error code>"                                                                             |
  | `run_completed`      | "Run completed: " plus the outcome line from section 5 (for example "Run completed: No action taken.") |

  "..." is added only when text was cut. Summaries are plain text; agent text and tool output are never rendered as HTML.

- Step grouping: rows after a `model_call`, up to the next one, share its step number and get a small left indent with a border line. The `model_call` row itself, `run_started` and the final event stay unindented.
- "Needs attention" marker (warning icon plus the text "Needs attention:", never color alone) before the summary of a failed `tool_result`, `guard_flagged`, `run_failed` and `run_interrupted`.
- Rows expand to show the event JSON.
- An event that fails validation shows a degraded row: "Unreadable event #N (kept, not shown)". It has no time and no summary. The payload is not sent to the browser. Expanded text: "Details are not sent to the browser." Nothing crashes. It takes the step and indent of the rows around it.
- Token chunks are grouped into one row per model message.
- Trace updates are never announced; the run area's live region is the only one. Rows already drawn do not move as new rows stream in. Works at 360px wide.

Developer view:

- Current state, last input event, and last transition.
- A state map drawn from the transition table, as one vertical flow at every width: idle, thinking, streaming, awaiting_approval, then a block labelled "From any running state" listing the shared exit inputs, then done, error and interrupted. Stay inputs sit as chips on each node. Each outgoing move is one line: event name, an arrow, and the target state. The current node has `aria-current="true"` and a visible "Current" marker. The last applied transition is highlighted; an ignored input highlights nothing.

Transitions view:

- The h2 "Transition table", then the full table (from, input, to), always open, with the last applied row highlighted. An ignored input highlights nothing. The table sits in a focusable scroll area labelled "Transition table scroll area".

Rules view (read-only, `web/src/console/RulesPanel.tsx`):

- The h2 "Rules", then short lists under the h3 headings "Refund policy", "Human approval", "Tools and input" and "Limits". No tables.
- Refund policy: a refund is allowed only within 60 days of the charge, counted in whole days (day 60 is allowed, day 61 is not); the most that can be refunded is the charge total minus what was already refunded, and a fully refunded charge gets nothing. The window number comes from `REFUND_WINDOW_DAYS` in `shared/src/refund-policy.ts`, the same constant the policy check uses.
- Human approval: the agent only proposes; `issue_refund` always waits for a human, who can approve, edit the amount or reject. An edited amount must be between $0.01 and the policy maximum; the server refuses anything else.
- Tools and input: the agent has 3 tools, unknown arguments are rejected, and it can act only on the current case's charge. Text in a charge note or customer message is data, not instructions: a tripwire flags suspicious phrases in the trace, and the real defense is the policy code plus human approval.
- Limits: a waiting approval expires after 10 minutes and Stop cancels it; all tools are mocked and no real money moves.

## 8. Reload and resume

- The URL holds `?run=<runId>`, set with history replace (no back-button entries).
- On load with `?run=<runId>`, the UI replays the run's events from the server and rebuilds state through the reducer. A still-active run continues streaming from the last event id.
- If the run id is unknown: show a Notice "Run not found" with a "Choose a scenario" button, and clear the param. The button shows the idle state and does not start a run.
- Anyone holding the link can view the run. On a demo run they can also act on a pending approval. On a live run only the browser holding the live session can decide it.
- A run that ended while the page was closed shows its final state with no animation.

## 9. Copy

| Where              | Text                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------- |
| Demo banner        | "Demo mode: scripted agent. No AI service is called. No real refunds."                 |
| Live closed        | "Live model: closed."                                                                  |
| Live open          | "Live model: open in this browser. Closes in 14m 32s."                                 |
| Live banner        | "Live mode: runs you start call a real AI model. No real refunds."                     |
| Rate limited       | "Too many runs. Try again in N seconds." (N from the response; "1 second" when N is 1) |
| Visitor busy       | "You already have a run in progress. Stop it or wait for it to finish."                |
| Demo busy          | "The demo is busy. Try again shortly."                                                 |
| Stream cap reached | "The demo is busy. Try again shortly."                                                 |
| Live run busy      | "A live run is already in progress. Try again when it finishes."                       |
| Stream dropped     | "Connection lost. Reconnecting..." then resumes from the last event.                   |
| Empty trace        | "No events yet. Start a run."                                                          |
| Scenario locked    | "Scenario locked while a run is active"                                                |
| Case charge        | "$48.00 charge, 12 days ago" then the customer quote, then "Charge ID: ch_1042"        |
| Approval charge    | "$48.00, 12 days ago, ID ch_1042"                                                      |
| Live disclosure    | "Live model (needs passcode)"                                                          |
| Unknown run        | "Run not found"                                                                        |
| Unknown run button | "Choose a scenario"                                                                    |

Start notices (rate limited, visitor busy, demo busy, live run busy) show under the Run button in the Case card, in the same place, with no automatic retry and no new live region.

Scenario titles and descriptions: section 3.

## 10. Keyboard and focus

Tab order: skip link, theme control (System, Light, Dark), scenario picker, primary action, live disclosure (then the live passcode field and its button, or Close live model, when the control is shown), run area (tool rows, approval card), inspector tabs, the open tab's content.

- Focus moves as shown in the Focus column of section 4. Elements that receive programmatic focus use `tabindex="-1"` and a visible focus ring.
- After Approve or Reject, focus goes to the summary row.
- After Stop, focus goes to Retry. After Retry or Run again, focus goes to Stop.
- Escape closes the Edit and Reject fields and returns focus to their button.
- Tabs (desktop and mobile): every tab stays in the Tab order. Enter or Space selects the focused tab. ArrowRight and ArrowLeft move to the next or previous tab and select it, wrapping at the ends; Home and End go to the first or last tab. The "Needs your decision" badge is not a tab: arrow keys skip it, and Tab still reaches it.
- Scenario field: DOM focus stays on the field while the list is open; the active option is announced through `aria-activedescendant`. Closed, Enter, Space, ArrowDown or ArrowUp open the list with the selected option active, Home and End open it on the first or last option, and typing letters opens it on the first title that starts with them. Open, ArrowUp and ArrowDown move (stopping at the ends), Home and End jump, typing letters jumps to a matching title, Enter or Space chooses and closes, Escape closes and keeps focus on the field, and Tab closes and moves on. Neither Escape nor Tab changes the selection.
- Focus is always visible. Targets are at least 44px tall on touch layouts.

## 11. Motion and loading

- One polite live region for the whole app. No other aria-live regions.
- Motion is short, eased, and never moves layout. Only opacity, transform and color may animate. Height, width, margin, top and left stay still.
- New trace rows, run-area messages and tool rows that arrive after the page has rendered enter with a short fade and a 6px rise, plus a brief highlight that fades out. Rows present at first render, on reload, resume or replay do not animate. A run that ended while the page was closed shows its final state with no animation.
- The approval card enters with a short fade and rise. It has no exit animation.
- The status pill eases its background, border and text color when the state changes. Buttons, the scenario field and text inputs ease hover, active and focus-ring colors.
- Auto-scroll when pinned to the bottom, and "Jump to latest", scroll smoothly. Under `prefers-reduced-motion` they jump instantly. Auto-scroll starts only when run content arrives after the first render, so opening the page does not move it under the reader on a phone. Content that arrives after that, including the events a reload replays, still scrolls.
- Streaming text appends in place without animation. The spinner and any pulse stop under `prefers-reduced-motion`.
- Under `prefers-reduced-motion: reduce`, the app uses no animations or transitions, including the state map, and scroll is instant.
- Reserved space: the run area has a minimum height of 24rem, and the approval card sits in the same flow so its arrival does not shift the header, case card or primary slot.
- Contrast meets WCAG AA in the light and dark themes: text 4.5:1, large text 3:1; focus rings, control borders and icons 3:1 against what they sit on. Every color in `tokens.css` has a light and a dark value.

## 12. Design tokens and components to vendor

Vendor only what this spec uses. Map the names below to the design system's real tokens when copying.

- Colors: surface, surface-raised, text, text-muted, border, border-control, accent, accent-fill, text-on-accent, success, warning, danger, danger-fill, text-on-danger, focus-ring, disabled-fill, text-disabled, event-type colors for trace rows (event-run, event-model, event-text, event-tool, event-approval, event-outcome, event-failure, event-guard), each with a light and a dark value.
- Shadows: shadow-card, shadow-raised.
- Scale: spacing, type sizes, radius, and the selected-tab line (`--line-selected`, 2px).
- Components: Button (primary, secondary, danger), Badge or status pill, Card, Text field (number and text), Select, Notice (info, warning, error), Disclosure.

Spacing: the scale is the portfolio's 8pt scale, with the same names and pixel values (`--space-1` 4px, `-2` 8px, `-3` 12px, `-4` 16px, `-6` 24px, `-8` 32px, `-12` 48px, `-16` 64px, `-24` 96px, `-32` 128px). Padding, margin, gap and inset use only these tokens, never px, rem or em literals. `web/src/styles/no-literal-spacing.test.ts` enforces it and lists each allowed exception with its reason. Below 1024px the tab row has 12px above it and 4px below it, so the tabs never touch the header's border.

## 13. Not in M1

A timeline trace view, the 30-second recording, internationalization, authentication UI beyond the live-mode passcode.
