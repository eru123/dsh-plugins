# @local/dsh-brand

Replaces the DSH whale mark everywhere it appears in the Web GUI with our mark: two slanted
strokes and a coral plus (`mark.svg`, traced from the source artwork's pixels).

| Surface | How |
|---|---|
| Sidebar brand mark | Registers `sidebar.brand.mark` with the mark (ink follows the theme). |
| Sidebar wordmark | Registers `sidebar.brand.name` with a **SKIDDPH** wordmark and the `HARNESS` badge. |
| Blank-home hero | Registers `conversation.hero.brand.mark`; the strokes draw in and the plus pops (reduced-motion aware). |
| Blank-home pixel whale | The bundle patch disables `ui-brand-official`, which removes the click-triggered whale animation as well as the official sidebar registration. |
| Favicon | Swapped at runtime (light and dark variants) and written to the frontend's `favicon*.svg` by `patch-frontend-icons.mjs`. |
| Installed-app icons | `icon-192/512`, `icon-maskable-512`, `apple-touch-icon` regenerated from `mark.svg` into `icons/` and copied into the frontend by the patch script. |
| Product wording | Every literal "DeepSeek Harness" in the client bundles becomes "SKIDDPH Harness" (`core-patches/brand-wording.mjs`); `<title>` and the PWA manifest name (`patch-frontend.mjs`). Provider and service names (DeepSeek API, DeepSeek Account, DeepSeek Search API, model names) are left as-is on purpose. |
| Blank-home headline | The shipped "Preview" pill next to "Into the Unknown" is hidden. |
| In-conversation loader | The whale tail in the running-status row is replaced by the brand mark: strokes in the row's shimmer ink that lean, a coral plus that spins; static under reduced motion. Pure CSS on the `_runningIcon` suffix (whale sprite and fallback hidden). |
| Loading phrase | "Deep diving for 1m 0s ···" becomes a random playful phrase per turn ("Noodling for 3s ···"), rotating every 12s on long turns; the screen-reader twin stays on the turn's first phrase. The pool lives in `client.js` (`PHRASES`); `core-patches/chat-loader-phrase.mjs` routes the shipped row through `globalThis.__dshLoadingLabel` / `__dshLoadingPhrase` and falls back to the locale string when the plugin is absent. |

The window title, the wordmark and the installed-app name read SKIDDPH; the hero mark loops (spinning plus, swaying slashes).

## After a DSH upgrade

    node core-patches/brand-wording.mjs
    node core-patches/chat-loader-phrase.mjs
    node plugins/dsh-brand/patch-frontend.mjs

then refresh. The sidebar/hero/favicon registrations need no patch; they are ordinary single-slot
registrations that take over once `ui-brand-official` is disabled (which this bundle's patch does
in the profile).

## Re-rendering the PNG icons

`icons/*.png` were rendered from `mark.svg` with headless Chromium (Playwright) on the dark
background `#0d1414`. To regenerate after editing `mark.svg`, render it at 192, 512 and 180 px.
