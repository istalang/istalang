---
description: Component catalog of the "UI kit" design artifact (Kit1–Kit7 pages, plus builder-page widgets not in the kit), as evidence for the uikit schema.
status: active
last_updated: 2026-12-19
---

# UI kit catalog (design artifact)

Source: artifact `1dc62e89-d230-46ec-9db4-d984e1c635bb`, version `1797665127-b70b`. Pages read in full: `project/Kit1-Foundations.dc.html` … `Kit7-Example.dc.html`, `project/canvas.json`. Skimmed: `Fields`, `Groups`, `Layout`, `Config`, `Fill` (builder pages). Quotes are verbatim from the pages; CSS values come from the stylesheet that every Kit page embeds identically (17 536 bytes each).

`canvas.json`: two pages. Page `kit` ("UI kit · the only components an app can use") holds the seven Kit boards: K1 Foundations (rules, size classes, tokens), K2 Layout (AppShell, Page, Section, Card, Stack, Row, Grid), K3 Typography and actions, K4 Inputs and Form, K5 Data (Table, List, Badge, Stat, Timeline), K6 Feedback and navigation, K7 Example (one screen at three widths). Page `builder` ("Form builder · WYSIWYG") holds Main, Prototype, Fill, Fields, Groups, Layout, Config: a form-builder product, whose widgets use a different vocabulary (`widget: 'input'`…).

Notation on the kit pages is JSX-like: "Prop names, types and defaults are the contract; your language spells them its own way."

---

## 1. Foundations (K1)

### Rules (verbatim titles)

1. **Only kit components.** "No HTML, CSS or custom drawing. If an app needs something the kit lacks, it is added to the kit once, not built inside the app."
2. **Meaning, not values.** "Style props are short lists: variant, tone, size. There are no colour, pixel, font or class props."
3. **Containers own the space.** "Components have no margins. Space comes from Stack, Row and Grid (gap sm, md or lg) and from the fixed padding of Page, Section and Card."
4. **Responsive by container.** "Every component reads the width of the box it sits in and picks one of three size classes. Nothing is set per screen or per device."
5. **Words are words.** "Text goes through Heading, Text, Caption and label props, as plain translatable strings. Layouts mirror for right-to-left languages on their own."
6. **One primary action per area.** "Amber marks the single most important action in a page, card or dialog. Everything else is secondary or ghost; danger is for destroying things."

### Size classes (measured on the container's width, not the screen)

| Class | Width (px) | Use |
|---|---|---|
| compact | < 520 | phones, side panels, half-width cards, small dialogs; one column; actions stack |
| regular | 520 – 839 | tablets, laptop pages, large dialogs; at most two columns |
| wide | ≥ 840 | desktop pages, full-width cards; full grids and tables |

Containers that establish a size class: Page body, Section, Card, Dialog, Grid cell ("a component reads the nearest one"). Only AppShell reads the window. "App builders never pick a class; they only say how many columns a Grid or Form may have at most." CSS: `.uk-card`, `.uk-main`, `.uk-cq` carry `container-type:inline-size`; breakpoints `@container (max-width: 839px)` and `(max-width: 519px)`.

"What changes in each class" table (wide / regular / compact):

| Thing | Wide | Regular | Compact |
|---|---|---|---|
| Grid · Form | columns as set (1–4) | at most 2 columns | 1 column |
| DescriptionList | columns as set (1–3) | at most 2 | 1, label above value |
| Table | every column | hides `priority: low` columns | becomes a list of cards |
| Actions | in a row, aligned to the end | in a row | stacked full width, primary on top |
| Page header | actions beside the title | beside the title | actions below the title, full width |
| Section header | actions at end of title row | same | same; two or more fold into "More" |
| AppShell | sidebar with labels | icon rail | top bar with a menu |
| Padding | Page 32 · Card 24 | Page 24 · Card 24 | Page 16 · Card 16 |
| Steps · Pagination | full row | full row | "Step 2 of 4" with a bar · prev / next |
| Dialog · Menu | centred · drop-down | centred · drop-down | full-screen sheet · sheet from the bottom |
| SegmentedControl · Tabs | natural width | natural width | stretches · scrolls sideways |
| Heading | 1: 32 · 2: 21 | same | 1: 26 · 2: 19 |
| Control height | 40 · sm 32 | same | 44 · sm 40, for touch |

Ruler marks drawn on the board: 0, 375, 520, 768, 840, 1024, 1280.

### Colours ("semantic roles; apps never pick colours directly")

| Name | Value | Role |
|---|---|---|
| Midnight | `#000814` | text, dark fills |
| Prussian | `#003566` | secondary text, icons |
| Oxford | `#001D3D` | app shell |
| White | `#FFFFFF` | cards, inputs |
| Mist | `#F4F7FA` | page background |
| Fog | `#EDF1F7` | muted fills |
| Line | `rgba(0,8,20,.12)` | borders, separators |
| Amber | `#F7B731` | the primary action |
| Gold | `#FFC500` | accents on dark |

Other values used in the stylesheet (not named as tokens): input border `rgba(0,8,20,.16)`; placeholder `rgba(0,53,102,.62)`; avatar/progress track/timeline line `#E3E9F1`; error border `#D92D20`; focus ring on inputs `0 0 0 3px rgba(247,183,49,.45)` with border `#000814`; error ring `0 0 0 3px rgba(217,45,32,.12)`; button focus `0 0 0 2px #fff, 0 0 0 4px #003566`; disabled opacity `.45`; nav text on dark `#C9D3DF`; codeblock text `#E6ECF3`; selected table row `#F7F9FC`; canvas outside frames `#E9EDF2`.

### Tones ("the only colour choice an app makes: Badge, Alert, Text, Progress, Timeline take tone")

| Tone | Example | Meaning | Badge bg / fg | Alert bg / border / fg | Text fg |
|---|---|---|---|---|---|
| neutral | Draft | "No judgement: draft, archived, counts." | `#EDF1F7` / `#000814` | — (Alert has no neutral) | default `#000814`, muted `#003566` |
| info | In review | "Something is happening: in review, new, synced." | `#E6EEF7` / `#003566` | `#E6EEF7` / `rgba(0,53,102,.25)` / `#003566` | — (Text has no info) |
| success | Approved | "Done and good: approved, paid, valid." | `#E8F3EC` / `#1E6B3A` | `#E8F3EC` / `rgba(30,107,58,.3)` / `#1E6B3A` | `#1E6B3A` |
| warning | Due soon | "Needs attention soon: due, low stock, partial." | `#FFF3D6` / `#7A5200` | `#FFF3D6` / `rgba(247,183,49,.6)` / `#7A5200` | `#7A5200` |
| danger | Rejected | "Failed or destructive: rejected, overdue, errors." | `#FEF3F2` / `#B42318` | `#FEF3F2` / `rgba(217,45,32,.35)` / `#B42318` | `#B42318` |

