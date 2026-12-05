import { expect, it } from 'vitest';
import { gardenEntitlement } from '../../supabase/functions/_shared/gardenBilling';
import { GARDEN_YEARLY_PRICE } from '../../supabase/functions/_shared/accountDeletion';
const sub = {status:'active', metadata:{app:'odlingsdagboken'}, items:{data:[{price:{id:GARDEN_YEARLY_PRICE},current_period_end:2_000_000_000}]}};
it('limits reconciliation to the verified product and a finite access period', () => {
  expect(gardenEntitlement(sub)?.until).toBe('2033-05-18T03:33:20.000Z');
  expect(gardenEntitlement({...sub,metadata:{app:'another'}})).toBeNull();
  expect(gardenEntitlement({...sub,items:{data:[{price:{id:'another'}}]}})).toBeNull();
  expect(gardenEntitlement({...sub,status:'past_due'})?.until).toBeNull();
  expect(gardenEntitlement({...sub,status:'trialing',trial_end:2_000_000_001})?.until).toBe('2033-05-18T03:33:21.000Z');
});
