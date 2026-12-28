#!/bin/sh
# Скачивает официальную сборку OpenCV для iPhone. Вызывается из plugins/withOpenCV.js при prebuild.
set -e
V=4.14.0
SHA=f4f428fa9270adf95b3ed4705eb18ba3028ed2c2777a4f1a002739b869986a6a
DIR="$(cd "$(dirname "$0")" && pwd)/ios/vendor"
[ -d "$DIR/opencv2.framework" ] && exit 0
echo "Скачиваю OpenCV $V для iPhone, 75 МБ"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
curl -fsSL --retry 3 -o "$TMP/cv.zip" "https://github.com/opencv/opencv/releases/download/$V/opencv-$V-ios-framework.zip"
echo "$SHA  $TMP/cv.zip" | shasum -a 256 -c - >/dev/null
unzip -q "$TMP/cv.zip" -d "$TMP"
F="$TMP/opencv2.framework/Versions/A/opencv2"
lipo "$F" -thin arm64 -output "$F.arm64" && mv "$F.arm64" "$F"
mkdir -p "$DIR" && mv "$TMP/opencv2.framework" "$DIR/"