Timeline dots use the same bg/fg pairs (`.uk-tld.ok/.bad/.warn`, default `#EDF1F7`/`#003566`). Progress fill: default `#000814`, success `#1E6B3A`, danger `#B42318`. Required mark and errors share `#B42318`.

Note: each component accepts a different subset of tones (see §2): Text `default|muted|success|warning|danger`; Badge `neutral|info|success|warning|danger`; Alert `info|success|warning|danger`; toast `neutral|success|danger`; Progress `default|success|danger`; Timeline item `tone?` (values not listed).

### Type ("six roles, one family per role"; seven rows shown)

| Role | Font | Size / line | Notes |
|---|---|---|---|
| `<Heading level={1}>` | Playfair Display 700 | 32 / 26 compact; CSS line-height 1.15, letter-spacing -.01em | "once per page" |
| `<Heading level={2}>` | Playfair Display 700 | 21 / 19; lh 1.25 | sections |
| `<Heading level={3}>` | Inter 600 | 15.5; lh 1.35 | cards, groups |
| `<Text>` | Inter 400 | 15 / 24 (lh 1.6) | |
| `<Text size="sm">` | Inter 400 | 13.5 / 20 (lh 1.5) | |
| `<Caption>` | IBM Plex Mono 500 | 11, caps, letter-spacing .14em, `#003566` | |
| `<Code>` | IBM Plex Mono 400 | 12.5; inline bg `#EDF1F7`, radius 5, padding 1px 6px | block: bg `#000814`, fg `#E6ECF3`, lh 1.65, padding 14px 16px, radius 10 |

"Persian and Arabic text falls back to Vazirmatn in every role. Letter-spacing is dropped for those scripts." Stat value: Playfair 700 28/1.1. Label: Inter 600 13.5/1.3. Help/error: Inter 400 12.5/1.45. Table header: IBM Plex Mono 500 10.5, .12em caps.

### Space, corners, depth ("three gaps, four radii, one shadow")

- Gaps: `sm` 8 · `md` 16 · `lg` 24.
- Radii: 6 (badges, tags) · 10 (buttons, inputs) · 14 (cards, tables) · 16 (dialogs). The stylesheet also uses 5 (inline code, checkbox), 7 (tag chip, tooltip), 8 (sm button, menu item, calendar cell, pagination), 9 (nav item), 11 (segmented track, switch), 12 (menu, alert, list, table, dropzone, timeline/empty icon tile).
- Shadow: `0 12px 32px rgba(0,8,20,.14)` — "only what floats: menus, dialogs, toasts". In the stylesheet: menu `.14`; calendar `.12`; toast `0 12px 32px rgba(0,8,20,.2)`; dialog `0 24px 60px rgba(0,8,20,.22)`.

### Icons

Per coordinator: icon set skipped (lucide will be used). The kit types icon props as `IconName` ("icon props take one of these names; the set grows in the kit, never in an app"). Components that take an icon:

- `Button.icon` (leading; replaced by spinner when loading)
- `IconButton.icon` (required in practice)
- `Badge.icon` ("Instead of dot")
- `EmptyState.icon` (default `'inbox'`)
- `NavItem.icon` (AppShell)
- `MenuItem.icon?`
- `Select` option `icon?`
- `SegmentedControl` option `icon?`
- `TimelineItem.icon?`
- `TextInput.icon` — only `'search'`
- `List` item `leading: Avatar | icon`
- Alert: "Icon comes from tone" (not a prop).

### Props every component shares ("listed once here, not repeated on each component")

| Prop | Type | Default | Note |
|---|---|---|---|
| `id` | string | — | "Stable name for tests and analytics. Every component takes it." |
| `disabled` | boolean | false | "Every interactive component. Disabled things stay visible and say why in their help text." |
| `loading` | boolean | false | "Button, Table, List, Card, Select. Shows the component's own loading state" |
| `label · help · error` | string | — | "Every input. label is required (it is also what screen readers read). error is set by validation." |
| `required · readOnly` | boolean | false | "Every input. readOnly shows the value as text in a quiet box, for review screens." |
| `span` | `'full'` | — | "Read by a parent Grid or Form: the child takes the whole row. The only layout prop a child ever has." |
| `onClick · onChange · onSubmit` | function | — | "Events. Inputs are controlled: value + onChange." |

"What a component never takes": `style, className, css`; `margin, padding, width, height`; `color, background, font` (use tone and variant); `left, right` (use start and end; RTL mirrors them); "children as raw HTML" ("children are kit components or plain strings").

---

## 2. Components per Kit page

Field props shorthand used by K4: "…field props" = `label · help · error · required · disabled · readOnly · span · value · onChange`.

### K2 · Layout (8 components: AppShell, Page, Section, Card, Stack, Row, Grid, Separator; nested type NavItem)

Nesting rules ("How it nests"):
1. AppShell holds one Page.
2. Page holds Sections (or, on simple screens, components directly).
3. Section holds a Form, a Grid, a Card, a Table or a Stack.
4. Grid and Form hold the items that go side by side.
5. Card holds anything but another Card. Inside, the same rules start over against the card's width.
6. Space between any two things is a container's gap. Nothing adds its own margin.

Skeleton diagram: `AppShell > Page(title, actions) > [Section > Form columns={2} > TextInput, Select, TextArea span=full] [Section > Grid columns={3} > Card>Stat ×3] [Section > Card > Table]`.

#### AppShell
"The outer frame of an app: navigation, the signed-in user and the current page. Used once, at the root. Nothing else may draw navigation."

| Prop | Type | Default | Note |
|---|---|---|---|
| title | string | — | App name in the brand slot |
| logo | image | — | Square mark beside the title |
| nav | NavItem[] | — | `{ label, icon, href, badge?, active? }`. "One level; a NavItem may hold items for one sub-level." |
| user | `{ name, image?, menu? }` | — | "Opens a Menu." |
| actions | IconButton[] | — | Global actions such as notifications. At most 3. |
| children | Page | — | "Exactly one Page." |

- Responsive (reads the window): wide 232 px sidebar with labels; regular 64 px icon rail, labels as tooltips; compact 52 px top bar, nav in a drawer. "The area beside it is the container for the Page."
- Interaction: click nav item (navigate); compact: menu button opens nav "as a drawer from the start edge, over a scrim. Closes on pick or tap outside." (open/close). User avatar opens a Menu.
- Visuals: sidebar bg Oxford `#001D3D`; active nav `#003566` bg, white; nav badge count pill `rgba(255,255,255,.14)`; nav item height 38, radius 9.
- Children: exactly one Page.

#### Page
"One screen: its title, where it sits, its status and its main actions, then Sections. Width is capped at 1200."

