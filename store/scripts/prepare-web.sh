#!/usr/bin/env bash
# Copie la web appli (le dossier du dépôt) dans store/www : c'est la version de secours embarquée dans l'appli.
# L'appli charge d'abord la version en ligne (capacitor.config.json → server.url), comme ça elle est toujours à jour.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf www && mkdir -p www
rsync -a ../ www/ --exclude store --exclude .git --exclude tmp --exclude 'tests*' --exclude codemagic.yaml --exclude '*.md'
mkdir -p assets && cp ../icons/icon-512.png assets/icon.png && cp ../icons/icon-512.png assets/splash.png
echo "web appli copiée dans store/www"
