# ImaarishaSRHR — Changing the SRHR Conversation: A Field Guide for SRHR Orgs (PWA)

> **One source, two guides.** This file is the single source for both guides:
> - **Changing the SRHR Conversation — A Field Guide for SRHR Orgs** (this folder, `hub.imaarishasrhr.org/field-guide/`): facilitator version, with activities, documents and the *Log a training* form.
> - **What is SRHR? / SRHR Ni Nini? / SRHR Ni?** (`ukweli/public/talk/`, served at `ukweli.imaarishasrhr.org/talk/`): community version, generated from this file.
>
> After editing `index.html` here, rebuild the community guide from the repo root:
>
>     python3 scripts/build_talk_guide.py
>
> Then commit both folders. Never edit `ukweli/public/talk/` by hand — it is overwritten on every build.
> Both guides record anonymous learning progress (visit, modules opened, tools explored, completion) through `log_guide_event`; see the Campaign dashboard → Self-learning.

An interactive, offline-ready, installable web version of *Changing the SRHR Conversation*
(formerly the Strategic Comms & Reframing toolkit). Eight modules (7 strategy + a full Mother & Aunty curriculum),
each ending in a working tool. Built around the Achieng family. Desktop sidebar +
mobile bottom-nav. Placeholder illustrations — swap for the final character art later.

## Files
- `index.html` — the whole app (self-contained CSS + JS, inline QR codes)
- `manifest.webmanifest` — PWA manifest (name, icons, theme)
- `sw.js` — service worker (offline-first cache)
- `icons/` — placeholder lotus app icons (192/512, standard + maskable)

## QR codes & deep links
The print/two-track notes carry real scannable QR codes (embedded inline as SVG,
so they work offline). They point to `https://imaarishasrhr.org/field-guide/`
and use `#m<n>` to open a specific module — e.g. `#m7` opens the Mother & Aunty
curriculum. Change the base URL: edit the `BASE`-derived `QR` constant near the top
of the `<script>` in `index.html` (regenerate the QR SVGs if you change the URL).

## What's inside
- A **Facilitator tab** (in-app quick reference) and a clickable five-session M&A curriculum.
- `Facilitator_Training_Deck.pdf` (+ `.pptx`), `Facilitator_Manual.pdf` and `Facilitator_Activities_Pack.pdf` — downloadable from the Facilitator section, and readable inside the guide (page images in `docs/deck/`, `docs/manual/` and `docs/activities/`; deep links `#deck`, `#manual`, `#activities`). If a PDF changes, re-render its pages: `pdftoppm -r 150 -png <pdf> p` then convert to 1200px-wide WebP `p01.webp…`.

## Run locally
Serve the folder over http (a service worker won't run from file://):
    npx serve field-guide      # or: python3 -m http.server -d field-guide 8080
Then open the URL and, in Chrome, use "Install app".

## Deploy (standalone, Vercel)
Static site — deploy as its own project:
    cd field-guide && vercel        # or drag the folder into vercel.com/new
HTTPS gives installability on Android & desktop; on iOS, Safari → Share → Add to Home Screen.

## Or mount it inside the hub
Copy this folder to the hub's `public/` (e.g. `public/field-guide/`); it serves at
`/field-guide/`. Keep its own `sw.js` scope to that path.

## Swapping illustrations later
Replace the inline SVG hero (the `.scene` block) and the character `avatar()` function
with the final art. Search `Placeholder art` and `avatar(` in `index.html`.
