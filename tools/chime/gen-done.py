#!/usr/bin/env python3
"""生成完成音 /tmp/dengxian-done.wav。

正式完成音就是预览 1：明快六音 1 2 3 5 6 1（1 = C，高八度），约 1.20 秒，末音 C5 523.25 Hz。
无参数运行会把这一版写到正式路径。--preview 只写预览文件，不覆盖正式音。

  python3 tools/chime/gen-done.py
  python3 tools/chime/gen-done.py --preview 1
  python3 tools/chime/gen-done.py --preview 2
  python3 tools/chime/gen-done.py --preview 3
  python3 tools/chime/gen-done.py --lively
"""
import argparse
import math
import os
import struct
import wave

SR = 22050
OUT = "/tmp/dengxian-done.wav"
OFFICIAL = 1


def lowpass_coeff(cutoff, sr):
    cutoff = max(40.0, cutoff)
    return 1.0 - math.exp(-2.0 * math.pi * cutoff / sr)


# 预览都停在 1760 Hz 以下，末段仍收低通，避免再拖出尖尾。
PREVIEWS = {
    1: {
        "out": "/tmp/chime-v1.wav",
        "length": 1.20,
        "tail_start": 0.82,
        "tail_from": 2200.0,
        "tail_to": 1400.0,
        "notes": (
            (0.02, 523.25, 18.0, 0.20, 0.34),
            (0.14, 587.33, 18.0, 0.20, 0.34),
            (0.26, 659.25, 18.0, 0.20, 0.34),
            (0.38, 783.99, 18.0, 0.20, 0.32),
            (0.50, 880.00, 18.0, 0.20, 0.32),
            (0.62, 523.25, 18.0, 0.20, 0.30),
        ),
    },
    2: {
        "out": "/tmp/chime-v2.wav",
        "length": 1.85,
        "tail_start": 1.45,
        "tail_from": 2200.0,
        "tail_to": 1400.0,
        "notes": (
            (0.04, 392.00, 28.0, 0.09, 0.40),
            (0.16, 493.88, 28.0, 0.09, 0.36),
            (0.40, 587.33, 26.0, 0.10, 0.38),
            (0.58, 392.00, 28.0, 0.08, 0.34),
            (0.78, 659.25, 26.0, 0.09, 0.36),
            (0.96, 783.99, 26.0, 0.09, 0.34),
            (1.20, 493.88, 28.0, 0.08, 0.32),
            (1.34, 880.00, 24.0, 0.10, 0.30),
            (1.52, 1174.66, 22.0, 0.16, 0.28),
        ),
    },
    3: {
        "out": "/tmp/chime-v3.wav",
        "length": 2.55,
        "tail_start": 2.05,
        "tail_from": 2400.0,
        "tail_to": 1400.0,
        "notes": (
            (0.06, 523.25, 7.0, 0.28, 0.32),
            (0.28, 659.25, 7.0, 0.28, 0.32),
            (0.50, 783.99, 7.0, 0.28, 0.32),
            (0.72, 659.25, 8.0, 0.24, 0.28),
            (0.98, 783.99, 7.0, 0.26, 0.30),
            (1.20, 880.00, 7.5, 0.26, 0.30),
            (1.42, 783.99, 8.0, 0.24, 0.28),
            (1.64, 659.25, 8.0, 0.22, 0.26),
            (1.92, 1046.50, 18.0, 0.12, 0.26),
            (2.02, 1174.66, 18.0, 0.12, 0.26),
            (2.12, 1318.51, 18.0, 0.12, 0.24),
            (2.22, 1567.98, 22.0, 0.20, 0.24),
        ),
    },
}


def synth(notes, length):
    n = int(SR * length)
    samples = [0.0] * n
    for start, freq, decay, dur, gain in notes:
        n0 = int(start * SR)
        count = int(dur * SR)
        for i in range(count):
            if n0 + i >= n:
                break
            t = i / SR
            samples[n0 + i] += math.sin(2.0 * math.pi * freq * t) * math.exp(-t * decay) * gain
    return samples


