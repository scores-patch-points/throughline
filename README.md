# Throughline

Turns a recorded conversation into a captioned video, in the browser. Static: no server, no accounts, no language model decides what appears.

Planned home: `hyphae.social/throughline` (not published yet).

## What this build does
- Takes audio or video and a transcript (`.srt`, `.vtt`, word-timed `.json`, or `.txt` with `00:01:23 Name: text` lines), or transcribes in the browser with Whisper (not yet tested end to end).
- Reads each sentence with Pāṇini's parser in the browser and proposes concept visuals; you edit the transcript, speakers, text and colours.
- Exports MP4 (WebM where the browser can't record MP4), 16:9 or 9:16, recorded in real time.
- Opens and saves a project: a `.json` plus its audio files, kept separate.

## What it does not do yet
The fuller reading, with the listener's cards, found sources, the names the speakers use, snipped quotes, and the background / what's happening / what it means zones, runs in Node on a machine with the Pāṇini stack, and is not in this build. A project file made that way opens here and plays with all of it (`stage.js` draws it); producing one in the browser is not built.

## Run it
```bash
python3 -m http.server 8080
```
Open http://localhost:8080 (it must be served; `file://` won't load modules). Every path is relative, so it also works under a subpath such as `/throughline/`.

## Brand and colour
Neutral default theme in `theme.json`. Every colour passes WCAG AA (4.5:1) on its background. People bring their own brand. Three demo themes to pick from are decided but not built.

## Deploy
There is no build step. GitHub Pages from `main` / root, or copy the folder to any static host. Nothing in this folder is a recording; do not add one to a public repo without the speakers' say.
