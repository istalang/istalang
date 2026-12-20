---
description: Raw findings (code, design, mismatches, sources) behind the help text of the content group's components and types.
status: active
last_updated: 2026-12-20
---

# content group: heading, text, caption, code, badge, stat (Direction, Change), avatar, avatarGroup, emptyState

Paths relative to `examples/hosted-app/uikit/` (U) unless absolute. Design = `/private/tmp/claude-501/s/178738214624/scratchpad/kit/Kit*.txt` (K1 Foundations, K3 Actions, K5 Data).

## Heading
- Code (`content/heading/heading.tsx`): `stepOf(LEVELS, level)` clamps level to 1..3 (`kit/steps.ts`): below 1 → 1, above 3 → 3. Tags h1/h2/h3. Level 1 `text-heading-1-compact` (26px) → `@regular:text-heading-1` (32px); level 2 19px → 21px; level 3 15.5px semibold, no compact step (`styles/kit.css` `@theme`). `@regular` = container ≥ 520px. `text-pretty`, no truncation/clamp → wraps. Page (level 1), Section (level 2, or 3 when nested in a section), Card (level 3) draw titles through the same `HeadingText`.
- Design (K3 "Heading"): level 1|2|3 default 2; "1 once per page (Page does it)"; plain text only; compact: 1 → 26, 2 → 19; wraps, never truncates; "Page, Section and Card already render their own titles, so Heading is mostly used inside a Stack".
- Mismatch: design says level is 1|2|3; code accepts any Int and clamps. Design's fonts (Playfair Display for 1–2, Inter 600 for 3) vs code (`--font-display: var(--font-ui)`, one family): not documented either way.

## Text
- Code (`content/text/text.tsx`): `<p>`; size `Sm` → `text-row` 13.5px, anything else (Md, Lg) → `text-body` 15px/1.6 (`styles/theme.css`, `kit.css`). `wrap-break-word`. Colour: `muted` → `text-ink-2` and wins over tone; else `toneColours[tone].text` (`values/tone/tone.ts`): Neutral ink-1, Info `text-ink-2` (no own text colour), Success/Warning/Danger status text colours. `strong` → semibold. `lines` via `stepOf([line-clamp-1..3])` → clamps 1..3; wrapped in `TooltipFrame` (react-aria Tooltip, delay 500 ms, focusable wrapper) always when `lines` is set, even if the text isn't actually cut. Align: Start emits no class (follows its box, comment says "a table's end column"); Center/End → text-center/end; Stretch → text-justify; Baseline → text-start (`values/align/align.ts`).
- Design (K3 "Text"): "Body copy and short values. The only way to show prose"; size md|sm (sm for meta lines/dense lists); tone default|muted|success|warning|danger; weight regular|strong; lines 1|2|3 "Clamp with an ellipsis; full text in a tooltip"; align start|center|end, "center only inside EmptyState-like layouts"; children string|Link|Code, "inline emphasis limited to a Link, Code or a strong span".
- Mismatches: design has `tone` incl. `muted` as a tone and `weight`; code has `muted` and `strong` bools beside a 5-value `tone` (Neutral/Info/Success/Warning/Danger). Design md 15 / sm 13.5 (K1) matches; code's Lg draws as Md (not in design). Design children may include Link/Code; code takes a String only (no inline Link/Code). Design align has 3 values; code has Align's 5 (Stretch justifies, Baseline = Start). Code's tooltip appears whenever `lines` is set.
- Not confirmed (left out): whether `<p>` stretches in a Row.

## Caption
- Code (`content/caption/caption.tsx`): `<p>`, `font-mono`, `text-caption` 11px, medium, uppercase, `tracking-[0.14em]`, `text-ink-2`. No truncation, no responsive rule.
- Design (K3 "Caption · Link · Code"): "uppercase eyebrow over a title or group"; "Short. Rendered in capitals; write it in normal case."; example "Procurement · step 2". K1 type table: IBM Plex Mono 500, 11, caps, spaced.
- Mismatch: design says letter-spacing is dropped for Persian/Arabic (K1); no rule for it found in `styles/*.css` or the component (not documented). Design font IBM Plex Mono vs code `--font-mono` (Geist Mono stack).

