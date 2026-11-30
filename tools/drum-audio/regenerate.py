"""Prepare the four bundled Drum Loop samples from the original VCSL WAVs."""

from pathlib import Path
import wave

import numpy as np

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / "src" / "assets" / "drums"
RATE = 44_100

# File, trim start in seconds, duration in seconds, and first-50-ms RMS target.
SOURCES = {
    "bd": ("BDrumNew_hit_v3_rr1_Sum.wav", 0, .48, .130),
    "sd": ("Snare3M_HitSN_v4_rr1_Mid.wav", .0077, .30, .104),
    "hh": ("HiHat_HitC_v3_rr1_Mid.wav", .0074, .210, .029),
    "cp": ("Clap_rr1.wav", 0, .245, .078),
}


def read_hit(path, start, duration):
    with wave.open(str(path), "rb") as source:
        if source.getsampwidth() != 2:
            raise ValueError(f"Expected 16-bit PCM: {path}")
        rate = source.getframerate()
        frames = np.frombuffer(source.readframes(source.getnframes()), "<i2")
        mono = frames.reshape(-1, source.getnchannels()).mean(axis=1) / 32768

    time = np.arange(round(duration * RATE)) / RATE
    positions = start * rate + time * rate
    return np.interp(positions, np.arange(len(mono)), mono)


def level_hit(signal, target_rms):
    signal = signal - np.mean(signal)
    fade_in = round(.0004 * RATE)
    fade_out = round(.018 * RATE)
    signal[:fade_in] *= np.linspace(0, 1, fade_in)
    signal[-fade_out:] *= np.linspace(1, 0, fade_out)

    attack = signal[:round(.050 * RATE)]
    gain = target_rms / np.sqrt(np.mean(attack ** 2))
    return signal * min(gain, .48 / np.max(np.abs(signal)))


def main():
    for sound, (filename, start, duration, target_rms) in SOURCES.items():
        signal = level_hit(read_hit(HERE / "source" / filename, start, duration), target_rms)
        with wave.open(str(ASSETS / f"{sound}.wav"), "wb") as output:
            output.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            output.writeframes(np.rint(32767 * signal).astype("<i2").tobytes())


if __name__ == "__main__":
    main()
