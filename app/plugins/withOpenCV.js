const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

// OpenCV для iPhone весит 60 МБ и в git не лежит. Скачиваем до pod install, если его ещё нет.
module.exports = function withOpenCV(config) {
  return withDangerousMod(config, [
    'ios',
    (config) => {
      const script = path.join(config.modRequest.projectRoot, 'modules/shelf-stitch/fetch-opencv.sh');
      execFileSync('sh', [script], { stdio: 'inherit' });
      return config;
    },
  ]);
};