## Code
- Code (`content/code/code.tsx`): inline `<code class="w-fit rounded-sm bg-surface-container px-1.5 py-px font-mono text-control(12.5px) text-ink-1">`; block `<pre class="overflow-x-auto rounded bg-ink-1 px-4 py-3.5 font-mono text-canvas text-control leading-[1.65]">`. `pre` default whitespace keeps line breaks/spaces, no wrapping, scrolls sideways. No highlighting, no copy button. `text()` reads as `` `text` ``.
- Design (K3): "Code shows ids, paths and keys"; `Code.block` "Multi-line block with horizontal scroll"; K1: IBM Plex Mono 12.5 "ids, paths".
- Mismatch: none besides the font family; design children string only, same.

## Badge
- Code (`content/badge/badge.tsx`): `BadgeFrame`: `inline-flex items-center gap-1 rounded-sm px-2 py-0.5 font-medium text-badge(11.5px)` + `toneColours[tone].wash` + `.text`. Leading: icon if set, else a 6px (`size-1.5`) dot in `bg-current`, else none; icon wins over dot. Not interactive. No responsive rule. `BadgeFrame` is reused by platform pages (`platform/web/chat-page.tsx`, count badge), `page.status` is a nested slot (`layout/page/page.schema.ts`: "its status (`status`, a Badge)").
- Design (K5 "Badge"): "A short status or category on a record. Colour comes from tone only, and each tone has one meaning across the app."; label "One or two words"; dot "Leading dot, for statuses (as opposed to categories)"; icon "Instead of dot". K1 tone meanings: neutral no judgement (draft, archived, counts); info something is happening (in review, new, synced); success done and good (approved, paid, valid); warning needs attention soon (due, low stock, partial); danger failed or destructive (rejected, overdue, errors). Used as Page `status`/`actions`, table cell, list `trailing`.
- Mismatch: none. (Info's text is `text-ink-2`, the secondary ink, since the tokens give info no text colour.)
- Not confirmed (left out): whether a long label wraps inside the chip; whether `inline-flex` stretches in a default (Stretch) Stack as Button's `w-fit` is made to avoid.

## Stat, Direction, Change
- Code (`content/stat/stat.tsx`): column gap 1.5: label (`text-row` 13.5px, ink-2); value (`font-bold font-display text-2xl` = 28px per `styles/tokens.css`, tabular-nums); change in a `flex-wrap items-baseline gap-x-2` span with the value, so it wraps under the value when narrow: `text-sm` 13px medium, `↑ value` for Direction Up, `↓ value` for Down, colour `toneColours[direction === good ? 'Success' : 'Danger'].text`; no neutral colour for a change. help: `text-control` 12.5px ink-2 below. `value`, `change.value` are plain Strings drawn as given. Not interactive, no responsive rule. `text()` reads `label: value`.
- Design (K5 "Stat"): "One number that matters, for dashboards and summaries. Usually several in a Grid, each in a Card."; value number|string "Formatted with the same options as NumberInput"; `format`/`currency`; change `{ value, direction, good }` "Green when the change is good, red when not."; help "Small line under the value"; Responsive "Follows its Grid: 3 → 2 → 1" (that is Grid's behaviour; Stat has none of its own).
- Mismatches: design value is number|string with NumberInput formatting and `format`/`currency` props; code takes a String only, no formatting. Design change.value is a number (examples `value: 6`), code a String. Design direction values lowercase "up"|"down"; code `Direction.Up/Down`. Design example reads "6 since last week"; code draws only arrow + value (the "since last week" must be in the text).
- Example in `ista/kitchen/content.ista`: Up with good Down → red.

## Avatar
- Code (`content/avatar/avatar.tsx`, `profiles.ts`, `platform/web/app.tsx`): name = `Profiles` context `nameOf(person)`: `people.find(id)?.name ?? id`, so an unknown id shows the id as the name. Chip: round, neutral fill (`bg-surface-container`), semibold ink-2; initials = first letters (upper-cased) of the first two whitespace-separated words. Sizes Sm `size-6` 24px, Md `size-8` 32px, Lg `size-11` 44px. Wrapper `title={name}` (native tooltip) always. `showName` → the name as a `<span>` after an 8px gap; the chip gets `aria-hidden`. Never renders a photo. No responsive rule.
- Design (K5 "Avatar"): "A person. Shows their photo, or their initials on a neutral fill."; `name` required "initials and tooltip come from it"; `image` url; size sm|md|lg 24, 32, 44.
- Mismatches: design has `name` and `image` props; code takes a `person` id (PersonId), the platform supplies the name, and there is no image/photo path. Sizes match.

## AvatarGroup
- Code (`content/avatar-group/avatar-group.tsx`): `avatars.slice(0, max(0, max))`; wrapper `inline-flex items-center -space-x-2` (8px overlap), `[&>*>:first-child]:ring-2 ring-canvas` ringing each avatar's chip; remainder `+${n}` chip only when n > 0, `size-8` (32px) round, `bg-surface-container-high`, semibold ink-2, text-xs, ring. No press, no expand. Drawn children are whatever nested components are given (not restricted to avatars). `max` default 3.
- Design (K5 "Avatar" table): `AvatarGroup.max` number default 3, "Group of avatars, then '+n'". Sizes-and-group figure shows overlapping circles and "+4".
- Mismatch: none stated; the chip is fixed at 32px whatever the avatars' size (not in design).

## EmptyState
- Code (`content/empty-state/empty-state.tsx`, `records/collection/collection.tsx`): `flex flex-col items-center gap-3 px-4 py-10 text-center`: 48px (`size-12`) rounded tile `bg-surface-container text-ink-2` with a 24px icon; title `font-semibold text-row`(13.5px) ink-1; description (omitted when null) `text-sm` 13px ink-2; action node(s) below. Default icon `Inbox`. No responsive rule, not interactive; long text wraps (no truncation classes). In collections: `records === 0 && !loading` → `EmptyBox` (`rounded-lg border border-hairline bg-surface-elevated`) holding `empty`, nothing drawn if `empty` has no children; while `records === 0 && loading` placeholder lines show (a table draws its own). `EmptyStateFrame` is also used by platform pages (`platform/web/chat-page.tsx`).
- Design (K5 "EmptyState"): "What a screen, table or list shows when there is nothing to show yet, and the one action that changes that."; icon default 'inbox'; title "Says what is missing"; description "Says how it gets filled"; action Button "Secondary, or primary when it is the only action on the page". Examples: "Nothing waiting for you / Requests that need your approval show up here."; "No results for 'lapptop' / Check the spelling or clear the filters." + "Clear filters". K5 Table: "Skeleton rows while loading; EmptyState when there are no rows."
- Mismatch: design `action` is a Button; code's `action` is a `nested()` slot that draws whatever nodes it is given (several allowed). Examples use `icon: Icon.Search` / `Icon.User` (`ista/showcase/purchase/requests-list.ista`, `people/people.ista`).

## Sources
- Code: `content/*/*.tsx`, `content/avatar/profiles.ts`, `kit/steps.ts`, `kit/ui.ts`, `styles/kit.css`, `styles/theme.css`, `styles/tokens.css`, `values/tone/tone.ts`, `values/align/align.ts`, `overlays/tooltip-frame.tsx`, `layout/children.ts`, `records/collection/*`, `layout/{page,section,card}/*`, `platform/web/app.tsx`.
- Apps: `ista/kitchen/content.ista`, `ista/showcase/purchase/{review,requests-list}.ista`, `ista/showcase/people/people.ista`.
- Design: Kit1-Foundations.txt (type, tones, size classes), Kit3-Actions.txt (typography), Kit5-Data.txt (Badge, Avatar, Stat, EmptyState).
