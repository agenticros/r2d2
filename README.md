# R2D2

A tiny Node.js CLI that synthesizes R2D2-style chirps, warbles, and beeps, then plays them at random intervals forever.

Uses macOS `afplay` and Node's standard library only — no npm dependencies.

Licensed under the [Apache License 2.0](LICENSE).

## Requirements

- Node.js 18+
- macOS (`afplay`)

## Usage

```bash
npm start
```

Idle sounds play with a random delay between them. Press any key for an immediate excited chirp (skips the wait). Press Ctrl+C to stop.

Sounds are generated in memory, written to a temp WAV, played, then deleted. Pitch, gesture type, and gaps between sounds are randomized each cycle.
