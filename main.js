const { Plugin, PluginSettingTab, Setting, MarkdownRenderChild, Notice, requestUrl, setIcon } = require("obsidian");

// ```chords syntax:
//   [Verse]                -> section title
//   | F# | B Bmaj7 | D#m |  -> one row of bars (outer pipes optional)
//   %                      -> repeat previous bar
//   x2 at end of row       -> play the row twice
//   // text                -> note / // mod: G -> modulation
//   time: 3/4              -> beats per bar (default 4/4)
// Frontmatter: key, bpm

const NOTE_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOTE_NAMES = ["C", "D", "E", "F", "G", "A", "B"];
const SHARPS = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const FLATS = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];

const DEFAULT_NOTE_ACC = { C: "#", D: "#", E: "b", F: "#", G: "#", A: "#", B: "b" };
const ACC_MODES = ["flat", "sharp", "written", "default"];
const ACC_MODE_LABELS = {
  flat: "Force Flat (♭)",
  sharp: "Force Sharp (♯)",
  written: "Force Written",
  default: "Force Default",
};

const DEFAULT_QUALITY_STYLE = {
  maj: "auto",     // "auto" | "maj" | "M" | "Δ"
  minor: "auto",   // "auto" | "m" | "-"
  dim: "auto",     // "auto" | "dim" | "°"
  halfDim: "auto", // "auto" | "m7b5" | "ø"
  aug: "auto",     // "auto" | "aug" | "+"
};

const DEFAULT_SIZING = {
  blockScale: 1.0,
  textScale: 1.0,
};

