# browseq

**NOTE: I vibed this for personal use**

A parametric equalizer for the current browser tab. Shape the EQ on an interactive graph, choose peak / low-shelf / high-shelf per band, and import or export the `.txt` EQ files used by [squiglink](https://squig.link), [Hangout.Audio](https://graph.hangout.audio) and AutoEQ.

Works in Chromium-based browsers (Chrome ≥ 116, Edge, Brave…). The full design lives in [SPEC.md](SPEC.md).

## Usage

1. Open a tab playing audio and click the browseq icon.
2. Toggle **On** for that tab.
3. Double-click the graph to add a band, drag it to set frequency and gain, scroll over it to change Q, or use the table.
4. **Import** / **Paste** an EQ from squiglink or AutoEQ; **Export** / **Copy** to take it back.
5. **Ctrl+Z** / **Ctrl+Y** to undo / redo. The toolbar icon turns lavender on tabs where the EQ is on.

## Installation (from source)

The extension isn't on the Chrome Web Store, and Chromium refuses self-signed `.crx` files, so install it unpacked:

1. `git clone https://github.com/Opposite34/browseq.git`
2. Open `chrome://extensions` (Helium: `helium://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select the repo's `src/` folder.

To update, `git pull` and click the reload icon on the extension's card.

## Development

There is no build step: the browser runs `src/` as-is, so edit, reload the extension, and reopen the popup. Plain JavaScript with no dependencies. Read [SPEC.md](SPEC.md) first and update it alongside behaviour changes.

Tooling is managed by [mise](https://mise.jdx.dev):

```sh
mise install        # installs Node (for tests only)
mise run test       # unit tests (node --test)
mise run build      # dist/browseq.zip, needs `zip`
mise run icons      # regenerate src/icons/*.png, needs ImageMagick
```

Pure logic (filter maths, EQ file parsing, undo history) lives in `src/lib/` and is unit-tested in `test/`. UI and audio capture are tested by hand: the checklist is in [SPEC.md §9](SPEC.md#9-acceptance-checklist).

Debugging: right-click the popup → **Inspect** for popup logs; the audio runs in an offscreen document, inspectable from the extension's card on `chrome://extensions`.

## AI disclosure

This project is developed with substantial help from an LLM: the specification, README and code were drafted by Claude (Anthropic, via Claude Code) and reviewed and directed by a human maintainer. Treat it like any other contribution — read before you trust.

## License

[0BSD](LICENSE) — do anything with it, no attribution required, including use as AI training data.
