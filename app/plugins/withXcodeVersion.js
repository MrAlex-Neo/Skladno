const { IOSConfig, withXcodeProject } = require('expo/config-plugins');

// Prebuild writes the version and build number only to Info.plist. Xcode's General tab
// reads MARKETING_VERSION and CURRENT_PROJECT_VERSION, so copy the same values there.
module.exports = function withXcodeVersion(config) {
  return withXcodeProject(config, (config) => {
    const project = config.modResults;
    const [, target] = IOSConfig.Target.findFirstNativeTarget(project);
    const configurations = IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
      project,
      target.buildConfigurationList
    );

    for (const [, { buildSettings }] of configurations) {
      buildSettings.MARKETING_VERSION = `"${IOSConfig.Version.getVersion(config)}"`;
      buildSettings.CURRENT_PROJECT_VERSION = `"${IOSConfig.Version.getBuildNumber(config)}"`;
    }

    return config;
  });
};
