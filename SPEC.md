# browseq — Specification

Source of truth for implementation. Keep it in sync with the code: when behaviour changes, update this file in the same change.

## 1. Goal

A browser extension that applies a user-defined parametric EQ to the audio of the tab the extension popup was opened in. The EQ is edited on an interactive frequency-response graph and in a filter table, and can be imported from / exported to the `.txt` parametric EQ format used by squiglink, Hangout.Audio and AutoEQ (Equalizer APO syntax).

## 2. Requirements

| ID | Requirement |
|----|-------------|
| R1 | Add a filter at a specific frequency with adjustable gain (dB) and Q. Edit and delete existing filters. |
| R2 | Each filter's type is selectable: **peak**, **low-shelf**, or **high-shelf**. The graph reflects the type. |
| R3 | Import and export `.txt` EQ files compatible with squiglink / Hangout.Audio (see §6). Imported EQs are fully editable. |
| R4 | The EQ is applied to the audio of the tab where the popup was opened. |

### Out of scope (v1)
- Firefox / Safari (no `tabCapture` + offscreen equivalent; see §3).
- Filter types other than peak / low-shelf / high-shelf (LP, HP, notch, band-pass, all-pass).
- Named preset library, per-tab different EQs, sync across devices.
- Click-free (crossfaded) filter changes.

## 3. Platform and architecture

- **Target:** Chromium-based browsers, Manifest V3, Chrome ≥ 116 (`chrome.tabCapture.getMediaStreamId` with `targetTabId`, `chrome.offscreen`).
- **Language:** plain JavaScript ES modules, HTML, CSS. No framework, no bundler, no runtime dependencies. `src/` is loadable directly via "Load unpacked".
- **Permissions:** `activeTab` (tab title in the popup), `tabCapture`, `offscreen`, `storage`.

### Why tab capture
Hooking `<audio>/<video>` elements with `createMediaElementSource` misses Web Audio output and **outputs silence for cross-origin media without CORS**. Tab capture processes everything the tab plays. Capturing a tab mutes its normal output, so the processed stream must be played back by the extension.

### Components

```
popup (popup.html/js)            offscreen document (offscreen.html/js)
 ├─ graph + filter table          └─ AudioContext
 ├─ import / export                    per captured tab:
 ├─ per-tab On/Off toggle               MediaStreamSource → Gain(preamp)
 ├─ chrome.storage.local (EQ)             → IIRFilter × enabled filters
 └─ chrome.tabCapture                     → ctx.destination
```

- **Popup** owns UI, persistence, and starting/stopping capture. It obtains a stream id with `chrome.tabCapture.getMediaStreamId({ targetTabId })`, creates the offscreen document if missing (`reasons: ['USER_MEDIA']`), and messages it.
- **Offscreen document** owns audio. It only has `chrome.runtime`, so it never reads storage; the popup always sends the full EQ.
- No service worker is needed.
- One EQ (global) is applied to every tab that has EQ turned on.

### Messages (popup → offscreen, via `chrome.runtime.sendMessage`, all with `target: 'offscreen'`)

| type | payload | effect / response |
|------|---------|-------------------|
| `start` | `tabId`, `streamId`, `eq` | `getUserMedia({ audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } } })`, build chain. Responds `{ ok }` or `{ ok: false, error }`. |
| `stop` | `tabId` | Stop tracks, disconnect chain. |
| `update` | `eq` | Rebuild filter chains for all active tabs. |
| `status` | — | Responds `{ activeTabIds: number[] }`. |

- When a captured track fires `ended` (tab closed, navigated to a page that ends capture), the offscreen document drops that tab's chain.
- After `stop`, if `status` returns no active tabs the popup closes the offscreen document.
- Opening the popup never sends `update`; it only renders the stored EQ.
- Edits reach storage and audio (`update`) debounced: 400 ms after the last change. Typing in a number field only updates the graph; the value is applied when the field commits (blur, Enter, or spinner step). A pending update is flushed when the popup closes.

## 4. Data model

```js
// stored at chrome.storage.local key "eq"
{
  preamp: -6.2,              // dB
  filters: [
    { enabled: true, type: 'peak', freq: 105, gain: -2.6, q: 0.7 }
    // type: 'peak' | 'lowshelf' | 'highshelf'
  ]
}
```

