import { writeFileSync } from 'node:fs';
import { parseRoutineCatalogue, findRoutineSession, playableSteps, spokenCue } from '../../src/features/routines/catalogue';
import raw from '../../src/features/routines/catalogue.json';
const p = parseRoutineCatalogue(raw as unknown);
if (!p.ok) { console.error(p.errors); process.exit(1); }
const cat = p.catalogue;
const cues = new Set<string>(); const steps:any[]=[];
for (const prog of cat.programmes) for (const lvl of prog.levels) for (const d of lvl.days) for (const opt of (d.options ?? [null])) {
  const s = findRoutineSession(cat, prog.id, lvl.id, d.day, opt?.id); if (!s) { console.error('missing', prog.id, lvl.id, d.day); continue; }
  for (const st of playableSteps(s)) { const c = spokenCue(st); cues.add(c); steps.push({c, say: st.say, name: st.name, setIndex: st.setIndex, setCount: st.setCount, reps: st.reps, repsMax: st.repsMax, seconds: st.seconds, hold: st.holdSeconds, perSide: st.perSide}); }
}
writeFileSync('steps.json', JSON.stringify(steps));
console.log('unique full cues', cues.size);
const names = new Set(steps.map(s=>s.name)); console.log('names', names.size, [...names].join(' | '));
const sets = new Set(steps.filter(s=>s.setCount>1).map(s=>`Set ${s.setIndex+1} of ${s.setCount}.`)); console.log('sets', [...sets].sort().join(' '));
const doses = new Set(steps.map(s=> s.seconds!=null ? `${(s.seconds>=60&&s.seconds%60===0)?(s.seconds===60?'1 minute':`${s.seconds/60} minutes`):`${s.seconds} seconds`}${s.perSide?' each side':''}.` : s.reps!=null && s.repsMax ? `${s.reps} to ${s.repsMax} reps.` : s.reps!=null ? `${s.reps} reps.${s.hold?` Hold ${s.hold} seconds.`:''}` : '(none)'));
console.log('doses', doses.size, [...doses].sort().join(' | '));
