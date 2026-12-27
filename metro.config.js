const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Required for Firebase JS SDK v10 on Expo SDK 53/54 so firebase/app and
// firebase/auth resolve to the same single @firebase/app instance on Android/iOS.
config.resolver.sourceExts.push('cjs');
config.resolver.unstable_enablePackageExports = false;

module.exports = config;
