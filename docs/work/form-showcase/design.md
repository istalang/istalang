# Form showcase: final state

## Styling ownership
- The renderer (`form-builder/renderer/`) owns its look. Its components carry Tailwind v4
  utilities; `renderer.css` holds its `@theme` (colors, radii, shadows, fonts as CSS variables,
  with a dark variant) and an `@source` of the renderer folder, so a consumer's Tailwind build
  scans the renderer's classes by importing that one file.
- A consumer's stylesheet: `@import "tailwindcss";` then `@import` of the renderer's
  `renderer.css`. Rebranding is overriding the theme's variables, never editing components.
- One styling system: Tailwind utilities. No hand-written class stylesheet beside it.

## Dark mode
- Class-based dark variant on the document root, defaulting to the system preference, toggled
  from the app shell and kept for the page's life. The renderer only reads the variant; the
  toggle is the app's.

## Motion and icons
- `motion` animates presence (nodes entering and leaving, errors, submit result) in the
  renderer, honoring reduced motion.
- `lucide-react` icons are chosen by node and field kind inside the renderer, and by the app for
  its shell.

## Markdown
- A `markdown` layout's text is rendered as markdown (`react-markdown`, which renders no raw
  HTML), in a callout; before, the renderer showed its source text.

## App shell (`src/`)
- A showcase page: a header, the form picker, the theme toggle, the picked form in a card, and
  the submitted value presented beside or below it.
