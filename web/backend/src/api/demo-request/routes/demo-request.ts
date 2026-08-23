export default {
  routes: [{
    method: 'POST',
    path: '/public/demo-requests',
    handler: 'demo-request.createPublic',
    config: { auth: false, policies: [] },
  }],
}