| Prop | Type | Default | Note |
|---|---|---|---|
| title | string | — | Heading 1. Required. |
| description | string | — | One line under the title |
| back | `{ label, href }` | — | Link to parent screen, above the title |
| status | Badge | — | Beside the title |
| actions | Button[] | — | "At most one primary. More than 3 fold into a 'More' menu." |
| width | `'normal' \| 'narrow'` | `'normal'` | narrow caps at 720 |
| children | Section \| Grid \| Card… | — | Stacked with 24 px gaps |

- Responsive: padding 32/24/16; compact: actions below title, full width, primary on top.
- Composition: renders Heading 1, Badge (status), Button(s), a back link, "More" Menu on overflow.

#### Section
"A titled part of a Page. Sits directly on the page background, without a box."

| Prop | Type | Default | Note |
|---|---|---|---|
| title | string | — | Heading 2 |
| description | string | — | |
| actions | Button[] | — | "Ghost or secondary, size sm. No primary inside a Section." |
| collapsible | boolean | false | Title becomes a toggle |
| defaultOpen | boolean | true | |
| children | any kit component | — | Stacked with 16 px gaps |

- States: open / closed (collapsed example shows a count badge "6" beside the title "Approval history").
- Interaction: toggle open/close when collapsible.
- Compact: two or more actions fold into a "More" menu.
- Also usable inside a Form to title a group of fields (K4).

#### Card
"A box that groups related content so it stands apart… Cards never sit inside cards."

| Prop | Type | Default | Note |
|---|---|---|---|
| title | string | — | Heading 3 |
| description | string | — | |
| actions | Badge \| IconButton \| Menu | — | Top end corner. "Small things only." |
| footer | Actions | — | Separated by a line |
| variant | `'default' \| 'muted'` | `'default'` | muted: Mist fill |
| onClick · href | function \| string | — | "Whole card becomes one target, with a hover border. Then it may not hold other buttons." |
| children | any kit component except Card, Page | — | |

- Also takes `loading` (shared props list).
- States: default, muted, clickable + hover (border `rgba(0,53,102,.45)`).
- Visuals: bg white, border Line, radius 14, padding 24 (16 compact), inner gap 16; footer `border-top` + 16 padding.
- Rule: "No card inside a card. Use Separator or Section inside a card instead."
- Card is a size-class container.

#### Stack
"Puts children in a column. The default container."

| Prop | Type | Default |
|---|---|---|
| gap | `'sm' \| 'md' \| 'lg'` | `'md'` (8/16/24) |
| align | `'stretch' \| 'start' \| 'center'` | `'stretch'` (horizontal) |
| children | any | — |

Responsive: "Never changes."

#### Row
"Puts children side by side and wraps them when space runs out. For small things… Not for page columns; use Grid."

| Prop | Type | Default |
|---|---|---|
| gap | `'sm' \| 'md'` | `'sm'` (8/16) |
| align | `'center' \| 'start' \| 'baseline'` | `'center'` (vertical) |
| justify | `'start' \| 'end' \| 'between'` | `'start'` ("start and end follow reading direction") |
| wrap | boolean | true ("false only for a single line that may truncate, such as a breadcrumb") |
| children | any | — |

Responsive: "Wraps. Never turns into a column on its own."

#### Grid
"Equal columns that reduce themselves as the container gets narrower. The only way to put larger blocks side by side."

| Prop | Type | Default |
|---|---|---|
| columns | `1 \| 2 \| 3 \| 4` | 2 ("The most columns, used when the container is wide.") |
| gap | `'md' \| 'lg'` | `'md'` (16/24) |
| children | any | — ("A child with span="full" takes the whole row.") |

- Responsive: wide as set; regular ≤ 2; compact 1; measured on the Grid's own container.
- Rule: "No uneven column widths. A sidebar-and-content layout comes from AppShell, a main-and-side split from Page width + Card."
- Each Grid cell is a size-class container.

#### Separator
"A thin line between groups… Prefer the gaps of Stack and Section."

| Prop | Type | Default |
|---|---|---|
| label | string | — ("Short text centred on the line, e.g. 'or'.") |
| orientation | `'horizontal' \| 'vertical'` | `'horizontal'` ("vertical only inside a Row") |

No children. Not interactive.

### K3 · Typography and actions (10 components: Heading, Text, Caption, Link, Code, Button, IconButton, Actions, Menu, Tooltip)

"Text is never styled directly. Pick a role."

#### Heading
| Prop | Type | Default | Note |
|---|---|---|---|
| level | `1 \| 2 \| 3` | 2 | "1 once per page (Page does it). 2 for sections, 3 for groups." |
| children | string | — | "Plain text only." |

"Page, Section and Card already render their own titles, so Heading is mostly used inside a Stack." Long titles wrap, never truncate.

#### Text
"Body copy and short values. The only way to show prose. Inline emphasis is limited to a Link, Code or a strong span."

| Prop | Type | Default | Note |
|---|---|---|---|
| size | `'md' \| 'sm'` | `'md'` | sm for meta lines and dense lists |
| tone | `'default' \| 'muted' \| 'success' \| 'warning' \| 'danger'` | `'default'` | |
| weight | `'regular' \| 'strong'` | `'regular'` | |
| lines | `1 \| 2 \| 3` | — | "Clamp with an ellipsis; the full text shows in a tooltip." |
| align | `'start' \| 'center' \| 'end'` | `'start'` | "center only inside EmptyState-like layouts" |
| children | string \| Link \| Code | — | inline children |

#### Caption
| Prop | Type | Note |
|---|---|---|
| children | string | "Short. Rendered in capitals; write it in normal case." |

"an uppercase eyebrow over a title or group."

#### Link
| Prop | Type | Default | Note |
|---|---|---|---|
| href \| onClick | string \| function | — | "href navigates, onClick acts. A Link that acts like a button should be a Button." |
| external | boolean | false | "Opens a new tab and adds an arrow icon." |
| children | (string, implied) | | |

Interaction: press → navigate or act.

#### Code
| Prop | Type | Default | Note |
|---|---|---|---|
| children | string | — | |
| block | boolean | false | "Multi-line block with horizontal scroll." |

#### Button
"Starts an action or goes somewhere. The label says what happens, as a verb."

| Prop | Type | Default | Note |
|---|---|---|---|
| label | string | — | "Required, even with an icon." |
| variant | `'primary' \| 'secondary' \| 'ghost' \| 'danger'` | `'secondary'` | "One primary per Page, Card or Dialog." |
| size | `'md' \| 'sm'` | `'md'` | sm inside tables, toolbars, section headers |
| icon | IconName | — | Leading icon |
| loading | boolean | false | "Spinner replaces the icon, label stays, clicks are ignored." |
| disabled | boolean | false | |
| onClick \| href \| submit | function \| string \| true | — | "submit: submits the surrounding Form." |

