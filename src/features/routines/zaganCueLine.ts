export type ZaganLineManifest = {
  lines: Record<string, readonly string[]>;
};

/**
 * Clips for one spoken line, in order.
 * Null when the line is missing or any clip id is not bundled, so the caller
 * speaks the whole line with the iPhone voice instead.
 */
export function zaganCueClips(
  line: string,
  manifest: ZaganLineManifest,
  available: ReadonlySet<string>,
): readonly string[] | null {
  const clips = manifest.lines[line];
  if (!clips || clips.length === 0) return null;
  if (clips.some((id) => !available.has(id))) return null;
  return clips;
}
