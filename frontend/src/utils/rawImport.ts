import type { KeyEntry } from '../types/rawImport';
import type { QuestionType, Subject } from '../types/exam';

export const originalNumber = (id: string) => {
  const match = id.match(/(\d+)([A-Za-z]?)$/);
  return match ? String(Number(match[1])) + match[2].toUpperCase() : id;
};
type KeyTarget = { id: string; number: string; subject: Subject; type: QuestionType; options: string[] };
export function matchKeyEntries(targets: KeyTarget[], entries: KeyEntry[]) {
  const proposals: Record<string, string> = {};
  const warnings: string[] = [];
  const conflicted = new Set<string>();
  for (const entry of entries) {
    const candidates = targets.filter(q => originalNumber(q.number) === originalNumber(entry.number) && (!entry.subject || entry.subject === q.subject));
    if (candidates.length !== 1) {
      warnings.push(`Question ${entry.number}: ${candidates.length ? 'repeated printed number; enter its answer manually if needed' : 'not found'}.`);
      continue;
    }
    const q = candidates[0];
    let answer = entry.answer.trim().toUpperCase();
    const numeric = q.type === 'NUMERICAL' || q.type === 'INTEGER';
    if (numeric) {
      if (!/^[+-]?\d+(\.\d+)?$/.test(answer) || (q.type === 'INTEGER' && !Number.isInteger(Number(answer)))) {
        warnings.push(`Question ${q.number}: check numerical answer.`); continue;
      }
    } else {
      const parts = answer.split(/[,/]/).map(a => a.trim());
      if (parts.some(a => !q.options.includes(a)) || (q.type !== 'MULTIPLE_CORRECT' && parts.length !== 1)) {
        warnings.push(`Question ${q.number}: answer ${answer} does not match the printed option labels.`); continue;
      }
      answer = parts.join(',');
    }
    if (conflicted.has(q.id)) continue;
    if (proposals[q.id] !== undefined && proposals[q.id] !== answer) {
      delete proposals[q.id]; conflicted.add(q.id); warnings.push(`Question ${q.number}: conflicting answers.`);
    } else proposals[q.id] = answer;
  }
  return { proposals, warnings };
}
