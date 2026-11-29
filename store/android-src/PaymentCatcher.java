package app.bourselle;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Bourselle — garde, sur le téléphone, les notifications de paiement des applis connues.
 * Seules celles qui parlent d'un montant sont gardées (30 au plus) ; l'appli les propose ensuite à l'utilisateur.
 */
public class PaymentCatcher extends NotificationListenerService {
    // Applis de paiement et banques (à compléter) : Google Wallet, PayPal, Lydia/Sumeria, Revolut, Wise, Wero/Paylib, Boursorama, N26…
    static final Set<String> APPS = new HashSet<>(Arrays.asList(
        "com.google.android.apps.walletnfcrel", "com.paypal.android.p2pmobile", "com.lydia", "com.revolut.revolut", "com.transferwise.android",
        "fr.epi.wero", "com.boursorama.android.clients", "de.number26.android", "com.ubercab", "com.ubercab.eats", "com.amazon.mShop.android.shopping",
        "fr.bred.fr", "com.caisseepargne.android.mobilebanking", "fr.creditagricole.androidapp", "net.bnpparibas.mescomptes", "mobi.societegenerale.mobile.lappli",
        "fr.lcl.android.customerarea", "com.cic_prod.bad", "fr.banquepopulaire.cyberplus", "com.fortuneo.android", "com.hellobank.mobile", "fr.laposte.lapostemobile"));
    static final Pattern MONEY = Pattern.compile("(\\d+[.,]\\d{2}\\s?(€|EUR|\\$|£))|((€|\\$|£)\\s?\\d+[.,]\\d{2})", Pattern.CASE_INSENSITIVE);

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null || !APPS.contains(sbn.getPackageName())) return;
            Bundle x = sbn.getNotification().extras;
            String title = String.valueOf(x.getCharSequence(Notification.EXTRA_TITLE, ""));
            CharSequence big = x.getCharSequence(Notification.EXTRA_BIG_TEXT);
            String text = String.valueOf(big != null ? big : x.getCharSequence(Notification.EXTRA_TEXT, ""));
            if (!MONEY.matcher(title + " " + text).find()) return;
            SharedPreferences p = getSharedPreferences(PaymentNotifications.PREFS, Context.MODE_PRIVATE);
            JSONArray a = new JSONArray(p.getString("items", "[]"));
            JSONObject o = new JSONObject();
            o.put("app", sbn.getPackageName()); o.put("title", title); o.put("text", text); o.put("at", sbn.getPostTime());
            String label = "";
            try { label = String.valueOf(getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(sbn.getPackageName(), 0))); } catch (Exception e) { }
            o.put("appName", label);
            a.put(o);
            JSONArray keep = new JSONArray(); for (int i = Math.max(0, a.length() - 30); i < a.length(); i++) keep.put(a.get(i));
            p.edit().putString("items", keep.toString()).apply();
        } catch (Exception e) { }
    }
}
