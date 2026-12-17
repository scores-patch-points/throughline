# Throughline

Turns a recorded conversation into a captioned video, in the browser. Static: no server, no accounts, no language model decides what appears.

Planned home: `hyphae.social/throughline` (not published yet).

## What this build does
- Takes audio or video and a transcript (`.srt`, `.vtt`, word-timed `.json`, or `.txt` with `00:01:23 Name: text` lines), or transcribes in the browser with Whisper (not yet tested end to end).
- Reads every sentence with Pāṇini's parser in the browser (about 2 s for a 23-minute talk) and fills three zones, each in its own place on screen: **what's happening** (a line someone said), **what it means** (an earlier line the talk returns to) and **background** (the line where a name or term first turns up). Every line is a quote with who said it and when, snipped to a whole clause; a snipped quote is marked. It uses only words that were said, in order, and only what has been said up to that moment, so the same code can run on live speech.
- Lets you fix the transcript and speakers, add or edit cards, change colours, and export MP4 (WebM where the browser can't record MP4), 16:9 or 9:16, recorded in real time.
- Opens and saves a project: a `.json` plus its audio files, kept separate.

## What it does not do yet
- A sentence that needs a "they" or "it" explained is skipped, not resolved, so fewer lines appear than a person would pick (on the first test interview, about a quarter of the hand-picked set).
- Disfluent lines still sometimes get through, and background picks are thin.
- No sources: finding and checking pages to cite runs in Node on a machine with a search tool, and is not in this build. A project made that way opens here with its cards.
- No automatic cards: cards are added by hand.
- The full names the speakers use for a short word are learned (`reading.js`, `makeNames`) but are not yet shown in the zones.

## Run it
```bash
python3 -m http.server 8080
```
Open http://localhost:8080 (it must be served; `file://` won't load modules). Every path is relative, so it also works under a subpath such as `/throughline/`.

## Brand and colour
Neutral default theme in `theme.json`. Every colour passes WCAG AA (4.5:1) on its background. People bring their own brand. Three demo themes to pick from are decided but not built.

## Deploy
There is no build step. GitHub Pages from `main` / root, or copy the folder to any static host. Nothing in this folder is a recording; do not add one to a public repo without the speakers' say.