- States shown: hover, focus, loading ("Submitting"), disabled.
- Visuals: primary Amber bg; secondary white + border `rgba(0,8,20,.16)`; ghost transparent, `#003566` text; danger `#B42318` bg white text. md 40 h / 16 px pad / radius 10 / Inter 600 14; sm 32 h / 12 pad / radius 8 / 13. Compact: 44 and 40.
- Responsive: natural width; in compact Actions, stretches full width.
- Rule: "Never two primary buttons in the same Page, Card or Dialog."
- Three mutually exclusive targets: onClick, href, submit.

#### IconButton
"A button with only an icon… The label is still required and shows as a tooltip."

| Prop | Type | Default | Note |
|---|---|---|---|
| icon | IconName | — | |
| label | string | — | Required. Tooltip + screen-reader name |
| variant | `'ghost' \| 'secondary'` | `'ghost'` | |
| size | `'md' \| 'sm'` | `'md'` | 40 or 32 px square (44/40 compact) |
| onClick | function | — | |

Press. Composition: built-in Tooltip from `label`.

#### Actions
"The button group at the end of a form, card, dialog or page header. It orders and aligns its buttons and handles narrow widths."

| Prop | Type | Default | Note |
|---|---|---|---|
| children | Button[] | — | "Write them in reading order; the primary goes last." |
| align | `'end' \| 'start' \| 'between'` | `'end'` | "between pushes the first button to the start (e.g. Delete … Cancel, Save)." |
| overflow | number | 3 | "Buttons beyond this fold into a 'More' menu, except the primary." |

- Children: only Button.
- Compact: "buttons stack full width in reverse order, so the primary is on top."
- Composition: generates a Menu ("More") for overflow. Gap 10 px in CSS.
- Used by: Form.actions, Card.footer, Dialog.actions.

#### Menu
"A list of actions that opens from a trigger: row actions, 'More', the user menu. For choosing a value use Select instead."

| Prop | Type | Default | Note |
|---|---|---|---|
| trigger | Button \| IconButton | — | |
| items | MenuItem[] | — | `{ label, icon?, onSelect, danger?, disabled?, shortcut? }` · `'separator'` · `{ group: label, items }` |
| align | `'start' \| 'end'` | `'end'` | edge of trigger |

- Interaction: press trigger → open; pick an item → `onSelect`; close.
- Item states: hover/active (`.on` bg Fog), danger (red), disabled (.45), shortcut text (e.g. "⌘E"), group header ("Move to"), separator.
- Responsive: below the trigger, flips up near bottom; compact: sheet from the bottom with larger rows.
- Visuals: white, border Line, radius 12, padding 6, shadow, min-width 200.

#### Tooltip
"A short hint on hover or focus. Only for extra detail."

| Prop | Type | Note |
|---|---|---|
| content | string | "One short sentence, no actions." |
| children | IconButton \| Badge \| Text | "Must be focusable or readable on its own." |

- Interaction: hover/focus; touch: long press.
- Visuals: bg Midnight, white Inter 500 12, padding 6×9, radius 7.
- Children: exactly one of IconButton/Badge/Text.

### K4 · Inputs and Form (12 components + the shared field frame: Form, TextInput, TextArea, NumberInput, Select, RadioGroup, Checkbox, CheckboxGroup, Switch, SegmentedControl, DatePicker, FileUpload)

#### Field frame ("Every input is a field")
"All inputs share one frame and the same props." Anatomy: (1) label, required shown as a red mark — "Optional fields say 'Optional' in their help instead, when most fields are required"; (2) control, "40 px tall, takes the field's full width"; (3) help, "replaced by error when validation fails. One line where possible."

| Prop | Type | Default | Note |
|---|---|---|---|
| label | string | — | "Required. Hidden only inside a Table cell, where the column header is the label." |
| help | string | — | |
| error | string | — | "Usually set by Form validation, not by hand." |
| required | boolean | false | |
| disabled | boolean | false | "Can't change, not sent." |
| readOnly | boolean | false | "Can't change, still sent. For review steps." |
| span | `'full'` | — | Take the whole row in a Form or Grid |
| value · onChange | `T · (T) => void` | — | Controlled |

States shown: Default (placeholder), Focused (border `#000814`, amber ring), Error (red border + ring, alert icon + message "Enter a title."), Disabled (bg Mist, text Prussian, help "Set by the system."), Read only (bg Mist, no border), Optional (help reads "Optional").

Not presented as a standalone component; it is the shared frame of every input below.

#### Form
"Wraps fields, lays them out, validates them and submits them."

| Prop | Type | Default | Note |
|---|---|---|---|
| columns | `1 \| 2` | 1 | "At most 2: forms are read top to bottom. Wide fields take span="full"." |
| value | object | — | "The whole record. Fields bind by name." |
| onSubmit | `(value) => void \| Promise` | — | "While the promise runs, the submit Button shows loading." |
| actions | Actions | — | After the fields, aligned to the end |
| validate | `'submit' \| 'blur'` | `'blur'` | "When errors first appear. After a failed submit, fields recheck as you type." |
| children | fields · Section · Separator | — | "A Section inside a Form titles a group of fields." |

- Fields take a `name` prop in Form examples (`<TextInput name="title" …/>`) — `name` is not in the field-props table; it binds to `value` by name.
- Validation display: "After a failed submit, an error summary appears on top and links to each field." Shown as a danger Alert-like box "2 fields need attention" with links "Title · Needed by"; each field shows its own error.
- Responsive: 2 columns only at ≥ regular; 1 in compact; actions stack.
- Rules: "Fields never sit side by side by any other means than columns. Don't put a Form inside a Table."
- Interaction: submit (via `Button submit`), edit fields.

#### TextInput
"One line of text: names, titles, emails, phone numbers, ids."

| Prop | Type | Default | Note |
|---|---|---|---|
| …field props | | | value: string |
| type | `'text' \| 'email' \| 'phone' \| 'url' \| 'password'` | `'text'` | "Sets keyboard, validation and autocomplete." |
| placeholder | string | — | "An example, never the label." |
| maxLength | number | — | "Counter appears at 80%." (e.g. "48 / 60") |
| icon | `'search'` | — | "Only search gets an icon; it also adds a clear button." |

Edits a string. Search variant: leading icon + clear (×) button.

#### TextArea
"Several lines of plain text… Grows with its content up to twice its starting height, then scrolls."

| Prop | Type | Default | Note |
|---|---|---|---|
| …field props | | | value: string |
| rows | `3 \| 5 \| 8` | 3 | Starting height |
| maxLength | number | — | Shows a counter ("98 / 500") |
| placeholder | string | — | |

"In a 2-column Form, give it span="full"." Min height 88 in CSS.

#### NumberInput
"Numbers, money and percentages. Formats on blur in the user's locale and stores a plain number."

