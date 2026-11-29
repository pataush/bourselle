#!/usr/bin/env bash
# Prépare le projet iOS (Xcode) : plateforme Capacitor, icônes, connexion Google du téléphone.
# Variable à définir dans Codemagic : IOS_GOOGLE_CLIENT_ID (ID client OAuth « iOS » créé dans Google Cloud).
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/prepare-web.sh
[ -d ios ] || npx cap add ios
npx @capacitor/assets generate --ios --iconBackgroundColor '#1f6b4b' --splashBackgroundColor '#1f6b4b' || true
PLIST=ios/App/App/Info.plist
if [ -n "${IOS_GOOGLE_CLIENT_ID:-}" ]; then
  REV=$(echo "$IOS_GOOGLE_CLIENT_ID" | awk -F. '{for(i=NF;i>0;i--) printf "%s%s",$i,(i>1?".":"")}')
  /usr/libexec/PlistBuddy -c "Add :GIDClientID string $IOS_GOOGLE_CLIENT_ID" "$PLIST" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes array" "$PLIST" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes:0 dict" "$PLIST" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes array" "$PLIST" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string $REV" "$PLIST" 2>/dev/null || true
fi
/usr/libexec/PlistBuddy -c "Add :NSMicrophoneUsageDescription string 'Pour enregistrer des notes vocales dans tes discussions.'" "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :NSCameraUsageDescription string 'Pour photographier tes tickets et scanner des QR codes.'" "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :NSPhotoLibraryUsageDescription string 'Pour joindre une photo de ticket ou de reçu.'" "$PLIST" 2>/dev/null || true
npx cap sync ios
