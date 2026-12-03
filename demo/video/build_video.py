"""
Stitches demo/video/frames/*.png into demo/video/vigil-demo.mp4 at the durations in script.md.
Run: `python3 demo/video/build_video.py` (needs ffmpeg on PATH and ffmpeg-python: `pip install ffmpeg-python`).

Builds each frame as its own short clip, then merges them two at a time (rather than all at
once) — deliberately conservative on memory, since a single giant concat filter graph can be
needlessly heavy on constrained machines.
"""
import os
import ffmpeg

HERE = os.path.dirname(os.path.abspath(__file__))
FRAMES = os.path.join(HERE, "frames")
CLIPS = os.path.join(HERE, "_clips")
OUT = os.path.join(HERE, "vigil-demo.mp4")

SEQUENCE = [
    ("01_title.png", 10),
    ("02_problem.png", 15),
    ("03_how.png", 18),
    ("04_architecture.png", 18),
    ("05_block_demo.png", 28),
    ("06_allow_demo.png", 28),
    ("07_policy.png", 16),
    ("08_rfs.png", 16),
    ("09_cta.png", 10),
]
FPS = 24


def build_clip(name, duration, out_path):
    (
        ffmpeg.input(os.path.join(FRAMES, name), loop=1, t=duration, framerate=FPS)
        .output(out_path, vcodec="libx264", pix_fmt="yuv420p", r=FPS)
        .overwrite_output()
        .run(quiet=True)
    )


def merge_two(a_path, b_path, out_path):
    a, b = ffmpeg.input(a_path).video, ffmpeg.input(b_path).video
    joined = ffmpeg.concat(a, b, v=1, a=0)
    ffmpeg.output(joined, out_path, vcodec="libx264", pix_fmt="yuv420p", r=FPS).overwrite_output().run(quiet=True)


def main():
    os.makedirs(CLIPS, exist_ok=True)
    clip_paths = []
    for i, (name, dur) in enumerate(SEQUENCE):
        out = os.path.join(CLIPS, f"clip_{i:02d}.mp4")
        build_clip(name, dur, out)
        clip_paths.append(out)
        print("built", out)

    acc = clip_paths[0]
    for i in range(1, len(clip_paths)):
        step_out = os.path.join(CLIPS, f"acc_{i:02d}.mp4")
        merge_two(acc, clip_paths[i], step_out)
        acc = step_out
        print("merged through step", i)

    os.replace(acc, OUT)
    print("wrote", OUT)


if __name__ == "__main__":
    main()
