# Chord Bars

Write chord progressions bar by bar in Obsidian, build and analyze harmony directly in reading view, and play them back with voice leading, voicings, and rhythm patterns.



Chord Bars turns any ```` ```chords ``` ```` code block—including blocks inside **Obsidian callouts and blockquotes**—into an interactive chord chart with live editing, Roman numeral display, a Key Builder, a Piano chord finder, an algorithmic harmonic analyzer, and a built-in playback engine.

---

## Writing Chords

````markdown
```chords
time: 4/4

[Intro]
| F# | B Bmaj7 | D#m | C# |

[Verse 1] x2
| F . . Am/E | Adim/D# | Dm7 | C7(b9) |
| A#m | F | Gm(3) G(1) | C |
// mod: G
// second time: hold the G

[Chorus]
| C | D | Em | % |
```
````

### Syntax Reference

| Syntax | Meaning |
|---|---|
| `[Verse]` | Section title |
| `[Verse] x2` or `[Verse x2]` | Play the whole section twice (no blank lines inside the section) |
| `\| F# \| B Bmaj7 \|` | One row of bars (outer pipes are optional) |
| `%` | Repeat the previous bar |
| `x2` at the end of a row | Play that row twice |
| `.` after a chord | Sustain / extend the previous chord by **+1 beat** (e.g. `\| A . . D \|` = 3 beats `A`, 1 beat `D`) |
| `C(3) G(1)` or `C:3 G:1` | Explicit per-chord beat weight inside a bar |
| `// text` | Inline performance or harmony note |
| `// mod: G` or `[mod: G]` | Modulation marker — switches active key for Roman numerals, Key Builder, and analysis, with an automatic interval badge (`↑ M2`, `↓ P4`, `⇄ parallel`) |
| `C[V7/ii]` | Optional bracketed Roman numeral override |
| `time: 3/4` | Beats per bar (default `4/4`) |

Chord blocks work identically inside Obsidian callouts (e.g. `> [!note] Chord Chart`), preserving blockquote prefixes (`> `) on every edit.

### Supported Chord Symbols

Any root (`A–G`) with `#`/`♯` or `b`/`♭`, optional slash bass, and standard qualities, extensions, and alterations:

`C` `Cm` `C7` `Cmaj7` `CΔ7` `Cm7b5` `Cø` `Cdim7` `C°7` `Caug` `C+` `C5` `Csus2` `C7sus4` `Cadd9` `C6` `C6/9` `C9` `Cmaj9` `Cm11` `Cmaj11` `C13` `Cmaj13` `Cm(maj7)` `C7(b9)` `C7b9` `C7(9-)` `C7(#9)` `Cmaj7(#11)` `C7(11+)` `C7(b13)` `C7alt` `C7(b9,#11)` `C/E` `C7(b9)/E`

---

## Note Properties (Frontmatter)

| Property | Use |
|---|---|
| `key` / `tonalidad` | Starting song key (shown in the toolbar, transposed with the chart, and used as the default for Roman numerals, Key Builder, and analysis) |
| `bpm` / `tempo` | Starting tempo. Adjusting BPM in the toolbar saves back to frontmatter automatically. |

---

## Toolbar Controls

### Transport & Editing
- **Play / Stop**, **Loop**, and **Metronome** (with optional 1- or 2-bar count-in in settings).
- **Play from anywhere**: click the ▶ icon on any bar or section header, or double-click a bar. Press ⏮ to reset back to the start.
- **Piano Chord Finder**: opens the interactive keyboard chord detector.
- **Key Builder**: opens the diatonic/chromatic chord builder & quick-transcription panel.
- **Analyze**: opens the live algorithmic harmony & progression analyzer.
- **Undo / Redo**: 50-step per-block history across Key Builder edits, Piano additions, modulations, quick inserts, and drag-and-drop changes.
- **Sound**: Soft Piano & Acoustic Guitar (recorded samples), plus synthesized Piano, Guitar, E-Piano, Pad, Organ, and Synth.

### Tempo, Transposition & View
- **BPM** with `−` / `+` buttons, direct numeric input, and **Tap** tempo.
- **Transpose** up/down by semitones (view-only, does not alter the note) with a **Reset** button when non-zero.
- **Accidental Mode**: switch between `Force Flat (♭)`, `Force Sharp (♯)`, `Force Written`, and `Force Default` (per-letter defaults configured in settings).
- **Chords / Roman**: toggle between chord symbols and Roman numerals (respecting modulations).
- **Blind Ear-Training Mode** (eye icon): hides chords as `??` — click any chord to hear and reveal it.
- **Copy Progression**: copies the rendered progression (either chord names or Roman numerals) to the clipboard.
- **Settings**: quick shortcut to the plugin settings tab.

