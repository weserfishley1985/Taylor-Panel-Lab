# Taylor Panel Lab project standards

This is the source for [Taylor Panel Lab](https://weserfishley1985.github.io/Taylor-Panel-Lab/). Keep earlier links functional, including the shared project viewer, Woodcrafters page and takeoff PDF. Never store private link fragments in public files.

Read `BASELINE.md` and `ROOF_PLANNER_ENGINEERING_STANDARD.md` before modifying this app. The baseline defines the preserved starting point. RPES defines risk classes, calculation/data rules, verification requirements, release gates, and engineering records for subsequent work.

Preserve the established web workflow and Taylor Panel Lab visual direction unless the user requests a change. Keep historical checkpoint tags unchanged. User-requested changes may revise the standards; document intentional changes and distinguish tested behavior from unverified requirements.

## Release check for windows, doors and panel cuts

Run `node tests/check-openings.mjs` with Node 22 or newer on the final files before publishing, including layout-only changes and shared viewer rebuilds. Stop on a failure. Test the source and all three deliverable pages together. Keep the planner and both viewers on the same opening behavior. The reference is revision `a7612c4e02a509f5844718af9bfe7e21a4070574` (project format v16).

Preserve the approved layout, visible openings by default, sliding door glazing, window divisions and cut quantities. For changes touching imports, saving, layout or rendering, also exercise a fresh original drawing on desktop and a narrow viewport, including the fallback viewer and save/reopen. Compare the exported cut list with the accepted output for display-only edits. A saved project alone cannot verify recognition. Keep customer test files local. Document any intentional change to the expectations and verify the new behavior before updating them.
