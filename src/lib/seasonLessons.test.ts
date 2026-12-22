import { describe, expect, it } from 'vitest';
import { cropChoice, describeCropChoices, readCropChoices, sameChoices, withCropChoice } from './cropChoices';
import { buildSeasonPlan } from './gardenCalendar';
import { cropsGrown, cropsToReview, followLessons, grownFacts, lessonSeason, lessonsForPlan, type LessonHarvest, type LessonSowing, type LessonSummary } from './seasonLessons';

const BEDS: Record<string, string> = { green: 'Växthuset', box: 'Pallkragen' };
const placed = (bed_id: string | null) => ({ bed_id, beds: bed_id ? { name: BEDS[bed_id] } : null });
const sow = (variety: string, sow_date: string, bed: string | null = 'green', id = `${variety}-${sow_date}-${bed}`): LessonSowing => ({ id, variety, sow_date, ...placed(bed) });
const harvest = (variety: string, harvest_date: string, weight_grams = 0, bed: string | null = 'green', sowing_id: string | null = null): LessonHarvest => ({ variety, harvest_date, weight_grams, sowing_id, ...placed(bed) });
const answers = (bed: string, year: number, crop_choices: Record<string, string> | null, learnings: string | null = null): LessonSummary => ({ year, learnings, crop_choices, ...placed(bed) });
const TODAY = '2026-12-22';
const plan = (sowings: LessonSowing[], summaries: LessonSummary[] = [], year = 2027, harvests: LessonHarvest[] = [], today = TODAY) => lessonsForPlan({ sowings, harvests, summaries }, year, today);

describe('crop answers', () => {
  it('ignores malformed values and unknown answers', () => {
    expect(readCropChoices({ Tomat: 'yes', Gurka: 'maybe', Morot: 3 })).toEqual({ Tomat: 'yes' });
    for (const value of [null, undefined, 'yes', ['yes'], 4]) expect(readCropChoices(value)).toEqual({});
  });

  it('finds, replaces and removes an answer whatever the spelling of the name', () => {
    const saved = readCropChoices({ 'luktärt': 'yes', Tomat: 'no' });
    expect(cropChoice(saved, 'Luktärt')).toBe('yes');
    expect(withCropChoice(saved, 'Luktärt', 'no')).toEqual({ Tomat: 'no', Luktärt: 'no' });
    expect(withCropChoice(saved, 'Tomat')).toEqual({ luktärt: 'yes' });
    expect(sameChoices({ A: 'yes', B: 'no' }, { B: 'no', A: 'yes' })).toBe(true);
    expect(sameChoices({ A: 'yes' }, { A: 'yes', B: 'no' })).toBe(false);
  });

  it('keeps crops in other alphabets apart', () => {
    const saved = withCropChoice({}, 'الشمندر', 'no');
    expect(cropChoice(saved, 'طماطم')).toBeUndefined();
    expect(withCropChoice(saved, 'طماطم', 'yes')).toEqual({ الشمندر: 'no', طماطم: 'yes' });
  });

  it('writes the answers out for the diary', () => {
    expect(describeCropChoices({ Morot: 'yes', Dill: 'yes', Potatis: 'move', Gurka: 'no' }))
      .toEqual(['Odla igen: Dill, Morot', 'Odla igen på annan plats: Potatis', 'Odla inte igen: Gurka']);
    expect(describeCropChoices(null)).toEqual([]);
  });
});

