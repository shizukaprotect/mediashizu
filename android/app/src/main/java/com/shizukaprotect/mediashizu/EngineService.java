/* Copyright (C) 2026 shizukaprotect
 * SPDX-License-Identifier: GPL-3.0-only */
package com.shizukaprotect.mediashizu;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.content.res.AssetManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.text.format.DateUtils;
import android.util.Log;

import com.yausername.ffmpeg.FFmpeg;
import com.yausername.youtubedl_android.YoutubeDL;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.ArrayDeque;
import java.util.Enumeration;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** Python motorunu çalıştırır; ekran kapansa da indirmeler sürsün diye ön plan hizmetidir. */
public class EngineService extends Service {
    interface Listener {
        void onStatus(int text);
        void onReady(String address, String key);
        void onFailed(String details);
    }

    private static final String TAG = "MediaShizu";
    private static final String CHANNEL = "engine";
    private static final String CHANNEL_DONE = "done";
    private static final String YTDLP_URL = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp";
    private static final String YTDLP_SUMS = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS";
    private static final Pattern ADDRESS = Pattern.compile("http://127\\.0\\.0\\.1:\\d+");
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private static Listener listener;
    private static int status = R.string.start_begin; // yazı gösterilirken telefonun dilinde okunur
    private static String address;
    private static String key;
    private static String failure;
    private static EngineService running;

    private Process process;
    private boolean started;
    private boolean busy;
    private long nextStart; // ileri bir saate kurulan ilk indirme (saniye), yoksa 0
    private ConnectivityManager.NetworkCallback network;
    private int finishedCount;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private volatile boolean stopping;

    /** Ana iş parçacığından çağrılır; son durumu hemen bildirir. */
    static void listen(Listener next) {
        listener = next;
        if (next == null) return;
        if (address != null) next.onReady(address, key);
        else if (failure != null) next.onFailed(failure);
        else next.onStatus(status);
    }

    static void start(Context context) {
        Intent intent = new Intent(context, EngineService.class);
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
        else context.startService(intent);
    }

    /** Kurulan indirmenin saati geldi: motor uyuyorsa uyanır, kapanmışsa yeniden açılır. */
    static void wake(Context context) {
        if (running != null) running.stayAwake();
        else start(context);
    }

    /** İndirme başlayana kadar işlemciyi ayakta tutar; başlayınca süreyi setBusy uzatır. */
    private void stayAwake() {
        prepareLocks();
        if (!busy) wakeLock.acquire(TimeUnit.MINUTES.toMillis(3));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        running = this;
        createChannels(this);
        Notification notification = notification(getString(R.string.notify_open), getString(R.string.notify_idle), -1);
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        else startForeground(1, notification);
        if (!started) {
            started = true;
            address = null;
            failure = null;
            status = R.string.start_begin;
            watchNetwork();
            stayAwake();
            new Thread(this::run, "engine").start();
        }
        return START_NOT_STICKY;
    }

    private File networkFile() {
        return new File(getFilesDir(), "network");
    }

    /** "Yalnızca Wi-Fi" ayarı için ağın kotalı olup olmadığını motora bildirir. */
    private void watchNetwork() {
        network = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onCapabilitiesChanged(Network changed, NetworkCapabilities capabilities) {
                write(capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) ? "free" : "metered");
            }

            @Override
            public void onLost(Network lost) {
                write("none");
            }

