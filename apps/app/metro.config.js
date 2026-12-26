const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Workspace packages use NodeNext-style `./x.js` imports that point at `x.ts`; Metro needs the bare path.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const fromWorkspace = context.originModulePath.includes('/packages/');
  if (fromWorkspace && moduleName.startsWith('.') && moduleName.endsWith('.js')) {
    return context.resolveRequest(context, moduleName.slice(0, -3), platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
