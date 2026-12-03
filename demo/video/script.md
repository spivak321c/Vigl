# Demo video — shot list (2:39, under the 3:00 limit)

This is the exact shot list the shipped `vigil-demo.mp4` was assembled from (`frames/*.png`,
stitched with ffmpeg per the durations below). Captions are baked into each frame and mirrored
in `vigil-demo.srt`. To re-record with real narration audio instead, read each caption aloud
over its frame and keep the two screen-recording beats (06, 07) — those two segments show the
actual CLI output of `npm run demo:risky` / `npm run demo:safe`, not a mockup.

| # | Time | Frame | Beat |
|---|---|---|---|
| 1 | 0:00–0:10 | `01_title.png` | Title: Vigil, one-line pitch, hackathon track |
| 2 | 0:10–0:25 | `02_problem.png` | The problem: agents sign faster than anyone checks |
| 3 | 0:25–0:43 | `03_how.png` | The 5 checks, each with its real data source |
| 4 | 0:43–1:01 | `04_architecture.png` | Agent → `vigil_check_trade` → Coingecko + Solana RPC → verdict |
| 5 | 1:01–1:29 | `05_block_demo.png` | **Real CLI output**: `npm run demo:risky` → BLOCK, 4 reasons |
| 6 | 1:29–1:57 | `06_allow_demo.png` | **Real CLI output**: `npm run demo:safe` → ALLOW, signs on devnet |
| 7 | 1:57–2:13 | `07_policy.png` | Policy thresholds as real config values |
| 8 | 2:13–2:29 | `08_rfs.png` | Alignment with Solana's "Security for the agentic age" RFS |
| 9 | 2:29–2:39 | `09_cta.png` | CTA: clone, install, run |

Rebuild it yourself:

```bash
cd demo/video
python3 build_frames.py   # regenerates frames/*.png from the real screenshots in docs/
python3 build_video.py    # stitches frames/*.png into vigil-demo.mp4 at the durations above
```