            private void write(String state) {
                try (OutputStream out = new FileOutputStream(networkFile())) {
                    out.write(state.getBytes(StandardCharsets.US_ASCII));
                } catch (IOException error) {
                    Log.w(TAG, "Ağ durumu yazılamadı", error);
                }
            }
        };
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(network);
    }

    static void createChannels(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, context.getString(R.string.channel_progress), NotificationManager.IMPORTANCE_LOW));
        manager.createNotificationChannel(new NotificationChannel(CHANNEL_DONE, context.getString(R.string.channel_done), NotificationManager.IMPORTANCE_DEFAULT));
    }

    private Notification.Builder builder(String channel, String title, String text) {
        return builder(this, channel, title, text);
    }

    private static Notification.Builder builder(Context context, String channel, String title, String text) {
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(context, channel) : new Notification.Builder(context);
        PendingIntent open = PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        return builder.setSmallIcon(R.drawable.ic_notify).setContentTitle(title).setContentText(text).setContentIntent(open);
    }

    private Notification notification(String title, String text, int percent) {
        Notification.Builder builder = builder(CHANNEL, title, text).setOngoing(true).setOnlyAlertOnce(true);
        if (percent >= 0) builder.setProgress(100, percent, percent == 0);
        return builder.build();
    }

    /** Android uygulamanın arkadan açılmasına izin vermediyse kullanıcıdan dokunması istenir. */
    static void askToOpen(Context context) {
        createChannels(context);
        context.getSystemService(NotificationManager.class).notify(2,
                builder(context, CHANNEL_DONE, context.getString(R.string.later_due), context.getString(R.string.later_tap)).setAutoCancel(true).build());
    }

    private String idleText() {
        if (nextStart == 0) return getString(R.string.notify_idle);
        return getString(R.string.later_next, DateUtils.formatDateTime(this, nextStart * 1000, DateUtils.FORMAT_SHOW_TIME | DateUtils.FORMAT_SHOW_WEEKDAY));
    }

    /** Motorun yazdığı durum satırlarını bildirime çevirir. */
    private void onEngineLine(String line) {
        try {
            if (line.startsWith("@durum ")) {
                JSONObject status = new JSONObject(line.substring(7));
                int active = status.getInt("active");
                int percent = status.getInt("percent");
                long next = status.optLong("next");
                String title = active == 1 ? status.optString("title") : getString(R.string.downloads_running, active);
                String progress = progress(percent, status.optDouble("speed", 0));
                MAIN.post(() -> {
                    if (stopping) return;
                    setBusy(active > 0);
                    if (next != nextStart) StartAlarm.set(this, next);
                    nextStart = next;
                    Notification shown = active == 0
                            ? notification(getString(R.string.notify_open), idleText(), -1)
                            : notification(title, progress, percent);
                    getSystemService(NotificationManager.class).notify(1, shown);
                    if (active == 0) ShizuWidget.show(this, "MediaShizu", getString(R.string.widget_idle), -1);
                    else ShizuWidget.show(this, title, progress, percent);
                });
            } else if (line.startsWith("@bitti ")) {
                JSONObject result = new JSONObject(line.substring(7));
                MAIN.post(() -> {
                    // Uygulama ekrandaysa arayüz zaten haber veriyor.
                    if (stopping || listener != null) return;
                    String title = getString(result.optBoolean("ok") ? R.string.download_done : R.string.download_failed);
                    getSystemService(NotificationManager.class).notify(100 + finishedCount++ % 20,
                            builder(CHANNEL_DONE, title, result.optString("title")).setAutoCancel(true).build());
                });
            }
        } catch (JSONException error) {
            Log.w(TAG, "Durum satırı okunamadı", error);
        }
    }

    private String progress(int percent, double bytes) {
        if (bytes < 1024) return getString(R.string.progress, percent);
        String speed = bytes < 1024 * 1024 ? getString(R.string.speed_kb, Math.round(bytes / 1024))
                : getString(R.string.speed_mb, bytes / 1024 / 1024);
        return getString(R.string.progress_speed, percent, speed);
    }

    /** İndirme sürerken ekran kapansa da işlemci ve Wi-Fi uyumaz; bitince hemen bırakılır. */
    private void setBusy(boolean next) {
        if (busy == next) return;
        busy = next;
        prepareLocks();
        if (next) {
            wakeLock.acquire(TimeUnit.HOURS.toMillis(6));
            wifiLock.acquire();
        } else {
            if (wakeLock.isHeld()) wakeLock.release();
            if (wifiLock.isHeld()) wifiLock.release();
        }
    }

    @SuppressWarnings("deprecation")
    private void prepareLocks() {
        if (wakeLock == null) {
            wakeLock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MediaShizu:indirme");
            wakeLock.setReferenceCounted(false);
            WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
            wifiLock = wifi.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "MediaShizu:indirme");
            wifiLock.setReferenceCounted(false);
        }
    }

    /** Uygulama son kullanılanlardan kaydırılınca iş yoksa arkada açık kalmaz; saatini bekleyen indirme de iştir. */
    @Override
    public void onTaskRemoved(Intent root) {
        if (!busy && nextStart == 0) stopSelf();
    }

    private void say(int text) {
        MAIN.post(() -> {
            status = text;
            if (listener != null) listener.onStatus(text);
        });
    }

    private void run() {
        ArrayDeque<String> lastLines = new ArrayDeque<>();
        try {
            long begin = System.currentTimeMillis();
            boolean first = updated() == 0;
            say(first ? R.string.start_first : R.string.start_prepare);
            // İlk açılışta dosyalar çıkarılırken güncel yt-dlp de aynı anda iner.
            applyUpdate();
            Thread update = new Thread(this::downloadYtDlp, "update");
            if (first) update.start();
            YoutubeDL.INSTANCE.init(getApplicationContext());
            FFmpeg.INSTANCE.init(getApplicationContext());
            long ready = System.currentTimeMillis();
            if (first) {
                say(R.string.start_update);
                update.join(12000); // internet yavaşsa eldeki sürümle açılır, yenisi sonraki açılışta devreye girer
            }
            applyUpdate();
            long updated = System.currentTimeMillis();
            File app = unpackApp();
            for (boolean again = false; ; again = true) {
                File code = unpackYtDlp();
                say(R.string.start_engine);
                byte[] random = new byte[24];
                new SecureRandom().nextBytes(random);
                StringBuilder secret = new StringBuilder();
                for (byte b : random) secret.append(String.format("%02x", b));

                ProcessBuilder builder = command(app, code, secret.toString());
                long unpacked = System.currentTimeMillis();
                builder.environment().put("MEDIASHIZU_LAUNCH", unpacked + " hazırlık " + (ready - begin) + ", güncelleme " + (updated - ready) + ", dosyalar " + (unpacked - updated));
                process = builder.start();
                if (stopping) process.destroy();
                boolean opened = false;
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        if (line.startsWith("@")) {
                            onEngineLine(line);
                            continue;
                        }
                        Log.i(TAG, line);
                        lastLines.add(line);
                        if (lastLines.size() > 25) lastLines.remove();
                        Matcher match = ADDRESS.matcher(line);
                        if (opened || !match.find()) continue;
                        opened = true;
                        memory().edit().putBoolean("trial", false).apply(); // bu yt-dlp sürümü çalışıyor
                        if (!first && System.currentTimeMillis() - updated() > TimeUnit.DAYS.toMillis(1)) update.start();
                        String found = match.group();
                        MAIN.post(() -> {
                            if (address != null) return;
                            address = found;
                            key = secret.toString();
                            if (listener != null) listener.onReady(address, key);
                        });
                    }
                }
                int exit = process.waitFor();
                if (exit == 0 || stopping) break;
                if (opened || again || !restorePrevious()) throw new IOException(getString(R.string.engine_stopped, exit));
                say(R.string.start_previous);
                lastLines.clear();
            }
        } catch (Throwable error) {
            Log.e(TAG, "Motor hatası", error);
            if (!stopping) {
                String details = error + "\n\n" + String.join("\n", lastLines);
                MAIN.post(() -> {
                    address = null;
                    failure = details;
                    if (listener != null) listener.onFailed(details);
                });
            }
        }
        MAIN.post(this::stopSelf);
    }

    static File downloads() {
        return new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "MediaShizu");
    }

    private ProcessBuilder command(File app, File code, String secret) {
        String bin = getApplicationInfo().nativeLibraryDir;
        File base = new File(getNoBackupFilesDir(), YoutubeDL.baseName);
        String python = new File(base, "packages/python/usr").getPath();
        String ffmpeg = new File(base, "packages/ffmpeg/usr").getPath();
        File downloads = downloads();

        ProcessBuilder builder = new ProcessBuilder(bin + "/libpython.so", new File(app, "mediashizu.py").getPath(), "--no-browser");
        builder.redirectErrorStream(true);
        builder.directory(app);
        Map<String, String> env = builder.environment();
        env.put("LD_LIBRARY_PATH", python + "/lib:" + ffmpeg + "/lib");
        env.put("PATH", System.getenv("PATH") + ":" + bin);
        env.put("PYTHONHOME", python);
        env.put("PYTHONPATH", code.getPath());
        env.put("PYTHONUTF8", "1");
        env.put("PYTHONUNBUFFERED", "1");
        env.put("PYTHONPYCACHEPREFIX", compiled().getPath()); // derlenen kod saklanır, sonraki açılışlar hızlanır
        env.put("SSL_CERT_FILE", python + "/etc/tls/cert.pem");
        env.put("HOME", getFilesDir().getPath());
        env.put("TMPDIR", getCacheDir().getPath());
        env.put("MEDIASHIZU_ANDROID", "1");
        env.put("MEDIASHIZU_KEY", secret);
        env.put("MEDIASHIZU_LANGUAGE", getString(R.string.language)); // başlatma hatasında görünen konsol yazıları için
        env.put("MEDIASHIZU_DATA", new File(getFilesDir(), "data").getPath());
        env.put("MEDIASHIZU_DOWNLOADS", downloads.getPath());
        env.put("MEDIASHIZU_FFMPEG", bin + "/libffmpeg.so");
        env.put("MEDIASHIZU_NETWORK", networkFile().getPath());
        env.put("MEDIASHIZU_QJS", bin + "/libqjs.so");
        return builder;
    }

    private File ytDlp() {
        return new File(getNoBackupFilesDir(), YoutubeDL.baseName + "/" + YoutubeDL.ytdlpDirName + "/" + YoutubeDL.ytdlpBin);
    }

    private File compiled() {
        return new File(getNoBackupFilesDir(), "pycache");
    }

    private long updated() {
        return getSharedPreferences("engine", MODE_PRIVATE).getLong("updated", 0);
    }

    private SharedPreferences memory() {
        return getSharedPreferences("engine", MODE_PRIVATE);
    }

    private File previous() {
        return new File(getNoBackupFilesDir(), "yt-dlp.old");
    }

    /** İnip denetlenmiş yeni yt-dlp'yi devreye alır. Eskisi, yenisi bir kez açılana kadar saklanır. */
    private void applyUpdate() {
        File waiting = new File(getNoBackupFilesDir(), "yt-dlp.new"), target = ytDlp();
        if (!waiting.exists() || !target.isFile()) return;
        // Denenmemiş bir sürüm, çalıştığı bilinen eskisinin yerine saklanmaz.
        if (!(memory().getBoolean("trial", false) && previous().isFile())) {
            previous().delete();
            if (!target.renameTo(previous())) return;
        }
        memory().edit().putBoolean("trial", true).commit();
        if (!waiting.renameTo(target)) previous().renameTo(target);
    }

    /** Yeni sürüm motoru açamadıysa eskisine döner; aynı bozuk sürüm bir daha indirilmez. */
    private boolean restorePrevious() {
        if (!memory().getBoolean("trial", false) || !previous().isFile()) return false;
        try {
            memory().edit().putString("bad", sha256(ytDlp())).putBoolean("trial", false).commit();
        } catch (IOException error) {
            Log.w(TAG, "Bozuk sürüm işaretlenemedi", error);
        }
        return previous().renameTo(ytDlp());
    }

    /** Python sıkıştırılmış dosyadan her açılışta yeniden derler; bu yüzden yt-dlp bir kez klasöre açılır. */
    private File unpackYtDlp() {
        File source = ytDlp(), target = new File(getNoBackupFilesDir(), "yt-dlp-code"), part = new File(getNoBackupFilesDir(), "yt-dlp-code.part");
        String stamp = source.length() + ":" + source.lastModified();
        SharedPreferences memory = getSharedPreferences("engine", MODE_PRIVATE);
        if (target.isDirectory() && stamp.equals(memory.getString("unpacked", ""))) return target;
        delete(part);
        try (ZipFile zip = new ZipFile(source)) {
            String root = part.getCanonicalPath() + File.separator;
            byte[] buffer = new byte[65536];
            for (Enumeration<? extends ZipEntry> all = zip.entries(); all.hasMoreElements(); ) {
                ZipEntry entry = all.nextElement();
                if (entry.isDirectory()) continue;
                File file = new File(part, entry.getName());
                if (!file.getCanonicalPath().startsWith(root)) throw new IOException("Geçersiz yol: " + entry.getName());
                File folder = file.getParentFile();
                if (folder != null && !folder.isDirectory() && !folder.mkdirs()) throw new IOException("Klasör oluşturulamadı: " + folder);
                try (InputStream in = zip.getInputStream(entry); OutputStream out = new FileOutputStream(file)) {
                    for (int count; (count = in.read(buffer)) > 0; ) out.write(buffer, 0, count);
                }
            }
            delete(target);
            delete(compiled());
            if (!part.renameTo(target)) throw new IOException("Taşınamadı: " + target);
            memory.edit().putString("unpacked", stamp).apply();
            return target;
        } catch (IOException error) {
            Log.w(TAG, "yt-dlp açılamadı, sıkıştırılmış dosya kullanılacak", error);
            delete(part);
            return source;
        }
    }

    /** Yayıncının listesindeki SHA-256 özeti. */
    private static String expectedHash() throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(YTDLP_SUMS).openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(20000);
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream(), StandardCharsets.US_ASCII))) {
            for (String line; (line = reader.readLine()) != null; ) {
                if (line.matches("[0-9a-fA-F]{64}\\s+\\*?yt-dlp")) return line.substring(0, 64).toLowerCase(Locale.ROOT);
            }
        } finally {
            connection.disconnect();
        }
        throw new IOException("yt-dlp özeti bulunamadı");
    }

    private static String sha256(File file) throws IOException {
        try (InputStream in = new FileInputStream(file)) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[65536];
            for (int count; (count = in.read(buffer)) > 0; ) digest.update(buffer, 0, count);
            StringBuilder text = new StringBuilder();
            for (byte b : digest.digest()) text.append(String.format("%02x", b));
            return text.toString();
        } catch (NoSuchAlgorithmException error) {
            throw new IOException(error);
        }
    }

    /** Siteler sık değiştiği için yt-dlp günde bir kez güncellenir; yeni sürüm sonraki açılışta devreye girer. */
    private void downloadYtDlp() {
        File part = new File(getCacheDir(), "yt-dlp." + System.nanoTime() + ".part");
        try {
            String expected = expectedHash();
            if (expected.equals(memory().getString("bad", ""))) return; // bu sürüm motoru açamamıştı, yenisi beklenir
            HttpURLConnection connection = (HttpURLConnection) new URL(YTDLP_URL).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(20000);
            try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(part)) {
                byte[] buffer = new byte[65536];
                for (int count; (count = in.read(buffer)) > 0 && !stopping; ) {
                    out.write(buffer, 0, count);
                }
            } finally {
                connection.disconnect();
            }
            if (stopping) return;
            // Yarım, bozuk veya değiştirilmiş dosya çalışan sürümün yerine geçmesin.
            if (!expected.equals(sha256(part))) throw new IOException("yt-dlp özeti tutmuyor");
            try (ZipFile zip = new ZipFile(part)) {
                if (zip.getEntry("yt_dlp/__init__.py") == null) throw new IOException("Beklenmeyen dosya");
            }
            File target = new File(getNoBackupFilesDir(), "yt-dlp.new");
            if (!part.renameTo(target)) throw new IOException("Taşınamadı: " + target);
            getSharedPreferences("engine", MODE_PRIVATE).edit().putLong("updated", System.currentTimeMillis()).apply();
        } catch (IOException error) {
            Log.w(TAG, "yt-dlp güncellenemedi", error);
        } finally {
            part.delete();
        }
    }

    private File unpackApp() throws IOException {
        File target = new File(getNoBackupFilesDir(), "app");
        SharedPreferences memory = getSharedPreferences("engine", MODE_PRIVATE);
        long version = 0;
        try {
            version = getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime;
        } catch (PackageManager.NameNotFoundException error) {
            Log.w(TAG, "Sürüm okunamadı", error);
        }
        if (version != 0 && target.isDirectory() && memory.getLong("app", 0) == version) return target; // uygulama güncellenmedi
        memory.edit().remove("app").commit(); // yarıda kesilirse sonraki açılışta baştan kopyalanır
        delete(target);
        copyAssets("mediashizu", target);
        memory.edit().putLong("app", version).apply();
        return target;
    }

    private void copyAssets(String path, File target) throws IOException {
        AssetManager assets = getAssets();
        String[] children = assets.list(path);
        if (children != null && children.length > 0) {
            if (!target.isDirectory() && !target.mkdirs()) throw new IOException(getString(R.string.folder_failed, target.getPath()));
            for (String child : children) copyAssets(path + "/" + child, new File(target, child));
            return;
        }
        try (InputStream in = assets.open(path); OutputStream out = new FileOutputStream(target)) {
            byte[] buffer = new byte[65536];
            for (int count; (count = in.read(buffer)) > 0; ) out.write(buffer, 0, count);
        }
    }

    private static void delete(File file) {
        File[] children = file.listFiles();
        if (children != null) for (File child : children) delete(child);
        file.delete();
    }

    @Override
    public void onDestroy() {
        stopping = true;
        running = null;
        setBusy(false);
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (network != null) getSystemService(ConnectivityManager.class).unregisterNetworkCallback(network);
        if (process != null) process.destroy();
        address = null;
        status = R.string.start_begin;
        ShizuWidget.show(this, "MediaShizu", getString(R.string.widget_idle), -1);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
