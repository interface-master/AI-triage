import { pickCases } from '../src/clerk/cases';
import { buildHistory, buildNewHistory } from '../src/clerk/history';
import { writeLessons, writeNewLessons } from '../src/clerk/lessons';
import { findSimilar } from '../src/clerk/look-up';
import { writePrompt } from '../src/clerk/prompt';
import { buildCase } from '../src/clerk/views';
import { CAUSE_IDS, CAUSES, culpritOf, hasCulprit, NEW_CAUSE_IDS } from '../src/sim/causes';

const signs = NEW_CAUSE_IDS.map((cause) => CAUSES[cause].sign as string);

test('ordinary runs, histories and lessons never contain a new failure', () => {
  expect(CAUSE_IDS).toHaveLength(13);
  expect(pickCases(1, 0).some(({ cause }) => NEW_CAUSE_IDS.includes(cause))).toBe(false);
  expect(buildHistory(40).some(({ sign }) => signs.includes(sign))).toBe(false);
  expect(JSON.stringify(writeLessons(1, 1))).not.toMatch(/cleaning cupboard|fridge was reading warm/);
});

test('a brand new failure leaves no hint in the past tickets, and a solved one does', () => {
  const [solved] = pickCases(1, 0, {}, ['cleaner-reaches-shelf']);
  const prompt = (perFailure: number) =>
    writePrompt(buildCase(solved!.records, solved!.complaint, 3, [...buildHistory(40), ...buildNewHistory(perFailure)]));
  expect(prompt(0)).not.toContain('cleaning cupboard');
  expect(prompt(30)).toContain('cleaning cupboard');
});

test('each new failure gets the number of solved tickets asked for', () => {
  expect(buildNewHistory(3)).toHaveLength(3 * NEW_CAUSE_IDS.length);
});

test('retraining never blames the equipment that is kept back for the test', () => {
  const reasons = writeNewLessons(4, 2).map(({ messages }) => (JSON.parse(messages[1].content) as { reason: string }).reason);
  expect(reasons.some((reason) => reason.includes('a past ticket says'))).toBe(true);
  for (const cause of NEW_CAUSE_IDS.filter(hasCulprit)) {
    const kept = (CAUSES[cause].sign as string);
    for (const reason of reasons) expect(reason).not.toContain(kept);
    expect(kept).toContain(culpritOf(cause));
  }
});

test('the varied search shows at most 2 tickets with the same closing note, and the usual one is the default', () => {
  const past = [...buildHistory(60), ...buildNewHistory(3)];
  for (const { records, complaint } of pickCases(1, 0)) {
    const incident = { complaint, logs: buildCase(records, complaint, 2).logs! };
    const counts = Map.groupBy(findSimilar(incident, past, 'varied'), ({ sign }) => sign);
    expect(Math.max(...[...counts.values()].map((same) => same.length))).toBeLessThanOrEqual(2);
    expect(findSimilar(incident, past)).toEqual(findSimilar(incident, past, 'usual'));
  }
});

test('retraining lessons only quote and count what the model can read', () => {
  const lessons = writeNewLessons(1, 1).map(({ messages }) => ({
    prompt: messages[0].content, reason: (JSON.parse(messages[1].content) as { reason: string }).reason,
  }));
  const counting = lessons.filter(({ reason }) => reason.includes('similar complaints tonight'));
  expect(counting.length).toBeGreaterThan(0);
  for (const { prompt, reason } of lessons) {
    for (const [, sign] of reason.matchAll(/"([^"]+)"/g)) expect(prompt).toContain(sign);
    const [, used, shared] = /used (\S+), like (\d+) of/.exec(reason) ?? [];
    if (!used) continue;
    const tonight = prompt.split('# Other complaints tonight')[1]!.split('# Similar tickets')[0]!;
    expect(tonight.split('\n').filter((line) => line.includes(used)).length).toBeGreaterThanOrEqual(Number(shared));
  }
});
