export default {
  routes: [
    {
      method: 'GET',
      path: '/assistant/history',
      handler: 'assistant.listHistory',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/assistant/history',
      handler: 'assistant.saveHistory',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/assistant/history/:documentId',
      handler: 'assistant.getHistory',
      config: { policies: [] },
    },
    {
      method: 'PUT',
      path: '/assistant/history/:documentId',
      handler: 'assistant.updateHistory',
      config: { policies: [] },
    },
    {
      method: 'DELETE',
      path: '/assistant/history/:documentId',
      handler: 'assistant.deleteHistory',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/assistant/chat',
      handler: 'assistant.chat',
      config: {
        policies: [],
      },
    },
    {
      method: 'POST',
      path: '/assistant/parse-order-message',
      handler: 'assistant.parseOrderMessage',
      config: { policies: [] },
    },
  ],
};
