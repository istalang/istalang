---
status: done
---
PHASE P3b — done
SHIPPED:      A `showcase` app (ista/showcase/, installed beside the kitchen) of product screens that
              together draw every kit component (showcase.drawing.slow.test.ts): Overview (stats, a
              period switch, budget progress, recent activity from the requests' history, the team,
              an empty state), Requests (a filtered, sorted, paged table with row menus and bulk
              archive; a row opens its review in a modal; "New request" dialog with a form and quote
              uploads), Purchase request (the K7 review, moved), People (a searched, paged directory
              of cards with tooltipped contact buttons), Settings (tabs, one Save in the header,
              refusals in an alert, a danger zone, an API key), Onboarding (a four-stage wizard in a
              card with clickable plan cards). Folders by domain: purchase/ holds the one requests
              record (list, review, decisions, archive), overview/, people/, settings/, onboarding/;
              money.ista (euros) and paging.ista (pageOf) shared. ista tests for each process's rules;
              QA's showcase.pages.slow.test.ts drives every page's behaviour through the host.
              The kit's drawing walk is one path-aware walk (`placedNodesOf`, uikit/drawing.tsx),
              `nodesOf` and the tests' `pathOf` built on it; kit coverage is one test-kit helper
              (`componentsUndrawn`) the kitchen and the showcase share.
DEVIATED:     Approved by meso: the showcase is its own app, not pages in views-test-app (it grew
              that app's build from 11.5 s to 19.8 s, paid by every appkit test using it).
              purchase/ moved with it; views-test-app is back to appkit's probes.
PLAN IMPACT:  INSTALLED gains `showcase`; `hosted-app:check`/`hosted-app:test` list it (the latter
              instead of views-test-app, which has no ista tests now). Page titles come from their
              registration (P2), so showcase pages write none but Onboarding's own.
DEFERRED:     none.
DEBT FILED:   debts.md D2 (reviewer) choice inputs bind String only, so enum choices are hand-mapped;
              D3 appkit `modal` needs a Decodable response, so the list opens the review through
              `reviewInModal` typed Node<Status>; D4 the requests are held per page process
              (`ista const` per context), so the Requests page and the Purchase request page each
              hold a copy — direction: an appkit table. The reviewer asks D4 be paid soon.
QA:           gazula (r12) round 1: "VERDICT: fail — The Requests list and the People directory show
              an empty page when a search is made from page 2. Everything else I checked in P3b
              passes." (fixed in fde96934f: pageOf clamps a page past the last to the last). Recheck
              1: "VERDICT: pass — The page-2 filter bug is fixed in fde96934f." Recheck 2: "VERDICT:
              pass — The two new commits change no behaviour." Ambiguity it raised: Overview's
              figures (Open requests 12, Approved 31) are the period's sample, not counted from the
              8 requests listed.
REVIEW:       vunena (r10) round 1: changes required (one purchase request held twice in two shapes,
              a hand-rolled comparator, paging written twice, onboarding's steps as magic indices; a
              failed query drawn as "no matches"; row archive without a confirm). Recheck 1:
              "APPROVE with debt. All 4 must-fix paid … and both correctness points." Recheck 2:
              changes ("pathOf hand-rolls a second walk of a drawing … drawing.tsx already owns that
              walk"). Recheck 3: "APPROVE. placedNodesOf is now the one path-aware walk". Recheck 4:
              "APPROVE, the nit is fixed." Nit left: recentlyHappened takes its first N through
              pageOf(all, 1, count).
RISK:         D4: a decision on the standalone Purchase request page doesn't show on Requests, and
              back; inside the Requests page (its modal) it does.
Screenshots (kept out of docs): /private/tmp/claude-501/s/779027238460/scratchpad/shots/ — overview,
requests, purchase-request, people, settings, onboarding at 375, 768 and 1280 (in P3a's shell), and
requests-1280-review-modal; QA's own: /private/tmp/claude-501/s/661188998035/scratchpad/shots/.
