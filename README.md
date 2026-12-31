# Cutnote

**Review, mark up and cut videos in your browser, then hand the notes to Claude.**

[Website](https://jackd0127-dev.github.io/cutnote/) · [Watch](#watch) · [Install](#install) · [Try the demo](#try-the-demo) · [Keyboard](#keyboard)

![Cutnote: a video with a drawing on the frame, notes in the sidebar and a timeline with a cut](docs/img/hero-light.jpg)

## Watch

| Cutnote in 30 seconds | The full workflow (5 min) |
| --- | --- |
| [![Cutnote launch video](docs/img/launch-poster.jpg)](https://jackd0127-dev.github.io/cutnote/) | [![Cutnote full workflow tutorial](docs/img/tutorial-poster.jpg)](https://jackd0127-dev.github.io/cutnote/#watch) |
| [Watch on the website](https://jackd0127-dev.github.io/cutnote/) · [Download (MP4)](https://github.com/Jackd0127-dev/cutnote/releases/download/videos/Cutnote-Launch-1080p.mp4) | [Watch with chapters](https://jackd0127-dev.github.io/cutnote/#watch) · [Download (MP4)](https://github.com/Jackd0127-dev/cutnote/releases/download/videos/Cutnote-Tutorial-1080p.mp4) |

Cutnote is a small local video review player and editor. Open a folder, and it plays your videos and [HyperFrames](https://www.npmjs.com/package/hyperframes) compositions live, with no render step. You pause anywhere, write a note, draw on the frame, and cut the footage on a timeline. Everything is saved as plain files that an AI assistant such as Claude Code (or a human editor) can read and act on.

It runs on your machine and needs no account or upload. It is one Python file plus one page, and has no dependencies beyond Python and ffmpeg.

## What it does

- **Live review.** Plays HyperFrames compositions straight from their HTML and reloads by itself when the file is rebuilt, keeping your place. Also plays `.mp4`, `.mov`, `.m4v` and `.webm` files.
- **Timestamped notes.** Press <kbd>N</kbd>, type, press <kbd>Enter</kbd>. Notes are tagged *Fix*, *Change* or *Remember*, can cover an in/out range, and record what was on screen at that moment. They land in `review-notes.md` and `review-notes.json`.
- **Draw on any frame.** Scribble, arrow and box tools, any colour and three line widths. Right-click a tool to change it: dashed scribbles, plain lines instead of arrows, circles instead of boxes, and how the Select pointer looks (arrow, crosshair or dot). Marks can be selected, moved, resized and deleted. Each drawing is saved as a PNG next to the notes.
- **A real timeline.**
  - Tools: Select <kbd>V</kbd>, Slip <kbd>Y</kbd> (show a different moment of a piece, same length and place), Roll <kbd>T</kbd> (move a cut between two pieces), Blade <kbd>B</kbd>.
  - Split at the playhead: <kbd>⌘B</kbd>. Trim start / trim end to the playhead: <kbd>Q</kbd> / <kbd>W</kbd>. Ripple delete: <kbd>⌫</kbd>.
  - **Speed:** select a footage piece or b-roll clip and pick a speed, from 0.25× slow motion to 4×. It plays at that speed and the timeline shows its new length.
  - Drag pieces to reorder them (the others slide out of the way as you go, and Esc puts it back), drag their edges to trim. Move and trim overlays, captions and sound.
  - Every track header has an eye to hide the track and a speaker to mute it.
  - Right-click anything on the timeline for copy, cut, paste, duplicate, speed, reverse, crop, mirror and **extract audio**. Extracted audio goes on its own Audio track; select it for the **Sound** panel (volume, fades, mute, noise reduction, voice clarity, even loudness).
  - Click your own footage on the frame to move or resize it, like any overlay.
  - Timeline settings: snapping, magnetic timeline (clips stay stuck to the footage when you cut it, or keep their place in time), loop playback (the in/out range or the whole video), follow the playhead, filmstrip.
  - Undo and redo, zoom, and a filmstrip and waveform for the main footage.
- **All your footage in one project.** Press <kbd>F</kbd> (or the film button at the top left of the video) to open the **Footage** sidebar: every video and picture in the folder you opened, grouped by subfolder. It's closed until you want it, and while it's open the drawing tools fold into one small button.
  - Hover a clip to see it move, click it to preview it, and drag the ends of the bar to choose the part you want.
  - **Add at playhead**, or drag it onto the Footage track, to cut it into your video. **Put on top**, or drag it onto the video or an empty part of the timeline, to play it over your video: move it, pull a corner to resize it, or fill the frame.
  - Added clips edit like any other piece: trim, slip, roll, split, speed, volume, fades, crop, mirror, copy and paste, notes and undo. **Export cut** brings every clip to your video's size, frame rate and colours, HDR phone clips included (with a recent ffmpeg).
  - **+** adds files to the project's `Footage` folder, and so does dropping them in from Finder. Nothing is ever overwritten.
  - Right-click a clip to show it in Finder, move it to another project, or delete it (it goes to the Trash). Files you add, rename, move or delete in Finder show up here by themselves, and if one is on the timeline Cutnote tells you.
- **Sound effects.** The **Sounds** tab has 50 original sound effects (whooshes, pops, clicks, UI dings, impacts, risers, glitches, cartoon, money, camera), all synthesized by `library/sfx/make_sfx.py`, so they're free to use. Click one to hear it, drag it onto the timeline or press **+** to add it at the playhead. Sounds sit on their own **Sound FX** track with a waveform: drag to move, pull an edge to trim, set the volume. They play live, **Export cut** mixes them in, and your AI assistant adds them to compositions.
- **Music.** Ask your AI assistant to find music for the video: it saves two to four tracks in a `Music` folder inside the folder you opened, with a `Music/music.json` that says what each one is and why it fits. The **Music** tab lists them with artist, BPM, length, mood and source. Press play on one to hear it with your video from the playhead, then press **Add** (it starts at 0:00) or drag it onto the timeline. It sits on its own **Music** track at 25% volume with a 1.5 s fade out: drag to move it, pull an edge to trim, cut it with the blade or <kbd>⌘B</kbd> (delete a piece and the rest closes up), and set its level (in % and dB) and fades in the **Sound** panel. **Export cut** mixes it in, and your AI assistant bakes it into compositions from the notes. Cutnote never uploads or commits the music files.
- **Edit what's on screen.** With the Select tool, click any overlay, card or caption on the frame. A sidebar opens where you can:
  - change its text (word-by-word animation keeps working)
  - set its position and size, or drag it on the frame and pull a corner
  - change the text colour
  - hide it

  Changes update live and are saved as edits for whoever builds the composition.
- **Layers.** Drag overlays, b-roll, captions and sounds up or down on the timeline to move them to another row. The top row plays in front.
- **Formats.** Reframe for 9:16, 4:5, 1:1, 16:9 or 4:3. Drag a crop window over the frame to choose what stays in the shot.
- **Export cut.** For plain video files, Cutnote renders your cut, speed changes, sound effects, music, mutes and reframe with ffmpeg as a new file next to the original: `name (edited).mp4`. It never overwrites anything.
- **Paper Stickers.** Open Library → Photos & media → Paper Stickers. Choose one of eight full-screen paper animations or nine transparent ink drawings. Drag it to the timeline, trim its duration and adjust the sticker size and height. The drawings run locally without downloads.
- **Component library.** The sidebar has five tabs: **Notes**, **Library**, **Captions**, **Sounds** and **Music**. Library holds animated overlays (stat tiles, kinetic type, a customer crowd, before/after cards, price sliders, break-even graphs, storylines, series cards and more), grouped into collections you switch with a dropdown. Every card loops a live preview. Drag one onto the video or the timeline and it's added at once: it plays on the video at that moment inside a neon outline, and a neon block on the timeline's **Library** lane shows how long it plays. Drag the block to retime it, pull its right edge to change the length, or drag the outline's chip to move it on the frame. Each one is saved as a note, so your AI assistant builds it properly on the next run.
- **Caption styles.** The Captions tab lists caption styles (classic, highlight, one word, boxed, typewriter…). Drop one on the video and it applies to the whole video, marked in magenta across the timeline.
- **Cutnote Hub.** Hover **Cutnote Editor** at the top left and pick **Cutnote Hub** (**Back**, next to the video's name, goes there in one click and closes the video; it only shows when you came from the Hub): a project manager with every video project on your computer, each with a picture, open notes and when it was last edited. Open one to switch to it, rename it (only the name shown changes, never the folder), remove it from the list or move its folder to the Trash, and make a new project (drop footage in and it's copied into a fresh folder). Group projects into **stacks** (a series, a client, anything): make one with **New stack**, drag projects onto it, and click it to open just those projects, with **All projects** to go back. A stack can sit inside another stack (drag it on, or **⋯ › Move into a stack**), and a stack's **⋯ › Fill from a folder** makes a stack fill itself with every project in a folder, including new ones. Stacks only tidy the Hub; folders on disk never move. On a Mac, tag a video's folder in Finder with its stage (**Part filmed**, **Filmed**, **Editing**, **Finished**, **Scheduled** or **Posted**; a number in front, like `3 Editing`, is fine) and the Hub shows it on the card and filters by it. Click the stage on a card to move the video to another one: the Hub puts the matching tag on its folder and leaves your other tags alone (**No stage** takes the tag off). It reads the tags each time you look, so it always matches Finder. **⌘-click** a project (Ctrl-click on Windows and Linux) to open it in a new tab. Sort by **Recent**, **Last edited**, **Newest** or **Name**; with Newest and Name, opening a video never moves it. Hover a card and press the **play** icon at the top left to watch its video without opening the project: the version you last picked or edited, or else the newest export or draft, with every other video in the project in a list below it. It's the same video the card's picture comes from and the one the project opens on. **⋯** there shows a video in Finder, moves it to another project or deletes it. Tell it which folders to watch and projects in them appear by themselves. Each card also has a **Content OS** button that opens that video's page in Content OS (or Content OS itself when it isn't linked yet). The first time you open Cutnote, a short tour shows you round the editor and then the Hub (skip it any time, or replay it from **Take the tour**). AI assistants add the projects they make with `review.py --add`. Everything is saved on your computer in `~/.config/cutnote/projects.json`.
- **Updates.** A version chip in the header turns lime when a new Cutnote is out. **Update now** installs it and restarts in place, or switch on **Update automatically**.
- **Approval gate.** For compositions, an *Approve* button records the exact build you signed off. A render script can refuse anything that isn't approved.
- **Light mode by default, dark mode with <kbd>⇧D</kbd>**, custom dropdowns, and editor-standard shortcuts. Press <kbd>?</kbd> in the app for the full list.

## Install

### With Claude Code (easiest)

Paste this into Claude Code:

```text
Install Cutnote from https://github.com/Jackd0127-dev/cutnote (follow its AGENTS.md), then open it on the folder with my video.
```

Claude clones the repo, checks for Python and ffmpeg, starts Cutnote and gives you the link. When you've left notes, say *"I've left notes"*. Claude reads `review-notes.md`, makes the changes and marks each note done with a reply. The player updates live.

### One command

macOS and Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/Jackd0127-dev/cutnote/main/install.sh | sh
```

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/Jackd0127-dev/cutnote/main/install.ps1 | iex
```

The setup checks for everything Cutnote uses and offers to install what's missing: git, Python, ffmpeg, Node.js and the HyperFrames player (Homebrew on macOS, your package manager on Linux, winget on Windows). It asks before installing anything (`--yes` skips the questions). Then it clones Cutnote to `~/.cutnote`, adds a `cutnote` command, and runs `cutnote --doctor` to show that everything works. Run it again any time to update. Then:

```bash
cutnote ~/Videos/my-project
```

### By hand

```bash
git clone https://github.com/Jackd0127-dev/cutnote.git
```

```bash
python3 cutnote/review.py ~/Videos/my-project
```

### Requirements

The setup installs these for you. `cutnote --doctor` shows what's there.

- **Python 3.8+**, standard library only.
- **ffmpeg and ffprobe**, used for the filmstrip, the waveform and Export cut. Install with `brew install ffmpeg`, `sudo apt install ffmpeg` or `winget install ffmpeg`.
- **Node.js 18+**, only if you review HyperFrames compositions. Run `npx hyperframes --version` once so the player is on your machine. Cutnote finds it automatically, or you can point `HYPERFRAMES_DIST` at a `hyperframes/dist` folder.

## Try the demo

The repo includes a short demo composition and video, so you can see everything without your own footage:

```bash
python3 review.py examples/demo
```

Play it, press <kbd>N</kbd> to leave a note, and click the card on the frame to open the edit sidebar. The demo composition needs the HyperFrames player (`npx hyperframes --version`, run once). The background video plays without it.

![Dark mode with a card selected and the edit sidebar open](docs/img/inspector-dark.jpg)

## Using it

```text
cutnote [folder] [--port 4790] [--host 127.0.0.1] [--no-open]
cutnote --doctor
```

Cutnote looks up to four levels down for:

- compositions: `.html` files with `data-composition-id`
- videos: `.mp4`, `.mov`, `.m4v` and `.webm` files

Pick one from the version menu. It saves these next to your files:

| File | What it holds |
| --- | --- |
| `review-notes.md` | Every note, with times, what was on screen, drawings, and any timeline edits still to apply. Written for people and AI assistants. |
| `review-notes.json` | The same data, used by the player. Set a note's `status` to `done` and add a `reply`, and the player shows it. |
| `review-drawings/` | One PNG per drawing, sized to the video's canvas. |
| `.review-cache/` | Filmstrip and waveform cache. Safe to delete. |

**Timeline edits on a composition** play live in the browser but don't change your HTML. They're written to `review-notes.md` as an edit list for whoever builds the composition (you or Claude) to rebuild from source. **Timeline edits on a video file** can be exported directly with *Export cut*.

### Studio layout

If the folder you open is inside a video folder that has a `Project/` folder, Cutnote uses the studio layout:

- compositions in `Project/`
- renders in `Exports/`
- notes in `Project/<name> Edit/edit/`

`python3 review.py --gate "<Edit folder>" <n>` exits 0 only when version `n` (`trial-<n>.html`) is approved and has no pending timeline edits. Call it from a render script to stop unreviewed renders.

## Keyboard

| Keys | Action |
| --- | --- |
| <kbd>Space</kbd> | Play or pause. |
| <kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd> | Back 1 s, stop, play (press <kbd>L</kbd> again to go faster). |
| <kbd>←</kbd> <kbd>→</kbd> | Step one frame (add <kbd>⇧</kbd> for 10). |
| <kbd>↑</kbd> <kbd>↓</kbd> | Jump to the previous or next cut. |
| <kbd>V</kbd> <kbd>Y</kbd> <kbd>T</kbd> <kbd>B</kbd> | Select, slip, roll, blade. |
| <kbd>⌘B</kbd> | Split at the playhead. |
| <kbd>⌫</kbd> | Delete. |
| <kbd>Q</kbd> <kbd>W</kbd> | Trim to the playhead. |
| <kbd>⌘Z</kbd> <kbd>⇧⌘Z</kbd> | Undo, redo. |
| <kbd>I</kbd> <kbd>O</kbd> <kbd>X</kbd> | Mark in, mark out, clear. |
| <kbd>⌘L</kbd> | Loop playback (the in/out range, or the whole video). |
| <kbd>N</kbd> | New note. |
| <kbd>[</kbd> <kbd>]</kbd> | Previous or next note. |
| <kbd>P</kbd> <kbd>R</kbd> <kbd>H</kbd> | Scribble, box, hide drawings. |
| Drag, corner, double-click | Move, resize or retype an overlay or caption on the frame. |
| <kbd>=</kbd> <kbd>−</kbd> <kbd>\\</kbd> | Zoom in, zoom out, fit. |
| <kbd>F</kbd> | Open or close the Footage sidebar. |
| <kbd>⇧D</kbd> | Light or dark mode. |
| <kbd>?</kbd> | Show every shortcut. |

## Privacy and safety

- Cutnote listens on `127.0.0.1` only, unless you pass `--host`.
- It serves files from the folder you opened and nothing outside it.
- It refuses any path through a `Keys` or `private` folder, and any `.env` file.
- Nothing is uploaded anywhere. The only request Cutnote makes is reading `version.json` from GitHub to check for updates (set `CUTNOTE_NO_UPDATE_CHECK=1` to turn that off).

## Project layout

| File | What it is |
| --- | --- |
| `review.py` | The local server: finds versions, serves the player, stores notes, builds filmstrips and waveforms, exports cuts. |
| `review.html` | The app: player, notes, drawing, dropdowns, themes. |
| `timeline.js` | The timeline editor and on-frame editing. |
| `footage.js` | The Footage sidebar, clips playing on top, and the player for clips cut in from other files. |
| `examples/demo/` | A demo composition and video to try it on. |
| `docs/` | The project website. `.github/workflows/pages.yml` publishes it to GitHub Pages and adds the launch and tutorial videos from the `videos` release, so they never sit in the repo. |
| `library.js` | The Library and Captions tabs: browsing, drag and drop, the Library lane and the live preview on the video. |
| `sfx.js` | The Sounds tab: previews, waveforms, and dragging sounds onto the timeline. |
| `clipfx.js` | The timeline's right-click menu, copy/paste, crop, extract audio and the Sound panel. |
| `hub.js` | Cutnote Hub, the project manager, and the Editor/Hub menu at the top left. |
| `update.js` | The version chip, **Update now** and **Update automatically**. |
| `library/` | The component library: one folder per component in `library/components/`, the runtime, and `SPEC.md` (how components are written and used). `library/sfx/` holds the sound effects and the script that makes them. |
| `version.json` | The newest version and what changed. Installs check it to offer updates. |
| `install.sh`, `install.ps1` | The setup for macOS/Linux and Windows. |
| `AGENTS.md` | Instructions for AI agents installing, using or changing Cutnote. |

## License

MIT. See [LICENSE](LICENSE). HyperFrames is a separate project with its own license, and Cutnote is not affiliated with it.
