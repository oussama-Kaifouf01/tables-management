function parseOrigins(value?: string): string[] {
  return (value ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export default ({ env }) => {
  const origins = Array.from(new Set([
    ...parseOrigins(env('FRONTEND_URL')),
    ...parseOrigins(env('FRONTEND_URLS')),
    ...parseOrigins(env('CORS_ORIGINS')),
    'http://localhost:5173',
    'https://sheanswers.com',
    'https://www.sheanswers.com',
    'https://app.sheanswers.com',
    'https://adminapp.sheanswers.com',
  ]));

  return [
    'strapi::logger',
    'strapi::errors',
    'strapi::security',
    {
      name: 'strapi::cors',
      config: {
        origin: origins,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'],
        headers: ['Content-Type', 'Authorization', 'Origin', 'Accept'],
      },
    },
    'strapi::poweredBy',
    'strapi::query',
    'global::pos-device-scope',
    {
      name: 'strapi::body',
      config: { includeUnparsed: true },
    },
    'global::she-answers-debug-logger',
    'strapi::session',
    'strapi::favicon',
    'strapi::public',
  ];
};
