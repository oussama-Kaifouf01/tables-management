export default {
  routes: [
    { method: 'GET', path: '/sunmi/printTicket/getPrintTicketOrderId', handler: 'sunmi-print-job.getPrintTicketOrderId', config: { auth: false, policies: [] } },
    { method: 'GET', path: '/sunmi/printTicket/getPrintTicketInfo', handler: 'sunmi-print-job.getPrintTicketInfo', config: { auth: false, policies: [] } },
    { method: 'GET', path: '/sunmi/printTicket/updatePrintTicketStatus', handler: 'sunmi-print-job.updatePrintTicketStatus', config: { auth: false, policies: [] } },
    { method: 'POST', path: '/sunmi/print-test', handler: 'sunmi-print-job.createTestPrint', config: { policies: [] } },
  ],
};
