# Form showcase: Tailwind and a demo-grade look

Process: one phase, built by a fork, examined by a reviewer and a browser QA. It is one visual
surface whose parts (theme, renderer components, app shell) are judged together, so splitting it
would only add merges. The merge review is skipped: the phase review sees the whole diff.

Final state: `design.md`.

## P1 · Tailwind renderer and showcase app

Scope:
- Tailwind v4 (`@tailwindcss/vite`) in `examples/FormBuilder`; `renderer.css` becomes the
  renderer's Tailwind theme and source file, and every renderer component styles itself with
  utilities. No `fb-` stylesheet remains beside it.
- `motion` animations, `lucide-react` icons, and dark mode (system default, with a toggle).
- The example app's shell, picker and submit result restyled to match.
- The form-builder docs and the app README say how a consumer brings the renderer's styles in.

Acceptance criteria:
1. `npm run dev` in `examples/FormBuilder` serves both sample forms styled by Tailwind, with no
   console errors; `npm run build` succeeds.
2. Every node and field kind the samples render (every kind in `tree.ts` the samples use) is
   styled in both light and dark mode, with readable contrast; the toggle switches modes and the
   first load follows the system setting.
3. Fields shown or hidden by the form's rules, errors and the submit result animate in and out;
   reduced motion turns the animations off.
4. Every interaction that worked before still works: editing, list add/remove, validation errors,
   submit, switching forms while keeping what each holds. The existing renderer and sample tests
   still pass.
5. A consumer can retheme the renderer by overriding its CSS variables, without editing its
   components.
6. Typecheck, lint, knip and the FormBuilder tests pass.
