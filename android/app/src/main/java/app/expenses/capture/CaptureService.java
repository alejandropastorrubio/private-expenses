package app.expenses.capture;

import android.app.Notification;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Android shows this service every notification (the permission is all or nothing). It looks
 * only at your bank's and drops everything else immediately, without storing or reading it.
 */
public class CaptureService extends NotificationListenerService {
    static final String PREFS = "capture";
    static final String PREF_LAST_SEEN = "lastSeen"; // when, not what: shown on the status screen
    static final String PREF_LAST_OK = "lastDelivered"; // false = Expenses couldn't receive it

    /** The bank app's package (its Google Play id), set at build time. Only its notifications are looked at. */
    static final String BANK_PACKAGE = BuildConfig.BANK_PACKAGE;

    private static final long UPDATE_WINDOW_MS = 10 * 60 * 1000;
    private static final long SAME_TEXT_WINDOW_MS = 2 * 60 * 1000;

    /** Set while Android has the listener connected; the status screen uses it to check and scan. */
    static volatile CaptureService running;

    // The same payment can arrive more than once (updates, a group summary repeating its child):
    // forward it once.
    private final Map<String, Long> recent = new LinkedHashMap<>();

    @Override
    public void onListenerConnected() {
        running = this;
    }

    @Override
    public void onListenerDisconnected() {
        running = null;
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (BANK_PACKAGE.equals(sbn.getPackageName())) handle(sbn);
    }

    /** Forwards a £ payment; returns whether it was one. */
    private synchronized boolean handle(StatusBarNotification sbn) {
        Notification n = sbn.getNotification();
        String text = paymentText(n.extras);
        if (text == null) return false; // e.g. a request to approve a payment, or a payment in €

        long paidAt = n.when > 0 ? n.when : sbn.getPostTime();
        long now = System.currentTimeMillis();
        prune(now);
        String update = sbn.getKey() + '|' + paidAt + '|' + text;
        Long sameText = recent.get(text);
        if (recent.containsKey(update) || (sameText != null && now - sameText < SAME_TEXT_WINDOW_MS)) return true;
        recent.put(update, now);
        recent.put(text, now);

        boolean ok = Forwarder.deliver(this, text, paidAt);
        if (!ok) Forwarder.notifyAddByHand(this, text, paidAt);
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putLong(PREF_LAST_SEEN, now)
                .putBoolean(PREF_LAST_OK, ok)
                .apply();
        return true;
    }

    /**
     * Re-checks the bank notifications still in the shade (forwarding any £ payment) and
     * describes how each is built — field names only, never their content.
     */
    List<String> scanActive() {
        List<String> report = new ArrayList<>();
        StatusBarNotification[] active;
        try {
            active = getActiveNotifications();
        } catch (RuntimeException e) {
            report.add("Android didn't allow reading the shade: " + e.getClass().getSimpleName());
            return report;
        }
        for (StatusBarNotification sbn : active == null ? new StatusBarNotification[0] : active) {
            if (!BANK_PACKAGE.equals(sbn.getPackageName())) continue;
            Notification n = sbn.getNotification();
            boolean payment = handle(sbn);
            report.add(((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0 ? "group summary" : "notification")
                    + " · fields: " + fieldsPresent(n.extras)
                    + " · £ payment: " + (payment ? "yes, forwarded" : "no"));
        }
        return report;
    }

    /** "Pagaste 12,40 GBP (14,26 €) en Noodle Bar"; null if it isn't a £ payment. */
    static String paymentText(Bundle extras) {
        if (extras == null) return null;
        for (String key : new String[] {Notification.EXTRA_BIG_TEXT, Notification.EXTRA_TEXT,
                Notification.EXTRA_TEXT_LINES, Notification.EXTRA_MESSAGES, Notification.EXTRA_SUMMARY_TEXT,
                Notification.EXTRA_TITLE}) {
            String text = read(extras, key);
            if (text != null && (text.contains("GBP") || text.contains("£"))) return text;
        }
        return null;
    }

    private static String read(Bundle extras, String key) {
        if (Notification.EXTRA_TEXT_LINES.equals(key)) return join(extras.getCharSequenceArray(key));
        if (Notification.EXTRA_MESSAGES.equals(key)) {
            @SuppressWarnings("deprecation") // the typed variant needs Android 13; this works on all
            Parcelable[] messages = extras.getParcelableArray(key);
            if (messages == null) return null;
            List<CharSequence> texts = new ArrayList<>();
            for (Parcelable m : messages) {
                if (m instanceof Bundle) texts.add(((Bundle) m).getCharSequence("text"));
            }
            return join(texts.toArray(new CharSequence[0]));
        }
        CharSequence v = extras.getCharSequence(key);
        return v == null ? null : v.toString().trim();
    }

    private static String join(CharSequence[] parts) {
        if (parts == null) return null;
        StringBuilder sb = new StringBuilder();
        for (CharSequence p : parts) {
            if (p != null) sb.append(sb.length() > 0 ? " " : "").append(p);
        }
        return sb.toString().trim();
    }

    private static String fieldsPresent(Bundle extras) {
        if (extras == null) return "none";
        StringBuilder sb = new StringBuilder();
        String[][] fields = {{Notification.EXTRA_TITLE, "title"}, {Notification.EXTRA_TEXT, "text"},
                {Notification.EXTRA_BIG_TEXT, "bigText"}, {Notification.EXTRA_TEXT_LINES, "lines"},
                {Notification.EXTRA_SUMMARY_TEXT, "summary"}, {Notification.EXTRA_MESSAGES, "messages"}};
        for (String[] f : fields) {
            if (extras.get(f[0]) != null) sb.append(sb.length() > 0 ? ", " : "").append(f[1]);
        }
        return sb.length() > 0 ? sb.toString() : "none";
    }

    private void prune(long now) {
        for (Iterator<Long> it = recent.values().iterator(); it.hasNext(); ) {
            if (now - it.next() > UPDATE_WINDOW_MS) it.remove();
        }
    }
}
