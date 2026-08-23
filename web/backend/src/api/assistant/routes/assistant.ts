export default {
  routes: [
    {
      method: 'POST',
      path: '/assistant/chat',
      handler: 'assistant.chat',
      config: {
        policies: [],
      },
    },
  ],
};
