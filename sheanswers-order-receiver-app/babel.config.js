module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // react-native-worklets is required by react-native-reanimated v4.
    // The plugin must be listed last.
    plugins: ['react-native-worklets/plugin'],
  };
};
