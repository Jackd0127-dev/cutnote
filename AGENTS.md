# Cutnote: instructions for agents

Cutnote is a local review player and timeline editor for videos and HyperFrames compositions. The person reviews and marks up their video in the browser, and you (the agent) act on what they leave.

## Installing it for someone

1. Check the tools:
   - `python3 --version` must be 3.8 or newer.
   - `ffmpeg -version` and `ffprobe -version` must work. If they're missing, give the install command for their system (`brew install ffmpeg`, `sudo apt install ffmpeg`, `winget install ffmpeg`) and ask before running it.
2. Get the code:
   - Best: run `install.sh` (macOS/Linux) or `install.ps1` (Windows). It offers to install whatever is missing (git, Python, ffmpeg, Node.js, the HyperFrames player), asks first, clones Cutnote to `~/.cutnote`, adds a `cutnote` command and runs `cutnote --doctor`. Or `git clone https://github.com/Jackd0127-dev/cutnote.git ~/.cutnote`.
   - Don't install anything system-wide without asking.
3. If they review HyperFrames compositions (HTML files with `data-composition-id`), run `npx hyperframes --version` once so the player files are on the machine.
4. Start it in the background on their folder: `python3 ~/.cutnote/review.py "<folder>" --no-open`.
5. Give them the URL it prints (usually http://localhost:4790). If that port is busy it moves to the next free one.

## Saving projects to Cutnote Hub

Whenever you make a new video project folder for someone (a new edit, a new set of footage), add it to their Hub so it shows up there straight away:

```sh
python3 ~/.cutnote/review.py --add "<project folder>" "<name to show>"
```

If the finished video also has a page in Content OS, add `--content "<its Content OS link>"` so the Content OS button on its Hub card opens that page.

The Hub (header menu → **Cutnote Hub**) lists every project on their computer from `~/.config/cutnote/projects.json`. Folders Cutnote opens are added by themselves, and so is any folder holding a `Project/` folder inside a folder they've told the Hub to watch. A stack can fill itself from a folder (**⋯ › Fill from a folder**), so a project made inside that folder lands in the right stack with nothing else to do. On a Mac the Hub's stage filter reads the Finder tag on each project's folder: exactly one of `Part filmed`, `Filmed`, `Editing`, `Finished`, `Scheduled`, `Posted`, with or without a number in front. Change the tag and the Hub follows. Picking another stage on a card writes that tag to the folder, in the style the person's other folders use, and keeps every other tag. To keep another list in step (a planner, a spreadsheet), put an executable called `on-stage` in `~/.config/cutnote`: after each pick the Hub runs `on-stage "<folder>" "<stage>"` (`No stage` when it was cleared) in the background, one at a time, and what it prints lands in `on-stage.log` next to it. ⌘-click opens a project in its own tab, on its own port (the Hub starts that server and it ends itself after 12 hours unused). Renaming in the Hub only changes the name shown; never rename or move their folders for it.

## The review loop

1. They review in the browser and leave notes. When they say they're done, read `review-notes.md`.
   - Folder layout: it sits in the folder they opened.
   - Studio layout: it's in `Project/<name> Edit/edit/`.
2. Each open note has:
   - a time, in seconds of that version
   - a kind: *fix*, *change* or *remember*
   - their words
   - what was on screen at that moment
   - sometimes a drawing (✎), which lists boxes, circles, arrows, straight lines and (dashed) scribbles in canvas pixels and points to a PNG in `review-drawings/`
3. For a drawing on a composition, the PNG holds the marks only. Lay it over a frame grab of that moment to see what they meant.
4. Make the change, then:
   - rebuild the composition, or re-export the video
   - in `review-notes.json`, set that note's `status` to `"done"` and add a short `"reply"` saying what you did (the server adds `doneAt` and `fixRound` itself: the sidebar shows when each note was fixed, and the timeline pins only the latest round of fixes)
   - the player picks up both changes live
5. **Library components and caption styles.** A note with a `component` (shown as "library component" in the `.md`) was dragged in from the Library or Captions tab.
   - Build it from `library/components/<id>/component.js` with the params in the note (the contract is `library/SPEC.md`), at the note's time and for its length. Time its beats to the words being said there and fit it to the video.
   - `x`/`y` is the centre of where it should sit on the canvas; `dx`/`dy` is how far the person moved it from the component's own default position. The player showed it there live, so match that.
   - `captions: true` means restyle **every** caption in the video in that style, keeping the real word timings.
   - Mark the note done when it's built; the player then stops showing its live preview, so it isn't doubled.
6. **Log what you changed.** Whenever you make a new version, add one entry per change under `changes` in `review-notes.json`, keyed by the new version's id (the path the notes use as `comp`; its label, like `V3`, also works):

   ```json
   "changes": {"Project/Day 4 Edit - Versions/out/trial-3.html": [
     {"t": 4.0, "kind": "cut", "what": "Took out the restart “and my… and my”", "note": "a1b2c3d4", "by": "Claude"},
     {"t": 6.5, "end": 9.0, "kind": "add", "what": "Added the screen recording as a cutaway", "by": "Claude"}]}
   ```

   - `t` (and `end` for a span) are seconds on that version's own clock.
   - `kind` is `cut` (footage cut, trimmed or taken out), `add` (new overlay, b-roll or clip), `text` (captions, titles), `audio` (music, sound effects, levels), `timing` (speed, pacing, moves) or `look` (position, size, colour, crop, zoom).
   - `what` is one plain sentence; `why` (optional) adds a reason; `note` links the note it answers.
   - The player marks each one on the timeline's AI edits row and lists them in the edits bar at the top, so the person can jump to exactly what changed.
   - Each batch is one round: the server numbers it (`round`, `at`) the first time it reads it, so leave those out. The timeline marks only the latest round; the edits bar lists every round, earlier ones dimmed.
7. Notes of kind *remember* are lasting preferences. Save them wherever durable rules live for this person or project.
8. **Timeline edits**: the `edits` entries in the JSON, shown as "Timeline edits to bake" in the `.md`.
   - On a composition they are an edit list: the spans of the main footage to keep, in order; overlay and caption moves or retimes; removals; optionally a delivery format with a crop window; and on-frame changes. On-frame changes move an element by dx/dy pixels (CSS translate), scale it (CSS scale), hide it, recolour its text, or change its text; layer changes put a clip on another row of its track (the top row is in front), and name the element by `#id` or by its child path from the composition root. Re-cut and rebuild from the source footage so it plays like that, then delete that version's entry from `edits`.
   - They can also hold speed changes (`sp` on a footage span or clip: 0.5 = half speed), volume changes (`vol` on a footage span or clip multiplies the level it was built at, its `data-volume`; the `.md` gives the resulting level), sound effects (`sfx`: a file under `library/sfx/sounds/`, a start in source time, a length and a volume), music (`sfx` items with `kind: "music"` and a file under `Music/`) and track switches (`lanes`). In `lanes`, `prog`, `wave` and `lib` switch a whole track (footage, its audio, library previews); `lanes.clips` lists the b-roll, overlay, caption, sound and music clips the person hid or muted, by clip key (`#id`, `@index` or `sfx:<u>`) with their `id` and `type`. Those switches belong to the clips, not to a row, so leave out exactly those clips wherever they sit. The `.md` spells each one out.
   - **Clips from the project's own footage.** `media` on an edit lists the files the person added from the Footage sidebar: `{"1": {"file": "Footage/IMG_1.MOV", "dur": 12.4, ...}}`. A span in `segments` whose times are 100000 and up plays one of them: clip number = `floor(in / 100000)`, and what is left is the time in that file. So `{"in": 100002, "out": 100005}` is seconds 2 to 5 of clip 1. It shows full frame, scaled to fit, black round it where the shape differs. A picture has `img: true`. An `sfx` item with `kind: "clip"` plays on top of the footage: `file`, `off` (where it starts in the file), `start`, `dur`, and a box `x`/`y`/`w`/`h` in fractions of the frame. The `.md` spells all of these out with file names and normal times, so work from that. A note on an added clip has `clip` and `clipFile`.
   - On a plain video file the person can press **Export cut** themselves.
9. Never render a final version they haven't approved in the player, if the project uses the approval gate (`review.py --gate`).

## Setting volume in a build

Give every sound its level with `data-volume` on its `<video>` or `<audio>`: the Volume slider opens at that level, and a volume edit comes back as the real level ("volume 30% … it was built at 22%"). When the footage video is muted and its sound lives on a separate `<audio>`, give that audio `id="voice"` (or `data-footage-audio`): the Footage panel's volume, fades and mute then play on it live.

## Adding music for someone

1. When they ask for music, search their music library (for example Epidemic Sound through its MCP) and pick 2–4 tracks that fit the video's length, pace and mood.
2. Download the chosen tracks into a `Music/` folder inside the folder Cutnote opened. Give them plain names: letters, digits, spaces and `- _ ( ) & ' . ,` only, ending in `.mp3`, `.m4a`, `.wav`, `.ogg` or `.aac`, for example `Music/Theories.mp3`.
3. Write `Music/music.json`, best pick first:

   ```json
   {"tracks": [{"file": "Theories.mp3", "title": "Theories", "artist": "Out To The World", "bpm": 120, "mood": ["mysterious", "optimistic"], "source": "Epidemic Sound", "sourceId": "<the library's id>", "why": "One line on why it fits this video"}]}
   ```

4. Tell them the tracks are in the **Music** tab. They preview each one with the video, place one and set its cuts, level and fades. You don't place it for them.
5. Never commit, upload or share the music files; they stay in their project folder under the library's licence.
6. When baking a composition, read the music clips from "Timeline edits to bake" in `review-notes.md`: each one names the file, which part of the track (from X s, for Y s), where it sits on the edited timeline, its volume in % and dB, its fades and whether it's muted. Mix it in exactly like that, under the footage's own sound.

## Working on Cutnote's code

- `review.py` is the HTTP server. It uses the standard library only; ffmpeg and ffprobe are called as subprocesses.
- `review.html` holds the page, the player adapters, notes, drawing, dropdowns and themes.
- `timeline.js` is the canvas timeline editor. It loads after the inline script.
- `sfx.js` is the Sounds tab; `music.js` is the Music tab (the project's `Music/` folder, auditioning a track with the video, placing it on the Music track); `hub.js` is the Cutnote Hub (project manager) and the header's Editor/Hub menu; `changes.js` is the AI edits row and the edits bar (the `changes` an assistant logs). `clippanel.js` is the Clip panel: select a clip and its settings (speed, volume, opacity, fades, scale/position/alignment, crop, mirror, save this frame) slide open in the sidebar, showing only what that kind of clip can change. The speed menu's Custom option (review.html) sets 0.1×–100× (the slider in 0.1 steps, a typed speed to 0.01); its "Render and export at this speed" switch stores `outSpeed[comp]` in review-notes.json, which Export cut applies and `review.py --speed <edit dir> <n>` reports for a render script. `edpanel.js` is the edits panel: the "N edits · not in the build yet" chip opens a sidebar listing every timeline edit; picking one jumps there and flips the player between the video without the edits (Before) and with them (After), never saving while Before shows. `blurfx.js` is the Blur tool: blurs drawn over private things, kept in `sfx` as `kind: "blur"` items on their own Blur track, plus the style menu every drawing tool opens on right-click (Box and Blur: square or circle; Arrow: arrow or plain line; Scribble: solid or dashed; Select: the pointer's look).
- `footage.js` is the Footage sidebar, the clips on top, and `FootPlayer`, which wraps a version's player so pieces from other files play on the same clock. Those pieces have times of their own: clip n starts at `n * MB` (`MB` = 100000 in timeline.js, `CLIP_AT` in review.py). Use `srcN()` for the clip number, `localT()` for the time in its file and `srcFmt()` to show it, never `fmt()` on a raw source time. Never reuse a clip number: `newMedia()` hands them out.
- For "where is the playhead", use `nowE()`, not `toE(S.t)`: the same moment can play twice.
- Export gives every piece a whole number of frames, counted from the start of the edit. Rounding each piece on its own makes a long edit drift.
- One clock redraws the editor: `CLOCK` in `review.html`. It runs every frame while the video plays or someone is using the page, and about 5 times a second otherwise. To follow the picture, use `CLOCK.on(fn)`; never start another `requestAnimationFrame` loop. Call `draw()` when something on the timeline changes: it asks for one repaint with the next frame, however often it's called. If something has to keep animating with nobody touching the page, call `CLOCK.wake(ms)`. Timers that poll skip their turn when `CLOCK.away()`.
- Colours are CSS variables, with one set for dark and one for light. The canvas reads them through `readTheme()`, so never hard-code a colour in canvas code.
- Edits are stored in source time (the version's own clock). The timeline shows program time, after the edits. `toE()` and `toS()` convert between the two.
- Keep it dependency-free: no build step, no npm packages in the page.

### Checks before you commit

1. `python3 -m py_compile review.py`
2. Make a test clip:

   ```bash
   ffmpeg -f lavfi -i testsrc2=size=1080x1920:rate=30 -f lavfi -i sine -t 6 -c:v libx264 -pix_fmt yuv420p -c:a aac /tmp/ct/clip.mp4
   ```

3. Run `python3 review.py /tmp/ct --no-open` and, in a browser:
   - split, delete, reorder and trim the footage
   - put a second video and a picture in the folder, cut one in and put one on top, and play across the joins
   - pick a format and drag the crop window
   - export, and check the output with ffprobe
   - add a note with a drawing
   - switch between light and dark mode
4. Make sure the browser console shows no errors.

## Safety rules the code keeps

- It serves only files inside the opened folder. It never serves anything under a `Keys` or `private` folder, or a `.env` file.
- It never overwrites a video. Exports get a new `(edited N)` name.
- It binds to 127.0.0.1 by default.
