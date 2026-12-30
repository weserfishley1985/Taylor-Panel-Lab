# Address-based roof review

2026-12-30 · R2 interaction change · project format 17 unchanged.
Rollback by reverting the address review commit to c819117ab5cd90996721b2236c8db821a28d5f51 (local checkpoint before-address-draft-c819117).

## Decision and limits

Use the existing Esri search, footprint providers and roof evidence pipeline. Only a point or subaddress scoring at least 90 starts automatic lookup. Build from imagery or lidar only on a blank drawing with an inside hit and no simplified single-ridge fallback. Other matches retain click-to-review and manual tracing. The selected file list lasts for one tab session. Validated projects take priority on matching address text. No server storage, new API key, provider change, or calculation change.

Google links open on user action and use location coordinates. Street View starts with the selected side (south by default), with an approximate panorama 14 m from the center. Panorama availability, camera perspective, real frontage and popup behavior vary. No automatic interpretation of Google photography. Public search can miss roof steps, garage gables and covers. Owner: planner maintainer. Treat drafts as estimates and compare imagery and field dimensions before ordering. No customer files in the repository.

## Verification

PASS: Node 24 syntax and 25 test commands covering opening checks on source and three deliverables, address rules and simulated lookup routing, footprints, aerial models, geometry, panels, project files, and roof evidence. The prior positioning test failed on the untouched baseline because it compared newly allocated height closures by identity and ignored stored full-width offsets. Test now checks vertex heights, data, cuts and the entered offset. Production calculations unchanged.

PASS locally: live address search with uncertain result, review into 3D, undo, manual desktop drawing and two-plane save/reopen, narrow drawing and simulated WebGL outage. Three local saved projects matched original areas in browser testing. Street side changed the Street View URL. NOT VERIFIED: field accuracy, universal provider coverage, actual device touch, cross-browser popup placement, live provider high-confidence automation (simulated in tests), hosted build at time of commit.
