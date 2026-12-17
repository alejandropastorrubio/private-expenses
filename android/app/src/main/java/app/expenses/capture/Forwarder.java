package app.expenses.capture;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Bundle;
import android.util.Log;

import java.time.Instant;
import java.util.List;

/** Finds the installed Expenses web app and hands it the payment text. Nothing leaves the phone. */
final class Forwarder {
    static final String TAG = "ExpensesCapture";

    /** The Expenses web app; its installed copy (a Chrome "WebAPK") is matched by this address, set at build time. */
    static final String APP_HOST = BuildConfig.APP_HOST;
    static final String APP_LABEL = "Expenses";

    private static final String WEBAPK_PREFIX = "org.chromium.webapk.";
    private static final String WEBAPK_START_URL = "org.chromium.webapk.shell_apk.startUrl";
    private static final String CHANNEL = "payments";

    private Forwarder() {}

    /** The Expenses app's share activity, or null if it isn't installed (or can't receive shares yet). */
    static ComponentName findExpensesApp(Context ctx) {
        PackageManager pm = ctx.getPackageManager();
        Intent probe = new Intent(Intent.ACTION_SEND).setType("text/plain");
        List<ResolveInfo> targets = pm.queryIntentActivities(probe, 0);
        ComponentName byLabel = null;
        for (ResolveInfo ri : targets) {
            String pkg = ri.activityInfo.packageName;
            if (!pkg.startsWith(WEBAPK_PREFIX)) continue; // only apps installed from a website by Chrome
            ComponentName c = new ComponentName(pkg, ri.activityInfo.name);
            try {
                ApplicationInfo ai = pm.getApplicationInfo(pkg, PackageManager.GET_META_DATA);
                Bundle meta = ai.metaData;
                String start = meta == null ? null : meta.getString(WEBAPK_START_URL);
                if (start != null && start.startsWith("https://" + APP_HOST + "/")) return c;
                if (APP_LABEL.contentEquals(ai.loadLabel(pm))) byLabel = c;
            } catch (PackageManager.NameNotFoundException ignored) {
                // uninstalled meanwhile
            }
        }
        return byLabel;
    }

    /**
     * Posts "Tap to add" for the payment; the tap shares the text with Expenses. (Opening Expenses
     * straight from the background is blocked by Android 10+ and unreliable even with extra
     * permissions, so a tap is the dependable route.) {@code paidAt} travels as the share's title
     * so the expense keeps the payment time even if you tap later.
     */
    static boolean deliver(Context ctx, String text, long paidAt) {
        ComponentName target = findExpensesApp(ctx);
        if (target == null) {
            Log.w(TAG, "Expenses app not found or can't receive shares yet");
            return false;
        }
        Intent share = new Intent(Intent.ACTION_SEND)
                .setComponent(target)
                .setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, text)
                .putExtra(Intent.EXTRA_SUBJECT, Instant.ofEpochMilli(paidAt).toString())
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        notifyTapToAdd(ctx, share, text, paidAt);
        return true;
    }

    /** Expenses can't receive it (not installed / not updated yet): don't lose the payment silently. */
    static void notifyAddByHand(Context ctx, String text, long paidAt) {
        Intent open = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        post(ctx, open, ctx.getString(R.string.add_by_hand), text, paidAt);
    }

    private static void notifyTapToAdd(Context ctx, Intent share, String text, long paidAt) {
        post(ctx, share, ctx.getString(R.string.tap_to_add), text, paidAt);
    }

    private static void post(Context ctx, Intent onTap, String title, String text, long paidAt) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(
                CHANNEL, ctx.getString(R.string.channel_payments), NotificationManager.IMPORTANCE_HIGH));
        int id = (int) paidAt;
        PendingIntent tap = PendingIntent.getActivity(ctx, id, onTap,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setWhen(paidAt)
                .setShowWhen(true)
                .setContentIntent(tap)
                .setAutoCancel(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE) // amount hidden on the lock screen
                .build();
        nm.notify(id, n);
    }
}
