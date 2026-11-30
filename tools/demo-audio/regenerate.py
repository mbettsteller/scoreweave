from pathlib import Path
import wave

import numpy as np

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / "src" / "assets"
RATE = 22_050
BEAT = 60 / 112
LOOP_BEATS = 16

# Onset in beats, semitones from C4, and sounding gate in beats.
MELODY = (
    (0, 0, .58), (.75, 4, .22), (1, 7, .7), (2, 7, .4), (2.5, 5, .4), (3, 4, .78),
    (4, 2, .7), (5, 5, .42), (5.5, 4, .42), (6, 2, 1),
    (8, 0, .58), (8.75, 4, .22), (9, 7, .7), (10, 9, .4), (10.5, 7, .4), (11, 5, .78),
    (12, 4, .7), (13, 2, .7), (14, 0, 1.5),
)
BASS = ((0, 0), (1.5, 7), (2, 0), (4, 7), (6, 7), (8, 0), (10, 5), (12, 7), (14, 0))


def time(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def fade_out(t, seconds):
    return np.clip((t[-1] - t) / seconds, 0, 1)


def mix(track, beat, event):
    onset = round(beat * BEAT * RATE)
    track[onset:onset + len(event)] += event


def write_stem(name, signal):
    with wave.open(str(ASSETS / name), "wb") as output:
        output.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        output.writeframes((32767 * signal).astype("<i2").tobytes())


def main():
    with wave.open(str(HERE / "piano-c4.wav"), "rb") as recording:
        source = np.frombuffer(recording.readframes(RATE), "<i2").astype(float) / 32768

    piano = np.zeros(round(LOOP_BEATS * BEAT * RATE))
    accompaniment = np.zeros_like(piano)

    for onset, semitones, gate in MELODY:
        t = time(gate * BEAT)
        pitched = np.interp(t * RATE * 2 ** (semitones / 12), np.arange(len(source)), source, right=0)
        mix(piano, onset, pitched * fade_out(t, .045))

    rng = np.random.default_rng(12)
    for beat in range(LOOP_BEATS):
        if beat % 2 == 0:
            t = time(.18)
            kick = .15 * np.exp(-25 * t) * np.sin(2 * np.pi * (52 * t + 1.9 * (1 - np.exp(-38 * t))))
            mix(accompaniment, beat, kick)
        else:
            t = time(.09)
            noise = rng.standard_normal(len(t))
            snare = .04 * np.r_[0, np.diff(noise)] * np.exp(-44 * t)
            mix(accompaniment, beat, snare)

    for onset, semitones in BASS:
        t = time(.64 * BEAT)
        frequency = 130.8128 * 2 ** (semitones / 12)
        harmonics = np.sin(2 * np.pi * frequency * t) + .25 * np.sin(4 * np.pi * frequency * t)
        bass = .14 * harmonics * np.minimum(t / .008, 1) * np.exp(-8 * t) * fade_out(t, .04)
        mix(accompaniment, onset, bass)

    piano_gain = .66 / np.max(np.abs(piano))
    normalized_piano = piano * piano_gain
    gain = .87 / max(np.max(abs(normalized_piano + accompaniment)), np.max(abs(normalized_piano)))
    write_stem("demo-piano.wav", piano * (piano_gain * gain))
    write_stem("demo-accompaniment.wav", accompaniment * gain)


if __name__ == "__main__":
    main()
