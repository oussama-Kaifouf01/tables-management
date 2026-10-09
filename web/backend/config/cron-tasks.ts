import { reconcilePendingRevolutOrders } from '../src/services/revolutOrderReconciliation';

let reconciliationRunning = false;

export default {
  '*/2 * * * *': async ({ strapi }: any) => {
    if (reconciliationRunning) return;
    reconciliationRunning = true;
    try {
      const result = await reconcilePendingRevolutOrders(strapi, {
        limit: 50,
        maxAgeHours: 72,
        source: 'cron-reconciliation',
      });
      if (result.changed > 0) {
        strapi.log.info(
          `[revolut-reconciliation] released ${result.changed}/${result.scanned} pending card order(s).`,
        );
      }
    } catch (err: any) {
      strapi.log.warn(`[revolut-reconciliation] failed: ${err?.message ?? err}`);
    } finally {
      reconciliationRunning = false;
    }
  },
};
