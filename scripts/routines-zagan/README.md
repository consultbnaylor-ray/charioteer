# Guided routines Zagan clips

Regenerate after a catalogue change (needs XAI_API_KEY; only missing clips are requested):

1. `npx tsx enum.mts` writes steps.json with every step's spokenCue parts.
2. `python3 gen.py` records each name / set / dose clip with xAI TTS (a name / set / dose / say clip each; voice zagan, en, speed 0.9, wav 48 kHz, the same settings as the Wim Hof clips) and encodes to m4a (trim, ~-16 LUFS, 350 ms tail, AAC mono 48 kHz 96 kbps). corr.json holds small per-clip gain nudges.
3. `python3 manifest.py` writes zaganCueManifest.json and asserts every line equals its clips joined by spaces.
4. Copy m4a/*.m4a to assets/audio/routines-zagan/ and regenerate src/features/routines/zaganCueSources.ts.

A move can carry a `say` line (a pacing reminder). It is spoken after the dose, as its own clip.

Times of a minute or more are spoken as minutes ("4 minutes."), as in spokenCue. Check new clips with xAI speech-to-text (POST /v1/stt, grok-voice-transcribe-2.0) and compare with the text.
