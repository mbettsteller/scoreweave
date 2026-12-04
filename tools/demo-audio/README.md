# Instrument demo stem sources

Run `python3 tools/demo-audio/regenerate.py` with NumPy installed. It writes the piano Melody and the bass and percussion Accompaniment to `src/assets/`. Both stems are mono signed 16-bit PCM with exactly 189,000 frames at 22,050 Hz. Keep the Melody's onsets and gates in sync with [the browser score](../../src/instrument-demo-score.ts) when editing the arrangement.

The checked-in `piano-c4.wav` is the prepared input from Alexander Holm's *Salamander Grand Piano V3* C4 velocity-8 recording under CC BY 3.0. Staffweave converted it to 22,050 Hz mono, cropped it to 0.9 seconds, applied a 120 ms fade starting at 0.78 seconds, and padded it to one second. The Accompaniment is original Staffweave synthesis. [Pinned recording](https://github.com/felixroos/dough-samples/blob/9eacfc86ec4393e68a463ff52b01c19cfaa77f38/piano/C4v8.mp3) · [Upstream attribution](https://github.com/felixroos/dough-samples/tree/9eacfc86ec4393e68a463ff52b01c19cfaa77f38) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)

The lessons reuse `piano-c4.wav` and add the other four sample roots in the [pinned Strudel piano map](https://raw.githubusercontent.com/felixroos/dough-samples/9eacfc86ec4393e68a463ff52b01c19cfaa77f38/piano.json) from C4 through C5. To reproduce the four added WAV files, use the pinned `Ds4v8.mp3`, `Fs4v8.mp3`, `A4v8.mp3` and `C5v8.mp3` recordings and apply the same preparation. For example, from the repository root:

```sh
ffmpeg -i Ds4v8.mp3 \
  -af 'aresample=22050,aformat=channel_layouts=mono,atrim=duration=0.9,afade=t=out:st=0.78:d=0.12,apad=whole_dur=1' \
  -map_metadata -1 -bitexact src/assets/piano-ds4.wav
```

Verified with Python 3.14.10 and NumPy 2.4.6. The generated files match these SHA-256 digests.

```text
24617c7a3c09b95c67b672a1f59d8c65e1eb1e9fe27890877f9c3785e00a5929  demo-piano.wav
a8e3aa128fc79c244e9ee8e9cb2dc3eb924039f363ba7f878cc9c73793b1af1d  demo-accompaniment.wav
```