| Prop | Type | Default | Note |
|---|---|---|---|
| …field props | | | value: number |
| format | `'number' \| 'currency' \| 'percent'` | `'number'` | |
| currency | string (ISO 4217) | — | "Fixed code, or pass currencies to let the user pick." |
| currencies | string[] | — | "Adds a currency picker at the end." |
| min · max · step | number | — | "step also sets decimals." |
| unit | string | — | Suffix such as "kg" or "days" |
| stepper | boolean | false | "− and + buttons, for small counts." |

Examples: Unit price `1,599.00 USD▾` (currency picker), Discount `5 %`, Quantity with − 2 +, Weight `12.5 kg` with error "At most 10 kg per parcel." Edits a number (plus currency code when `currencies` is set — the stored value shape for that case is not stated).

#### Select
"Pick from a list. One component covers short lists, long searchable lists, server lookups and multiple picks."

| Prop | Type | Default | Note |
|---|---|---|---|
| …field props | | | value: one value or array when multiple |
| options | `{ value, label, description?, icon? }[]` | — | "Or groups: { group, options }." |
| multiple | boolean | false | "Picked values show as removable tags." |
| searchable | boolean | auto | "On automatically past 8 options." |
| loadOptions | `(query) => Promise<option[]>` | — | "Server lookup as you type. Implies searchable." |
| creatable | boolean | false | "Offers 'Add …' for a value not in the list." |
| placeholder | string | `'Choose…'` | |

- Also takes `loading` (shared props).
- Interaction: open/close list, type to search, select one / toggle several, remove a tag (×), create new ("Add "del" as new vendor").
- Compact: list opens as a bottom sheet with search at top.
- Guidance: "Up to 5 options that all fit? Use RadioGroup or SegmentedControl."

#### RadioGroup
"One choice from 2–6 options, all visible. Best when options need a short description."

| Prop | Type | Default | Note |
|---|---|---|---|
| …field props | | | value: one option value |
| options | `{ value, label, description? }[]` | — | Example passes plain strings `["Low","Normal","Urgent"]` |
| orientation | `'auto' \| 'vertical'` | `'auto'` | "auto: side by side when the labels fit, stacked otherwise." |

Select one.

#### Checkbox
"a single yes/no that is saved with the form, such as agreeing to terms."

| Prop | Type | Note |
|---|---|---|
| label | string | "Says what checking means." |
| description | string | |
| checked · onChange | boolean | (not `value`) |

Plus field props (help shown: "Required for requests above 2,500 USD."). Toggle a boolean.

#### CheckboxGroup
"several independent picks from a visible list."

| Prop | Type | Default | Note |
|---|---|---|---|
| options | `{ value, label, description? }[]` | — | |
| value | string[] | — | |
| columns | `1 \| 2` | 1 | "2 for long lists; 1 in compact." |
| …field props | | | "On the group, not on each box." |

Toggle each option; value is an array.

#### Switch
"Turns a setting on or off right away, without a Save button. Inside a Form that saves on submit, use Checkbox instead."

| Prop | Type | Default | Note |
|---|---|---|---|
| label | string | — | |
| description | string | — | |
| checked · onChange | boolean | — | "onChange may return a promise; the switch waits for it." |
| disabled | boolean | false | |

Toggle; pending state while promise runs (implied). Visuals: 38×22 track, on = Midnight.

#### SegmentedControl
"Switches between 2–5 short, equal options: a view, a period, a mode. Changes what is shown at once."

| Prop | Type | Default | Note |
|---|---|---|---|
| options | `{ value, label, icon? }[]` | — | 2 to 5; "Labels of one or two words." |
| value · onChange | string | — | |
| label | string | — | "Optional visible label; always used for screen readers." |

Select one. Natural width; full width in compact. Not listed with "…field props" (no help/error/required).

#### DatePicker
"Dates, date-times and ranges. Typing works as well as picking. Uses the user's calendar: Gregorian, or Solar Hijri for Persian."

| Prop | Type | Default | Note |
|---|---|---|---|
| …field props | | | value: date / datetime / range |
| mode | `'date' \| 'datetime' \| 'range'` | `'date'` | |
| min · max | date \| `"today"` | — | "Days outside are disabled." |
| disabledDays | `'weekends' \| (date) => boolean` | — | |
| presets | `'auto' \| none` | none | "Range only: Last 7 days, This month…" |

- Interaction: type a date, or open a calendar popover (month nav ‹ ›, day grid Mo–Su, "Today", "Apply"), pick a day or range.
- Calendar states: selected day (Midnight), today (inset ring), in-range (Fog), disabled days.
- Compact: calendar as full-width bottom sheet.

#### FileUpload
"Attach files: drag them onto the zone or browse. Each file shows progress, then a row with its name and size."

| Prop | Type | Default | Note |
|---|---|---|---|
| …field props | | | value: file(s) |
| accept | string[] | — | e.g. `["pdf", "image"]`; shown under the zone |
| maxSize | string | — | e.g. `"10 MB"` |
| multiple | boolean | false | |
| variant | `'dropzone' \| 'button'` | `'dropzone'` | "button for tight spots such as table cells." |

- Interaction: drag & drop, browse, remove a file (×).
- File row states: uploading (with progress), uploaded (name + size).
- Button variant: "Attach file" + "No file yet".

### K5 · Data (9 components: Table, List, DescriptionList, Badge, Avatar, AvatarGroup, Stat, Timeline, EmptyState; Table renders Pagination from K6)

#### Table
"Rows of records with the same fields. Columns say how important they are."

| Prop | Type | Default | Note |
|---|---|---|---|
| columns | Column[] | — | `{ key, header, align?, width?, priority?, sortable?, render? }` |
| · align | `'start' \| 'end'` | `'start'` | "end for numbers and money; adds tabular figures." |
| · width | `'auto' \| 'narrow' \| 'wide'` | `'auto'` | "Relative, never in pixels." |
| · priority | `'primary' \| 'high' \| 'low'` | `'high'` | "primary: one column, the row's title. low: first to hide." |
| · sortable | (boolean, implied) | — | |
| · render | `(row) => Text \| Badge \| Avatar \| Link` | — | "Cells hold small read-only components only." |
| rows | object[] | — | |
| rowKey | string | `'id'` | |
| onRowClick | `(row) => void` | — | "Whole row is a link; shows a hover state." |
| selectable | boolean | false | "Checkbox column; selection shows a bulk-action bar." |
| rowActions | `(row) => MenuItem[]` | — | "A 'more' button at the end of each row." |
| sort · onSortChange | `{ key, dir }` | — | |
| pagination | `{ page, pageSize, total, onChange }` | — | "Renders Pagination under the table." |
| loading · empty | boolean · EmptyState | — | "Skeleton rows while loading; EmptyState when there are no rows." |

