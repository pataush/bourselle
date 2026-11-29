#!/usr/bin/env bash
# Prépare le projet Android : plateforme Capacitor, modules natifs Bourselle, manifeste (partage + notifications), icônes.
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/prepare-web.sh
# Nos sources Java sont dans store/android-src ; le projet Android généré par Capacitor va dans store/android
[ -d android ] || npx cap add android
DST=android/app/src/main/java/app/bourselle
mkdir -p "$DST"
cp android-src/*.java "$DST"/ 2>/dev/null || true
python3 scripts/patch_manifest.py android/app/src/main/AndroidManifest.xml
npx @capacitor/assets generate --android --iconBackgroundColor '#1f6b4b' --splashBackgroundColor '#1f6b4b' || true
npx cap sync android
