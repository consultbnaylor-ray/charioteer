import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { EQUIPMENT_TEXT, EQUIPMENT_TITLE } from './copy';

describe('Equipment needed? row on the programme list', () => {
  const screen = readFileSync('src/features/routines/RoutineBrowse.tsx', 'utf8');

  it('uses the approved wording', () => {
    expect(EQUIPMENT_TITLE).toBe('Equipment needed?');
    expect(EQUIPMENT_TEXT).toBe(
      'Only simple equipment needed for the more advanced strength sessions: dumbbells, a simple workout bench and a pull-up bar. Optional rowing machine and spin bike for the HIIT sessions, plus HIIT with no kit.',
    );
  });

  it('is a closed-by-default expandable row with a chevron, opening in place', () => {
    const block = screen.slice(screen.indexOf('export function EquipmentNeeded'), screen.indexOf('export function ProgrammeList'));
    expect(block).toContain('useState(false)');
    expect(block).toContain('<ExpandableRow label={EQUIPMENT_TITLE} expanded={open}');
    expect(block).toContain('{open ? <T>{EQUIPMENT_TEXT}</T> : null}');
    expect(block).toContain("alignSelf: 'stretch'");
  });

  it('sits at the top of the programme list, above the first programme', () => {
    const list = screen.slice(screen.indexOf('export function ProgrammeList'));
    expect(list.indexOf('<EquipmentNeeded />')).toBeGreaterThan(-1);
    expect(list.indexOf('<EquipmentNeeded />')).toBeLessThan(list.indexOf('catalogue.programmes.map('));
  });
});