def shape_tail(samples, tail_start, tail_from, tail_to):
    state = 0.0
    tail0 = int(tail_start * SR)
    span = max(1, len(samples) - tail0)
    for i, sample in enumerate(samples):
        if i < tail0:
            state = sample
            continue
        blend = (i - tail0) / span
        cutoff = tail_from + (tail_to - tail_from) * blend
        coeff = lowpass_coeff(cutoff, SR)
        state += coeff * (sample - state)
        samples[i] = state
    return samples


def write_wav(path, samples):
    peak = max(abs(s) for s in samples) or 1.0
    frames = b"".join(
        struct.pack("<h", max(-32767, min(32767, int(s / peak * 28000))))
        for s in samples
    )
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with wave.open(path, "w") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(SR)
        handle.writeframes(frames)


def render(index):
    spec = PREVIEWS[index]
    samples = synth(spec["notes"], spec["length"])
    shape_tail(samples, spec["tail_start"], spec["tail_from"], spec["tail_to"])
    return samples


def write_preview(index):
    write_wav(PREVIEWS[index]["out"], render(index))
    print(PREVIEWS[index]["out"])


# 明快六音。末音都落在现行完成音的起音 C5（523.25 Hz）。六音等长。
# 数字谱 1 = C：上面一点是高八度，两点再高八度。
LIVELY = {
    1: {
        "out": "/tmp/dengxian-done-v1.wav",
        "length": 1.20,
        "tail_start": 0.82,
        "tail_from": 2200.0,
        "tail_to": 1400.0,
        "notes": (
            (0.02, 523.25, 18.0, 0.20, 0.34),
            (0.14, 659.25, 18.0, 0.20, 0.34),
            (0.26, 783.99, 18.0, 0.20, 0.34),
            (0.38, 1046.50, 18.0, 0.20, 0.32),
            (0.50, 783.99, 18.0, 0.20, 0.32),
            (0.62, 523.25, 18.0, 0.20, 0.30),
        ),
    },
    2: {
        "out": "/tmp/dengxian-done-v2.wav",
        "length": 1.20,
        "tail_start": 0.82,
        "tail_from": 2200.0,
        "tail_to": 1400.0,
        "notes": (
            (0.02, 523.25, 18.0, 0.20, 0.34),
            (0.14, 587.33, 18.0, 0.20, 0.34),
            (0.26, 659.25, 18.0, 0.20, 0.34),
            (0.38, 783.99, 18.0, 0.20, 0.32),
            (0.50, 880.00, 18.0, 0.20, 0.32),
            (0.62, 523.25, 18.0, 0.20, 0.30),
        ),
    },
    3: {
        "out": "/tmp/dengxian-done-v3.wav",
        "length": 1.20,
        "tail_start": 0.82,
        "tail_from": 2200.0,
        "tail_to": 1400.0,
        "notes": (
            (0.02, 523.25, 18.0, 0.20, 0.34),
            (0.14, 783.99, 18.0, 0.20, 0.34),
            (0.26, 880.00, 18.0, 0.20, 0.34),
            (0.38, 659.25, 18.0, 0.20, 0.32),
            (0.50, 783.99, 18.0, 0.20, 0.32),
            (0.62, 523.25, 18.0, 0.20, 0.30),
        ),
    },
}


def render_lively(index):
    spec = LIVELY[index]
    samples = synth(spec["notes"], spec["length"])
    shape_tail(samples, spec["tail_start"], spec["tail_from"], spec["tail_to"])
    return samples


def write_lively():
    for index in (1, 2, 3):
        path = LIVELY[index]["out"]
        write_wav(path, render_lively(index))
        print(path)


def main():
    parser = argparse.ArgumentParser(description="生成完成音，或三版预览")
    parser.add_argument("--preview", type=int, choices=(1, 2, 3), help="只写预览，不覆盖正式完成音")
    parser.add_argument("--lively", action="store_true", help="写出三版明快六音，不覆盖正式完成音")
    args = parser.parse_args()
    if args.lively:
        write_lively()
        return
    if args.preview is not None:
        write_preview(args.preview)
        return

    write_wav(OUT, render(OFFICIAL))
    print(OUT)


if __name__ == "__main__":
    main()
