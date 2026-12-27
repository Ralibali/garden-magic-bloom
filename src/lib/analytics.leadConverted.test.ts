import { expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), insert: vi.fn().mockResolvedValue({ error: null }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc, from: () => ({ insert: mocks.insert }) } }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => false }));
vi.mock('./privacyTelemetry', () => ({ hasTelemetryConsent: () => true, telemetryPath: () => '/', telemetryMetadata: () => ({}) }));

import { markLeadConverted } from './analytics';

it('counts a converted lead once, not at every start', async () => {
  mocks.rpc.mockResolvedValueOnce({ data: 1, error: null }).mockResolvedValue({ data: 0, error: null });
  await markLeadConverted('a@example.com', 'u1');
  await markLeadConverted('a@example.com', 'u1');
  await markLeadConverted('a@example.com', 'u1');
  expect(mocks.insert).toHaveBeenCalledTimes(1);
});
