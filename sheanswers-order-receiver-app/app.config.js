const appJson = require('./app.json');

module.exports = ({ config }) => {
  const appVariant = process.env.APP_VARIANT || 'production';
  const isDevelopment = appVariant === 'development';
  const googleServicesFile = isDevelopment
    ? process.env.GOOGLE_SERVICES_JSON_DEV || process.env.GOOGLE_SERVICES_JSON || './google-services.json'
    : process.env.GOOGLE_SERVICES_JSON || './google-services.json';

  return {
    ...config,
    ...appJson.expo,
    name: isDevelopment ? 'SheAnswers Receiver Dev' : appJson.expo.name,
    android: {
      ...appJson.expo.android,
      package: isDevelopment ? 'com.sheanswers.receiver.dev' : appJson.expo.android.package,
      googleServicesFile,
    },
    ios: {
      ...appJson.expo.ios,
      bundleIdentifier: isDevelopment ? 'com.sheanswers.receiver.dev' : appJson.expo.ios.bundleIdentifier,
    },
    extra: {
      ...appJson.expo.extra,
      appVariant,
    },
  };
};