describe('what was grown', () => {
  it('gathers sowings and harvests per crop, place and year', () => {
    const rows = cropsGrown({
      sowings: [sow('Tomat – Sungold', '2026-04-02'), sow('Tomat – Moneymaker', '2026-03-14'), sow('Tomat', '2026-05-01', 'box'), sow('Tomat – Sungold', '2025-03-10')],
      harvests: [harvest('Tomat', '2026-08-01', 1200), harvest('Tomat', '2026-08-20', 2000)],
    });
    expect(rows).toHaveLength(3);
    expect(rows.find((row) => row.bedId === 'green' && row.year === 2026)).toEqual({
      crop: 'Tomat', bedId: 'green', year: 2026, varieties: ['Sungold', 'Moneymaker'], sowDates: ['2026-03-14', '2026-04-02'], edible: true, harvests: 2, grams: 3200,
    });
  });

  it('follows the linked sowing when a harvest has another name, no place or a later year', () => {
    const garlic = sow('Vitlök – Therador', '2025-10-12', 'box', 'garlic');
    const rows = cropsGrown({ sowings: [garlic], harvests: [harvest('Therador', '2026-07-20', 900, null, 'garlic')] });
    expect(rows.find((row) => row.year === 2026)).toMatchObject({ crop: 'Vitlök', bedId: 'box', sowDates: [], harvests: 1, grams: 900 });
  });

  it('keeps crops outside the catalogue under the name the gardener wrote', () => {
    const rows = cropsGrown({ sowings: [sow('Luktärt', '2026-04-01'), sow('luktärt ', '2026-04-20')], harvests: [] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ crop: 'Luktärt', varieties: [], sowDates: ['2026-04-01', '2026-04-20'] });
  });

  it('writes short facts and never turns a missing weight into zero', () => {
    const [tomato] = cropsGrown({ sowings: [sow('Tomat – Sungold', '2026-03-14'), sow('Tomat – Sungold', '2026-04-02')], harvests: [harvest('Tomat', '2026-08-01', 3200)] });
    expect(grownFacts(tomato)).toBe('Sungold · sådd 14 mars och 2 april · 3,20 kg skördat');
    const [chili] = cropsGrown({ sowings: [], harvests: [harvest('Chili', '2026-09-01', 0)] });
    expect(grownFacts(chili)).toBe('skördad, ingen vikt angiven');
    const [radish] = cropsGrown({ sowings: ['04-01', '04-20', '05-05', '06-20'].map((day) => sow('Rädisa', `2026-${day}`)), harvests: [] });
    expect(grownFacts(radish)).toBe('sådd 4 gånger, 1 april–20 juni · ingen skörd loggad');
  });

  it('keeps a saved answer in the form after its log is gone, so it can still be changed', () => {
    const grown = cropsGrown({ sowings: [sow('Tomat', '2026-03-14'), sow('Morot', '2026-05-01', 'box')], harvests: [] });
    const rows = cropsToReview(grown, 'green', 2026, { tomat: 'yes', Gurka: 'no' });
    expect(rows.map((row) => row.crop)).toEqual(['Tomat', 'Gurka']);
    expect(grownFacts(rows[1])).toBe('finns inte kvar i loggen');
  });

  it('does not expect a harvest from ornamental plants', () => {
    const [flower] = cropsGrown({ sowings: [{ ...sow('Luktärt', '2026-04-01'), plant_kind: 'ornamental' }], harvests: [] });
    expect(grownFacts(flower)).toBe('sådd 1 april');
  });

  it('leaves out a sowing that is only planned, in the form and in the count of missing answers', () => {
    const garlic = [sow('Vitlök', '2026-10-12', 'box'), sow('Tomat', '2026-03-14')];
    expect(cropsGrown({ sowings: garlic, harvests: [] }, '2026-10-01').map((row) => row.crop)).toEqual(['Tomat']);
    const early = plan(garlic, [answers('green', 2026, { Tomat: 'yes' })], 2027, [], '2026-10-01');
    expect(early).toMatchObject({ crops: ['Tomat', 'Vitlök'], unanswered: null });
    expect(plan(garlic, [answers('green', 2026, { Tomat: 'yes' })]).unanswered).toEqual({ bedId: 'box', year: 2026, count: 1 });
  });

  it('looks back at last season until the end of April, if anything grew then', () => {
    const source = { sowings: [sow('Tomat', '2026-03-14')], harvests: [] };
    expect(lessonSeason(source, '2026-12-22')).toBe(2026);
    expect(lessonSeason(source, '2027-01-04')).toBe(2026);
    expect(lessonSeason(source, '2027-05-01')).toBe(2027);
    expect(lessonSeason({ sowings: [], harvests: [] }, '2027-01-04')).toBe(2027);
  });
});

