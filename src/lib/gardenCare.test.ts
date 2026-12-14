import { beforeEach, describe, expect, it } from 'vitest';
import { careDraftError, careShareLink, readCareToken, type CareDraft } from './gardenCare';
import { telemetryPath } from './privacyTelemetry';

const token = 'a'.repeat(64);
const base: CareDraft = { title: 'Växthuset', starts_on: '2026-12-14', ends_on: '2026-12-20', instructions: '', contact: '', tasks: [{ bed_id: 'own', timing: 'morning', instruction: 'Kontrollera jorden.' }] };
beforeEach(() => sessionStorage.clear());
describe('caretaker links and dates', () => {
  it('accepts a bounded own-bed plan and rejects rolled-over dates, long periods and other owners', () => {
    const validate = (draft: CareDraft) => careDraftError(draft, '2026-12-14', new Set(['own']));
    expect(validate(base)).toBeNull();
    expect(validate({ ...base, starts_on: '2027-02-30', ends_on: '2027-03-05' })).toBeTruthy();
    expect(validate({ ...base, ends_on: '2027-12-20' })).toBeTruthy();
    expect(validate({ ...base, tasks: [{ ...base.tasks[0], bed_id: 'shared-not-owned' }] })).toBeTruthy();
    expect(validate({ ...base, tasks: [base.tasks[0], base.tasks[0]] })).toBeTruthy();
  });
  it('uses only the private route and fragment; telemetry excludes it', () => {
    expect(careShareLink(token)).toBe(`https://odlingsdagboken.com/auth/garden-care#pass=${token}`);
    expect(telemetryPath(careShareLink(token))).toBeNull();
    expect(() => careShareLink('https://untrusted.example')).toThrow();
  });
  it('survives a refresh in the same tab and rejects a bad new link instead of reusing an old pass', () => {
    expect(readCareToken(`#pass=${token}`, sessionStorage)).toBe(token);
    expect(readCareToken('', sessionStorage)).toBe(token);
    expect(readCareToken('#pass=invalid', sessionStorage)).toBe('');
    expect(readCareToken('', sessionStorage)).toBe('');
    readCareToken(`#pass=${token}`, sessionStorage);
    expect(readCareToken('#wrong-link', sessionStorage)).toBe('');
  });
  it('can open an explicit valid link even when browser storage is blocked', () => {
    const denied = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
    expect(readCareToken(`#pass=${token}`, denied)).toBe(token);
    expect(readCareToken('', denied)).toBe('');
    expect(readCareToken(`#pass=${token}`)).toBe(token);
  });
});
