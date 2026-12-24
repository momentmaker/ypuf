import { daysAfter } from '../../shared/dates.ts';
import { addDemoAccount, type DemoBase, markReady } from './account.ts';
import { openStage } from './stage.ts';

/** What each made-up landlord nearby paid for a new water heater. */
const WATER_HEATERS = ['1420.00', '1650.00', '1710.00', '1780.00', '1890.00', '2120.00'];

/** Gives the price book enough landlords to answer from. */
export async function moveInNeighbors(base: DemoBase): Promise<void> {
  await Promise.all(
    WATER_HEATERS.map(async (cost, i) => {
      const place = await addDemoAccount(base, 'neighbor', `Neighbor ${i + 1}`);
      const { landlord, clusterId } = openStage(base, place);
      const act = landlord();
      const doneOn = daysAfter(base.now.toISOString().slice(0, 10), -60 * (i + 1));
      const property = await act('create_property', {
        clusterId,
        street: `${100 + i} Sample Ln`,
        city: 'Georgetown',
        state: 'TX',
        zip: '78626',
        kind: 'single_family',
      });
      const repair = await act('create_repair', {
        propertyId: property.id,
        title: 'New water heater',
        job: 'water_heater_new',
      });
      await act('finish_repair', { repairId: repair.id, doneOn, cost });
      await act('set_price_sharing', { isSharing: true });
      await markReady(base, place);
    }),
  );
}