### Practice & Playback Controls
- **Voicing**: `Close`, `Shell (R+3/7)`, `Drop 2`, or `Spread`.
- **Comping Rhythm**: `Block`, `Half-note`, `Jazz-Funk`, or `Bossa`.
- **Bass / Chords Mute**: toggle bass or upper-voice playback independently.
- **Auto Voice-Leading (`VL`)**: C4-anchored inversion solver that minimizes voice movement across `C3–C5`, holds common tones, and prevents upward/downward register drift.
- **A–B Loop (`A` / `B` / `×`)**: select any bar and set loop start (`A`) and end (`B`) markers with visual range highlighting. Playback loops seamlessly from `B` back to `A`.

---

## Key Builder & Fast Transcription

Open the **Key Builder** (music note button) to chart quickly without typing raw chord syntax:

- **In Key**: diatonic palette following the active key at the selected bar (including `// mod:` lines), with a **Triads / 7ths** toggle. Single-click auditions and selects; double-click inserts (`Shift` + double-click adds inside the current bar).
- **Secondary & Borrowed**: quick rows for secondary dominants (`V7/x`), secondary leading-tone chords (`vii°7/x`), tritone subs (`subV7/x`), and borrowed / modal-interchange chords (`♭II`, `iv`, `♭VI`, `♭VII`, `iiø7`, Picardy `I`, etc.).
- **Related Keys**: click any related key (relative, parallel, `V`, `IV`, `ii`, `iii`, `+½ step`, `+1 step`) to preview its palette, or click **`+mod`** to insert a `// mod: <Key>` line right after the selected bar (splitting mid-row cleanly).
- **Quality, Extension, Alteration & Inversion**: stackable controls for qualities (`maj`, `m`, `7`, `maj7`, `m7`, `sus2`, `sus4`, `dim`, `dim7`, `m7b5`, `aug`, `6`, `m6`, `mMaj7`, `5`), extensions (`add9`, `add11`, `6/9`, `9`, `11`, `13`), multi-select alterations (`♭5`, `♯5`, `♭9`, `♯9`, `♯11`, `♭13`, `alt`), dynamic inversions (`Root`, `1st`, `2nd`, `3rd`), and a custom slash-bass picker.
- **`[rn]` Tag Toggle**: optionally append `[Roman]` tags to inserted chords.
- **Quick-Insert Bar**: one-click `[Intro]`, `[Verse]`, `[Pre-Chorus]`, `[Chorus]`, `[Bridge]`, `[Outro]` (auto-numbered, e.g. `Verse 1` → `Verse 2`), `%`, `×2` row repeat toggle, `+beat (.)`, `↵ Line break`, **Dup bar**, and **Del bar**.
- **Line Break / Split Row**: pressing **`↵ Line break`** (or `L`) mid-row splits the line after the selected bar; at the end of a row it arms **`↵ Next line`** so your next chord starts on a fresh line without needing a dummy `%`.
- **Inline Chord Editing**: right-click any chord in the chart (or `Alt`+click while the Key Builder is open) to load it into the builder with an **Editing** badge, tweak it, and click **Update** to replace it in place.
- **Duplicate Section**: click the copy icon next to any section title to clone the entire section below it (auto-incrementing section numbering and preserving callout prefixes).

### Global Keyboard Shortcuts

When Key Builder is open, a document-level listener handles shortcuts automatically—even after clicking bars or chords. The **`● Keys On` / `○ Keys Off`** pill in the Key Builder header shows which block currently owns global shortcuts (click to pause or claim focus). Typing inside inputs, textareas, dropdowns, modals, or the focused Piano panel is never interrupted.

| Shortcut | Action |
|---|---|
| `1`–`7` | Select & audition diatonic chord `I`–`vii°` |
| `Enter` / `Shift+Enter` | Insert as **New bar** / **In bar** |
| `Ctrl/Cmd+Enter` | **Update** chord when in inline edit mode |
| `Space` | Hear current chord |
| `Tab` | Toggle **Triads / 7ths** |
| `L` | Split row / arm **Next line** break |
| `R` | Insert `%` repeat bar |
| `.` | Add `+1 beat` sustain dot to selected bar |
| `←` / `→` | Move selected target bar |
| `Ctrl/Cmd+D` | Duplicate selected bar |
| `Backspace` / `Delete` | Delete last chord (or bar if empty/single) |
| `Ctrl/Cmd+Z` | Undo |
| `Ctrl/Cmd+Shift+Z` / `Ctrl/Cmd+Y` | Redo |

