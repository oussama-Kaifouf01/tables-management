export default {
  routes: [
    {
      method: 'POST',
      path: '/customer-orders/:documentId/refund',
      handler: 'customer-order.refundStripeOrder',
      config: { policies: [] },
    },
  ],
};
