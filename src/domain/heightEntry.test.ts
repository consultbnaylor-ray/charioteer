import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  cmFromFeetInches,
  convertHeightField,
  feetInchesFromCm,
  formatHeightCmText,
  formatHeightFtIn,
  heightReadingCm,
  prefillHeightCm,
} from './heightEntry';

describe('height entry', () => {
  it('prefills from the profile and uses Apple Health only when that is empty', () => {
    expect(prefillHeightCm(180, 170)).toBe(180);
    expect(prefillHeightCm(180.06, 170)).toBe(180.1);
    expect(prefillHeightCm(165.2, null)).toBe(165.2);
    expect(prefillHeightCm(null, 170)).toBe(170);
    expect(prefillHeightCm(undefined, 180.04)).toBe(180);
    expect(prefillHeightCm(null, null)).toBeNull();
    expect(prefillHeightCm(null, 40)).toBeNull();
    expect(prefillHeightCm(10, 180)).toBeNull();
    expect(prefillHeightCm(251, 180)).toBeNull();
  });

  it('converts feet and inches and keeps an anchored centimetre value', () => {
    expect(feetInchesFromCm(178)).toEqual({ feet: 5, inches: 10 });
    expect(formatHeightFtIn(178)).toBe("5'10");
    expect(cmFromFeetInches(5, 10)).toBe(177.8);
    expect(formatHeightCmText(178)).toBe('178');
    expect(formatHeightCmText(165.2)).toBe('165.2');
    expect(heightReadingCm('178', 'cm')).toEqual({ ok: true, cm: 178 });
    expect(heightReadingCm('178.24', 'cm')).toEqual({ ok: true, cm: 178.2 });
    expect(heightReadingCm('', 'cm', 178)).toEqual({ ok: true, cm: null });
    expect(heightReadingCm('49', 'cm').ok).toBe(false);
    expect(heightReadingCm('251', 'cm').ok).toBe(false);
    expect(heightReadingCm("5'10", 'ftin')).toEqual({ ok: true, cm: 177.8 });
    expect(heightReadingCm("5'10\"", 'ftin', 178)).toEqual({ ok: true, cm: 178 });
    expect(heightReadingCm('5 10', 'ftin', 178)).toEqual({ ok: true, cm: 178 });
    expect(heightReadingCm('5ft 10in', 'ftin', 178)).toEqual({ ok: true, cm: 178 });
    expect(heightReadingCm("5'11", 'ftin', 178)).toEqual({ ok: true, cm: 180.3 });
    expect(heightReadingCm("6'0", 'ftin')).toEqual({ ok: true, cm: 182.9 });
    expect(heightReadingCm("1'0", 'ftin').ok).toBe(false);
    expect(heightReadingCm("9'0", 'ftin').ok).toBe(false);
    expect(heightReadingCm("5'12", 'ftin').ok).toBe(false);
    expect(heightReadingCm('nope', 'ftin').ok).toBe(false);
    expect(feetInchesFromCm(182.9)).toEqual({ feet: 6, inches: 0 });
    expect(feetInchesFromCm(50)).toEqual({ feet: 1, inches: 8 });
    expect(feetInchesFromCm(250)).toEqual({ feet: 8, inches: 2 });
    const ft = convertHeightField('178', 'cm', 'ftin', 178);
    expect(ft).toBe("5'10");
    expect(convertHeightField(ft, 'ftin', 'cm', 178)).toBe('178');
    expect(convertHeightField('182.9', 'cm', 'ftin', 182.9)).toBe("6'0");
    expect(convertHeightField("6'0", 'ftin', 'cm', 182.9)).toBe('182.9');
    expect(convertHeightField('', 'cm', 'ftin', null)).toBe('');
  });

  it('puts height on the You editor and keeps a saved profile height ahead of Apple Health', () => {
    const panel = readFileSync('src/ui/WeightWaistPanel.tsx', 'utf8');
    expect(panel).toContain("label={unit === 'cm' ? 'HEIGHT (CM)' : 'HEIGHT (FT-IN)'}");
    expect(panel).toContain('label="cm"');
    expect(panel).toContain('label="ft-in"');
    expect(panel).toContain('prefillHeightCm');
    expect(panel).toContain('convertHeightField');
    expect(panel).toContain('if (!openedEmpty.current || !canSave || Platform.OS !== \'ios\') return;');
    expect(panel).toContain('setLockHealth(true)');
    expect(panel).toContain("access !== 'connected' && access !== 'prompt'");
    expect(panel).toContain('readAppleHealthBody');
    expect(panel).toContain('updateProfile({ heightCm: height.cm })');
    expect(panel).toContain('setHeightReset((token) => token + 1)');
    expect(panel).not.toContain('console.log');
    expect(panel).not.toContain('console.info');
    const card = readFileSync('src/ui/PublicProfileCard.tsx', 'utf8');
    const boardCall = card.slice(card.indexOf('profileStatBoard('), card.indexOf('mealPhotos={preview.mealPhotos}'));
    expect(boardCall).toContain('heightCm: me.heightCm');
    expect(boardCall).toContain("audience: 'owner'");
    const other = readFileSync('src/ui/CommunityProfile.tsx', 'utf8');
    expect(other).toContain("audience: 'member'");
    expect(other).not.toContain('heightCm');
  });
});
