package app.expenses.capture;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.text.format.DateUtils;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/** Setup checklist: each step shows ✅ or a button that opens the right Android setting. */
public class MainActivity extends Activity {
    private LinearLayout list;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(20);
        list.setPadding(pad, pad, pad, pad);
        ScrollView scroll = new ScrollView(this);
        scroll.setFitsSystemWindows(true);
        scroll.addView(list);
        setContentView(scroll);
    }

    @Override
    protected void onResume() {
        super.onResume();
        render();
    }

    private void render() {
        list.removeAllViews();
        heading(getString(R.string.app_name));
        para("Turns each card payment in £ into a \"Tap to add\" notification that opens "
                + "the Expenses app already filled in: you only pick a category. "
                + "It has no internet permission: nothing can leave this phone through it.");

        ComponentName listener = new ComponentName(this, CaptureService.class);
        boolean granted = getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(listener);
        // After an app update Android sometimes doesn't reconnect the listener: ask it to.
        if (granted && CaptureService.running == null) NotificationListenerService.requestRebind(listener);
        step(granted, "1. Notification access",
                "Android shows it every notification; it only looks at your bank's (" + BuildConfig.BANK_PACKAGE + ") and ignores the rest. "
                        + "If the switch is greyed out: App info → ⋮ → Allow restricted settings, then try again.",
                "Open setting", v -> startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)));
        if (granted) {
            para(CaptureService.running != null ? "Listener: running."
                    : "Listener: not running. Turn notification access off and on again (Open setting).");
            if (CaptureService.running == null) {
                button("Open setting", v -> startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)));
            }
        }
        para("Some phones stop background listeners. If yours does: Settings → Apps → Expenses Capture → "
                + "let it run in the background and turn off battery saving for it.");
        button("App settings (background, battery)", v -> startActivity(new Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + getPackageName()))));

        ComponentName expenses = Forwarder.findExpensesApp(this);
        step(expenses != null, "2. Expenses app can receive payments",
                expenses != null ? "Found (" + expenses.getPackageName() + ")."
                        : "Install the Expenses web app from Chrome. If it's installed, open about://webapks in "
                        + "Chrome → Expenses → Update, and wait until the phone is charging on Wi-Fi.",
                null, null);

        boolean canNotify = Build.VERSION.SDK_INT < 33
                || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        step(canNotify, "3. Notifications",
                "After each £ payment you get \"Tap to add to Expenses\"; the tap opens Expenses already filled in.",
                "Allow notifications", v -> requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 1));

        android.content.SharedPreferences prefs = getSharedPreferences(CaptureService.PREFS, MODE_PRIVATE);
        long last = prefs.getLong(CaptureService.PREF_LAST_SEEN, 0);
        para("Last £ payment: " + (last == 0 ? "none yet"
                : DateUtils.getRelativeTimeSpanString(last, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS)
                + (prefs.getBoolean(CaptureService.PREF_LAST_OK, true) ? "" : " — Expenses couldn't receive it, add it by hand")));

        button("Check bank notifications now", v -> {
            CaptureService service = CaptureService.running;
            if (service == null) {
                show("The listener isn't running, so payments can't be seen. Turn notification access "
                        + "off and on again, and let the app run in the background (see above).");
                return;
            }
            java.util.List<String> report = service.scanActive();
            show(report.isEmpty()
                    ? "No bank notifications in the shade right now. (The check only sees ones you "
                            + "haven't dismissed.)"
                    : "Bank notifications in the shade:\n• " + String.join("\n• ", report));
        });

        button("Send a test payment (£4.50 at Test)", v -> {
            if (!Forwarder.deliver(this, "Pagaste 4,50 GBP (5,32 €) en Test", System.currentTimeMillis())) {
                Toast.makeText(this, "Expenses app not found — see step 2", Toast.LENGTH_LONG).show();
            }
        });
    }

    private void show(String message) {
        new android.app.AlertDialog.Builder(this).setMessage(message).setPositiveButton("OK", null).show();
        render();
    }

    private void step(boolean ok, String title, String detail, String action, View.OnClickListener onAction) {
        TextView t = text((ok ? "✅ " : "⬜ ") + title, 17);
        t.setPadding(0, dp(16), 0, dp(4));
        list.addView(t);
        para(detail);
        if (!ok && action != null) button(action, onAction);
    }

    private void heading(String s) {
        list.addView(text(s, 24));
    }

    private void para(String s) {
        TextView t = text(s, 14);
        t.setAlpha(0.8f);
        t.setPadding(0, dp(4), 0, dp(4));
        list.addView(t);
    }

    private void button(String label, View.OnClickListener onClick) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setOnClickListener(onClick);
        list.addView(b);
    }

    private TextView text(String s, int sp) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        return t;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