- States: selection bar ("2 selected" + Export, Approve buttons + clear ×), loading skeleton, empty (EmptyState "No requests yet" with "New request" button), selected row bg `#F7F9FC`.
- Interaction: click row, select rows (checkbox), sort by column, row "more" Menu, paging.
- Responsive: wide all; regular hides low; compact "each row becomes a card with the primary column as its title and the high priority columns as label and value pairs below. Never scrolls sideways."
- Rule: "No inputs inside cells. To edit a row, open it in a Dialog or a page."
- Composition: Checkbox, IconButton+Menu (row actions), Pagination, EmptyState, Badge/Avatar/Text/Link in cells. Primary cell shows two lines (id + title) in the example.

#### List
"A simple vertical list when records have a title and a line or two, not many columns."

| Prop | Type | Default | Note |
|---|---|---|---|
| items | ListItem[] | — | `{ title, description?, leading?, trailing?, onClick? }` |
| · leading | Avatar \| icon | — | |
| · trailing | Badge \| Text \| IconButton \| Menu | — | |
| loading · empty | boolean · EmptyState | — | |

Interaction: click item. Compact: trailing wraps under title. Shared props say List also renders Pagination when given `pagination` (K6 Pagination text: "Table and List render it for you when given pagination") — but `pagination` is not in List's prop table.

#### DescriptionList
"Label and value pairs for showing a record."

| Prop | Type | Default | Note |
|---|---|---|---|
| items | `{ label, value, span? }[]` | — | "value: string, Badge, Link, Avatar + name. span: 'full' for long text." |
| columns | `1 \| 2 \| 3` | 2 | "Reduced like Grid: at most 2 in regular, 1 in compact." |

Read-only. Compact: label above value.

#### Badge
"A short status or category on a record. Colour comes from tone only."

| Prop | Type | Default | Note |
|---|---|---|---|
| label | string | — | One or two words |
| tone | `'neutral' \| 'info' \| 'success' \| 'warning' \| 'danger'` | `'neutral'` | |
| dot | boolean | false | "Leading dot, for statuses (as opposed to categories)." |
| icon | IconName | — | "Instead of dot." |

Also shown as counts ("My tasks 4", "12", "3 new"). Read-only. Height 22, radius 6, Inter 500 12.

#### Avatar
"A person. Shows their photo, or their initials on a neutral fill."

| Prop | Type | Default | Note |
|---|---|---|---|
| name | string | — | "Required; initials and tooltip come from it." |
| image | url | — | |
| size | `'sm' \| 'md' \| 'lg'` | `'md'` | 24, 32, 44 |

Fill `#E3E9F1`, initials `#003566`.

#### AvatarGroup
| Prop | Type | Default | Note |
|---|---|---|---|
| max | number | 3 | "Group of avatars, then '+n'." |

Children / items prop not stated (presumably Avatars). Shown under the Avatar entry.

#### Stat
"One number that matters, for dashboards and summaries. Usually several in a Grid, each in a Card."

| Prop | Type | Default | Note |
|---|---|---|---|
| label | string | — | |
| value | number \| string | — | "Formatted with the same options as NumberInput." |
| format · currency | as NumberInput | — | |
| change | `{ value, direction: "up" \| "down", good: "up" \| "down" }` | — | "Green when the change is good, red when not." |
| help | string | — | Small line under the value |

Read-only. Follows its Grid 3→2→1.

#### Timeline
"What happened to a record… The usual audit trail of a process."

| Prop | Type | Default | Note |
|---|---|---|---|
| items | TimelineItem[] | — | `{ title, description?, time, actor?, tone?, icon? }` |
| order | `'newest' \| 'oldest'` | `'newest'` | |

Read-only. Dots tinted by tone (success/warning/danger/neutral).

#### EmptyState
"What a screen, table or list shows when there is nothing to show yet, and the one action that changes that."

| Prop | Type | Default | Note |
|---|---|---|---|
| icon | IconName | `'inbox'` | |
| title | string | — | "Says what is missing." |
| description | string | — | "Says how it gets filled." |
| action | Button | — | "Secondary, or primary when it is the only action on the page." |

Used by Table.empty, List.empty.

### K6 · Feedback and navigation (10 components + TabPanel: Alert, toast(), Progress, Spinner, Steps, Tabs, Dialog, confirm(), Breadcrumbs, Pagination)

#### Alert
"A message about the page or a section that stays until it is no longer true."

| Prop | Type | Default | Note |
|---|---|---|---|
| tone | `'info' \| 'success' \| 'warning' \| 'danger'` | `'info'` | "Icon comes from tone." |
| title | string | — | Required. One line. |
| children | string \| Link | — | One or two sentences |
| action | Button | — | Size sm, secondary or ghost |
| dismissible | boolean | false | "Adds a close button. Not for danger." |

Interaction: press action; dismiss (close). Compact: action moves under the text. Full width of container.

#### toast()
"A short note that something just happened… Called from code, not placed in a layout."

| Option | Type | Default | Note |
|---|---|---|---|
| message | string | — | "What happened, past tense." |
| tone | `'neutral' \| 'success' \| 'danger'` | `'neutral'` | "danger stays until closed." |
| action | `{ label, onClick }` | — | Usually "Undo" (examples: Undo, Retry) |
| duration | `'short' \| 'long'` | `'short'` | 4 or 8 seconds |

Signature: `toast(message, { tone, action, duration })`. Bottom centre; full width in compact; several stack, newest on top. Visuals: Midnight bg, white text, action in Gold `#FFC500`.

#### Progress
| Prop | Type | Default | Note |
|---|---|---|---|
| value | 0–100 | — | "Leave out for indeterminate." |
| label | string | — | "Shown above, with the percentage at the end." |
| tone | `'default' \| 'success' \| 'danger'` | `'default'` | "danger for over-limit." |

Examples include "104% · over limit" (value > 100 displayed). Read-only. Bar 6 px, radius 3.

#### Spinner
"Something is loading and nothing better can be shown. Prefer the loading prop of Button, Table, List or Card."

| Prop | Type | Default | Note |
|---|---|---|---|
| size | `'sm' \| 'md'` | `'md'` | 14 or 20 px |
| label | string | — | "Beside it; always read by screen readers." |

#### Steps
"Where the user is in a multi-step process: a wizard form or the stages of a request."

| Prop | Type | Default | Note |
|---|---|---|---|
| steps | `{ label, description? }[]` | — | 2 to 7. Example passes plain strings. |
| current | number | — | Zero-based |
| status | `'default' \| 'error'` | `'default'` | "error marks the current step red." |
| onStepClick | `(index) => void` | — | "Lets the user go back to finished steps." |

States per step: done (check), current (outlined number), upcoming. Compact: current step's name, "Step 3 of 4" and a bar.

#### Tabs
"Switches between views of the same thing on one page… Not for navigating the app; that is AppShell."

