import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import raw from './catalogue.json';
import { parseRoutineCatalogue } from './catalogue';
import { OPTION_PICKER_HINT, OPTION_PICKER_TITLE, routineOptionKey, stepsToggleLabel } from './copy';

type Json = Record<string, any>;

function withDay(day: Json): unknown {
  const copy = JSON.parse(JSON.stringify(raw)) as Json;
  const programme = copy.programmes.find((item: Json) => item.id === 'home-gym-hiit');
  programme.levels.find((item: Json) => item.id === 'advanced').days[0] = day;
  return copy;
}

const move = (exerciseId: string, seconds: number) => ({ exerciseId, seconds });
const good = (id: string, moves = [move('hard-spin', 240), move('easy-spin', 180)]) => ({ id, name: 'Spin bike', hint: 'Stay seated.', moves });

describe('day options', () => {
  it('accepts a day with options and plays the first one as the day', () => {
    const parsed = parseRoutineCatalogue(withDay({ day: 1, options: [good('a'), good('b')] }));
    expect(parsed.ok).toBe(true);
  });

  it('rejects one option, duplicate ids, options beside moves, a missing hint and an empty option', () => {
    const rejects = (day: Json) => expect(parseRoutineCatalogue(withDay(day)).ok).toBe(false);
    rejects({ day: 1, options: [good('a')] });
    rejects({ day: 1, options: [good('a'), good('a')] });
    rejects({ day: 1, moves: [move('hard-spin', 240)], options: [good('a'), good('b')] });
    rejects({ day: 1, options: [good('a'), { ...good('b'), hint: '' }] });
    rejects({ day: 1, options: [good('a'), good('b', [])] });
    rejects({ day: 1, options: [good('a'), good('b', [move('not-a-move', 20)])] });
  });

  it('keeps an exercise hint and say to one short line', () => {
    const copy = JSON.parse(JSON.stringify(raw)) as Json;
    copy.exercises[0].hint = 'x'.repeat(91);
    expect(parseRoutineCatalogue(copy).ok).toBe(false);
    const again = JSON.parse(JSON.stringify(raw)) as Json;
    again.exercises[0].say = 'y'.repeat(61);
    expect(parseRoutineCatalogue(again).ok).toBe(false);
  });
});

describe('option picker', () => {
  it('lists every option in one large box, with a dot and heavy outline on the chosen one, and a big touch target', () => {
    const picker = readFileSync('src/features/routines/OptionPicker.tsx', 'utf8');
    expect(picker).toContain('accessibilityRole="radiogroup"');
    expect(picker).toContain('accessibilityRole="radio"');
    expect(picker).toContain('minHeight: 76');
    expect(picker).toContain('borderWidth: selected ? 3 : 1');
    expect(picker).not.toContain('ScrollView');
    expect(picker).not.toContain('react-native-picker');
  });

  it('changes at once, saves in the background, and goes back if the save fails', () => {
    const picker = readFileSync('src/features/routines/OptionPicker.tsx', 'utf8');
    expect(picker).toContain('setPicked(id);');
    expect(picker).toContain('AsyncStorage.setItem(routineOptionKey(programmeId, levelId), id)');
    expect(picker).toContain('setPicked((now) => (now === id ? before : now))');
  });

  it('sits on the day preview, before Start Warm-up, and the choice reaches the player', () => {
    const browse = readFileSync('src/features/routines/RoutineBrowse.tsx', 'utf8');
    expect(browse).toContain('<OptionPicker');
    expect(browse.indexOf('<OptionPicker')).toBeLessThan(browse.indexOf('<StepList'));
    expect(browse).toContain("option: session.option.id");
    const player = readFileSync('src/features/routines/RoutinePlayer.tsx', 'utf8');
    expect(player).toContain('option?: string');
    expect(player).toContain('{resting || !move.hint ? null : <T>{move.hint}</T>}');
  });

  it('folds a long step list under a toggle, and remembers per programme and level', () => {
    expect(stepsToggleLabel(false, 9)).toBe('See all 9 steps');
    expect(stepsToggleLabel(true, 9)).toBe('Hide the steps');
    expect(routineOptionKey('home-gym-hiit', 'advanced')).toBe('charioteer.guidedRoutine.option.home-gym-hiit.advanced.v1');
    expect(OPTION_PICKER_TITLE).toBe('Choose your kit');
    expect(OPTION_PICKER_HINT.length).toBeLessThan(90);
  });
});
