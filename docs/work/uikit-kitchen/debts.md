---
description: uikit-kitchen debts filed by reviews — read before changing the platform's Chat page or the kit's React-level surface
status: active
applies_to: examples/hosted-app
last_verified: 2026-12-20
last_updated: 2026-12-20
tags: [uikit, platform, debt]
---
# uikit-kitchen debts

- [x] D1 (p3a review) · The platform drew kit lookalikes: the kit's views take generated nodes, so the platform's Chat page hand-rolled a page header, a heading, an empty state and a badge. Paid in p3a: the kit's frames take React nodes (`PageFrame`, `EmptyStateFrame`, `BadgeFrame`, `HeadingText`), its own views draw through them, and the Chat page draws through them too. Its two-part layout (the chat beside To do and Following) stays its own grid: the kit's Columns are equal, this split isn't.
