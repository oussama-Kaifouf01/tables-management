export default { routes: [
  { method: 'POST', path: '/pos/receiver/transition', handler: 'order-receiver.transition', config: { policies: [] } },
  { method: 'POST', path: '/pos/receiver/availability', handler: 'order-receiver.availability', config: { policies: [] } },
  { method: 'POST', path: '/pos/receiver/sync', handler: 'order-receiver.sync', config: { policies: [] } },
  { method: 'POST', path: '/pos/receiver/end-day', handler: 'order-receiver.endDay', config: { policies: [] } },
  { method: 'POST', path: '/pos/receiver/printer', handler: 'order-receiver.printer', config: { policies: [] } },
  { method: 'POST', path: '/pos/receiver/print', handler: 'order-receiver.print', config: { policies: [] } },
  { method: 'GET', path: '/pos/receiver/print-jobs', handler: 'order-receiver.jobs', config: { policies: [] } },
] };
