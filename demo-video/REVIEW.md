# Review — PraditaFind Demo Video (`PraditaFind_Video_Demo.mp4`)

## Creative Calls
- Framed real live headless Chrome recordings (`1280x720`) inside a dedicated 16:9 presentation window on the right alongside timed feature explanation callout cards on the left (`1920x1080`, 30 fps) and synchronized bottom Indonesian captions (`Inter` 32 px).
- Used real stateful mock API recordings instead of mutating live Supabase data so all interactive demonstrations (No-Photo report, 400 validation rejection, Match Engine, 2-way claim reply, atomic return confirmation, Dark Mode, Email Verification, and Password Reset local preview) are deterministic and reproducible.
- Kept narration clear and brisk via Edge TTS (`id-ID-ArdiNeural`, +8% rate, normalized to -16 LUFS) with no synthetic background music (available to add later with `hyperframes auth login` + `media-use`).

## Measured & Inspected
- `npx hyperframes check --json`: `ok: true` (`0` runtime errors, `0` layout errors, `42/42` contrast checks passed, `0` craft errors/warnings on `599` samples, `0` audio errors).
- `npx hyperframes snapshot --review`: inspected `review-beats.jpg` and cut seam sheets (`review-seam-01.jpg`, `review-seam-03.jpg`); fixed initial `s01` callout tuple index and eliminated brief cut blank frames by anchoring scene headers/frames at `t=0`.
- `ffprobe` & `npx hyperframes audio` on `PraditaFind_Video_Demo.mp4`: `h264 yuv420p 1920x1080 30fps`, `aac 48kHz stereo`, `111.20s`, `14,212,233` bytes (`13.6 MB`), `warnings: []`. Sound was measured programmatically, not listened to by ear.
- Decoded frame inspection from final MP4 at `8s`, `56.5s`, and `94s`: sharp UI, readable captions, clean dark/light mode transitions, no black frames.

## Remaining / Optional Follow-Ups
- `nested_media_start_basis_ambiguous` lint warning on `#vid-s01` (`data-start="3.5"` inside `s01-intro.html`) was kept intentionally because it starts after the 3.5s opener title hold.
- Optional background music bed can be added via `npx hyperframes auth login` + `npx hyperframes media-use resolve --type bgm`.
