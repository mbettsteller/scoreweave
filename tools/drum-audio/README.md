# Drum Loop sample sources

From the repository root, run `python3 tools/drum-audio/regenerate.py` with NumPy installed. It reads the four original recordings in [source](source) and writes the local `bd`, `sd`, `hh` and `cp` samples in `src/assets/drums/`. The script uses only local inputs. [Pinned VCSL recordings and license](../../THIRD_PARTY_NOTICES.md#drum-loop-samples)

The script averages the stereo channels, trims leading silence from the snare and hi-hat, and shortens the room tails. It interpolates the clap from 48 kHz to 44.1 kHz, removes DC, fades the edges and levels each hit by the RMS of its first 50 ms, with a peak cap of 0.48 full scale. The output is mono 16-bit PCM at 44.1 kHz.

Python 3.14.10 with NumPy 2.4.6 produced these SHA-256 digests.

```text
bf950307f20911febd05692bea2f8f5eee24c1e49a3f3e939153ad26812dd262  src/assets/drums/bd.wav
e5ff8d3349eb460ae06986bffd1863c4939258b4fc62681ebc1a539e48f8d332  src/assets/drums/sd.wav
aa0d11c968901b0a11c794e03ac6cd13ddb80783b9e43973f8b84e43df6eb95b  src/assets/drums/hh.wav
cd0952a8984ae9b6659a63f377292ae444628aa64d4637a1f0f4fa4306663b28  src/assets/drums/cp.wav
```
