#!/bin/sh
# Собирает APK и кладёт его в Releases на GitHub. Запуск: npm run android:publish
# Ссылка на свежий файл всегда одна: releases/latest/download/skladno.apk
set -e
cd "$(dirname "$0")/.."

command -v gh >/dev/null || { echo "Нужен GitHub CLI: brew install gh, затем gh auth login"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Есть незакоммиченные изменения. Сначала закоммитьте их."; exit 1; }
git fetch -q origin main
COMMIT=$(git rev-parse HEAD)
git merge-base --is-ancestor "$COMMIT" origin/main || { echo "Этого кода ещё нет в main на GitHub. Сначала слейте его туда."; exit 1; }

VERSION=$(node -p "require('./app.json').expo.version")
BUILD=$(node -p "require('./app.json').expo.android.versionCode")
TAG="v$VERSION-$BUILD"
if gh release view "$TAG" >/dev/null 2>&1; then
  echo "Выпуск $TAG уже есть. Увеличьте android.versionCode в app.json."; exit 1
fi

npm run prebuild:android
# только процессоры настоящих телефонов, без эмуляторов на Intel
(cd android && ./gradlew :app:assembleRelease -PreactNativeArchitectures=armeabi-v7a,arm64-v8a)

mkdir -p dist
cp android/app/build/outputs/apk/release/app-release.apk dist/skladno.apk
gh release create "$TAG" dist/skladno.apk --target "$COMMIT" --title "Skladno $VERSION ($BUILD)" \
  --notes "Android: скачайте skladno.apk на телефон и откройте его. Телефон попросит разрешить установку из этого источника."