---

## Harmonic Analysis Panel

Open **Analyze** (bar-chart button) for an algorithmic breakdown of the chart with zero hardcoded progression catalogs:

- **Key & Implicit Modulations**: uses Krumhansl-Schmuckler tonal profiles (`KS_MAJOR` / `KS_MINOR`) with Pearson correlation to detect the key if frontmatter `key` is omitted, plus a 24-key Viterbi/DP path to detect implicit key changes when no `// mod:` tag is present.
- **Functional Harmony & Metrics**: classifies Tonic, Subdominant, Dominant, and Chromatic from each chord's pitch-class tendency, and reports **% diatonic**, **Resolution Gravity** (% of strong resolving moves `↓5`, `↓½`, `↑½`), and **Root-Motion Shannon Entropy** (bits).
- **Context-Based Tonicization & Dominant Chains**: identifies `V/x`, `subV/x` (tritone substitutions), and `vii°/x` directly from consecutive resolutions and chains consecutive tonicizations together (e.g. `E7 → A7 → D7 → G7`).
- **Parallel-Mode Borrowing**: matches non-diatonic chords against all 7 church modes plus harmonic and melodic minor to find the closest borrowing mode.
- **Mined Motifs**: extracts recurring 3- and 4-chord degree sequences (canonicalized by circular rotation so e.g. `I–V–vi–IV` and `vi–IV–I–V` group together).
- **Bass Movement**: uses signed first-difference segmentation to detect pedal tones, chromatic walks, and stepwise ascending/descending bass lines.
- **Copy as Markdown**: exports the full analysis cleanly to paste straight into your note.

---

## Piano Chord Finder

Open with the piano button (`🎹`). Click keys or play with your computer keyboard (`A W S E D F T G Y H U J K…`, `Z`/`X` octave down/up). The lowest note sets the bass so slash chords and inversions are detected automatically, with alternative chord interpretations shown as selectable chips.

- **`Enter`**: add as a new bar after the selected bar.
- **`Shift+Enter`**: add inside the selected bar.
- **`Space`**: hear the chord · **`Esc`**: clear notes · **`Backspace`**: remove last note.

---

## Drag and Drop

Drag any chord to another bar to move it, hold `Ctrl`/`Alt` to copy it, drop on the dashed `+` at the end of a row to start a new bar, or drop on **Delete** to remove it. Every edit is written back to the note and recorded in the Undo/Redo history.

---

## Settings

Accessible from **Settings → Chord Bars** (or the gear icon in the toolbar):

- **Default accidental display mode** (`Auto`, `Force Flat`, `Force Sharp`, `Force Written`, `Force Default`).
- **Slash chord Roman numeral format**: `rn/Letter (V/D)`, `rn/Degree (V/7)`, or `Classical (V6, I64)`.
- **Count-in bars**: Off, 1 bar, or 2 bars.
- **Chord quality display styles**: customize Major (`maj` / `M` / `Δ`), Minor (`m` / `-`), Diminished (`dim` / `°`), Half-diminished (`m7b5` / `ø`), and Augmented (`aug` / `+`).
- **Block & text scaling**: independent `0.75×`–`1.50×` sliders.
- **Per-note accidental defaults**: choose `#` or `b` preference for each natural letter.
- **Reset to Defaults**.

---

## Network Use

Soft Piano and Acoustic Guitar use recorded samples downloaded on first use (~1.8 MB for piano, ~6.8 MB for guitar) and cached locally inside the plugin folder for offline playback. All other sounds are synthesized locally with no network requests.

## Credits

- Soft Piano: [Salamander Grand Piano](https://www.google.com/search?q=https%3A%2F%2Farchive.org%2Fdetails%2FSalamanderGrandPianoV3) by Alexander Holm, CC BY 3.0, served by [Tone.js](https://www.google.com/search?q=https%3A%2F%2Ftonejs.github.io%2Faudio%2Fsalamander%2F).
- Acoustic Guitar: [tonejs-instruments](https://www.google.com/search?q=https%3A%2F%2Fgithub.com%2Fnbrosowsky%2Ftonejs-instruments) by Nicholaus Brosowsky, CC BY 3.0.

## Installing Manually

Copy `main.js`, `manifest.json`, and `styles.css` into `<your vault>/.obsidian/plugins/chord-bars/`, then enable **Chord Bars** under **Settings → Community plugins**. (All Key Builder, Analysis, and practice UI styles are injected automatically by `main.js`.)

## License

[MIT](https://www.google.com/search?q=LICENSE)
