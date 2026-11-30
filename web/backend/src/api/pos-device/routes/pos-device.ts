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