| Prop | Type | Default | Note |
|---|---|---|---|
| tabs | `{ id, label, badge? }[]` | — | 2 to 7 |
| value · onChange | string | — | "Kept in the URL so links and Back work." |
| children | TabPanel[] | — | "TabPanel id matches a tab id." |

Interaction: select a tab. Compact: scrolls sideways, "cut tab hints at more". Children restricted to TabPanel.

#### TabPanel
Named only as Tabs' child type; its props are `id` (matching a tab id) and presumably any children. No table of its own.

#### Dialog
"A focused task on top of the page: confirm something, fill a short form, edit one record."

| Prop | Type | Default | Note |
|---|---|---|---|
| title | string | — | A question or a task |
| description | string | — | |
| open · onClose | `boolean · () => void` | — | "Esc and the close button call onClose." |
| size | `'sm' \| 'md' \| 'lg'` | `'md'` | 400, 560, 800 px |
| actions | Actions | — | "One primary or one danger." |
| children | Form \| Stack \| Table… | — | "Scrolls inside; header and actions stay." |

- Interaction: open/close (Esc, close button, page dimmed behind).
- Compact: full-screen sheet; actions stick to the bottom.
- Rule: "No dialog on top of a dialog. A long multi-step task gets its own Page."
- Example contains a required TextArea "Reason*" and Actions Cancel + danger "Reject request".
- Dialog is a size-class container.

#### confirm()
`confirm(opts)`: `{ title, description, confirmLabel, danger? } → Promise<boolean>`. "the one-line version for yes/no questions." Composition: a Dialog with Actions.

#### Breadcrumbs
"The path to the current page for apps with deep records. Page's back prop is usually enough."

| Prop | Type | Note |
|---|---|---|
| items | `{ label, href }[]` | "Last item is the current page and is not a link." |

Compact: only the parent, as a back link.

#### Pagination
"Moves through pages of results. Table and List render it for you when given pagination."

| Prop | Type | Default | Note |
|---|---|---|---|
| page · onChange | number | — | 1-based |
| total | number | — | Number of items |
| pageSize | `10 \| 25 \| 50` | 25 | |

Regular: "26–50 of 196" + ‹ 1 2 3 … 8 ›; compact: Previous · "2 of 8" · Next. Current page Midnight bg.

### Count per page

| Page | Components |
|---|---|
| K1 Foundations | 0 components (tokens, rules, shared props) |
| K2 Layout | 8: AppShell, Page, Section, Card, Stack, Row, Grid, Separator |
| K3 Text and actions | 10: Heading, Text, Caption, Link, Code, Button, IconButton, Actions, Menu, Tooltip |
| K4 Inputs | 12 + field frame: Form, TextInput, TextArea, NumberInput, Select, RadioGroup, Checkbox, CheckboxGroup, Switch, SegmentedControl, DatePicker, FileUpload |
| K5 Data | 9: Table, List, DescriptionList, Badge, Avatar, AvatarGroup, Stat, Timeline, EmptyState |
| K6 Feedback & nav | 10 (+ TabPanel): Alert, toast(), Progress, Spinner, Steps, Tabs, Dialog, confirm(), Breadcrumbs, Pagination |
| K7 Example | 0 new; uses 16 (+ Avatar in rendered values) |

Total: 49 named components/functions (+ TabPanel, + field frame). Nested record types: NavItem, MenuItem, Column, ListItem, TimelineItem, option `{ value, label, description?, icon? }`.

### Children summary

| Holds | What |
|---|---|
| AppShell | exactly one Page |
| Page | Section \| Grid \| Card… (any, stacked 24) |
| Section | any kit component (16 gap) |
| Card | any kit component except Card, Page |
| Stack, Row, Grid | any |
| Form | fields · Section · Separator |
| Actions | Button[] |
| Tabs | TabPanel[] |
| Dialog | Form \| Stack \| Table… |
| Tooltip | one IconButton \| Badge \| Text |
| Text | string \| Link \| Code |
| Heading, Caption, Code, Link | string |
| Alert | string \| Link |
| everything else | no children; content via props (slot-typed props: Page.status: Badge, Page.actions: Button[], Card.actions: Badge\|IconButton\|Menu, Card.footer: Actions, Menu.trigger: Button\|IconButton, EmptyState.action: Button, Alert.action: Button, List leading/trailing, Table column render, DescriptionList value, AppShell.actions: IconButton[]) |

---

## 3. K7 Example: "One screen, three widths"

"A real process screen, a purchase request waiting for approval, written only with kit components." The request-review screen as the approver (Reza Karimi) sees it, rendered at Wide · 1280, Regular · 768, Compact · 375.

Source nesting (verbatim structure):

```
AppShell title="Chysta" nav user
└─ Page title="Laptops for design team"
        description="${req.id} · submitted by ${req.by} on ${req.date}"
        back={ label: "My tasks", href: "/tasks" }
        status=<Badge tone="info" label="In review" dot />
        actions=[<Button icon="download" label="Download PDF" />]
   ├─ Steps steps=["Request","Team lead","Finance","Purchasing"] current={1}
   ├─ Alert tone="warning" title="Over the team budget"  (children: text)
   ├─ Card title="Summary"
   │   └─ DescriptionList columns={3} items={summary}
   │        (Requester: Avatar+name, Department, Needed by, Vendor, Cost centre, Total, Justification span full)
   ├─ Section title="Items"
   │        actions=[<Button variant="ghost" size="sm" icon="paperclip" label="Quotes (2)" />]
   │   └─ Table rows={req.items} columns=[
   │        name "Item" primary, cat "Category" low, qty "Qty" end,
   │        price "Unit price" end low, total "Total" end]
   ├─ Section title="Your decision"
   │   └─ Card
   │       └─ Form columns={2} value={decision} onSubmit={decide}
   │             actions=<Actions> Button "Save for later" · Button primary "Approve request" submit </Actions>
   │           ├─ RadioGroup name="decision" label="Decision" required options=["Approve","Send back","Reject"]
   │           ├─ Select name="notify" label="Also notify" options={people} multiple
   │           └─ TextArea name="comment" label="Comment" span="full"
   └─ Section title="History"
       └─ Timeline items={req.history}   ("Waiting for you · now", "Submitted 12 Nov, 09:30")
```

Components used (16): AppShell, Page, Badge, Button, Steps, Alert, Card, DescriptionList, Section, Table, Form, Actions, RadioGroup, Select, TextArea, Timeline (+ Avatar inside DescriptionList/Table values as rendered).

"What the code never says" (numbered on the page):
1. AppShell picks sidebar, rail or top bar from the window.
2. Page moves Download PDF under the title in compact and narrows its padding.
3. Steps turns into "Step 2 of 4" with a bar.
4. DescriptionList goes from 3 to 2 to 1 columns; justification keeps the full row.
5. Table drops Category and Unit price in regular, then becomes cards in compact.
6. Form goes from 2 columns to 1; its Actions stack with Approve on top.
7. One primary action: Approve request. Download PDF stays secondary.

