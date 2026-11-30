# browseq

A parametric equalizer for the current browser tab. Shape the EQ on an interactive graph, choose peak / low-shelf / high-shelf per band, and import or export the `.txt` EQ files used by [squiglink](https://squig.link), [Hangout.Audio](https://graph.hangout.audio) and AutoEQ.

Works in Chromium-based browsers (Chrome ≥ 116, Edge, Brave…). The full design lives in [SPEC.md](SPEC.md).

## Usage

1. Open a tab playing audio and click the browseq icon.
2. Toggle **On** for that tab.
3. Double-click the graph to add a band, drag it to set frequency and gain, scroll over it to change Q, or use the table.
4. **Import** / **Paste** an EQ from squiglink or AutoEQ; **Export** / **Copy** to take it back.

## Development

Requires [mise](https://mise.jdx.dev) and `zip`.

```sh
mise install        # installs Node
mise run test       # unit tests
mise run build      # dist/browseq.zip
```

To run it: open `chrome://extensions`, enable Developer mode, **Load unpacked**, select `src/`. Reload the extension after changes.

## AI disclosure

This project is developed with substantial help from an LLM: the specification, README and code were drafted by Claude (Anthropic, via Claude Code) and reviewed and directed by a human maintainer. Treat it like any other contribution — read before you trust.

## License

[0BSD](LICENSE) — do anything with it, no attribution required, including use as AI training data.
