# Guided routines Zagan clips

Regenerate after a catalogue change (needs XAI_API_KEY; only missing clips are requested):

1. `npx tsx enum.mts` writes steps.json with every step's spokenCue parts.
2. `python3 gen.py` records each name / set / dose clip with xAI TTS (a name / set / dose / say clip each; voice zagan, en, speed 0.9, wav 48 kHz, the same settings as the Wim Hof clips) and encodes to m4a with the shared ../zagan-audio/encode.py (50 ms lead-in, the whole ending kept, ~-16 LUFS, 0.5 s of silence appended, AAC mono 48 kHz 96 kbps). corr.json holds small per-clip gain nudges.
3. `python3 manifest.py` writes zaganCueManifest.json and asserts every line equals its clips joined by spaces.
4. Copy m4a/*.m4a to assets/audio/routines-zagan/ and regenerate src/features/routines/zaganCueSources.ts.
5. Run `python3 scripts/zagan-audio/check_tails.py` from the repo root. It rewrites assets/audio/voice-tails.json and fails if any clip has under 0.3 s of quiet tail or an ending that stops dead; voiceTails.test.ts checks the JSON matches the files.

To re-encode existing clips from their raw takes without new TTS: `python3 ../zagan-audio/encode.py raw m4a corr.json`.

A move can carry a `say` line (a pacing reminder). It is spoken after the dose, as its own clip.

Times of a minute or more are spoken as minutes ("4 minutes."), as in spokenCue. Check new clips with xAI speech-to-text (POST /v1/stt, grok-voice-transcribe-2.0) and compare with the text.
