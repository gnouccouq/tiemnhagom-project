const { withProjectBuildGradle } = require('@expo/config-plugins');

/**
 * Pin Firebase Android BoM to 34.19.0 so firebase-auth stays compatible with
 * Expo SDK 58's bundled Kotlin 2.2 compiler (firebase-auth 25.0.0 from BoM 35+
 * requires Kotlin 2.4.0 metadata).
 */
function withFirebaseBom(config) {
  return withProjectBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language === 'groovy') {
      const marker = '// withFirebaseBom-pinned-34.19.0';
      if (!modConfig.modResults.contents.includes(marker)) {
        const snippet = `
${marker}
project.ext {
  set('react-native', [
    versions: [
      firebase: [
        bom: '34.19.0'
      ]
    ]
  ])
}
`;
        modConfig.modResults.contents = snippet + modConfig.modResults.contents;
      }
    }
    return modConfig;
  });
}

module.exports = withFirebaseBom;