| Field | Range | Default for new filter |
|-------|-------|------------------------|
| `freq` | 20 – 20000 Hz | position clicked, else 1000 |
| `gain` | −30 – +30 dB | position clicked, else 0 |
| `q` | 0.1 – 10 | 0.707 |
| `preamp` | −30 – +10 dB | 0 |

Values outside the range are clamped on input and on import. Filters are kept sorted by `freq` for display; no limit on count.

## 5. DSP

All three types are implemented as `IIRFilterNode` with coefficients from the RBJ Audio EQ Cookbook, because `BiquadFilterNode` ignores Q for `lowshelf`/`highshelf`. The same coefficient function drives both audio and the graph, so what is drawn is what is heard.

```
A = 10^(gain/40)   w0 = 2π·freq/fs   c = cos(w0)   α = sin(w0)/(2Q)

peak:      b = [1+αA, -2c, 1-αA]                       a = [1+α/A, -2c, 1-α/A]
lowshelf:  b = [A((A+1)-(A-1)c+2√Aα), 2A((A-1)-(A+1)c), A((A+1)-(A-1)c-2√Aα)]
           a = [(A+1)+(A-1)c+2√Aα,   -2((A-1)+(A+1)c),  (A+1)+(A-1)c-2√Aα]
highshelf: b = [A((A+1)+(A-1)c+2√Aα), -2A((A-1)+(A+1)c), A((A+1)+(A-1)c-2√Aα)]
           a = [(A+1)-(A-1)c+2√Aα,    2((A-1)-(A+1)c),   (A+1)-(A-1)c-2√Aα]
```

- Audio uses `ctx.sampleRate`; the graph uses 48000 Hz.
- Disabled filters are not inserted into the chain and not drawn in the total curve.
- Magnitude at frequency f: evaluate `|B(e^{jω})| / |A(e^{jω})|` with ω = 2πf/fs, in dB. Total curve = sum of enabled filters' dB.
- Changing EQ rebuilds the IIR nodes (coefficients are immutable). A short click on change is acceptable in v1.

## 6. EQ file format (import / export)

Equalizer APO parametric syntax, as produced by squiglink, Hangout.Audio and AutoEQ:

```
Preamp: -6.2 dB
Filter 1: ON PK Fc 105 Hz Gain -2.6 dB Q 0.70
Filter 2: ON LSC Fc 105 Hz Gain 5.5 dB Q 0.70
Filter 3: ON HSC Fc 10000 Hz Gain -3.0 dB Q 0.70
```

### Import
- Case-insensitive, whitespace-tolerant. Decimal point only.
- `Preamp: <x> dB` → `preamp`. Multiple preamp lines are summed (APO semantics). Missing → 0.
- `Filter <n>: <ON|OFF> <TYPE> Fc <f> Hz Gain <g> dB [Q <q>]` → filter; `OFF` → `enabled: false`.
- Type mapping: `PK`, `PEQ`, `MODAL` → peak; `LS`, `LSC`, `LSQ` → lowshelf; `HS`, `HSC`, `HSQ` → highshelf. Missing Q → 0.707.
- Blank lines and lines starting with `#` are ignored. Any other line, or a filter with an unsupported type (`LP`, `HP`, `NO`, `BP`, `AP`, slope-based `LS 6dB`…), is skipped and counted; the UI shows "Imported N filters, skipped M lines".
- Input methods: file picker (`.txt`) **and** a paste-text box.
- The file picker lives in a separate extension window (`import.html`, opened with `chrome.windows.create`), because Chrome on Linux closes the popup when a native file dialog opens and the selection is lost. That window parses the file, saves it to storage, sends `update` to the offscreen document if it exists, shows the result, and closes itself.
- Import replaces the current EQ.

### Export
- Exactly the format above: `Preamp: <g:.1f> dB`, then `Filter <i>: <ON|OFF> <PK|LSC|HSC> Fc <round(f)> Hz Gain <g:.1f> dB Q <q:.2f>`, filters numbered from 1 in frequency order, `\n` line endings, trailing newline.
- Delivered as a download `browseq-eq.txt` and via "Copy to clipboard".
- Shelves are exported as `LSC`/`HSC` (Equalizer APO / AutoEQ names), which squiglink and Hangout.Audio accept.

### Round-trip
`parse(serialize(eq))` equals `eq` within export rounding. Covered by tests.

## 7. UI (popup, ~600×520 px)

1. **Header:** tab title (truncated) + **On/Off** toggle for this tab. Error text if capture fails (e.g. `chrome://` pages, another extension already capturing).

