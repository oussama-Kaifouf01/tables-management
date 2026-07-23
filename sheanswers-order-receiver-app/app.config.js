const appJson = require('./app.json');

module.exports = ({ config }) => {
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON || './google-services.json';

  return {
    ...config,
    ...appJson.expo,
    android: {
      ...appJson.expo.android,
      googleServicesFile,
    },
  };
};
