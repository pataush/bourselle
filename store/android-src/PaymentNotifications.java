package app.bourselle;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.provider.Settings;
import android.text.TextUtils;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

/**
 * Bourselle — module natif Android.
 *  · drain() : les notifications de paiement gardées par PaymentCatcher (PayPal, Lydia, Wallet, banques…), puis on vide la liste.
 *  · isEnabled() / openSettings() : l'accès aux notifications, que l'utilisateur accorde lui-même dans les réglages.
 *  · Le partage « Partager → Bourselle » (texte, lien) est transmis à l'appli web par l'événement « bourselleShare ».
 * Rien ne quitte le téléphone : les données restent dans l'appli, qui propose la dépense à valider.
 */
@CapacitorPlugin(name = "PaymentNotifications")
public class PaymentNotifications extends Plugin {
    static final String PREFS = "bourselle_payments";

    @Override
    public void load() { handleShare(getActivity().getIntent()); }

    @Override
    protected void handleOnNewIntent(Intent intent) { super.handleOnNewIntent(intent); handleShare(intent); }

    private void handleShare(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT), title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (text == null && title == null) return;
        JSObject d = new JSObject();
        d.put("title", title == null ? "" : title);
        d.put("text", text == null ? "" : text);
        intent.setAction(Intent.ACTION_MAIN);   // une seule fois
        final String js = "window.dispatchEvent(new CustomEvent('bourselleShare',{detail:" + d.toString() + "}))";
        // L'appli web peut ne pas être encore chargée : on réessaie un peu plus tard
        getBridge().getWebView().postDelayed(() -> getBridge().getWebView().evaluateJavascript(js, null), 2500);
    }

    @PluginMethod
    public void isEnabled(PluginCall call) {
        JSObject r = new JSObject(); r.put("enabled", enabled(getContext())); call.resolve(r);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i); call.resolve();
    }

    @PluginMethod
    public void drain(PluginCall call) {
        SharedPreferences p = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSArray items = new JSArray();
        try { JSONArray a = new JSONArray(p.getString("items", "[]")); for (int i = 0; i < a.length(); i++) items.put(a.get(i)); } catch (Exception e) { }
        p.edit().putString("items", "[]").apply();
        JSObject r = new JSObject(); r.put("items", items); call.resolve(r);
    }

    static boolean enabled(Context c) {
        String flat = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
        if (TextUtils.isEmpty(flat)) return false;
        ComponentName me = new ComponentName(c, PaymentCatcher.class);
        return flat.contains(me.flattenToString());
    }
}
