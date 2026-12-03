# Reader 0.1.86 verification

Chrome checks exercised both Add book entry points, the narrow and wide layouts, and the difference between an overlaid and a docked Outline. A card checkbox was changed with the keyboard, reopened offline, and returned to Desktop. Repeating the same return applied zero further edits. A simulated GitHub repository received and returned the same checklist.

The Writer checks covered recognition, insertion as ordinary prose and a working draft, multiline placement, cancellation, and recovery after the destination scene changed and the book reopened. Navigation checks covered repeated phrases, cross-paragraph matches, a handwritten note in another chapter and returning to the original passage after reflow or earlier edits.

Two simulated BOOX peers exchanged books and edits with packaged Desktop 0.1.181. The tests covered a clean update, overlapping edits, shelf review, cancellation, persistent return receipts, independent tablet connections, and preservation of the Writer scratchpad. Physical pen feel and real Wi-Fi conditions require an on-device check.

## Reader 0.1.71 verification

Chrome tests exercised tapping a manuscript caret, swiping with simulated pen input in both directions, editing a selection, and repeating Space, New line and Backspace. The saved book reopened with the expected text and highlights.

The checks covered empty paragraphs, a Unicode character composed of multiple code points, soft line breaks, and formatting on a paragraph spanning several pages in Entire Novel view. Note deletion, cancellation, highlight removal, draft assimilation and annotation-only permissions were also exercised. A simulated BOOX session retained all 24 handwritten strokes after accepting and reopening a note.

Physical pen handling on this release still needs a BOOX test.

## Reader 0.1.3 verification — 5 November 2026

- Ten unit tests passed, including four encryption tests: Unicode round-trip,
  distinct random salt/IV/ciphertext, wrong passphrase/repository rejection,
  tamper detection, parameter validation, and missing/weak-input rejection.
- Chrome credential tests passed: confirmation mismatch, encrypted persistence,
  locked state after reload, wrong then correct passphrase, refresh without token
  re-entry, manual lock, forgetting, and saving/unlocking a replacement token.
- Confirmed stored ciphertext contains neither the test token nor passphrase;
  credential deletion preserves offline file bytes and reading settings.
- Existing offline, layout, scopes, pagination and 122,400-word checks passed.
  GitHub responses remained mocked. Samsung passphrase UI/unlock speed pending.

## Prior 0.1.2 verification

- Added Chrome checks for Entire Novel, true scene-only views, sequential page
  headings and total scope page estimates. Reopening retains Entire Novel scope.
- Measured manuscript x-coordinate before/after opening Configuration: unchanged.
  The panel ends at the right workspace edge; no unused gap beyond it.
- Synthetic 122,400-word book: all 40 chapters and 120 scenes rendered; all words
  retained, 760 measured pages at the test settings, no overflowing page bodies.
  Desktop Chrome completed that pagination in about 1.4 seconds and yielded 43
  times. This is a synthetic desktop result, not a Samsung speed claim.
- Six reader unit tests and the expanded Chrome integration suite passed.

## Prior 0.1.1 verification

- Six reader unit tests passed, including four concurrent requests maximum,
  duplicate-content request reuse, and manuscript-first layout allocation.
- Chrome integration additionally verified multi-page splitting preserves the
  exact source text and bold spans, equal page body heights without overflowing,
  a fitting keep group on one page, manuscript-only vertical scrolling, right-hand
  Configuration, both card columns on a wide monitor, and narrow-screen overlay.
- Wide and 390px screenshots inspected. Samsung download speed remains to be
  measured by the user; no real-network performance multiplier is claimed.

## Existing checks retained

- Four unit tests passed: GET-only pinned snapshot download, byte/hash checks,
  reuse of unchanged files, rejection of public repositories/truncated lists/
  corrupt bytes/missing scenes, section ordering, note exclusion, cancellation.
- Desktop Chrome with touch viewport passed: cover, outline and scene navigation,
  hidden section headings, equals italics, block indentation, keep-marker hiding,
  removal of scripts/images from manuscript HTML, offline reload/navigation,
  remembered chapter and text size, failed refresh preserving the old copy,
  successful refresh showing the new ending, and no persisted token/API cache.
- Every GitHub request in the integration test was GET. GitHub responses were
  simulated; no personal repository was accessed or changed.
- A 390px-wide screenshot was inspected: controls and reading surface fit without
  horizontal overflow. Shared modules are copied directly from desktop sources.

Reader 0.1.0 was confirmed working by the user on the real device. The new 0.1.1
layout/pagination and download improvement still need the user's Samsung test.
No claim of exact desktop/Word pagination.
