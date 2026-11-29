"""Ajoute au manifeste Android : « Partager → Bourselle » (texte et liens) et le service qui lit les notifications de paiement."""
import sys, re
p = sys.argv[1]; s = open(p, encoding="utf-8").read()
share = """
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
            </intent-filter>"""
service = """
        <service android:name=".PaymentCatcher" android:label="Bourselle : paiements détectés" android:exported="false"
            android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE">
            <intent-filter><action android:name="android.service.notification.NotificationListenerService" /></intent-filter>
        </service>"""
if "android.intent.action.SEND" not in s:
    s = re.sub(r'(<activity[^>]*\.MainActivity[\s\S]*?</intent-filter>)', lambda m: m.group(1) + share, s, count=1)
if "PaymentCatcher" not in s:
    s = s.replace("</application>", service + "\n    </application>", 1)
open(p, "w", encoding="utf-8").write(s)
print("manifeste Android prêt")