describe('lessons for the next plan', () => {
  it('suggests everything sown before when nothing is answered, and points to the open place', () => {
    const result = plan([sow('Tomat', '2026-03-14'), sow('Morot', '2024-05-01', 'box')]);
    expect(result).toEqual({ crops: ['Morot', 'Tomat'], skipped: [], moved: [], standing: [], notes: [], unanswered: { bedId: 'green', year: 2026, count: 1 }, withoutDates: [] });
  });

  it('leaves out a crop only when every place it stood on said no', () => {
    const cucumber = [sow('Gurka', '2026-04-20'), sow('Gurka', '2026-05-20', 'box')];
    const partly = plan(cucumber, [answers('box', 2026, { Gurka: 'no' })]);
    expect(partly.crops).toEqual(['Gurka']);
    expect(partly.moved).toEqual([{ crop: 'Gurka', year: 2026, places: ['Pallkragen'] }]);
    const all = plan(cucumber, [answers('box', 2026, { Gurka: 'no' }), answers('green', 2026, { Gurka: 'no' })]);
    expect(all.crops).toEqual([]);
    expect(all.skipped).toEqual([{ crop: 'Gurka', year: 2026, places: ['Pallkragen', 'Växthuset'] }]);
  });

  it('does not count a sowing without a place, since nobody can answer for it', () => {
    const result = plan([sow('Gurka', '2026-04-20'), sow('Gurka', '2026-05-01', null)], [answers('green', 2026, { Gurka: 'no' })]);
    expect(result.crops).toEqual([]);
  });

  it('keeps a crop that should move, with the place to avoid', () => {
    const result = plan([sow('Potatis', '2026-05-01', 'box')], [answers('box', 2026, { Potatis: 'move' })]);
    expect(result).toMatchObject({ crops: ['Potatis'], skipped: [], moved: [{ crop: 'Potatis', year: 2026, places: ['Pallkragen'] }], unanswered: null });
  });

  it('lets later growing outweigh an old no', () => {
    const grownAgain = plan([sow('Gurka', '2025-04-20'), sow('Gurka', '2026-04-20')], [answers('green', 2025, { Gurka: 'no' })]);
    expect(grownAgain.crops).toEqual(['Gurka']);
    const alreadySown = plan([sow('Gurka', '2026-04-20'), sow('Gurka', '2027-04-02')], [answers('green', 2026, { Gurka: 'no' })]);
    expect(alreadySown.crops).toEqual(['Gurka']);
    expect(alreadySown.skipped).toEqual([]);
  });

  it('uses the seasons before the planned year, not the year itself', () => {
    const rows = [sow('Gurka', '2025-04-20'), sow('Gurka', '2026-04-20')];
    const summaries = [answers('green', 2025, { Gurka: 'yes' }), answers('green', 2026, { Gurka: 'no' })];
    expect(plan(rows, summaries, 2026).crops).toEqual(['Gurka']);
    expect(plan(rows, summaries, 2027).crops).toEqual([]);
  });

  it('remembers the answers after the logs are deleted, and plans a yes that was only harvested', () => {
    expect(plan([], [answers('green', 2026, { Gurka: 'no', Tomat: 'yes' })])).toMatchObject({ crops: ['Tomat'], skipped: [{ crop: 'Gurka', year: 2026, places: ['Växthuset'] }] });
    const rhubarb = [harvest('Rabarber', '2026-06-01', 3000, 'box')];
    expect(plan([], [], 2027, rhubarb).crops).toEqual([]);
    expect(plan([], [answers('box', 2026, { Rabarber: 'yes' })], 2027, rhubarb).crops).toEqual(['Rabarber']);
  });

  it('names a wanted crop that the planner has no dates for', () => {
    const rows = [sow('Luktärt', '2026-04-01'), sow('Kosmos', '2026-04-01')];
    expect(plan(rows, [answers('green', 2026, { Luktärt: 'yes', Kosmos: 'no' })])).toMatchObject({ crops: [], skipped: [], withoutDates: ['Luktärt'], unanswered: null });
  });

  it('shows the main lesson per place from the latest season that has one', () => {
    const summaries = [answers('green', 2026, null, 'Vädra mitt på dagen '), answers('box', 2026, null, 'Mer stöd'), answers('box', 2025, null, 'Gammal'), answers('green', 2027, null, 'För ny')];
    expect(plan([], summaries).notes).toEqual([{ year: 2026, place: 'Pallkragen', text: 'Mer stöd' }, { year: 2026, place: 'Växthuset', text: 'Vädra mitt på dagen' }]);
  });

  it('writes the place to avoid only on the steps that put the crop in the ground', () => {
    const items = buildSeasonPlan(['Tomat', 'Morot'], 3, 2027, '2026-12-22');
    const titles = followLessons(items, { moved: [{ crop: 'Tomat', year: 2026, places: ['Pallkragen', 'Växthuset'] }], standing: [] }).map((item) => item.title);
    expect(titles).toContain('Plantera ut tomat – välj annan plats än Pallkragen eller Växthuset');
    expect(titles).toContain('Förodla tomat');
    expect(titles).toContain('Skördetid för tomat – kolla mognaden');
    expect(titles).toContain('Direktså morot');
    const long = followLessons(items, { moved: [{ crop: 'Tomat', year: 2026, places: ['P'.repeat(400)] }], standing: [] });
    expect(Math.max(...long.map((item) => item.title.length))).toBe(300);
    expect(long.map((item) => item.key)).toEqual(items.map((item) => item.key));
  });

  it.each(['Rabarber', 'Sparris', 'Jordärtskocka', 'Hallon', 'Jordgubbar', 'Krusbär', 'Vinbär', 'Gräslök', 'Oregano'])('lets %s stand when the answer is yes', (crop) => {
    const lessons = plan([sow(crop, '2025-05-01', 'box'), sow(crop, '2026-05-01', 'box')], [answers('box', 2026, { [crop]: 'yes' })]);
    expect(followLessons(buildSeasonPlan(lessons.crops, 3, 2027, TODAY), lessons).map((item) => item.step)).toEqual(['skorda']);
  });

  it('still plans thyme, which survives the winter only in mild places', () => {
    const lessons = plan([sow('Timjan', '2026-04-01')], [answers('green', 2026, { Timjan: 'yes' })]);
    expect(followLessons(buildSeasonPlan(lessons.crops, 3, 2027, TODAY), lessons).map((item) => item.step)).toEqual(['forodla', 'planteraUt', 'skorda']);
  });

  it('does not ask for a perennial to be planted again when it may stay', () => {
    const rhubarb = [sow('Rabarber', '2024-04-20', 'box'), sow('Rabarber', '2026-04-20', 'box')];
    const steps = (choice: string) => {
      const lessons = plan(rhubarb, [answers('box', 2026, { Rabarber: choice })]);
      return followLessons(buildSeasonPlan(lessons.crops, 3, 2027, '2026-12-22'), lessons).map((item) => item.title);
    };
    expect(steps('yes')).toEqual(['Skördetid för rabarber – kolla mognaden']);
    expect(steps('move')).toEqual(['Plantera ut rabarber – välj annan plats än Pallkragen', 'Skördetid för rabarber – kolla mognaden']);
    expect(steps('no')).toEqual([]);
    expect(plan([sow('Tomat', '2026-03-14')], [answers('green', 2026, { Tomat: 'yes' })]).standing).toEqual([]);
  });
});
