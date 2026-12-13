export default {
  routes: [
    {
      method: 'POST',
      path: '/pos-devices/:id/status',
      handler: 'pos-device.updateDeviceStatus',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos-devices/:id/slot-settings',
      handler: 'pos-device.updateSlotSettings',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos-devices/:id/printer-config',
      handler: 'pos-device.updatePrinterConfig',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos-devices/:id/printer-bind',
      handler: 'pos-device.bindPrinter',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos-devices/:id/access',
      handler: 'pos-device.updateAccess',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos-devices/:id/commands/print-expenses',
      handler: 'pos-device.printExpenses',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos-devices/:id/trash',
      handler: 'pos-device.trashDevice',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos-devices/:id/restore',
      handler: 'pos-device.restoreDevice',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos-device-enrollment/start',
      handler: 'pos-device.startEnrollment',
      config: { auth: false, policies: [] },
    },
    {
      method: 'POST',
      path: '/pos-device-enrollment/status',
      handler: 'pos-device.enrollmentStatus',
      config: { auth: false, policies: [] },
    },
    {
      method: 'POST',
      path: '/pos-device-enrollment/approve',
      handler: 'pos-device.approveEnrollment',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/pos-devices',
      handler: 'pos-device.listDevices',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos-devices',
      handler: 'pos-device.createDevice',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos-devices/:id/revoke',
      handler: 'pos-device.revokeDevice',
      config: { policies: [] },
    },
  ],
};