**Toolbar icon:** the text `beq`. Grey on transparent by default (`icons/idle-*.png`); filled light lavender `#c8b6ff` with dark violet text (`icons/active-*.png`) on tabs where the EQ is on, set per tab with `chrome.action.setIcon({ tabId })` whenever the popup starts, stops, or opens. Chrome exposes no browser-theme colour to extensions, so the lavender is fixed. Icons are generated by `mise run icons` (ImageMagick) and committed.
2. **Graph** (`<canvas>`, HiDPI-aware):
   - X: log frequency 20 Hz – 20 kHz, gridlines at 20/50/100/200/500/1k/2k/5k/10k/20k.
   - Y: dB, default ±15, expands to fit the curve. 0 dB line emphasised.
   - Total response as a bold line; each enabled filter as a faint line; one handle per filter at (freq, gain). Disabled filters' handles drawn hollow.
   - **Double-click** empty area → add peak filter at that point.
   - **Drag** handle → change freq and gain.
   - **Wheel** over handle → change Q (multiplicative steps).
   - **Click** handle → select (highlights table row); **Delete/Backspace** removes the selected filter.
   - Hover shows `freq Hz / gain dB / Q`.
3. **Preamp** number input + **Auto** button (sets preamp to −max(total curve), 0 if max ≤ 0) + "Peak boost: +x dB" readout.
4. **Filter table**, one row per filter: enabled checkbox, type `<select>` (Peak / Low shelf / High shelf), freq, gain, Q number inputs, delete button. **Add filter** button below. **Reset** clears all filters and preamp.
5. **Import / Export** row: Import file, Paste…, Export file, Copy.

Every edit updates the graph immediately; saving and audio follow the debounce rules in §3.

**Undo / redo:** Ctrl+Z undoes; Ctrl+Y or Ctrl+Shift+Z redoes (⌘ on macOS). Linear history, up to 50 undo steps; a new edit after undo discards the redo states. A step is one settled change (the same debounce that triggers saving), so a whole drag is one step. Pending edits are flushed before undoing. Undo/redo apply to audio immediately. History is kept in `chrome.storage.session` (survives closing the popup, cleared on browser restart); an EQ changed elsewhere (e.g. the import window) is recorded as a step when the popup opens. Shortcuts are ignored while a text/number field has focus, so the field's own undo works. Supports light and dark (`prefers-color-scheme`).

## 8. Project layout and tooling

```
mise.toml            tool versions + tasks
package.json         { "private": true, "type": "module" } — no dependencies
src/                 extension root (Load unpacked)
  manifest.json
  popup.html  popup.css  popup.js
  import.html  import.js   file-import window (see §6)
  offscreen.html  offscreen.js
  lib/eq.js          data model: limits, defaults, clamping (pure)
  lib/biquad.js      coefficients + magnitude response (pure)
  lib/eq-file.js     parse / serialize (pure)
  lib/graph.js       canvas drawing + pointer interaction
  lib/extension.js   storage + offscreen messaging shared by popup and import window
  lib/history.js     undo/redo history (pure)
  icons/             idle-*.png, active-*.png (generated by `mise run icons`)
test/
  biquad.test.js
  eq-file.test.js
  history.test.js
dist/                build output (git-ignored)
```

- `mise run test` — `node --test` (built-in runner, no deps).
- `mise run build` — zip `src/` into `dist/browseq.zip`.
- Pure modules in `src/lib/` must not touch `chrome.*` or the DOM (except `graph.js`), so they are unit-testable in Node.

## 9. Acceptance checklist

- [ ] Open popup on a YouTube tab, toggle On: audio continues, EQ audibly applied; toggle Off: original audio restored.
- [ ] +12 dB peak at 1 kHz Q 1 is visible on the graph at 1 kHz, +12 dB.
- [ ] Changing a filter between peak / low-shelf / high-shelf changes the curve and the sound; shelf Q changes the curve shape.
- [ ] Import a squiglink export and an AutoEQ `ParametricEQ.txt`: filters and preamp match the file.
- [ ] Export, re-import: identical EQ (within rounding). Exported file imports into squiglink.
- [ ] Closing the captured tab cleans up without errors; popup reopened elsewhere shows Off.
- [ ] Popup on `chrome://` page shows an error instead of failing silently.
- [ ] `mise run test` passes.
