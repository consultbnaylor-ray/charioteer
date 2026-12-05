# Meditation music: source and licensing

## Tracks in the app

| id | Title | File | Length | Source |
| --- | --- | --- | --- | --- |
| `tribal-warrior` | Tribal Warrior | `assets/audio/meditation/tribal-warrior.m4a` | 5:00.6 | Made by Ben in Suno, supplied 27 Nov 2026 (Suno id `ae82f4db-dd3c-46ef-9193-6b1f7606b9b7`, created 2026-11-27 22:12 GMT). Previously listed as Calm Waters (`calm-waters`). |
| `achieving-your-goal` | Achieving Your Goal | `assets/audio/meditation/achieving-your-goal.m4a` | 4:06.26 | Made by Ben in Suno, supplied 28 Nov 2026 (Suno id `44134fcd-b9c2-4f87-ae0d-b212c117b417`, created 2026-11-28 16:47 GMT). |
| `deep-jungle-reflection` | Deep Jungle Reflection | `assets/audio/meditation/deep-jungle-reflection.m4a` | 4:21.28 | Made by Ben in Suno, supplied 28 Nov 2026 (Suno id `dd3a8695-4aa3-49f6-98cc-6797f1be8910`, created 2026-11-28 17:07 GMT). |
| `lake-sunrise` | Lake Sunrise | `assets/audio/meditation/lake-sunrise.m4a` | 3:53.28 | Made by Ben in Suno, supplied 30 Nov 2026 (Suno id `3da74235-9f32-4b02-bb74-74b51e61a788`, created 2026-11-30 07:24 GMT). |
| `midnight-embers` | Midnight Embers | `assets/audio/meditation/midnight-embers.m4a` | 4:04.28 | Suno-generated, provided by Ben Naylor on 2 Dec 2026, cleared for commercial use (Suno song id TBC). |

Ben named the first track Tribal Warrior on 28 Nov 2026. The Suno file carried no title, only "made with suno". The bundled file and id were renamed from `calm-waters` to `tribal-warrior`; the audio is unchanged. The app does not persist a chosen track id, so no saved-choice mapping is needed.

## Licence

- Suno only grants commercial use (including use inside an app sold or offered on the App Store, and in-app subscriptions) for songs **made while on a paid Suno plan** (Pro or Premier). Songs made on the free plan are for non-commercial use only, and upgrading later does not cover songs made before the upgrade.
- IronFire is a commercial app with paid tiers, so every bundled track must have been generated on a paid plan.
- **Confirmed 28 Nov 2026:** Ben confirmed that his Suno subscription includes commercial licensing for all bundled tracks (`tribal-warrior`, `achieving-your-goal`, and `deep-jungle-reflection`).
- **Ben to confirm:** `lake-sunrise` (made 30 Nov 2026) is covered by the same paid Suno subscription.
- Keep the Suno song ids above as the record. Re-check Suno's current terms at submission time, as they can change.

## How the file was prepared (27 Nov 2026)

From the 48 kHz stereo WAV (55 MB, 5:01.2): trimmed the 0.54 s of silence at the start, lowered the level by 5 dB (integrated loudness −12.9 → −18 LUFS, so it sits under the breathing cues), added a 0.5 s safety fade at each end, and encoded AAC 112 kbps stereo 48 kHz in an .m4a with no metadata other than the title. Result: 4.35 MB, 5:00.6.

The track already fades in over its first 5 s and out over its last 6 s, so the loop point is quiet and a tiny gap from the player looping is not heard. The app loops the file at runtime for 10 minutes, the length of a breathing exercise, or nonstop. No longer file is baked.

## How Achieving Your Goal was prepared (28 Nov 2026)

From the 48 kHz stereo WAV (45.1 MB, 4:06.50): trimmed the 0.25 s of silence at the start, lowered the level by 1.6 dB (integrated loudness −16.4 → −18.1 LUFS, so it sits under the breathing cues), added a 0.5 s safety fade at each end, and encoded AAC 112 kbps stereo 48 kHz in an .m4a with no metadata other than the title. Result: 3.51 MB, 4:06.26.

The track already fades in over its first 5 s and out over its last 6 s, so the loop point is quiet and a tiny gap from the player looping is not heard. As with Tribal Warrior, the app loops the file at runtime for 10 minutes, the length of a breathing exercise, or nonstop. No longer file is baked.

## How Deep Jungle Reflection was prepared (28 Nov 2026)

From the 48 kHz stereo WAV (48.0 MB, 4:22.25): trimmed the 0.97 s of silence at the start, lowered the level by 2.2 dB (integrated loudness −15.8 → −18.0 LUFS, so it sits under the breathing cues), added a 0.5 s safety fade at each end, and encoded AAC 112 kbps stereo 48 kHz in an .m4a with no metadata other than the title. Result: 3.74 MB, 4:21.28.

The start builds gradually. The end drops in the last second, and the 0.5 s safety fades bring both ends to silence, so the loop point is quiet. As with the other tracks, the app loops the file at runtime for 10 minutes, the length of a breathing exercise, or nonstop. No longer file is baked.

## How Lake Sunrise was prepared (30 Nov 2026)

From the 48 kHz stereo WAV (44.8 MB, 3:53.53): trimmed the 0.25 s of silence at the start, lowered the level by 3.8 dB (integrated loudness −14.2 → −18.0 LUFS, so it sits under the breathing cues), added a 0.5 s safety fade at each end, and encoded AAC 112 kbps stereo 48 kHz in an .m4a with no metadata other than the title. Result: 3.33 MB, 3:53.28.

The track already fades in over its first 3 s and out over its last 4 s, so the loop point is quiet. As with the other tracks, the app loops the file at runtime for 10 minutes, the length of a breathing exercise, or nonstop. No longer file is baked.

## How Midnight Embers was prepared (2 Dec 2026)

Normalised to −18 LUFS, 1.5 s fade in, 0.5 s safety fade out, AAC 112 kbps. Result: 3.48 MB, 4:04.28.

## Adding another track

1. Encode to `.m4a` AAC 96–128 kbps stereo, under 5 MB, into `assets/audio/meditation/`.
2. Add a row to `MEDITATION_TRACKS` in `src/domain/meditationTracks.ts` (id, title, file, durationMs).
3. Add its `require` to `src/audio/meditationSources.ts` under the same id.
4. Add a row to the table above with its source and licence status.

## Privacy

Music is bundled inside the app and plays offline. Nothing is downloaded, sent or recorded, so there is no change to the privacy policy or the App Store privacy labels.
