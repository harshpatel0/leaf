package com.harshpatel.leaf.installer;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;

/**
 * Downloads the newest Leaf from GitHub and hands it to Android as an update to this app, which has Leaf's package name and key. Android asks
 * first, and turns down anything signed with another key, so that isn't checked here. Then Leaf is where this was.
 */
public class Installer extends Activity {
    private static final String RELEASES = "https://github.com/harshpatel0/leaf/releases/download/";
    private static final String SAID = "com.harshpatel.leaf.installer.SAID";
    private static final int WAIT_MS = 20_000;
    private static final int ACCENT = 0xFFE4FF3A, INK = 0xFF10120A, PAGE = 0xFF0A0A0A, MUTED = 0xFFB0B0B0;

    private static final String NO_ANSWER = "Couldn’t reach GitHub. Check your internet and try again.";

    /** What leaf.json says. */
    private static final class Leaf {
        String version, url;
        int minAndroid;
        long size;
    }

    private Leaf newest;
    private TextView title, words;
    private ProgressBar bar;
    private Button button;
    /** It's in Android's settings, allowing this to install. */
    private boolean allowing;
    private volatile boolean closed;

    private final BroadcastReceiver said = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            heard(intent);
        }
    };

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        draw();
        IntentFilter filter = new IntentFilter(SAID);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(said, filter, RECEIVER_NOT_EXPORTED);
        else registerReceiver(said, filter);
        look();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!allowing) return;
        allowing = false;
        if (mayInstall()) get();
    }

    @Override
    protected void onDestroy() {
        closed = true;
        unregisterReceiver(said);
        super.onDestroy();
    }

    private void look() {
        show("Leaf Installer", "Looking for the newest Leaf.", null, null);
        away(() -> {
            Leaf leaf = new Leaf();
            try {
                JSONObject json = new JSONObject(read(getString(R.string.newest)));
                leaf.version = json.getString("version");
                leaf.url = json.getString("url");
                leaf.size = json.getLong("size");
                leaf.minAndroid = json.getInt("minAndroid");
                if (!testing() && !leaf.url.startsWith(RELEASES)) throw new IOException();
            } catch (Exception e) {
                here(() -> show("Leaf Installer", NO_ANSWER, "Try again", this::look));
                return;
            }
            here(() -> found(leaf));
        });
    }

    private void found(Leaf leaf) {
        newest = leaf;
        if (Build.VERSION.SDK_INT < leaf.minAndroid) {
            show("Leaf Installer", "Leaf needs a newer Android than this phone has.", null, null);
        } else if (!testing() && !Arrays.asList(Build.SUPPORTED_ABIS).contains("arm64-v8a")) {
            show("Leaf Installer", "Leaf needs a 64-bit ARM phone, and this isn’t one.", null, null);
        } else {
            offer("This gets Leaf from GitHub and puts it in this app’s place.");
        }
    }

    private void offer(String why) {
        show("Leaf " + newest.version, why, "Get Leaf (" + Math.round(newest.size / 1e6) + " MB)", this::get);
    }

    private boolean mayInstall() {
        return Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
    }

    private void get() {
        if (!mayInstall()) {
            show("Leaf " + newest.version, "First, let this app install Leaf. Turn it on in the next screen, then come back.", "Open settings", () -> {
                allowing = true;
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
            });
            return;
        }
        Leaf leaf = newest;
        show("Leaf " + leaf.version, "Downloading.", null, null);
        progress(0);
        away(() -> {
            // Leaf clears this folder the first time it opens (src/updates/store.ts).
            File file = new File(new File(getCacheDir(), "updates"), "Leaf-" + leaf.version + ".apk");
            try {
                if (file.length() != leaf.size) download(leaf, file);
            } catch (Exception e) {
                file.delete();
                here(() -> offer("Leaf didn’t download. Check your internet and your phone’s free space, then try again."));
                return;
            }
            here(() -> show("Leaf " + leaf.version, "When it’s done, open Leaf from your apps.", null, null));
            try {
                hand(file);
            } catch (Exception e) {
                here(() -> offer("Your phone wouldn’t take Leaf. Try again."));
            }
        });
    }

    private void download(Leaf leaf, File file) throws IOException {
        file.getParentFile().mkdirs();
        HttpURLConnection from = open(leaf.url);
        try (InputStream in = from.getInputStream(); OutputStream out = new FileOutputStream(file)) {
            byte[] some = new byte[1 << 16];
            long had = 0;
            int shown = 0;
            for (int n; (n = in.read(some)) > 0; ) {
                had += n;
                if (closed || had > leaf.size) throw new IOException();
                out.write(some, 0, n);
                int now = (int) (had * 100 / leaf.size);
                if (now == shown) continue;
                shown = now;
                here(() -> progress(now));
            }
            if (had != leaf.size) throw new IOException();
        } finally {
            from.disconnect();
        }
    }

    /** Gives it to Android, which says what comes of it to `said`. */
    private void hand(File file) throws IOException {
        PackageInstaller installer = getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo old : installer.getMySessions()) installer.abandonSession(old.getSessionId());
        PackageInstaller.SessionParams about = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        about.setAppPackageName(getPackageName());
        about.setSize(file.length());
        int id = installer.createSession(about);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (InputStream in = new FileInputStream(file); OutputStream out = session.openWrite("Leaf.apk", 0, file.length())) {
                byte[] some = new byte[1 << 16];
                for (int n; (n = in.read(some)) > 0; ) out.write(some, 0, n);
                session.fsync(out);
            }
            // Android fills in what happened, so it has to be able to change it. Only this app can hear it.
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            session.commit(PendingIntent.getBroadcast(this, id, new Intent(SAID).setPackage(getPackageName()), flags).getIntentSender());
        }
    }

    /** When it goes in, this app is gone before it could hear so. */
    private void heard(Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent ask = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (ask != null) startActivity(ask);
        } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
            offer("Leaf isn’t on yet. Try again when you’re ready.");
        } else if (status == PackageInstaller.STATUS_FAILURE_BLOCKED) {
            offer("Your phone blocked it. On a Samsung, switch off Auto Blocker. Or use Leaf Installer on a computer.");
        } else if (status == PackageInstaller.STATUS_FAILURE_STORAGE) {
            offer("There isn’t enough space for Leaf. Free some up and try again.");
        } else if (status != PackageInstaller.STATUS_SUCCESS) {
            offer("Your phone turned Leaf down. Try again, or use Leaf Installer on a computer.");
        }
    }

    private boolean testing() {
        return getResources().getBoolean(R.bool.test);
    }

    private static HttpURLConnection open(String address) throws IOException {
        HttpURLConnection to = (HttpURLConnection) new URL(address).openConnection();
        to.setConnectTimeout(WAIT_MS);
        to.setReadTimeout(WAIT_MS);
        to.setUseCaches(false);
        if (to.getResponseCode() != 200) throw new IOException();
        return to;
    }

    private static String read(String address) throws IOException {
        HttpURLConnection from = open(address);
        try (InputStream in = from.getInputStream()) {
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] some = new byte[4096];
            for (int n; (n = in.read(some)) > 0 && all.size() < 1 << 16; ) all.write(some, 0, n);
            return all.toString("UTF-8");
        } finally {
            from.disconnect();
        }
    }

    private static void away(Runnable work) {
        new Thread(work).start();
    }

    private void here(Runnable work) {
        runOnUiThread(() -> {
            if (!closed) work.run();
        });
    }

    private void show(String heading, String say, String label, Runnable press) {
        title.setText(heading);
        words.setText(say);
        bar.setVisibility(View.INVISIBLE);
        button.setVisibility(label == null ? View.INVISIBLE : View.VISIBLE);
        button.setText(label);
        button.setOnClickListener(press == null ? null : (view) -> press.run());
    }

    private void progress(int percent) {
        bar.setVisibility(View.VISIBLE);
        bar.setProgress(percent);
    }

    private void draw() {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        Typeface regular = Typeface.createFromAsset(getAssets(), "GlacialIndifference-Regular.ttf");
        Typeface bold = Typeface.createFromAsset(getAssets(), "GlacialIndifference-Bold.ttf");

        LinearLayout all = new LinearLayout(this);
        all.setOrientation(LinearLayout.VERTICAL);
        all.setGravity(Gravity.CENTER);
        all.setPadding(dp(32), dp(32), dp(32), dp(32));

        ImageView leaf = new ImageView(this);
        leaf.setImageResource(R.mipmap.leaf);
        all.addView(leaf, new LinearLayout.LayoutParams(dp(160), dp(160)));

        title = text(all, bold, 34, Color.WHITE);
        words = text(all, regular, 18, MUTED);
        words.setLineSpacing(0, 1.2f);
        words.setMinLines(3);
        words.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);

        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setProgressTintList(android.content.res.ColorStateList.valueOf(ACCENT));
        LinearLayout.LayoutParams wide = new LinearLayout.LayoutParams(dp(260), dp(24));
        wide.topMargin = dp(12);
        all.addView(bar, wide);

        button = new Button(this);
        button.setAllCaps(false);
        button.setTypeface(bold);
        button.setTextSize(18);
        button.setTextColor(INK);
        button.setStateListAnimator(null);
        button.setPadding(dp(28), 0, dp(28), 0);
        GradientDrawable round = new GradientDrawable();
        round.setColor(ACCENT);
        round.setCornerRadius(dp(28));
        button.setBackground(round);
        LinearLayout.LayoutParams tall = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(56));
        tall.topMargin = dp(12);
        all.addView(button, tall);

        // Scrolls if the words are big or the phone's on its side.
        ScrollView page = new ScrollView(this);
        page.setFillViewport(true);
        page.setBackgroundColor(PAGE);
        page.addView(all);
        page.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        getWindow().setStatusBarColor(PAGE);
        getWindow().setNavigationBarColor(PAGE);
        setContentView(page);
    }

    private TextView text(LinearLayout into, Typeface font, int size, int colour) {
        TextView view = new TextView(this);
        view.setTypeface(font);
        view.setTextSize(size);
        view.setTextColor(colour);
        view.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams space = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        space.bottomMargin = dp(10);
        into.addView(view, space);
        return view;
    }

    private int dp(int size) {
        return Math.round(size * getResources().getDisplayMetrics().density);
    }
}