const CHORD_RE = /^([A-G])([#b♯♭]?)([^\s/[\]]*?)(?:\/([A-G])([#b♯♭]?))?(?:\[([^\]]+)\])?$/;
const KEY_RE = /^([A-G])([#b♯♭]?)\s*(m|min|minor)?$/i;
const MAJOR_SCALE_PC = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE_PC = [0, 2, 3, 5, 7, 8, 10];
const RN_MAJOR = ["I", "ii", "iii", "IV", "V", "vi", "vii°"];
const RN_MINOR = ["i", "ii°", "III", "iv", "v", "VI", "VII"];

const KEY_FLAT_MAJOR = new Set([1, 3, 5, 8, 10]); // Db, Eb, F, Ab, Bb
const KEY_FLAT_MINOR = new Set([0, 2, 5, 7, 10]); // Cm, Dm, Fm, Gm, Bbm

const DIATONIC_MAJOR = [
  { semi: 0, triad: "", seventh: "maj7", rnTriad: "I", rnSeventh: "Imaj7", target: "I" },
  { semi: 2, triad: "m", seventh: "m7", rnTriad: "ii", rnSeventh: "ii7", target: "ii" },
  { semi: 4, triad: "m", seventh: "m7", rnTriad: "iii", rnSeventh: "iii7", target: "iii" },
  { semi: 5, triad: "", seventh: "maj7", rnTriad: "IV", rnSeventh: "IVmaj7", target: "IV" },
  { semi: 7, triad: "", seventh: "7", rnTriad: "V", rnSeventh: "V7", target: "V" },
  { semi: 9, triad: "m", seventh: "m7", rnTriad: "vi", rnSeventh: "vi7", target: "vi" },
  { semi: 11, triad: "dim", seventh: "m7b5", rnTriad: "vii°", rnSeventh: "viiø7", target: "vii°" },
];

const DIATONIC_MINOR = [
  { semi: 0, triad: "m", seventh: "m7", rnTriad: "i", rnSeventh: "i7", target: "i" },
  { semi: 2, triad: "dim", seventh: "m7b5", rnTriad: "ii°", rnSeventh: "iiø7", target: "ii°" },
  { semi: 3, triad: "", seventh: "maj7", rnTriad: "III", rnSeventh: "IIImaj7", target: "III" },
  { semi: 5, triad: "m", seventh: "m7", rnTriad: "iv", rnSeventh: "iv7", target: "iv" },
  { semi: 7, triad: "m", seventh: "m7", rnTriad: "v", rnSeventh: "v7", target: "v" },
  { semi: 8, triad: "", seventh: "maj7", rnTriad: "VI", rnSeventh: "VImaj7", target: "VI" },
  { semi: 10, triad: "", seventh: "7", rnTriad: "VII", rnSeventh: "VII7", target: "VII" },
];

const BUILDER_QUALITIES = [
  { id: "", label: "maj" },
  { id: "m", label: "m" },
  { id: "7", label: "7" },
  { id: "maj7", label: "maj7" },
  { id: "m7", label: "m7" },
  { id: "sus2", label: "sus2" },
  { id: "sus4", label: "sus4" },
  { id: "dim", label: "dim" },
  { id: "dim7", label: "dim7" },
  { id: "m7b5", label: "m7b5" },
  { id: "aug", label: "aug" },
  { id: "6", label: "6" },
  { id: "m6", label: "m6" },
  { id: "mMaj7", label: "mMaj7" },
  { id: "5", label: "5" },
];

const BUILDER_EXTENSIONS = [
  { id: "add9", label: "add9" },
  { id: "add11", label: "add11" },
  { id: "6/9", label: "6/9" },
  { id: "9", label: "9" },
  { id: "11", label: "11" },
  { id: "13", label: "13" },
];

const BUILDER_ALTERATIONS = ["b5", "#5", "b9", "#9", "#11", "b13", "alt"];

function keyPrefersFlats(keySpec) {
  if (!keySpec) return false;
  const pc = ((keySpec.pc % 12) + 12) % 12;
  return keySpec.isMinor ? KEY_FLAT_MINOR.has(pc) : KEY_FLAT_MAJOR.has(pc);
}

function formatKeyString(keySpec, ascii = false) {
  if (!keySpec) return "";
  const pc = ((keySpec.pc % 12) + 12) % 12;
  const arr = keyPrefersFlats(keySpec) ? FLATS : SHARPS;
  let root = arr[pc];
  if (ascii) root = root.replace("♯", "#").replace("♭", "b");
  return root + (keySpec.isMinor ? "m" : "");
}

function getDiatonicChords(keySpec, useSeventh = false) {
  const defs = keySpec.isMinor ? DIATONIC_MINOR : DIATONIC_MAJOR;
  return defs.map((d) => ({
    pc: (keySpec.pc + d.semi) % 12,
    quality: useSeventh ? d.seventh : d.triad,
    rn: useSeventh ? d.rnSeventh : d.rnTriad,
    target: d.target,
  }));
}

function getSecondaryAndBorrowed(keySpec) {
  const k = ((keySpec.pc % 12) + 12) % 12;
  const secDom = [];
  const secDim = [];
  const tritone = [];
  const borrowed = [];

  if (!keySpec.isMinor) {
    for (const i of [1, 2, 3, 4, 5]) {
      const d = DIATONIC_MAJOR[i];
      const tPc = (k + d.semi) % 12;
      secDom.push({ pc: (tPc + 7) % 12, quality: "7", rn: `V7/${d.target}` });
      secDim.push({ pc: (tPc + 11) % 12, quality: "dim7", rn: `vii°7/${d.target}` });
    }
    for (const [i, label] of [[0, "subV7"], [1, "subV7/ii"], [3, "subV7/IV"], [4, "subV7/V"], [5, "subV7/vi"]]) {
      const d = DIATONIC_MAJOR[i];
      const tPc = (k + d.semi) % 12;
      tritone.push({ pc: (tPc + 1) % 12, quality: "7", rn: label });
    }
    borrowed.push(
      { pc: (k + 1) % 12, quality: "", rn: "♭II" },
      { pc: (k + 1) % 12, quality: "maj7", rn: "♭IImaj7" },
      { pc: (k + 3) % 12, quality: "", rn: "♭III" },
      { pc: (k + 5) % 12, quality: "m", rn: "iv" },
      { pc: (k + 5) % 12, quality: "m7", rn: "iv7" },
      { pc: (k + 8) % 12, quality: "", rn: "♭VI" },
      { pc: (k + 8) % 12, quality: "maj7", rn: "♭VImaj7" },
      { pc: (k + 10) % 12, quality: "", rn: "♭VII" },
      { pc: (k + 10) % 12, quality: "7", rn: "♭VII7" },
      { pc: (k + 2) % 12, quality: "m7b5", rn: "iiø7" },
      { pc: (k + 7) % 12, quality: "7sus4", rn: "V7sus4" },
      { pc: k, quality: "7", rn: "I7" }
    );
  } else {
    secDom.push({ pc: (k + 7) % 12, quality: "7", rn: "V7" });
    secDim.push({ pc: (k + 11) % 12, quality: "dim7", rn: "vii°7" });
    for (const i of [2, 3, 4, 5, 6]) {
      const d = DIATONIC_MINOR[i];
      const tPc = (k + d.semi) % 12;
      secDom.push({ pc: (tPc + 7) % 12, quality: "7", rn: `V7/${d.target}` });
      secDim.push({ pc: (tPc + 11) % 12, quality: "dim7", rn: `vii°7/${d.target}` });
    }
    for (const [i, label] of [[0, "subV7"], [3, "subV7/iv"], [4, "subV7/V"], [5, "subV7/VI"]]) {
      const d = DIATONIC_MINOR[i];
      const tPc = (k + d.semi) % 12;
      tritone.push({ pc: (tPc + 1) % 12, quality: "7", rn: label });
    }
    borrowed.push(
      { pc: (k + 7) % 12, quality: "", rn: "V" },
      { pc: (k + 7) % 12, quality: "7sus4", rn: "V7sus4" },
      { pc: (k + 1) % 12, quality: "", rn: "♭II" },
      { pc: (k + 5) % 12, quality: "", rn: "IV" },
      { pc: (k + 5) % 12, quality: "7", rn: "IV7" },
      { pc: k, quality: "", rn: "I (Picardy)" },
      { pc: (k + 9) % 12, quality: "m7b5", rn: "viø7" }
    );
  }
  return { secDom, secDim, tritone, borrowed };
}

function getRelatedKeys(keySpec) {
  const k = ((keySpec.pc % 12) + 12) % 12;
  if (!keySpec.isMinor) {
    return [
      { key: { pc: (k + 9) % 12, isMinor: true }, rel: "rel min (vi)" },
      { key: { pc: k, isMinor: true }, rel: "parallel min" },
      { key: { pc: (k + 7) % 12, isMinor: false }, rel: "dominant (V)" },
      { key: { pc: (k + 5) % 12, isMinor: false }, rel: "subdom (IV)" },
      { key: { pc: (k + 2) % 12, isMinor: true }, rel: "rel of IV (ii)" },
      { key: { pc: (k + 4) % 12, isMinor: true }, rel: "rel of V (iii)" },
      { key: { pc: (k + 1) % 12, isMinor: false }, rel: "+½ step" },
      { key: { pc: (k + 2) % 12, isMinor: false }, rel: "+1 step" },
    ];
  }
  return [
    { key: { pc: (k + 3) % 12, isMinor: false }, rel: "rel maj (III)" },
    { key: { pc: k, isMinor: false }, rel: "parallel maj" },
    { key: { pc: (k + 7) % 12, isMinor: true }, rel: "dominant (v)" },
    { key: { pc: (k + 5) % 12, isMinor: true }, rel: "subdom (iv)" },
    { key: { pc: (k + 8) % 12, isMinor: false }, rel: "rel of iv (VI)" },
    { key: { pc: (k + 10) % 12, isMinor: false }, rel: "rel of v (VII)" },
    { key: { pc: (k + 1) % 12, isMinor: true }, rel: "+½ step" },
    { key: { pc: (k + 2) % 12, isMinor: true }, rel: "+1 step" },
  ];
}

function composeBuilderQuality(sel) {
  let q = sel.baseQuality || "";
  const ext = sel.ext || null;
  const alts = Array.isArray(sel.alts) ? sel.alts : [];

  if (ext === "9") {
    if (q === "maj7") q = "maj9";
    else if (q === "m7") q = "m9";
    else if (q === "7") q = "9";
    else if (q === "mMaj7") q = "mMaj9";
    else if (q === "") q = "9";
    else if (q === "m") q = "m9";
    else if (q === "sus4") q = "9sus4";
    else if (q === "m7b5") q = "m9b5";
    else q += "9";
  } else if (ext === "11") {
    if (q === "maj7") q = "maj11";
    else if (q === "m7") q = "m11";
    else if (q === "7") q = "11";
    else if (q === "mMaj7") q = "mMaj11";
    else if (q === "") q = "11";
    else if (q === "m") q = "m11";
    else q += "11";
  } else if (ext === "13") {
    if (q === "maj7") q = "maj13";
    else if (q === "m7") q = "m13";
    else if (q === "7") q = "13";
    else if (q === "mMaj7") q = "mMaj13";
    else if (q === "") q = "13";
    else if (q === "m") q = "m13";
    else q += "13";
  } else if (ext === "add9") {
    if (q === "m") q = "madd9";
    else if (q === "") q = "add9";
    else q += "(add9)";
  } else if (ext === "add11") {
    if (q === "m") q = "m(add11)";
    else if (q === "") q = "add11";
    else q += "(add11)";
  } else if (ext === "6/9") {
    if (q === "m" || q === "m6") q = "m6/9";
    else if (q === "" || q === "6") q = "6/9";
    else q += "(6/9)";
  }

  if (alts.includes("alt")) {
    if (q === "" || q === "7") q = "7alt";
    else q += "alt";
  } else if (alts.length) {
    const filtered = alts.filter((a) => !(a === "b5" && /m7b5|b5/.test(q)));
    if (filtered.length) q += `(${filtered.join(",")})`;
  }
  return q;
}

const BUILDER_CSS = `
.cb-builder {
  margin: 6px 0 10px;
  padding: 10px 12px;
  border: 1px solid var(--background-modifier-border);
  border-radius: 8px;
  background: var(--background-secondary);
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 0.9em;
}
.cb-b-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--background-modifier-border);
}
.cb-b-preview {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.cb-b-chord {
  font-size: 1.35em;
  font-weight: 700;
  color: var(--text-normal);
  line-height: 1.2;
}
.cb-b-rn {
  font-size: 0.92em;
  color: var(--text-muted);
  font-family: var(--font-monospace);
}
.cb-b-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.cb-b-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.cb-b-label {
  font-size: 0.78em;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
  min-width: 70px;
  margin-right: 2px;
}
.cb-b-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
}
.cb-b-chip {
  padding: 3px 8px;
  border-radius: 5px;
  border: 1px solid var(--background-modifier-border);
  background: var(--background-primary);
  color: var(--text-normal);
  cursor: pointer;
  font-size: 0.88em;
  line-height: 1.3;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  transition: background 120ms ease, border-color 120ms ease;
}
.cb-b-chip:hover {
  border-color: var(--interactive-accent);
  background: var(--background-primary-alt);
}
.cb-b-chip.is-active {
  background: var(--interactive-accent);
  color: var(--text-on-accent);
  border-color: var(--interactive-accent);
}
.cb-b-chip-sub {
  font-size: 0.78em;
  opacity: 0.75;
}
.cb-b-diatonic {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.cb-b-dia-btn {
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--background-modifier-border);
  background: var(--background-primary);
  color: var(--text-normal);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 52px;
  line-height: 1.2;
}
.cb-b-dia-btn:hover {
  border-color: var(--interactive-accent);
}
.cb-b-dia-btn.is-active {
  background: var(--interactive-accent);
  color: var(--text-on-accent);
  border-color: var(--interactive-accent);
}
.cb-b-dia-name {
  font-weight: 600;
  font-size: 1em;
}
.cb-b-dia-rn {
  font-size: 0.76em;
  opacity: 0.78;
}
.cb-b-key-wrap {
  display: inline-flex;
  align-items: stretch;
  border: 1px solid var(--background-modifier-border);
  border-radius: 5px;
  overflow: hidden;
  background: var(--background-primary);
}
.cb-b-key-wrap .cb-b-key-pick {
  border: none;
  border-radius: 0;
  background: transparent;
  padding: 3px 7px;
  cursor: pointer;
  color: var(--text-normal);
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.15;
  font-size: 0.85em;
}
.cb-b-key-wrap .cb-b-key-pick:hover {
  background: var(--background-primary-alt);
}
.cb-b-key-wrap.is-active .cb-b-key-pick {
  background: var(--interactive-accent);
  color: var(--text-on-accent);
}
.cb-b-key-wrap .cb-b-key-mod {
  border: none;
  border-left: 1px solid var(--background-modifier-border);
  border-radius: 0;
  background: transparent;
  padding: 3px 6px;
  cursor: pointer;
  color: var(--text-muted);
  font-size: 0.78em;
}
.cb-b-key-wrap .cb-b-key-mod:hover {
  background: var(--interactive-accent);
  color: var(--text-on-accent);
}
.cb-b-select {
  font-size: 0.86em;
  padding: 2px 24px 2px 8px;
  min-height: 26px;
  line-height: 1.3;
}
.cb-b-target {
  font-size: 0.8em;
  color: var(--text-muted);
  margin-left: 4px;
}
`;

// Chord templates for the piano, most common first.
const DETECT = [
  ["", [0, 4, 7]], ["m", [0, 3, 7]], ["7", [0, 4, 7, 10]], ["maj7", [0, 4, 7, 11]], ["m7", [0, 3, 7, 10]],
  ["sus4", [0, 5, 7]], ["sus2", [0, 2, 7]], ["5", [0, 7]], ["add9", [0, 2, 4, 7]], ["madd9", [0, 2, 3, 7]],
  ["6", [0, 4, 7, 9]], ["m6", [0, 3, 7, 9]], ["dim", [0, 3, 6]], ["aug", [0, 4, 8]], ["m7b5", [0, 3, 6, 10]],
  ["dim7", [0, 3, 6, 9]], ["7sus4", [0, 5, 7, 10]], ["9", [0, 2, 4, 7, 10]], ["maj9", [0, 2, 4, 7, 11]],
  ["m9", [0, 2, 3, 7, 10]], ["69", [0, 2, 4, 7, 9]], ["mMaj7", [0, 3, 7, 11]], ["7#5", [0, 4, 8, 10]],
  ["7", [0, 4, 10]], ["maj7", [0, 4, 11]], ["m7", [0, 3, 10]], ["9", [0, 2, 4, 10]], ["maj9", [0, 2, 4, 11]],
  ["m9", [0, 2, 3, 10]],
  // altered / extended
  ["7(b9)", [0, 1, 4, 7, 10]], ["7(#9)", [0, 3, 4, 7, 10]], ["7(b9)", [0, 1, 4, 10]], ["7(#9)", [0, 3, 4, 10]],
  ["maj7(#11)", [0, 4, 6, 7, 11]], ["7(#11)", [0, 4, 6, 7, 10]], ["7(b13)", [0, 4, 8, 10]], ["7(b5)", [0, 4, 6, 10]],
  ["13", [0, 4, 7, 9, 10]], ["13", [0, 2, 4, 9, 10]], ["m11", [0, 3, 5, 7, 10]], ["m11", [0, 2, 3, 5, 10]],
  ["maj7(b9)", [0, 1, 4, 7, 11]], ["maj9(#11)", [0, 2, 4, 6, 7, 11]], ["7(b9,#11)", [0, 1, 4, 6, 10]],
  ["maj11", [0, 2, 4, 5, 7, 11]], ["maj11", [0, 2, 5, 7, 11]], ["maj13", [0, 2, 4, 7, 9, 11]], ["maj13", [0, 4, 7, 9, 11]],
  ["maj13(#11)", [0, 2, 4, 6, 7, 9, 11]], ["13", [0, 2, 4, 7, 9, 10]], ["m13", [0, 2, 3, 7, 9, 10]], ["m13", [0, 2, 3, 5, 7, 9, 10]],
  ["11", [0, 2, 4, 5, 7, 10]], ["9sus4", [0, 2, 5, 7, 10]], ["13(#11)", [0, 2, 4, 6, 7, 9, 10]],
  ["7(b9,b13)", [0, 1, 4, 8, 10]], ["7(#9,b13)", [0, 3, 4, 8, 10]], ["add11", [0, 4, 5, 7]], ["m(add11)", [0, 3, 5, 7]],
];

// Computer keys → semitones above the lowest C shown (physical positions, any layout).
const KEY_CODES = ["KeyA", "KeyW", "KeyS", "KeyE", "KeyD", "KeyF", "KeyT", "KeyG", "KeyY", "KeyH", "KeyU", "KeyJ",
  "KeyK", "KeyO", "KeyL", "KeyP", "Semicolon", "Quote"];

function normAcc(acc) {
  if (!acc) return null;
  if (acc === "#" || acc === "♯") return "#";
  if (acc === "b" || acc === "♭") return "b";
  return null;
}

function splitRow(line) {
  let body = line.trim(), suffix = "";
  const rep = body.match(/\s*[x×]\d+\s*$/i);
  if (rep) { suffix = " " + rep[0].trim(); body = body.slice(0, rep.index); }
  body = body.replace(/^\|/, "").replace(/\|$/, "");
  return { bars: body.split("|").map((b) => b.trim()), suffix };
}

function joinRow(row) {
  return "| " + row.bars.join(" | ") + " |" + row.suffix;
}

function accPc(letter, acc) {
  const n = normAcc(acc);
  return (NOTE_PC[letter] + (n === "#" ? 1 : n === "b" ? -1 : 0) + 12) % 12;
}

function formatQuality(quality, style = DEFAULT_QUALITY_STYLE) {
  if (!quality) return "";
  let q = String(quality);
  const majMode = style?.maj || "auto";
  const minMode = style?.minor || "auto";
  const dimMode = style?.dim || "auto";
  const halfDimMode = style?.halfDim || "auto";
  const augMode = style?.aug || "auto";

  // 1. Half-diminished (m7b5 / m7(b5) / m7-5 / ø / ø7)
  if (halfDimMode === "ø") {
    q = q.replace(/m7\(?[b-]5\)?/g, (match) => {
      const rest = match.replace(/^m7\(?[b-]5\)?/, "");
      return "ø" + rest;
    });
    q = q.replace(/ø(?![0-9])/, "ø7");
  } else if (halfDimMode === "m7b5") {
    q = q.replace(/ø7?/, "m7b5");
  }

  // 2. Diminished (dim / dim7 / ° / °7)
  if (dimMode === "°") {
    q = q.replace(/dim(7)?/g, (_, d) => "°" + (d || ""));
  } else if (dimMode === "dim") {
    q = q.replace(/°(7)?/g, (_, d) => "dim" + (d || ""));
  }

  // 3. Augmented (aug / +) without touching #5 / +5 / #11 / +11
  if (augMode === "+") {
    q = q.replace(/aug/g, "+");
  } else if (augMode === "aug") {
    q = q.replace(/([a-zA-Z0-9)\]♯♭])\+(?![0-9])/g, "$1aug");
    q = q.replace(/^\+(?![0-9])/, "aug");
  }

  // 4. Major (maj7, maj9, maj, M7, Δ7, etc.)
  if (majMode === "maj") {
    q = q.replace(/Δ/g, "maj");
    q = q.replace(/(^|[^a-zA-Z])M(?=(?:7|9|11|13|6|\(|$))/g, "$1maj");
  } else if (majMode === "M") {
    q = q.replace(/maj|Δ/g, "M");
  } else if (majMode === "Δ") {
    q = q.replace(/maj|M(?=(?:7|9|11|13|6|\(|$))/g, "Δ");
  }

  // 5. Minor (m / - / min) without touching maj or m7b5
  if (minMode === "m") {
    q = q.replace(/^(?:min|mi)(?![aA]j)/, "m");
    q = q.replace(/(^|[^a-zA-Z0-9#b♯♭])-(?![0-9])/g, "$1m");
  } else if (minMode === "-") {
    q = q.replace(/^(?:min|mi|m)(?![aA]j|7b5)/, "-");
  }

  return q;
}

function parseKeySpec(spec) {
  if (!spec) return null;
  const m = String(spec).trim().match(KEY_RE);
  if (!m) return null;
  return { pc: accPc(m[1], m[2]), isMinor: !!m[3] };
}

function autoRoman(pc, quality, keySpec, qualityStyle = DEFAULT_QUALITY_STYLE) {
  if (!keySpec || pc === null || pc === undefined) return "";
  const p = ((pc % 12) + 12) % 12;
  const scale = keySpec.isMinor ? MINOR_SCALE_PC : MAJOR_SCALE_PC;
  const labels = keySpec.isMinor ? RN_MINOR : RN_MAJOR;
  const idx = scale.indexOf((p - keySpec.pc + 12) % 12);
  const q = quality || "";

  const isHalfDim = /^(?:m7\(?[b-]5\)?|ø7?)/.test(q);
  const hasHalfDim7 = /^(?:m7\(?[b-]5\)?|ø7)/.test(q);
  const isDimChord = !isHalfDim && /^(?:dim|°)/.test(q);
  const hasDim7 = isDimChord && /^(?:dim7|°7)/.test(q);
  const isMinChord = !isHalfDim && !isDimChord && /^(?:min|mi|m|-)(?![aA]j)/.test(q);
  const isAugChord = /^(?:aug|\+)/.test(q);

  let ext = q;
  if (isHalfDim) {
    ext = ext.replace(/^(?:m7\(?[b-]5\)?|ø7?)/, "");
  } else if (isDimChord) {
    ext = ext.replace(/^(?:dim7?|°7?)/, "");
  } else if (isMinChord) {
    ext = ext.replace(/^(?:min|mi|m|-)/i, "");
  } else if (isAugChord) {
    ext = ext.replace(/^(?:aug|\+)/i, "");
  }

  const formattedExt = formatQuality(ext, qualityStyle);

  const buildRoman = (baseNumeral, accidentalPrefix = "") => {
    let base = baseNumeral.replace(/°$/, "");
    if (isMinChord || isHalfDim || isDimChord) {
      base = base.toLowerCase();
    } else {
      base = base.toUpperCase();
    }

    let suffix = "";
    if (isHalfDim) {
      if (qualityStyle?.halfDim === "m7b5") {
        suffix = hasHalfDim7 ? "m7b5" : "mb5";
      } else {
        suffix = hasHalfDim7 ? "ø7" : "ø";
      }
    } else if (isDimChord) {
      if (qualityStyle?.dim === "dim") {
        suffix = hasDim7 ? "dim7" : "dim";
      } else {
        suffix = hasDim7 ? "°7" : "°";
      }
    } else if (isAugChord) {
      suffix = qualityStyle?.aug === "aug" ? "aug" : "+";
    }

    return `${accidentalPrefix}${base}${suffix}${formattedExt}`;
  };

  if (idx >= 0) {
    return buildRoman(labels[idx], "");
  }

  const flatIdx = scale.indexOf((p + 1 - keySpec.pc + 12) % 12);
  if (flatIdx >= 0) {
    return buildRoman(labels[flatIdx], "♭");
  }

  return "";
}

// Chord quality → semitones above the root. Understands extensions and alterations in
// the usual spellings: 7(b9), 7b9, 7(9-), 7-9, maj7(#11), 7(11+), m7b5, ø, 6/9, add9, sus4, no3…
const DEGREE = { 5: 7, 9: 14, 11: 17, 13: 21 };

function intervalsFor(quality) {
  let q = quality.replace(/♭/g, "b").replace(/♯/g, "#").replace(/[()\s,]/g, "")
    .replace(/^ø7?/, "m7b5").replace(/^°7/, "dim7").replace(/^°/, "dim").replace(/Δ/g, "maj");
  if (q === "5") return [0, 7];

  let third = 4, fifth = 7, seventh = null;
  const ext = new Set(), alt = new Map();
  let no3 = false, no5 = false;

  let m;
  if ((m = q.match(/^(min|mi|m|-)(?![aA]j)/))) { third = 3; q = q.slice(m[0].length); }
  else if ((m = q.match(/^dim/))) { third = 3; fifth = 6; q = q.slice(3); if (q.startsWith("7")) { seventh = 9; q = q.slice(1); } }
  else if ((m = q.match(/^(aug|\+)(?![59])/))) { fifth = 8; q = q.slice(m[0].length); }

  const upTo = (n) => { for (const d of [9, 11, 13]) if (d <= n && !(d === 11 && n === 13 && third === 4)) ext.add(DEGREE[d]); };
  while (q.length) {
    if ((m = q.match(/^(?:(b|-)(5|9|13)|(13|11|9|5)(b|-))/))) {
      const d = m[2] || m[3];
      alt.set(+d, DEGREE[d] - 1);
    } else if ((m = q.match(/^(?:(#|\+)(5|9|11)|(11|9|5)(#|\+))/))) {
      const d = m[2] || m[3];
      alt.set(+d, DEGREE[d] + 1);
    } else if ((m = q.match(/^(maj|Maj|MAJ|ma|M)(13|11|9|7)?/))) {
      seventh = 11;
      if (m[2]) upTo(+m[2]);
    } else if ((m = q.match(/^(13|11|9|7)/))) {
      if (seventh === null) seventh = 10;
      upTo(+m[1]);
    } else if ((m = q.match(/^6\/?9|^69/))) { ext.add(9); ext.add(14); }
    else if ((m = q.match(/^6/))) ext.add(9);
    else if ((m = q.match(/^sus2/))) third = 2;
    else if ((m = q.match(/^sus4?/))) third = 5;
    else if ((m = q.match(/^add(b|#)?(13|11|9|4|2)/))) {
      const base = { 2: 2, 4: 5, 9: 14, 11: 17, 13: 21 }[m[2]];
      ext.add(base + (m[1] === "b" ? -1 : m[1] === "#" ? 1 : 0));
    } else if ((m = q.match(/^(no|omit)(3|5)/))) { if (m[2] === "3") no3 = true; else no5 = true; }
    else if ((m = q.match(/^alt/))) { seventh ??= 10; alt.set(9, 13); alt.set(5, 8); }
    else m = [q[0]];
    q = q.slice(m[0].length);
  }

  if (alt.has(5)) fifth = alt.get(5);
  for (const d of [9, 11, 13]) if (alt.has(d)) { ext.delete(DEGREE[d]); ext.add(alt.get(d)); }
  const out = [0];
  if (!no3) out.push(third);
  if (!no5) out.push(fifth);
  if (seventh !== null) out.push(seventh);
  return [...new Set(out.concat([...ext]))].sort((a, b) => a - b);
}

function parseChord(token) {
  let raw = String(token).trim();
  let forcedRoman = null;

  const brMatch = raw.match(/\[([^\]]+)\]$/);
  if (brMatch) {
    forcedRoman = brMatch[1].trim();
    raw = raw.slice(0, brMatch.index).trim();
  }

  const m = raw.match(/^([A-G])([#b♯♭]?)(.*?)(?:\/([A-G])([#b♯♭]?))?$/);
  if (!m) return { other: token };

  const rootAcc = normAcc(m[2]);
  const bassAcc = m[5] ? normAcc(m[6]) : null;
  return {
    pc: accPc(m[1], m[2]),
    rootAcc,
    quality: m[3],
    bassPc: m[4] ? accPc(m[4], m[5]) : null,
    bassAcc,
    forcedRoman,
    flat: rootAcc === "b" || bassAcc === "b",
  };
}

function parseSource(source) {
  const song = { sections: [], beats: 4, usesFlats: false, writtenPcAcc: {} };
  let section = null;
  const newSection = (title, repeat = 1) => { section = { title, repeat, items: [] }; song.sections.push(section); };
  const recordWritten = (pc, acc) => { if (acc && song.writtenPcAcc[pc] === undefined) song.writtenPcAcc[pc] = acc; };

  source.split("\n").forEach((raw, lineNo) => {
    const line = raw.trim();
    if (!line) { section = null; return; }
    const time = line.match(/^time:\s*(\d+)\s*\/\s*\d+$/i);
    if (time) { song.beats = parseInt(time[1]); return; }
    const header = line.match(/^\[(.+?)(?:\s+[x×](\d+))?\](?:\s*[x×](\d+))?$/i);
    if (header) {
      const modMatch = header[1].match(/^(?:mod|key)\s*:\s*(.+)$/i);
      if (modMatch) {
        if (!section) newSection(null);
        section.items.push({ mod: modMatch[1].trim(), note: "Modulation → " + modMatch[1].trim() });
        return;
      }
      newSection(header[1], parseInt(header[2] || header[3]) || 1);
      return;
    }
    if (!section) newSection(null);
    if (line.startsWith("//")) {
      const noteText = line.slice(2).trim();
      const modMatch = noteText.match(/^(?:mod|key)\s*:\s*(.+)$/i);
      section.items.push(modMatch ? { mod: modMatch[1].trim(), note: noteText } : { note: noteText });
      return;
    }

    let body = line, repeat = 1;
    const rep = body.match(/\s*[x×](\d+)\s*$/i);
    if (rep) { repeat = parseInt(rep[1]); body = body.slice(0, rep.index); }
    body = body.replace(/^\|/, "").replace(/\|$/, "");

    const bars = [];
    body.split("|").forEach((barText, idx) => {
      const tokens = barText.trim().split(/\s+/).filter(Boolean);
      if (tokens.length === 1 && tokens[0] === "%") {
        bars.push({ simile: true, chords: bars.length ? bars[bars.length - 1].chords : [], line: lineNo, idx });
        return;
      }
      const chords = tokens.map(parseChord);
      for (const c of chords) {
        if (c.other !== undefined) continue;
        if (c.flat) song.usesFlats = true;
        recordWritten(c.pc, c.rootAcc);
        if (c.bassPc !== null) recordWritten(c.bassPc, c.bassAcc);
      }
      bars.push({ chords, line: lineNo, idx });
    });
    section.items.push({ bars, repeat });
  });
  return song;
}

class ChordBlock extends MarkdownRenderChild {
  constructor(plugin, el, source, sourcePath, lineStart) {
    super(el);
    this.plugin = plugin;
    this.source = source;
    this.song = parseSource(source);
    this.sourcePath = sourcePath;
    this.lineStart = lineStart;
    const fm = plugin.app.metadataCache.getCache(sourcePath)?.frontmatter || {};
    this.bpm = parseInt(fm.bpm || fm.tempo) || 90;
    this.key = fm.key || fm.tonalidad || null;
    this.transpose = 0;
    const prefMode = plugin.settings?.defaultAccMode;
    this.accMode = ACC_MODES.includes(prefMode)
      ? prefMode
      : (this.song.usesFlats ? "flat" : "sharp");
    this.flats = this.accMode === "flat";
    this.displayMode = "chords"; // "chords" | "roman"
    this.metronome = false;
    this.loop = false;
    this.playing = null;
    this.pianoOpen = false;
    this.builderOpen = false;
    this.builderTab = "diatonic";
    this.builderSeventh = false;
    this.builderKey = null;
    this.builderSel = null;
    this.builderForceRoman = false;
    this.notes = [];
    this.octave = 3;
    this.target = null;
    this.startAt = null;
    Object.assign(this, plugin.ui.get(this.uiKey()) || {});
    this.syncFlatsFlag();
    if (!["chords", "roman"].includes(this.displayMode)) this.displayMode = "chords";
  }

  uiKey() { return this.sourcePath + ":" + (this.lineStart ?? ""); }

  syncFlatsFlag() {
    if (!ACC_MODES.includes(this.accMode)) this.accMode = "sharp";
    this.flats = this.accMode === "flat";
  }

  saveUi() {
    this.syncFlatsFlag();
    const { transpose, flats, accMode, displayMode, metronome, loop, pianoOpen, builderOpen, builderTab, builderSeventh, builderKey, builderSel, builderForceRoman, octave, target, focusPiano, startAt } = this;
    this.plugin.ui.set(this.uiKey(), { transpose, flats, accMode, displayMode, metronome, loop, pianoOpen, builderOpen, builderTab, builderSeventh, builderKey, builderSel, builderForceRoman, octave, target, focusPiano, startAt });
  }

  onload() {
    this.plugin.blocks?.add(this);
    this.render();
  }

  onunload() {
    this.plugin.blocks?.delete(this);
    window.clearTimeout(this.saveTimer);
    this.stop();
  }

  name(pc, explicitAcc = null) {
    this.syncFlatsFlag();
    const shifted = ((pc + this.transpose) % 12 + 12) % 12;
    const origPc = ((pc % 12) + 12) % 12;

    if (this.accMode === "flat") return FLATS[shifted];
    if (this.accMode === "sharp") return SHARPS[shifted];

    if (this.accMode === "written") {
      const written = explicitAcc || this.song.writtenPcAcc?.[origPc];
      if (written === "b") return FLATS[shifted];
      if (written === "#") return SHARPS[shifted];
    }

    return this.defaultAccForPc(shifted) === "b" ? FLATS[shifted] : SHARPS[shifted];
  }

  defaultAccForPc(pc) {
    const p = ((pc % 12) + 12) % 12;
    const defMap = this.plugin.settings?.defaultAcc || DEFAULT_NOTE_ACC;
    const naturalLetters = { 0: "C", 2: "D", 4: "E", 5: "F", 7: "G", 9: "A", 11: "B" };
    if (naturalLetters[p]) {
      return defMap[naturalLetters[p]] === "b" ? "b" : "#";
    }
    const sharpLetter = { 1: "C", 3: "D", 6: "F", 8: "G", 10: "A" }[p];
    const flatLetter = { 1: "D", 3: "E", 6: "G", 8: "A", 10: "B" }[p];
    if (defMap[flatLetter] === "b" && defMap[sharpLetter] !== "#") return "b";
    if (defMap[sharpLetter] === "#") return "#";
    return defMap[flatLetter] === "b" ? "b" : "#";
  }

  render() {
    const el = this.containerEl;
    el.empty();
    const root = el.createDiv({ cls: "cb-sheet" });
    this.sheetEl = root;
    for (const evt of ["mousedown", "click", "dragstart", "dragover", "dragenter", "drop"]) {
      root.addEventListener(evt, (e) => e.stopPropagation());
    }

    this.renderToolbar(root.createDiv({ cls: "cb-toolbar" }));
    if (this.pianoOpen) this.renderPiano(root);
    if (this.builderOpen) this.renderBuilder(root);
    this.saveUi();

    const sizing = this.plugin.settings?.sizing || DEFAULT_SIZING;
    const blockScale = Number(sizing.blockScale) || 1;
    const textScale = Number(sizing.textScale) || 1;
    root.style.setProperty("--cb-block-scale", String(blockScale));
    root.style.setProperty("--cb-text-scale", String(textScale));
    root.style.fontSize = `${textScale}em`;

    this.barEls = [];
    let activeKey = parseKeySpec(this.key);

    for (const section of this.song.sections) {
      const sEl = root.createDiv({ cls: "cb-section" });
      if (section.repeat > 1) sEl.addClass("has-repeat");
      if (section.title || section.repeat > 1) {
        const t = sEl.createDiv({ cls: "cb-title", text: section.title || "" });
        if (section.repeat > 1) t.createSpan({ cls: "cb-section-times", text: "×" + section.repeat });
        const first = section.items.find((i) => i.bars?.length)?.bars[0];
        if (first) {
          const pb = t.createSpan({ cls: "cb-section-play", attr: { "aria-label": "Play from " + (section.title || "here") } });
          setIcon(pb, "play");
          pb.addEventListener("click", () => this.playFrom(first));
        }
      }
      for (const item of section.items) {
        if (item.mod) {
          const nextKey = parseKeySpec(item.mod);
          if (nextKey) activeKey = nextKey;
        }
        if (item.note) { sEl.createDiv({ cls: "cb-note", text: item.note }); continue; }
        const row = sEl.createDiv({ cls: "cb-row" + (item.repeat > 1 ? " has-repeat" : "") });
        const grid = row.createDiv({ cls: "cb-grid" });
        item.bars.forEach((bar) => {
          const bEl = grid.createDiv({ cls: "cb-bar" });
          bEl.style.minWidth = `${Math.round(64 * blockScale)}px`;
          bEl.style.padding = `${Math.round(6 * blockScale)}px ${Math.round(10 * blockScale)}px`;
          bar.el = bEl;
          bar.chordEls = [];
          if (this.isStart(bar)) bEl.addClass("is-start");
          const pb = bEl.createDiv({ cls: "cb-bar-play", attr: { "aria-label": "Play from here" } });
          setIcon(pb, "play");
          pb.addEventListener("click", (e) => { e.stopPropagation(); this.playFrom(bar); });
          bEl.addEventListener("dblclick", (e) => { if (!e.target.closest(".cb-chord")) this.playFrom(bar); });
          if (this.pianoOpen || this.builderOpen) {
            bEl.addClass("cb-selectable");
            if (this.target && this.target.line === bar.line && this.target.bar === bar.idx) bEl.addClass("is-target");
            bEl.addEventListener("click", () => {
              this.target = { line: bar.line, bar: bar.idx };
              if (this.pianoOpen) this.focusPiano = true;
              if (this.builderOpen) this.builderKey = null;
              this.render();
            });
          }
          if (bar.simile) {
            bEl.addClass("cb-simile-bar");
            bEl.createSpan({ cls: "cb-simile", text: "%" });
            bEl.addEventListener("click", () => this.playChord(bar.chords[0]));
          } else if (!bar.chords.length) {
            bEl.addClass("cb-empty");
          }
          if (!bar.simile) bar.chords.forEach((c, j) => {
            const cEl = this.renderChord(bEl, c, activeKey);
            this.makeDraggable(cEl, bar, j);
            bar.chordEls.push(cEl);
          });
          this.dropZone(bEl, { line: bar.line, bar: bar.idx });
          this.barEls.push(bEl);
        });
        if (item.bars.length) {
          item.bars[item.bars.length - 1].el?.addClass("is-last");
          const nb = grid.createDiv({ cls: "cb-newbar", text: "+", attr: { "aria-label": "Drop here for a new bar" } });
          this.dropZone(nb, { line: item.bars[0].line, newBar: true });
        }
        if (item.repeat > 1) row.createDiv({ cls: "cb-times", text: "×" + item.repeat });
      }
    }
    this.highlight();
  }

  renderChord(parent, c, activeKey = null) {
    const el = parent.createSpan({ cls: "cb-chord" });
    if (c.other !== undefined) {
      el.addClass("cb-other");
      el.setText(c.other);
      return el;
    }

    const bassText = c.bassPc !== null ? "/" + this.name(c.bassPc, c.bassAcc) : "";
    const qStyle = this.plugin.settings?.qualityStyle || DEFAULT_QUALITY_STYLE;
    const qText = formatQuality(c.quality, qStyle);

    if (this.displayMode === "roman") {
      const rawRn = c.forcedRoman || autoRoman(c.pc + this.transpose, c.quality, activeKey, qStyle);
      const rn = c.forcedRoman ? formatQuality(rawRn, qStyle) : rawRn;
      if (rn) {
        el.createSpan({ cls: "cb-roman", text: rn });
        if (bassText) el.createSpan({ cls: "cb-bass", text: bassText });
      } else {
        el.createSpan({ cls: "cb-root", text: this.name(c.pc, c.rootAcc) });
        if (qText) el.createSpan({ cls: "cb-quality", text: qText });
        if (bassText) el.createSpan({ cls: "cb-bass", text: bassText });
      }
    } else {
      el.createSpan({ cls: "cb-root", text: this.name(c.pc, c.rootAcc) });
      if (qText) el.createSpan({ cls: "cb-quality", text: qText });
      if (bassText) el.createSpan({ cls: "cb-bass", text: bassText });
    }

    el.setAttr("title", "Click to hear");
    el.onclick = () => this.playChord(c);
    return el;
  }

  button(parent, icon, label, onClick, active) {
    const b = parent.createEl("button", { cls: "cb-btn" + (active ? " is-active" : ""), attr: { "aria-label": label } });
    if (icon) setIcon(b, icon);
    if (!b.querySelector("svg")) b.setText(icon === "keyboard-music" ? "🎹" : label);
    b.onclick = onClick;
    return b;
  }

  renderToolbar(bar) {
    const trash = bar.createDiv({ cls: "cb-trash", attr: { "aria-label": "Drop here to delete" } });
    setIcon(trash, "trash-2");
    trash.appendText(" Delete");
    this.dropZone(trash, { trash: true });
    const g1 = bar.createDiv({ cls: "cb-group" });
    this.playBtn = this.button(g1, this.playing ? "square" : "play", this.playing ? "Stop" : "Play", () => (this.playing ? this.stop() : this.play()), !!this.playing);
    this.playBtn.addClass("cb-play");
    if (this.startAt) this.button(g1, "skip-back", "Play from the beginning", () => this.playFrom(null)).addClass("cb-rewind");
    this.button(g1, "repeat", "Loop", () => { this.loop = !this.loop; this.render(); }, this.loop);
    this.button(g1, "timer", "Metronome", () => { this.metronome = !this.metronome; this.render(); }, this.metronome);
    this.button(g1, "keyboard-music", "Piano: find chords", () => { this.pianoOpen = !this.pianoOpen; this.focusPiano = this.pianoOpen; this.render(); }, this.pianoOpen).addClass("cb-piano-btn");
    this.button(g1, "music", "Key Builder: chords in key, inversions, extensions & modulations", () => { this.builderOpen = !this.builderOpen; this.render(); }, this.builderOpen).addClass("cb-builder-btn");
    const undoLen = this.getUndoStack().length;
    const undoBtn = this.button(g1, "undo-2", undoLen ? `Undo (${undoLen})` : "Nothing to undo", () => this.undo());
    undoBtn.disabled = undoLen === 0;
    const sel = g1.createEl("select", { cls: "dropdown cb-instrument", attr: { "aria-label": "Sound" } });
    for (const [id, label] of Object.entries(INSTRUMENTS)) sel.createEl("option", { value: id, text: label });
    sel.value = this.plugin.settings.instrument;
    sel.onchange = async () => {
      await this.plugin.setInstrument(sel.value);
      if (!this.playing) this.playChord(this.song.sections.flatMap((s) => s.items).find((i) => i.bars)?.bars[0]?.chords[0]);
    };

    const g2 = bar.createDiv({ cls: "cb-group" });
    g2.createSpan({ cls: "cb-label", text: "BPM" });
    this.button(g2, "minus", "Slower", () => this.setBpm(this.bpm - 1));
    const bpm = g2.createEl("input", { cls: "cb-bpm", attr: { type: "number", min: "30", max: "300", value: String(this.bpm) } });
    this.bpmInput = bpm;
    bpm.oninput = () => { const v = parseInt(bpm.value); if (v >= 30 && v <= 300) this.setBpm(v, false); };
    bpm.onchange = () => this.setBpm(parseInt(bpm.value) || this.bpm);
    this.button(g2, "plus", "Faster", () => this.setBpm(this.bpm + 1));
    this.tapBtn = this.button(g2, null, "Tap", () => this.tap());
    this.tapBtn.addClass("cb-tap");
    this.tapBtn.setAttr("aria-label", "Tap the beat to set the tempo");

    const g3 = bar.createDiv({ cls: "cb-group" });
    g3.createSpan({ cls: "cb-label", text: "Transpose" });
    this.button(g3, "minus", "Down a semitone", () => { this.transpose--; this.render(); });
    g3.createSpan({ cls: "cb-value", text: (this.transpose > 0 ? "+" : "") + this.transpose });
    this.button(g3, "plus", "Up a semitone", () => { this.transpose++; this.render(); });

    const accSel = g3.createEl("select", {
      cls: "dropdown cb-acc-mode",
      attr: { "aria-label": "Accidental mode" },
    });
    for (const mode of ACC_MODES) {
      accSel.createEl("option", { value: mode, text: ACC_MODE_LABELS[mode] });
    }
    accSel.value = this.accMode;
    accSel.onchange = () => {
      this.accMode = accSel.value;
      this.syncFlatsFlag();
      this.render();
    };

    const isRoman = this.displayMode === "roman";
    this.button(
      g3,
      null,
      isRoman ? "Roman" : "Chords",
      () => {
        this.displayMode = isRoman ? "chords" : "roman";
        this.render();
      },
      isRoman
    ).setAttr("title", "Switch between chord names and Roman numerals");

    if (this.plugin.openSettings) {
      this.button(g3, "settings", "Configure settings", () => this.plugin.openSettings())
        .addClass("cb-acc-settings");
    }

    if (this.transpose !== 0) this.button(g3, "rotate-ccw", "Reset", () => { this.transpose = 0; this.render(); });

    if (this.key) {
      const m = String(this.key).trim().match(/^([A-G])([#b♯♭]?)(.*)$/);
      const label = m ? this.name(accPc(m[1], m[2]), normAcc(m[2])) + m[3] : this.key;
      bar.createDiv({ cls: "cb-key", text: "Key: " + label });
    }
  }

  setBpm(v, updateInput = true) {
    this.bpm = Math.min(300, Math.max(30, Math.round(v)));
    if (updateInput && this.bpmInput) this.bpmInput.value = String(this.bpm);
    this.dirty = true;
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.saveBpm(), 1500);
  }

  tap() {
    const now = performance.now();
    if (!this.taps || now - this.taps[this.taps.length - 1] > 2000) this.taps = [];
    this.taps.push(now);
    if (this.taps.length > 8) this.taps.shift();
    this.tapBtn.addClass("is-active");
    window.setTimeout(() => this.tapBtn?.removeClass("is-active"), 90);
    if (this.taps.length < 2) { this.tapBtn.setText("Tap…"); return; }
    const avg = (this.taps[this.taps.length - 1] - this.taps[0]) / (this.taps.length - 1);
    this.setBpm(60000 / avg);
    this.tapBtn.setText("Tap " + this.taps.length);
    window.clearTimeout(this.tapReset);
    this.tapReset = window.setTimeout(() => { this.taps = []; this.tapBtn?.setText("Tap"); }, 2000);
  }

  async saveBpm() {
    if (this.playing || !this.dirty) return;
    this.dirty = false;
    window.clearTimeout(this.saveTimer);
    const file = this.plugin.app.vault.getAbstractFileByPath(this.sourcePath);
    if (file) await this.plugin.app.fileManager.processFrontMatter(file, (fm) => { fm.bpm = this.bpm; });
  }

  makeDraggable(el, bar, j) {
    el.draggable = true;
    el.addEventListener("dragstart", (e) => {
      this.drag = { line: bar.line, bar: bar.idx, tok: j };
      e.dataTransfer.effectAllowed = "copyMove";
      e.dataTransfer.setData("application/x-chord-bars", "1");
      window.setTimeout(() => { el.addClass("is-dragging"); this.sheetEl?.addClass("is-dragging"); });
    });
    el.addEventListener("dragend", () => {
      this.drag = null;
      el.removeClass("is-dragging");
      this.sheetEl?.removeClass("is-dragging");
      this.clearDropMarks();
    });
  }

  clearDropMarks() {
    this.containerEl.querySelectorAll(".is-drop, .drop-before, .drop-after").forEach((x) => x.removeClass("is-drop", "drop-before", "drop-after"));
  }

  dropZone(el, where) {
    el.addEventListener("dragover", (e) => {
      if (!this.drag) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = e.ctrlKey || e.altKey ? "copy" : "move";
      this.clearDropMarks();
      el.addClass("is-drop");
      if (where.bar !== undefined) {
        const pos = this.dropPos(el, e.clientX);
        const chords = el.querySelectorAll(".cb-chord");
        if (chords.length) pos < chords.length ? chords[pos].addClass("drop-before") : chords[chords.length - 1].addClass("drop-after");
      }
    });
    el.addEventListener("dragleave", (e) => { if (!el.contains(e.relatedTarget)) el.removeClass("is-drop"); });
    el.addEventListener("drop", (e) => {
      if (!this.drag) return;
      e.preventDefault();
      const target = where.bar !== undefined ? { ...where, pos: this.dropPos(el, e.clientX) } : where;
      this.moveChord(this.drag, target, e.ctrlKey || e.altKey);
      this.drag = null;
    });
  }

  dropPos(barEl, x) {
    const chords = [...barEl.querySelectorAll(".cb-chord")];
    const i = chords.findIndex((c) => { const r = c.getBoundingClientRect(); return x < r.left + r.width / 2; });
    return i < 0 ? chords.length : i;
  }

  async moveChord(from, to, copy) {
    const lines = this.source.split("\n");
    const rows = new Map();
    const row = (l) => {
      if (!rows.has(l)) {
        const r = splitRow(lines[l]);
        r.bars = r.bars.map((b) => b.split(/\s+/).filter(Boolean));
        rows.set(l, r);
      }
      return rows.get(l);
    };
    const src = row(from.line).bars[from.bar];
    const chord = src[from.tok];
    if (!chord) return;

    if (!copy) {
      src.splice(from.tok, 1);
      if (to.line === from.line && to.bar === from.bar && to.pos > from.tok) to.pos--;
    }
    if (to.trash) {
      if (copy) return;
    } else if (to.newBar) {
      row(to.line).bars.push([chord]);
    } else {
      const dst = row(to.line).bars[to.bar];
      if (dst.length === 1 && dst[0] === "%") dst.splice(0, 1, chord);
      else dst.splice(to.pos, 0, chord);
    }

    if (!copy && !src.length && !(to.line === from.line && to.bar === from.bar)) {
      const r = row(from.line);
      r.bars.splice(r.bars.indexOf(src), 1);
      if (this.target?.line === from.line && this.target.bar >= from.bar) this.target = null;
    }
    const drop = [];
    for (const [l, r] of rows) {
      if (!r.bars.length) drop.push(l);
      else lines[l] = joinRow({ bars: r.bars.map((b) => b.join(" ")), suffix: r.suffix });
    }
    drop.sort((a, b) => b - a).forEach((l) => lines.splice(l, 1));
    if (drop.length) this.target = null;
    this.saveUi();
    await this.writeSource(lines.join("\n"));
  }

  renderPiano(root) {
    const panel = root.createDiv({ cls: "cb-piano", attr: { tabindex: "0" } });
    this.pianoEl = panel;
    panel.addEventListener("mousedown", () => window.setTimeout(() => panel.focus({ preventScroll: true })));
    panel.addEventListener("keydown", (e) => this.onPianoKey(e));
    panel.addEventListener("keyup", (e) => e.stopPropagation());

    const head = panel.createDiv({ cls: "cb-piano-head" });
    const info = head.createDiv({ cls: "cb-piano-info" });
    const found = this.detect();
    const chosen = found.find((f) => f.text === this.chosen) || found[0];
    this.found = chosen;
    info.createDiv({ cls: "cb-found", text: chosen ? this.display(chosen) : this.notes.length ? "?" : "Play some notes" });
    const sub = info.createDiv({ cls: "cb-found-sub" });
    sub.setText(this.notes.length ? this.notes.map((n) => this.name(n % 12 - this.transpose)).join(" · ") : "Click the keys or use your keyboard");
    if (found.length > 1) {
      const alts = info.createDiv({ cls: "cb-alts" });
      for (const f of found) {
        const chip = alts.createEl("button", { cls: "cb-chip" + (f === chosen ? " is-active" : ""), text: this.display(f) });
        chip.onclick = () => { this.chosen = f.text; this.render(); };
      }
    }

    const actions = head.createDiv({ cls: "cb-piano-actions" });
    this.button(actions, "volume-2", "Hear chord (Space)", () => this.hearNotes());
    this.button(actions, "eraser", "Clear (Esc)", () => { this.notes = []; this.chosen = null; this.render(); });
    const addBar = this.button(actions, "plus", "Add as new bar (Enter)", () => this.addChord(false));
    addBar.appendText(" New bar");
    const addIn = this.button(actions, "corner-down-left", "Add to selected bar (Shift+Enter)", () => this.addChord(true));
    addIn.appendText(" In bar");
    if (!chosen || chosen.single) { addBar.disabled = true; addIn.disabled = true; }
    actions.createDiv({ cls: "cb-target", text: this.targetLabel() });

    const kbWrap = panel.createDiv({ cls: "cb-kb-wrap" });
    this.button(kbWrap, "chevron-left", "Octave down (Z)", () => { this.octave = Math.max(1, this.octave - 1); this.render(); });
    const kb = kbWrap.createDiv({ cls: "cb-kb" });
    this.button(kbWrap, "chevron-right", "Octave up (X)", () => { this.octave = Math.min(6, this.octave + 1); this.render(); });

    const base = 12 * (this.octave + 1);
    const whites = [0, 2, 4, 5, 7, 9, 11];
    const total = 25;
    const whiteCount = Array.from({ length: total }, (_, i) => i).filter((i) => whites.includes(i % 12)).length;
    let w = 0;
    for (let i = 0; i < total; i++) {
      const midi = base + i;
      const white = whites.includes(i % 12);
      const key = kb.createDiv({ cls: "cb-key-" + (white ? "white" : "black") });
      if (this.notes.includes(midi)) key.addClass("is-on");
      if (white) {
        key.style.left = (w * 100) / whiteCount + "%";
        key.style.width = 100 / whiteCount + "%";
        w++;
      } else {
        key.style.left = (w * 100) / whiteCount - 30 / whiteCount + "%";
        key.style.width = 60 / whiteCount + "%";
      }
      const label = this.keyLabel(i);
      if (label) key.createDiv({ cls: "cb-key-label", text: label });
      if (i % 12 === 0) key.createDiv({ cls: "cb-key-c", text: "C" + (this.octave + Math.floor(i / 12)) });
      key.addEventListener("mousedown", (e) => { e.preventDefault(); this.toggleNote(midi); });
    }

    panel.createDiv({
      cls: "cb-piano-hint",
      text: "Keyboard: A W S E D F T G Y H U J K… = notes · Z/X octave · Space hear · Enter new bar · Shift+Enter add to bar · Esc clear · click a bar to select it",
    });
    if (this.focusPiano) { this.focusPiano = false; this.saveUi(); window.setTimeout(() => panel.focus({ preventScroll: true })); }
  }

  keyLabel(i) {
    const code = KEY_CODES[i];
    if (!code) return null;
    return (this.plugin.layout?.get(code) || code.replace("Key", "").replace("Semicolon", ";").replace("Quote", "'")).toUpperCase();
  }

  onPianoKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.stopPropagation();
    if (e.repeat) { e.preventDefault(); return; }
    const i = KEY_CODES.indexOf(e.code);
    let handled = true;
    if (i >= 0) this.toggleNote(12 * (this.octave + 1) + i);
    else if (e.code === "KeyZ") { this.octave = Math.max(1, this.octave - 1); this.focusPiano = true; this.render(); }
    else if (e.code === "KeyX") { this.octave = Math.min(6, this.octave + 1); this.focusPiano = true; this.render(); }
    else if (e.code === "Space") this.hearNotes();
    else if (e.code === "Enter" || e.code === "NumpadEnter") this.addChord(e.shiftKey);
    else if (e.code === "Escape") { this.notes = []; this.chosen = null; this.focusPiano = true; this.render(); }
    else if (e.code === "Backspace") { this.notes.pop(); this.chosen = null; this.focusPiano = true; this.render(); }
    else handled = false;
    if (handled) e.preventDefault();
  }

  toggleNote(midi) {
    const at = this.notes.indexOf(midi);
    if (at >= 0) this.notes.splice(at, 1);
    else {
      this.notes.push(midi);
      const ctx = this.plugin.audio();
      this.plugin.tone(midi, ctx.currentTime, 1.2, 0.16, this.plugin.master, 0);
    }
    this.chosen = null;
    this.focusPiano = true;
    this.render();
  }

  hearNotes() {
    const ctx = this.plugin.audio();
    [...this.notes].sort((a, b) => a - b).forEach((n, i) => this.plugin.tone(n, ctx.currentTime, 1.6, i === 0 ? 0.2 : 0.12, this.plugin.master, i));
  }

  detect() {
    if (!this.notes.length) return [];
    const sorted = [...this.notes].sort((a, b) => a - b);
    const bass = sorted[0] % 12;
    const pcs = [...new Set(sorted.map((n) => n % 12))];
    const out = [];
    for (const root of pcs) {
      const set = pcs.map((p) => (p - root + 12) % 12).sort((a, b) => a - b).join(",");
      DETECT.forEach(([quality, ivs], rank) => {
        if (ivs.join(",") !== set) return;
        const bassPc = bass === root ? null : bass;
        out.push({ root, quality, bassPc, score: rank + (bass === root ? 0 : 50) });
      });
    }
    if (!out.length && pcs.length === 1) out.push({ root: bass, quality: "", bassPc: null, single: true, score: 0 });
    out.sort((a, b) => a.score - b.score);
    for (const f of out) f.text = this.chordText(f);
    return out;
  }

  writtenName(pc) {
    const n = this.name(pc - this.transpose);
    return n.replace("♯", "#").replace("♭", "b");
  }

  chordText(f) {
    const base = this.writtenName(f.root) + f.quality + (f.bassPc !== null ? "/" + this.writtenName(f.bassPc) : "");
    return f.forcedRoman ? `${base}[${f.forcedRoman}]` : base;
  }

  display(f) {
    const n = (pc) => this.name(pc - this.transpose);
    return n(f.root) + f.quality + (f.bassPc !== null ? "/" + n(f.bassPc) : "") + (f.single ? " (note)" : "");
  }

  targetLabel() {
    const t = this.target;
    if (!t) return "→ end of song";
    const bar = this.allBars().find((b) => b.line === t.line && b.idx === t.bar);
    return bar ? "→ selected bar" : "→ end of song";
  }

  allBars() {
    return this.song.sections.flatMap((s) => s.items).filter((i) => i.bars).flatMap((i) => i.bars);
  }

  activeKeyAtTarget() {
    let activeKey = parseKeySpec(this.key);
    const t = this.target;
    for (const s of this.song.sections) {
      for (const item of s.items) {
        if (item.mod) {
          const nk = parseKeySpec(item.mod);
          if (nk) activeKey = nk;
        }
        if (t && item.bars) {
          for (const b of item.bars) {
            if (b.line === t.line && b.idx === t.bar) return activeKey;
          }
        }
      }
    }
    return activeKey;
  }

  getBuilderKey() {
    return this.builderKey || this.activeKeyAtTarget() || { pc: 0, isMinor: false };
  }

  ensureBuilderSel(keySpec) {
    if (this.builderSel && typeof this.builderSel.pc === "number") return this.builderSel;
    this.builderSel = {
      pc: keySpec.pc,
      baseQuality: keySpec.isMinor ? "m" : "",
      ext: null,
      alts: [],
      inversion: 0,
      customBassPc: null,
      romanHint: keySpec.isMinor ? "i" : "I",
    };
    return this.builderSel;
  }

  builderSpell(pc, keySpec, ascii = false) {
    const shifted = ((pc + this.transpose) % 12 + 12) % 12;
    let useFlat;
    if (this.accMode === "flat") useFlat = true;
    else if (this.accMode === "sharp") useFlat = false;
    else useFlat = keyPrefersFlats(keySpec);
    const out = useFlat ? FLATS[shifted] : SHARPS[shifted];
    return ascii ? out.replace("♯", "#").replace("♭", "b") : out;
  }

  builderWrittenName(pc, keySpec) {
    const p = ((pc % 12) + 12) % 12;
    let useFlat;
    if (this.accMode === "flat") useFlat = true;
    else if (this.accMode === "sharp") useFlat = false;
    else useFlat = keyPrefersFlats(keySpec);
    return (useFlat ? FLATS[p] : SHARPS[p]).replace("♯", "#").replace("♭", "b");
  }

  builderChordObject(sel) {
    const quality = composeBuilderQuality(sel);
    const ivs = intervalsFor(quality);
    const tonePcs = [...new Set(ivs.map((iv) => ((sel.pc + iv) % 12 + 12) % 12))];
    let bassPc = null;
    if (sel.customBassPc !== null && sel.customBassPc !== undefined) {
      if (sel.customBassPc !== sel.pc) bassPc = sel.customBassPc;
    } else if (sel.inversion > 0 && sel.inversion < tonePcs.length) {
      bassPc = tonePcs[sel.inversion];
    }
    return {
      pc: sel.pc,
      quality,
      bassPc,
      tonePcs,
      romanHint: sel.romanHint || null,
    };
  }

  builderChordSourceText(obj, keySpec) {
    const root = this.builderWrittenName(obj.pc, keySpec);
    const bass = obj.bassPc !== null ? "/" + this.builderWrittenName(obj.bassPc, keySpec) : "";
    const tag = this.builderForceRoman && obj.romanHint ? `[${obj.romanHint.replace(/\s*\(.*\)$/, "")}]` : "";
    return `${root}${obj.quality}${bass}${tag}`;
  }

  builderChordDisplayText(obj, keySpec) {
    const qStyle = this.plugin.settings?.qualityStyle || DEFAULT_QUALITY_STYLE;
    const root = this.builderSpell(obj.pc, keySpec);
    const qText = formatQuality(obj.quality, qStyle);
    const bass = obj.bassPc !== null ? "/" + this.builderSpell(obj.bassPc, keySpec) : "";
    return `${root}${qText}${bass}`;
  }

  auditionBuilderChord(obj) {
    this.playChord({ pc: obj.pc, quality: obj.quality, bassPc: obj.bassPc });
  }

  renderBuilder(root) {
    const panel = root.createDiv({ cls: "cb-builder" });
    const keySpec = this.getBuilderKey();
    const sel = this.ensureBuilderSel(keySpec);
    const obj = this.builderChordObject(sel);
    const qStyle = this.plugin.settings?.qualityStyle || DEFAULT_QUALITY_STYLE;

    // Header: Preview + Insert Actions
    const head = panel.createDiv({ cls: "cb-b-head" });
    const preview = head.createDiv({ cls: "cb-b-preview" });
    preview.createSpan({ cls: "cb-b-chord", text: this.builderChordDisplayText(obj, keySpec) });
    const rnPreview = obj.romanHint || autoRoman(obj.pc + this.transpose, obj.quality, { pc: (keySpec.pc + this.transpose + 12) % 12, isMinor: keySpec.isMinor }, qStyle);
    if (rnPreview) preview.createSpan({ cls: "cb-b-rn", text: rnPreview });

    const actions = head.createDiv({ cls: "cb-b-actions" });
    this.button(actions, "volume-2", "Hear chord", () => this.auditionBuilderChord(obj));
    const addBar = this.button(actions, "plus", "Add as new bar", () => this.insertChordToken(this.builderChordSourceText(obj, keySpec), false));
    addBar.appendText(" New bar");
    const addIn = this.button(actions, "corner-down-left", "Add to selected bar", () => this.insertChordToken(this.builderChordSourceText(obj, keySpec), true));
    addIn.appendText(" In bar");
    const tagBtn = actions.createEl("button", {
      cls: "cb-b-chip" + (this.builderForceRoman ? " is-active" : ""),
      text: "[rn]",
      attr: { title: "Append Roman numeral tag like [V7/ii] to inserted chord" },
    });
    tagBtn.onclick = () => { this.builderForceRoman = !this.builderForceRoman; this.render(); };
    actions.createSpan({ cls: "cb-b-target", text: this.targetLabel() });

    // Key Picker + Tabs
    const navRow = panel.createDiv({ cls: "cb-b-row" });
    navRow.createSpan({ cls: "cb-b-label", text: "Key" });
    const keyRootSel = navRow.createEl("select", { cls: "dropdown cb-b-select", attr: { "aria-label": "Builder key root" } });
    for (let pc = 0; pc < 12; pc++) {
      const label = (KEY_FLAT_MAJOR.has(pc) ? FLATS[pc] : SHARPS[pc]);
      keyRootSel.createEl("option", { value: String(pc), text: label });
    }
    keyRootSel.value = String(keySpec.pc);
    const keyModeSel = navRow.createEl("select", { cls: "dropdown cb-b-select", attr: { "aria-label": "Builder key mode" } });
    keyModeSel.createEl("option", { value: "maj", text: "Major" });
    keyModeSel.createEl("option", { value: "min", text: "Minor" });
    keyModeSel.value = keySpec.isMinor ? "min" : "maj";
    const applyKeyPick = () => {
      this.builderKey = { pc: parseInt(keyRootSel.value), isMinor: keyModeSel.value === "min" };
      this.render();
    };
    keyRootSel.onchange = applyKeyPick;
    keyModeSel.onchange = applyKeyPick;

    const modBtn = navRow.createEl("button", {
      cls: "cb-b-chip",
      text: "+ mod: " + formatKeyString(keySpec),
      attr: { title: "Insert // mod: <key> modulation line into the block" },
    });
    modBtn.onclick = () => this.insertModulation(keySpec);

    const setFmBtn = navRow.createEl("button", {
      cls: "cb-b-chip",
      text: "Set song key",
      attr: { title: "Save this key to note frontmatter" },
    });
    setFmBtn.onclick = () => this.saveSongKey(keySpec);

    const tabRow = panel.createDiv({ cls: "cb-b-tabs" });
    const tabs = [
      ["diatonic", "In Key"],
      ["secondary", "Secondary & Borrowed"],
      ["related", "Related Keys"],
    ];
    for (const [id, label] of tabs) {
      const tb = tabRow.createEl("button", {
        cls: "cb-b-chip" + (this.builderTab === id ? " is-active" : ""),
        text: label,
      });
      tb.onclick = () => { this.builderTab = id; this.render(); };
    }
    if (this.builderTab === "diatonic") {
      const sevBtn = tabRow.createEl("button", {
        cls: "cb-b-chip" + (this.builderSeventh ? " is-active" : ""),
        text: this.builderSeventh ? "7ths" : "Triads",
        attr: { title: "Toggle diatonic triads or 7th chords" },
      });
      sevBtn.onclick = () => { this.builderSeventh = !this.builderSeventh; this.render(); };
    }

    // Tab Content
    if (this.builderTab === "diatonic") {
      const diaRow = panel.createDiv({ cls: "cb-b-diatonic" });
      for (const ch of getDiatonicChords(keySpec, this.builderSeventh)) {
        const isActive = sel.pc === ch.pc && sel.baseQuality === ch.quality && !sel.ext && !(sel.alts?.length);
        const btn = diaRow.createEl("button", { cls: "cb-b-dia-btn" + (isActive ? " is-active" : "") });
        btn.createSpan({ cls: "cb-b-dia-name", text: this.builderSpell(ch.pc, keySpec) + formatQuality(ch.quality, qStyle) });
        btn.createSpan({ cls: "cb-b-dia-rn", text: ch.rn });
        btn.onclick = (e) => {
          const clickKey = `dia:${ch.pc}:${ch.quality}:${ch.rn}`;
          const now = Date.now();
          const isDouble = this._lastBuilderClick && this._lastBuilderClick.key === clickKey && (now - this._lastBuilderClick.time) < 400;
          this._lastBuilderClick = { key: clickKey, time: now };
          this.builderSel = { pc: ch.pc, baseQuality: ch.quality, ext: null, alts: [], inversion: 0, customBassPc: null, romanHint: ch.rn };
          const curObj = this.builderChordObject(this.builderSel);
          if (isDouble) {
            this._lastBuilderClick = null;
            this.insertChordToken(this.builderChordSourceText(curObj, keySpec), e.shiftKey);
          } else {
            this.auditionBuilderChord(curObj);
            this.render();
          }
        };
      }
    } else if (this.builderTab === "secondary") {
      const groups = getSecondaryAndBorrowed(keySpec);
      const renderGroup = (label, list) => {
        const row = panel.createDiv({ cls: "cb-b-row" });
        row.createSpan({ cls: "cb-b-label", text: label });
        for (const ch of list) {
          const isActive = sel.pc === ch.pc && sel.baseQuality === ch.quality && sel.romanHint === ch.rn;
          const btn = row.createEl("button", { cls: "cb-b-chip" + (isActive ? " is-active" : "") });
          btn.createSpan({ text: this.builderSpell(ch.pc, keySpec) + formatQuality(ch.quality, qStyle) });
          btn.createSpan({ cls: "cb-b-chip-sub", text: ch.rn });
          btn.onclick = (e) => {
            const clickKey = `sec:${ch.pc}:${ch.quality}:${ch.rn}`;
            const now = Date.now();
            const isDouble = this._lastBuilderClick && this._lastBuilderClick.key === clickKey && (now - this._lastBuilderClick.time) < 400;
            this._lastBuilderClick = { key: clickKey, time: now };
            this.builderSel = { pc: ch.pc, baseQuality: ch.quality, ext: null, alts: [], inversion: 0, customBassPc: null, romanHint: ch.rn };
            const curObj = this.builderChordObject(this.builderSel);
            if (isDouble) {
              this._lastBuilderClick = null;
              this.insertChordToken(this.builderChordSourceText(curObj, keySpec), e.shiftKey);
            } else {
              this.auditionBuilderChord(curObj);
              this.render();
            }
          };
        }
      };
      renderGroup("Sec. V7", groups.secDom);
      renderGroup("Sec. vii°7", groups.secDim);
      renderGroup("Tritone", groups.tritone);
      renderGroup("Borrowed", groups.borrowed);
    } else if (this.builderTab === "related") {
      const relRow = panel.createDiv({ cls: "cb-b-row" });
      relRow.createSpan({ cls: "cb-b-label", text: "Modulate" });
      for (const rk of getRelatedKeys(keySpec)) {
        const same = rk.key.pc === keySpec.pc && rk.key.isMinor === keySpec.isMinor;
        const wrap = relRow.createDiv({ cls: "cb-b-key-wrap" + (same ? " is-active" : "") });
        const pick = wrap.createEl("button", {
          cls: "cb-b-key-pick",
          attr: { title: "Switch palette to " + formatKeyString(rk.key) },
        });
        pick.createSpan({ text: formatKeyString(rk.key) }).style.fontWeight = "600";
        pick.createSpan({ cls: "cb-b-chip-sub", text: rk.rel });
        pick.onclick = () => {
          this.builderKey = { ...rk.key };
          this.builderTab = "diatonic";
          this.render();
        };
        const mod = wrap.createEl("button", {
          cls: "cb-b-key-mod",
          text: "+mod",
          attr: { title: "Insert // mod: " + formatKeyString(rk.key) },
        });
        mod.onclick = () => {
          this.builderKey = { ...rk.key };
          this.insertModulation(rk.key);
        };
      }
    }

    // Quality Row
    const qualRow = panel.createDiv({ cls: "cb-b-row" });
    qualRow.createSpan({ cls: "cb-b-label", text: "Quality" });
    for (const q of BUILDER_QUALITIES) {
      const btn = qualRow.createEl("button", {
        cls: "cb-b-chip" + (sel.baseQuality === q.id ? " is-active" : ""),
        text: q.id ? formatQuality(q.id, qStyle) : "maj",
      });
      btn.onclick = () => {
        this.builderSel = { ...sel, baseQuality: q.id, inversion: 0 };
        this.auditionBuilderChord(this.builderChordObject(this.builderSel));
        this.render();
      };
    }

    // Extensions Row
    const extRow = panel.createDiv({ cls: "cb-b-row" });
    extRow.createSpan({ cls: "cb-b-label", text: "Extension" });
    for (const ext of BUILDER_EXTENSIONS) {
      const isOn = sel.ext === ext.id;
      const btn = extRow.createEl("button", {
        cls: "cb-b-chip" + (isOn ? " is-active" : ""),
        text: ext.label,
      });
      btn.onclick = () => {
        this.builderSel = { ...sel, ext: isOn ? null : ext.id };
        this.auditionBuilderChord(this.builderChordObject(this.builderSel));
        this.render();
      };
    }

    // Alterations Row
    const altRow = panel.createDiv({ cls: "cb-b-row" });
    altRow.createSpan({ cls: "cb-b-label", text: "Alteration" });
    for (const a of BUILDER_ALTERATIONS) {
      const curAlts = Array.isArray(sel.alts) ? sel.alts : [];
      const isOn = curAlts.includes(a);
      const btn = altRow.createEl("button", {
        cls: "cb-b-chip" + (isOn ? " is-active" : ""),
        text: a.replace("b", "♭").replace("#", "♯"),
      });
      btn.onclick = () => {
        let next;
        if (a === "alt") next = isOn ? [] : ["alt"];
        else {
          const base = curAlts.filter((x) => x !== "alt");
          next = isOn ? base.filter((x) => x !== a) : base.concat([a]);
        }
        this.builderSel = { ...sel, alts: next };
        this.auditionBuilderChord(this.builderChordObject(this.builderSel));
        this.render();
      };
    }

    // Inversion & Slash Bass Row
    const invRow = panel.createDiv({ cls: "cb-b-row" });
    invRow.createSpan({ cls: "cb-b-label", text: "Inversion" });
    const invNames = ["Root", "1st", "2nd", "3rd"];
    for (let i = 0; i < Math.min(4, obj.tonePcs.length); i++) {
      const bassNote = this.builderSpell(obj.tonePcs[i], keySpec);
      const isOn = sel.customBassPc === null && (sel.inversion || 0) === i;
      const btn = invRow.createEl("button", {
        cls: "cb-b-chip" + (isOn ? " is-active" : ""),
        text: i === 0 ? `Root (${bassNote})` : `${invNames[i]} (/${bassNote})`,
      });
      btn.onclick = () => {
        this.builderSel = { ...sel, inversion: i, customBassPc: null };
        this.auditionBuilderChord(this.builderChordObject(this.builderSel));
        this.render();
      };
    }
    const bassSel = invRow.createEl("select", { cls: "dropdown cb-b-select", attr: { "aria-label": "Custom slash bass note" } });
    bassSel.createEl("option", { value: "", text: "Slash bass…" });
    for (let pc = 0; pc < 12; pc++) {
      bassSel.createEl("option", { value: String(pc), text: "/" + this.builderSpell(pc, keySpec) });
    }
    bassSel.value = sel.customBassPc !== null && sel.customBassPc !== undefined ? String(sel.customBassPc) : "";
    bassSel.onchange = () => {
      this.builderSel = { ...sel, customBassPc: bassSel.value === "" ? null : parseInt(bassSel.value) };
      this.auditionBuilderChord(this.builderChordObject(this.builderSel));
      this.render();
    };
  }

  async insertChordToken(chord, inBar) {
    const lines = this.source.split("\n");
    const rowLines = this.allBars().map((b) => b.line);
    let t = this.target && this.allBars().find((b) => b.line === this.target.line && b.idx === this.target.bar) ? this.target : null;
    if (!t && rowLines.length) {
      const last = this.allBars().pop();
      t = { line: last.line, bar: last.idx };
    }

    if (!t) {
      while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
      lines.push(`| ${chord} |`);
      this.target = { line: lines.length - 1, bar: 0 };
    } else {
      const row = splitRow(lines[t.line]);
      if (inBar) {
        const cur = row.bars[t.bar].trim();
        row.bars[t.bar] = !cur || cur === "%" ? chord : cur + " " + chord;
        lines[t.line] = joinRow(row);
        this.target = t;
      } else if (t.bar === row.bars.length - 1 && row.bars.length >= 4) {
        lines.splice(t.line + 1, 0, `| ${chord} |`);
        this.target = { line: t.line + 1, bar: 0 };
      } else {
        row.bars.splice(t.bar + 1, 0, chord);
        lines[t.line] = joinRow(row);
        this.target = { line: t.line, bar: t.bar + 1 };
      }
    }
    this.saveUi();
    const ok = await this.writeSource(lines.join("\n"));
    if (ok) {
      this.source = lines.join("\n");
      this.song = parseSource(this.source);
      this.render();
    }
  }

  async insertModulation(keySpec) {
    const keyStr = formatKeyString(keySpec, true);
    const lines = this.source.split("\n");
    const t = this.target && this.allBars().find((b) => b.line === this.target.line && b.idx === this.target.bar) ? this.target : null;
    if (!t) {
      while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
      lines.push(`// mod: ${keyStr}`);
      this.target = null;
    } else {
      const row = splitRow(lines[t.line]);
      if (t.bar < row.bars.length - 1) {
        const before = joinRow({ bars: row.bars.slice(0, t.bar + 1), suffix: "" });
        const after = joinRow({ bars: row.bars.slice(t.bar + 1), suffix: row.suffix });
        lines.splice(t.line, 1, before, `// mod: ${keyStr}`, after);
        this.target = { line: t.line + 2, bar: 0 };
      } else {
        lines.splice(t.line + 1, 0, `// mod: ${keyStr}`);
        this.target = null;
      }
    }
    this.saveUi();
    const ok = await this.writeSource(lines.join("\n"));
    if (ok) {
      this.source = lines.join("\n");
      this.song = parseSource(this.source);
      this.render();
      new Notice(`Inserted modulation → ${formatKeyString(keySpec)}`);
    }
  }

  async saveSongKey(keySpec) {
    const keyStr = formatKeyString(keySpec, true);
    const file = this.plugin.app.vault.getAbstractFileByPath(this.sourcePath);
    if (!file) return;
    await this.plugin.app.fileManager.processFrontMatter(file, (fm) => { fm.key = keyStr; });
    this.key = keyStr;
    this.builderKey = null;
    new Notice(`Song key set to ${formatKeyString(keySpec)}`);
    this.render();
  }

  async addChord(inBar) {
    const f = this.found;
    if (!f || f.single) return;
    this.notes = [];
    this.chosen = null;
    this.focusPiano = true;
    await this.insertChordToken(f.text, inBar);
  }

  getUndoStack() {
    if (!this.plugin.undoStacks) this.plugin.undoStacks = new Map();
    const key = this.uiKey();
    if (!this.plugin.undoStacks.has(key)) this.plugin.undoStacks.set(key, []);
    return this.plugin.undoStacks.get(key);
  }

  pushUndo(prevSource, prevTarget) {
    const stack = this.getUndoStack();
    stack.push({
      source: prevSource,
      target: prevTarget ? { ...prevTarget } : null,
    });
    if (stack.length > 50) stack.shift();
  }

  async undo() {
    const stack = this.getUndoStack();
    if (!stack.length) return;
    const snap = stack.pop();
    const ok = await this.writeSource(snap.source, { skipUndo: true });
    if (ok) {
      this.source = snap.source;
      this.song = parseSource(this.source);
      this.target = snap.target;
      this.saveUi();
      this.render();
    } else {
      stack.push(snap);
    }
  }

  async writeSource(next, { skipUndo = false } = {}) {
    const file = this.plugin.app.vault.getAbstractFileByPath(this.sourcePath);
    if (!file) {
      new Notice("Chord Bars: couldn't find the note file to update.");
      return false;
    }
    const prevNorm = this.source.replace(/\r\n/g, "\n");
    const nextNorm = next.replace(/\r\n/g, "\n");
    const hint = this.lineStart;

    const stripPrefix = (line, prefix) => {
      if (!prefix) return line;
      if (line.startsWith(prefix)) return line.slice(prefix.length);
      const trimmed = prefix.replace(/[ \t]+$/, "");
      if (trimmed && line.startsWith(trimmed)) return line.slice(trimmed.length).replace(/^[ \t]/, "");
      return line;
    };

    let matched = false;
    await this.plugin.app.vault.process(file, (data) => {
      const eol = data.includes("\r\n") ? "\r\n" : "\n";
      const lines = data.split(/\r?\n/);
      let best = null;
      let fallback = null;
      for (let i = 0; i < lines.length; i++) {
        const openMatch = lines[i].match(/^((?:[ \t]*>[ \t]?)*[ \t]*)(`{3,}|~{3,})\s*(chords|acordes)\s*$/i);
        if (!openMatch) continue;
        const prefix = openMatch[1];
        const fence = openMatch[2];
        let j = i + 1;
        while (j < lines.length && !stripPrefix(lines[j], prefix).trim().startsWith(fence)) j++;
        const body = lines.slice(i + 1, j).map((l) => stripPrefix(l, prefix)).join("\n");
        if (body === prevNorm) {
          if (!best || (hint != null && Math.abs(i - hint) < Math.abs(best.start - hint))) best = { start: i, end: j, prefix };
        } else if (body.trim() === prevNorm.trim()) {
          if (!fallback || (hint != null && Math.abs(i - hint) < Math.abs(fallback.start - hint))) fallback = { start: i, end: j, prefix };
        }
      }
      const target = best || fallback;
      if (!target) return data;
      matched = true;
      const blankPrefix = target.prefix.replace(/[ \t]+$/, "");
      const replacement = nextNorm.split("\n").map((l) => (l === "" ? blankPrefix : target.prefix + l));
      lines.splice(target.start + 1, target.end - target.start - 1, ...replacement);
      return lines.join(eol);
    });
    if (!matched) {
      new Notice("Chord Bars: couldn't match this chord block in the note.");
    } else if (!skipUndo && prevNorm !== nextNorm) {
      this.pushUndo(prevNorm, this.target);
    }
    return matched;
  }

  // ---- audio ----
  playChord(c, when, dur, out) {
    if (!c || c.other !== undefined) return;
    const ctx = this.plugin.audio();
    const t = when ?? ctx.currentTime;
    const d = dur ?? 1.4;
    const dest = out ?? this.plugin.master;
    const root = c.pc + this.transpose;
    const bass = (c.bassPc ?? c.pc) + this.transpose;
    const midi = [36 + ((bass % 12) + 12) % 12];
    for (const iv of intervalsFor(c.quality)) {
      let n = 48 + ((root % 12) + 12) % 12 + iv;
      if (n < 52) n += 12;
      midi.push(n);
    }
    midi.forEach((n, i) => this.plugin.tone(n, t, d, i === 0 ? 0.22 : 0.11, dest, i));
  }

  sequence() {
    const seq = [];
    for (const s of this.song.sections)
      for (let sr = 0; sr < s.repeat; sr++)
        for (const item of s.items) {
          if (!item.bars) continue;
          for (let r = 0; r < item.repeat; r++)
            for (const bar of item.bars) seq.push(bar);
        }
    return seq;
  }

  barEvents(bar) {
    const beats = this.song.beats;
    const n = bar.chords.length;
    const ev = [];
    bar.chords.forEach((c, j) => ev.push({ at: (j * beats) / n, chord: j, len: beats / n }));
    for (let b = 0; b < beats; b++) ev.push({ at: b, click: true, accent: b === 0 });
    ev.sort((a, b) => a.at - b.at);
    ev.push({ at: beats, end: true });
    return ev;
  }

  isStart(bar) {
    return !!this.startAt && this.startAt.line === bar.line && this.startAt.bar === bar.idx;
  }

  playFrom(bar) {
    this.startAt = bar ? { line: bar.line, bar: bar.idx } : null;
    if (this.playing) this.stop();
    this.play();
  }

  play() {
    const seq = this.sequence();
    if (!seq.length) return;
    const from = Math.max(0, seq.findIndex((b) => this.isStart(b)));
    const ctx = this.plugin.audio();
    const out = ctx.createGain();
    out.connect(this.plugin.master);
    const p = { out, seq, from, barIdx: from, evIdx: 0, events: this.barEvents(seq[from]), time: ctx.currentTime + 0.1, timers: new Set() };
    this.playing = p;
    p.interval = window.setInterval(() => this.schedule(p), 25);
    this.schedule(p);
    this.render();
  }

  at(p, time, fn) {
    const id = window.setTimeout(() => { p.timers.delete(id); fn(); }, Math.max(0, (time - this.plugin.audio().currentTime) * 1000));
    p.timers.add(id);
  }

  schedule(p) {
    if (this.playing !== p) return;
    const ctx = this.plugin.audio();
    while (p.time < ctx.currentTime + 0.12) {
      const beat = 60 / this.bpm;
      const ev = p.events[p.evIdx];
      const barIdx = p.barIdx;
      const bar = p.seq[barIdx];

      if (ev.end) {
        p.barIdx++;
        if (p.barIdx >= p.seq.length) {
          if (!this.loop) { this.at(p, p.time, () => this.stop()); window.clearInterval(p.interval); return; }
          p.barIdx = p.from;
        }
        p.events = this.barEvents(p.seq[p.barIdx]);
        p.evIdx = 0;
        continue;
      }

      if (ev.click && this.metronome) this.plugin.click(p.time, ev.accent, p.out);
      if (ev.chord !== undefined) {
        this.playChord(bar.chords[ev.chord], p.time, ev.len * beat * 0.95, p.out);
        const j = ev.chord;
        this.at(p, p.time, () => { this.current = { bar, j }; this.highlight(); });
      }
      const next = p.events[p.evIdx + 1];
      p.time += (next.at - ev.at) * beat;
      p.evIdx++;
    }
  }

  highlight() {
    this.containerEl.querySelectorAll(".is-playing:not(.cb-btn)").forEach((x) => x.removeClass("is-playing"));
    if (!this.playing || !this.current) return;
    const { bar, j } = this.current;
    bar.el?.addClass("is-playing");
    bar.chordEls?.[j]?.addClass("is-playing");
  }

  stop() {
    const p = this.playing;
    if (!p) return;
    window.clearInterval(p.interval);
    p.timers.forEach((t) => window.clearTimeout(t));
    const ctx = this.plugin.audio();
    p.out.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    window.setTimeout(() => p.out.disconnect(), 300);
    this.playing = null;
    this.current = null;
    if (this.containerEl.isConnected) this.render();
    this.saveBpm();
  }
}

class ChordBarsSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Chord Bars Settings" });

    new Setting(containerEl)
      .setName("Default accidental display mode")
      .setDesc("Initial accidental mode used when a chord block loads.")
      .addDropdown((dd) => {
        dd.addOption("auto", "Auto (detect from block)");
        for (const mode of ACC_MODES) {
          dd.addOption(mode, ACC_MODE_LABELS[mode]);
        }
        dd.setValue(this.plugin.settings.defaultAccMode || "auto")
          .onChange(async (val) => {
            this.plugin.settings.defaultAccMode = val;
            await this.plugin.saveData(this.plugin.settings);
            this.plugin.refreshAllBlocks();
          });
      });

    containerEl.createEl("h3", { text: "Chord Quality Display" });

    new Setting(containerEl)
      .setName("Major quality style")
      .setDesc("Force how major / maj7 / maj9 spellings display.")
      .addDropdown((dd) => {
        dd.addOption("auto", "Keep written")
          .addOption("maj", "maj (e.g. maj7)")
          .addOption("M", "M (e.g. M7)")
          .addOption("Δ", "Δ (e.g. Δ7)")
          .setValue(this.plugin.settings.qualityStyle.maj || "auto")
          .onChange(async (val) => {
            this.plugin.settings.qualityStyle.maj = val;
            await this.plugin.saveData(this.plugin.settings);
            this.plugin.refreshAllBlocks();
          });
      });

    new Setting(containerEl)
      .setName("Minor quality style")
      .setDesc("Force how minor chords display.")
      .addDropdown((dd) => {
        dd.addOption("auto", "Keep written")
          .addOption("m", "m (e.g. m7)")
          .addOption("-", "- (e.g. -7)")
          .setValue(this.plugin.settings.qualityStyle.minor || "auto")
          .onChange(async (val) => {
            this.plugin.settings.qualityStyle.minor = val;
            await this.plugin.saveData(this.plugin.settings);
            this.plugin.refreshAllBlocks();
          });
      });

    new Setting(containerEl)
      .setName("Diminished quality style")
      .setDesc("Force how diminished chords display.")
      .addDropdown((dd) => {
        dd.addOption("auto", "Keep written")
          .addOption("dim", "dim (e.g. dim7)")
          .addOption("°", "° (e.g. °7)")
          .setValue(this.plugin.settings.qualityStyle.dim || "auto")
          .onChange(async (val) => {
            this.plugin.settings.qualityStyle.dim = val;
            await this.plugin.saveData(this.plugin.settings);
            this.plugin.refreshAllBlocks();
          });
      });

    new Setting(containerEl)
      .setName("Half-diminished quality style")
      .setDesc("Force how half-diminished chords display.")
      .addDropdown((dd) => {
        dd.addOption("auto", "Keep written")
          .addOption("m7b5", "m7b5")
          .addOption("ø", "ø (e.g. ø7)")
          .setValue(this.plugin.settings.qualityStyle.halfDim || "auto")
          .onChange(async (val) => {
            this.plugin.settings.qualityStyle.halfDim = val;
            await this.plugin.saveData(this.plugin.settings);
            this.plugin.refreshAllBlocks();
          });
      });

    new Setting(containerEl)
      .setName("Augmented quality style")
      .setDesc("Force how augmented chords display.")
      .addDropdown((dd) => {
        dd.addOption("auto", "Keep written")
          .addOption("aug", "aug")
          .addOption("+", "+ (plus)")
          .setValue(this.plugin.settings.qualityStyle.aug || "auto")
          .onChange(async (val) => {
            this.plugin.settings.qualityStyle.aug = val;
            await this.plugin.saveData(this.plugin.settings);
            this.plugin.refreshAllBlocks();
          });
      });

    containerEl.createEl("h3", { text: "Block & Text Size" });

    new Setting(containerEl)
      .setName("Block size")
      .setDesc("Scale bar width and padding (0.75× to 1.50×).")
      .addSlider((sl) => {
        sl.setLimits(0.75, 1.5, 0.05)
          .setValue(this.plugin.settings.sizing.blockScale ?? 1)
          .setDynamicTooltip()
          .onChange(async (val) => {
            this.plugin.settings.sizing.blockScale = val;
            await this.plugin.saveData(this.plugin.settings);
            this.plugin.refreshAllBlocks();
          });
      });

    new Setting(containerEl)
      .setName("Text size")
      .setDesc("Scale chord and label font size (0.75× to 1.50×).")
      .addSlider((sl) => {
        sl.setLimits(0.75, 1.5, 0.05)
          .setValue(this.plugin.settings.sizing.textScale ?? 1)
          .setDynamicTooltip()
          .onChange(async (val) => {
            this.plugin.settings.sizing.textScale = val;
            await this.plugin.saveData(this.plugin.settings);
            this.plugin.refreshAllBlocks();
          });
      });

    containerEl.createEl("h3", { text: "Default Sharp or Flat per Note" });
    for (const letter of NOTE_NAMES) {
      new Setting(containerEl)
        .setName(`Note ${letter}`)
        .setDesc(`Default accidental preference for ${letter}`)
        .addDropdown((dd) => {
          dd.addOption("#", "Sharp (♯ / #)")
            .addOption("b", "Flat (♭ / b)")
            .setValue(this.plugin.settings.defaultAcc[letter] || DEFAULT_NOTE_ACC[letter])
            .onChange(async (val) => {
              this.plugin.settings.defaultAcc[letter] = val === "b" ? "b" : "#";
              await this.plugin.saveData(this.plugin.settings);
              this.plugin.refreshAllBlocks();
            });
        });
    }

    new Setting(containerEl)
      .setName("Reset all settings")
      .setDesc("Restore default accidental mode, quality styles, block/text size, and note defaults.")
      .addButton((btn) => {
        btn.setButtonText("Reset to Defaults").onClick(async () => {
          this.plugin.settings.defaultAccMode = "auto";
          this.plugin.settings.defaultAcc = { ...DEFAULT_NOTE_ACC };
          this.plugin.settings.qualityStyle = { ...DEFAULT_QUALITY_STYLE };
          this.plugin.settings.sizing = { ...DEFAULT_SIZING };
          await this.plugin.saveData(this.plugin.settings);
          this.plugin.refreshAllBlocks();
          this.display();
        });
      });
  }
}

const range = (notes, lo, hi, extra = []) => {
  const out = [];
  for (let o = lo; o <= hi; o++) for (const n of notes) out.push(n + o);
  return out.concat(extra);
};
const SAMPLE_SETS = {
  // Salamander Grand Piano, Alexander Holm (CC BY 3.0)
  softpiano: { dir: "samples", url: "[https://tonejs.github.io/audio/salamander](https://tonejs.github.io/audio/salamander)", names: range(["C", "Ds", "Fs", "A"], 1, 6, ["C7"]) },
  // tonejs-instruments acoustic guitar, Nicholaus Brosowsky (CC BY 3.0)
  acguitar: {
    dir: "samples/guitar",
    url: "[https://nbrosowsky.github.io/tonejs-instruments/samples/guitar-acoustic](https://nbrosowsky.github.io/tonejs-instruments/samples/guitar-acoustic)",
    names: ["D2", "Ds2", "E2", "F2", "Fs2", "G2", "Gs2", "A2", "As2", "B2"]
      .concat(range(["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"], 3, 4), ["C5", "Cs5", "D5"]),
  },
};
const INSTRUMENTS = { softpiano: "Soft Piano", acguitar: "Acoustic Guitar", piano: "Piano", guitar: "Guitar (synth)", epiano: "E-Piano", pad: "Pad", organ: "Organ", synth: "Synth" };

module.exports = class ChordBarsPlugin extends Plugin {
  async onload() {
    const saved = await this.loadData();
    this.settings = Object.assign(
      {
        instrument: "piano",
        defaultAccMode: "auto",
        defaultAcc: { ...DEFAULT_NOTE_ACC },
        qualityStyle: { ...DEFAULT_QUALITY_STYLE },
        sizing: { ...DEFAULT_SIZING },
      },
      saved || {},
      {
        defaultAcc: Object.assign({ ...DEFAULT_NOTE_ACC }, saved?.defaultAcc || {}),
        qualityStyle: Object.assign({ ...DEFAULT_QUALITY_STYLE }, saved?.qualityStyle || {}),
        sizing: Object.assign({ ...DEFAULT_SIZING }, saved?.sizing || {}),
      }
    );
    this.ksCache = new Map();
    this.ui = new Map();
    this.undoStacks = new Map();
    this.blocks = new Set();
    this.addSettingTab(new ChordBarsSettingTab(this.app, this));
    this.injectStyles();
    if (SAMPLE_SETS[this.settings.instrument]) this.app.workspace.onLayoutReady(() => this.loadSamples(this.settings.instrument));
    navigator.keyboard?.getLayoutMap?.().then((m) => (this.layout = m)).catch(() => {});
    const proc = (source, el, ctx) =>
      ctx.addChild(new ChordBlock(this, el, source, ctx.sourcePath, ctx.getSectionInfo(el)?.lineStart));
    this.registerMarkdownCodeBlockProcessor("chords", proc);
    this.registerMarkdownCodeBlockProcessor("acordes", proc);
  }

  injectStyles() {
    if (document.getElementById("chord-bars-builder-styles")) return;
    const style = document.createElement("style");
    style.id = "chord-bars-builder-styles";
    style.textContent = BUILDER_CSS;
    document.head.appendChild(style);
  }

  onunload() {
    document.getElementById("chord-bars-builder-styles")?.remove();
    this.ctx?.close();
  }

  openSettings() {
    this.app.setting?.open();
    this.app.setting?.openTabById(this.manifest.id);
  }

  refreshAllBlocks() {
    for (const block of this.blocks) {
      if (block.containerEl?.isConnected) block.render();
    }
  }

  async setInstrument(name) {
    this.settings.instrument = name;
    if (SAMPLE_SETS[name]) await this.loadSamples(name);
    await this.saveData(this.settings);
  }

  audio() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createDynamicsCompressor();
      this.master.threshold.value = -10;
      this.master.ratio.value = 8;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  }

  tone(midi, t, dur, vol, dest, index = 0) {
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const fn = {
      softpiano: this.softpiano, acguitar: this.acguitar, piano: this.piano, guitar: this.guitar, epiano: this.epiano,
      pad: this.pad, organ: this.organ, synth: this.synth,
    }[this.settings.instrument] || this.piano;
    fn.call(this, f, t, dur, vol, dest, index, midi);
  }

  env(t, attack, peak, dur, release = 0.08, sustain = null) {
    const g = this.audio().createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    if (sustain === null) g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    else {
      g.gain.setValueAtTime(peak * sustain, t + Math.max(attack, dur - release));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    return g;
  }

  osc(type, f, t, end, dest, gain = 1, detune = 0) {
    const ctx = this.audio();
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = f; o.detune.value = detune;
    const g = ctx.createGain(); g.gain.value = gain;
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(end + 0.05);
  }

  loadSamples(set) {
    this.sampleSets ??= {};
    if (this.sampleSets[set]) return this.sampleSets[set].ready;
    const s = (this.sampleSets[set] = { buffers: new Map(), loaded: false });
    const { dir, url, names } = SAMPLE_SETS[set];
    const ctx = this.audio();
    const adapter = this.app.vault.adapter;
    const folder = `${this.manifest.dir}/${dir}`;
    let notice = null;
    s.ready = (async () => {
      if (!(await adapter.exists(folder))) await adapter.mkdir(folder);
      await Promise.all(names.map(async (name) => {
        const path = `${folder}/${name}.mp3`;
        let data;
        if (await adapter.exists(path)) data = await adapter.readBinary(path);
        else {
          notice ??= new Notice(`Chord Bars: downloading ${INSTRUMENTS[set]} sounds (first time only)…`, 0);
          data = (await requestUrl({ url: `${url}/${name}.mp3` })).arrayBuffer;
          await adapter.writeBinary(path, data);
        }
        const m = name.match(/^([A-G])(s?)(\d)$/);
        const midi = 12 * (parseInt(m[3]) + 1) + NOTE_PC[m[1]] + (m[2] ? 1 : 0);
        s.buffers.set(midi, await ctx.decodeAudioData(data.slice(0)));
      }));
      s.loaded = true;
    })().catch((e) => {
      console.error(`Chord Bars: could not load ${set} samples`, e);
      new Notice(`Chord Bars: couldn't load ${INSTRUMENTS[set]} sounds. Check your connection and try again.`);
      delete this.sampleSets[set];
    }).finally(() => notice?.hide());
    return s.ready;
  }

  sample(set, midi, st, dur, vol, release) {
    const s = this.sampleSets?.[set];
    if (!s?.loaded) { this.loadSamples(set); return false; }
    const ctx = this.audio();
    let best = null;
    for (const m of s.buffers.keys()) if (best === null || Math.abs(m - midi) < Math.abs(best - midi)) best = m;
    const src = ctx.createBufferSource();
    src.buffer = s.buffers.get(best);
    src.playbackRate.value = Math.pow(2, (midi - best) / 12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, st);
    g.gain.linearRampToValueAtTime(vol, st + 0.006);
    g.gain.setTargetAtTime(0.0001, st + Math.max(0.15, dur), release);
    src.connect(g);
    src.start(st);
    src.stop(st + Math.max(0.15, dur) + release * 6);
    return g;
  }

  reverb() {
    if (this.reverbIn) return this.reverbIn;
    const ctx = this.audio();
    const len = Math.floor(ctx.sampleRate * 2.4);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.15;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass"; tone.frequency.value = 3000;
    conv.connect(tone); tone.connect(wet); wet.connect(this.master);
    this.reverbIn = conv;
    return conv;
  }

  softpiano(f, t, dur, vol, dest, index, midi) {
    const st = t + index * 0.012 + Math.random() * 0.006;
    const g = this.sample("softpiano", midi, st, dur, vol * 3.2 * (0.88 + Math.random() * 0.12), 0.35);
    if (!g) return this.piano(f, t, dur, vol, dest);
    const lp = this.audio().createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 2600; lp.Q.value = 0.3;
    g.connect(lp); lp.connect(dest); lp.connect(this.reverb());
  }

  acguitar(f, t, dur, vol, dest, index, midi) {
    while (midi < 40) midi += 12;
    const st = t + index * 0.028 + Math.random() * 0.008;
    const g = this.sample("acguitar", midi, st, dur - index * 0.028, vol * 2.6 * (0.85 + Math.random() * 0.15), 0.12);
    if (!g) return this.guitar(f, t, dur, vol, dest, index);
    g.connect(dest);
    const send = this.audio().createGain();
    send.gain.value = 0.5;
    g.connect(send); send.connect(this.reverb());
  }

  piano(f, t, dur, vol, dest) {
    const ctx = this.audio();
    const len = Math.max(dur, 1.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol * 1.3, t + 0.005);
    g.gain.exponentialRampToValueAtTime(vol * 0.5, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.gain.setTargetAtTime(0.0001, t + dur, 0.06);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(Math.min(9000, f * 10), t);
    lp.frequency.exponentialRampToValueAtTime(Math.min(4000, f * 3), t + 0.6);
    lp.connect(g); g.connect(dest);
    const partials = [[1, 1], [2, 0.45], [3, 0.22], [4, 0.12], [5, 0.06]];
    for (const [h, a] of partials) this.osc("sine", f * h * (1 + 0.0004 * h * h), t, t + len, lp, a);
    this.osc("triangle", f, t, t + len, lp, 0.3, 4);
  }

  guitar(f, t, dur, vol, dest, index) {
    const ctx = this.audio();
    const key = Math.round(f * 10);
    let buf = this.ksCache.get(key);
    if (!buf) {
      const sr = ctx.sampleRate, n = Math.floor(sr * 3);
      buf = ctx.createBuffer(1, n, sr);
      const out = buf.getChannelData(0);
      const period = Math.round(sr / f);
      const line = new Float32Array(period);
      for (let i = 0; i < period; i++) line[i] = Math.random() * 2 - 1;
      let prev = 0;
      for (let i = 0; i < n; i++) {
        const j = i % period;
        const v = 0.996 * 0.5 * (line[j] + prev);
        prev = line[j];
        line[j] = v;
        out[i] = v;
      }
      this.ksCache.set(key, buf);
    }
    const st = t + index * 0.022;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 1.6, st);
    g.gain.setTargetAtTime(0.0001, st + Math.max(0.1, dur - index * 0.022), 0.05);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 3500;
    src.connect(lp); lp.connect(g); g.connect(dest);
    src.start(st); src.stop(st + Math.min(3, dur + 0.3));
  }

  epiano(f, t, dur, vol, dest) {
    const ctx = this.audio();
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol * 1.2, t + 0.004);
    g.gain.exponentialRampToValueAtTime(vol * 0.4, t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, 0.3));
    g.connect(dest);
    const car = ctx.createOscillator(); car.frequency.value = f;
    const mod = ctx.createOscillator(); mod.frequency.value = f * 14;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * 2.2, t);
    mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.3);
    mod.connect(mg); mg.connect(car.frequency); car.connect(g);
    const trem = ctx.createOscillator(); trem.frequency.value = 4.5;
    const tg = ctx.createGain(); tg.gain.value = vol * 0.15;
    trem.connect(tg); tg.connect(g.gain);
    for (const o of [car, mod, trem]) { o.start(t); o.stop(t + dur + 0.1); }
  }

  pad(f, t, dur, vol, dest) {
    const ctx = this.audio();
    const g = this.env(t, Math.min(0.35, dur * 0.4), vol * 0.9, dur + 0.25, 0.3, 1);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = Math.min(2500, f * 4); lp.Q.value = 0.7;
    lp.connect(g); g.connect(dest);
    for (const d of [-9, 0, 9]) this.osc("sawtooth", f, t, t + dur + 0.25, lp, 0.3, d);
  }

  organ(f, t, dur, vol, dest) {
    const g = this.env(t, 0.01, vol * 0.7, dur, 0.05, 1);
    g.connect(dest);
    for (const [h, a] of [[0.5, 0.5], [1, 1], [2, 0.6], [3, 0.35], [4, 0.2]]) this.osc("sine", f * h, t, t + dur, g, a);
  }

  synth(f, t, dur, vol, dest) {
    const ctx = this.audio();
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(700, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g); g.connect(dest);
    this.osc("triangle", f, t, t + dur, lp, 1);
    this.osc("sawtooth", f, t, t + dur, lp, 0.25, 6);
  }

  click(t, accent, dest) {
    const ctx = this.audio();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = accent ? 1600 : 1000;
    g.gain.setValueAtTime(accent ? 0.35 : 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + 0.06);
  }
};