"Same in Persian. With the app language set to Persian, every row mirrors, dates switch to the Solar Hijri calendar and digits to Persian, with no change to this code."

Note: in the source, `Section title="Your decision"` wraps a `Card` holding a `Form` (Card inside Section, Form inside Card). Placeholders "Choose people", "Optional note for Sara" appear rendered but are not in the source.

---

## 4. Concepts covered twice

Within the kit:

- **Checkbox vs Switch** — both boolean toggles. K4 separates them by save timing only: Switch "Turns a setting on or off right away, without a Save button. Inside a Form that saves on submit, use Checkbox instead."
- **RadioGroup vs SegmentedControl vs Select (single)** — all pick one value from options. K4: "Up to 5 options that all fit? Use RadioGroup or SegmentedControl so they are visible without opening anything." SegmentedControl: "Switches between 2–5 short, equal options… Changes what is shown at once" (and lacks field props).
- **Select multiple vs CheckboxGroup** — both pick several values from a list (`multiple` "Picked values show as removable tags" vs CheckboxGroup "several independent picks from a visible list").
- **SegmentedControl vs Tabs** — both switch what is shown at once; Tabs adds panels + URL state. K1 groups them: "SegmentedControl · Tabs: natural width … stretches · scrolls sideways".
- **NumberInput.stepper vs a stepper widget** — K4 NumberInput `stepper` ("− and + buttons, for small counts"); builder Fields page has a separate `widget: 'stepper'` ("For small counts, also usable as a table column").
- **Spinner vs `loading` prop** — K6: "Prefer the loading prop of Button, Table, List or Card".
- **Breadcrumbs vs Page.back** — K6: "Page's back prop is usually enough." Breadcrumbs compact shows "only the parent, as a back link", i.e. same as Page.back.
- **Pagination standalone vs Table/List `pagination` prop** — K6: "Table and List render it for you when given pagination."
- **Dialog vs confirm()** — confirm "is the one-line version for yes/no questions".
- **Alert (danger) vs Form error summary** — K4 Form: "an error summary appears on top and links to each field" (drawn as a danger alert box "2 fields need attention"); builder Layout page has a separate `'errors'` node ("lists every message, linked to its field").
- **Separator vs Stack/Section gaps** — K2: "Prefer the gaps of Stack and Section; reach for a line only when space alone is not enough."
- **Heading vs container titles** — K3: "Page, Section and Card already render their own titles, so Heading is mostly used inside a Stack."
- **Stack vs Row vs Grid** — three arrangement containers; Row "Not for page columns; use Grid"; Stack "anything vertical that is not a Page, Section or Card."
- **Card.actions / Section.actions / Page.actions vs Actions** — three header-action slots with different allowed types (`Badge | IconButton | Menu`; `Button[]` ghost/secondary sm; `Button[]` with ≤1 primary) plus Actions (`Button[]`, overflow 3); Page and Section also fold overflow into "More" like Actions.overflow.
- **Tone vocabularies** — five overlapping but unequal tone enums (Text, Badge, Alert, toast, Progress), see §1.
- **Checkbox `checked`/`onChange` vs field `value`/`onChange`** — Checkbox and Switch use `checked`; CheckboxGroup uses `value: string[]`; others `value`.
- **Option shapes** — `{ value, label, description?, icon? }` (Select), `{ value, label, description? }` (RadioGroup, CheckboxGroup), `{ value, label, icon? }` (SegmentedControl), `{ label, description? }` (Steps), `{ id, label, badge? }` (Tabs), `{ label, href }` (Breadcrumbs); examples also pass plain strings.

Between the kit and the builder pages (same concept, different name/shape):

| Kit (K-pages) | Builder page | Quote |
|---|---|---|
| TextInput / NumberInput | Fields `widget: 'input'` (types text/number/integer) | "Input · Types text number integer" |
| TextArea | Fields `widget: 'textarea'` (ui rows) | — |
| Select | Fields `widget: 'select'` | "Options required · static list or rows" |
| Select `loadOptions` | Fields `widget: 'autocomplete'` | "Provides ctx.search" |
| RadioGroup | Fields `widget: 'radio'` (ui orientation) | — |
| SegmentedControl | Fields `widget: 'segmented'` | "2–5 short labels" |
| Checkbox | Fields `widget: 'checkbox'` | "ownsLabel" |
| Switch | Fields `widget: 'toggle'` | "ownsLabel" |
| DatePicker | Fields `widget: 'datepicker'` (date, datetime) | "Rules min · max" |
| FileUpload | Fields `widget: 'upload'` (ui dropzone) | "Rules accept · maxBytes" (kit: `maxSize` string) |
| Select `multiple` | Groups `widget: 'multiselect'` | "repeat · item is a choice field" |
| CheckboxGroup | Groups `widget: 'checkboxes'` | "repeat · item is a choice field" |
| Table (read-only; "No inputs inside cells") | Groups `widget: 'table'` (editable cells: input select checkbox toggle datepicker stepper) | contradicts K5 rule |
| Section (K2) | Layout `widget: 'section'` (ui title description collapsible labels) | — |
| Grid / Form columns + span | Layout section child `parent.span: 1 \| 2`; `widget: 'hstack'` Row with `parent.grow: 1 \| 2 \| 3` | kit Grid forbids uneven widths |
| Row (K2) | Layout `widget: 'hstack'` "Row" | "On a phone the fields stack" (kit Row never becomes a column) |
| Separator | Layout `'divider'` | "a line; no settings" |
| Text | Layout `widget: 'markdown'` | "a Template" |
| Steps + Form | Layout "Page layout · Wizard" (`root.widget: wizard`, children `step`) | "Not a widget: a page setting" |
| NumberInput `format: 'currency'` + `currencies` | Layout `widget: 'money'` (amount + currency) | "One control, two values" |
| Form error summary | Layout `'errors'` | "lists every message, linked to its field" |

Builder-only concepts with no kit counterpart: `widget: 'list'` and `'cards'` (repeat with add button, `addLabel`, `minItems/maxItems`, item name `as`), `widget: 'inline'` / `'panel'` cases (variant with tag, one body per case — Fill page shows inline cases as a SegmentedControl-like tab strip over a Mist panel), `widget: 'labeled'` (labels `top | start | hidden`), `node: 'ref'` embedded form, `widget: 'slider'`, `widget: 'rating'` (max 3|5|10), `widget: 'stepper'` (standalone), computed fields (`ƒx`), `when` conditions, read-only "locked" input (Fill: "Requested by" with lock icon). Config page items (change widget, ƒx label, Show when, Rules, path/Store, Insert, More, Page layout, Publish/version) are builder tooling, not components.
