/* Copyright (C) 2026 shizukaprotect
 * SPDX-License-Identifier: GPL-3.0-only */
package com.shizukaprotect.mediashizu;

import java.io.OutputStream;
import java.io.IOException;
import java.io.FileOutputStream;
import java.io.File;
import android.util.Base64;
import android.provider.MediaStore;
import android.os.Environment;
import android.content.ContentValues;
import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** MediaShizu arayüzünü gösterir. */
public class MainActivity extends Activity implements EngineService.Listener {
    private FrameLayout root;
    private WebView web;
    private WebChromeClient chrome;
    private View loading;
    private TextView message;
    private Button retry;
    private View fullscreen;
    private String home;
    private String sharedText;
    private boolean pageReady;
    private ClipboardManager clipboard;
    private ValueCallback<Uri[]> fileCallback;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        clipboard = getSystemService(ClipboardManager.class);
        root = new FrameLayout(this);
        setContentView(root);
        createWeb();
        createLoading();
        if (saved == null) readShare(getIntent());
        askPermissions();
        EngineService.start(this);
    }

    @Override
    protected void onStart() {
        super.onStart();
        EngineService.listen(this);
    }

    @Override
    protected void onStop() {
        EngineService.listen(null);
        super.onStop();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        readShare(intent);
        passShare();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != 2 || fileCallback == null) return;
        fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        fileCallback = null;
    }

    private void askPermissions() {
        List<String> wanted = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 33) wanted.add(Manifest.permission.POST_NOTIFICATIONS);
        if (Build.VERSION.SDK_INT <= 29) wanted.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
        wanted.removeIf(name -> checkSelfPermission(name) == PackageManager.PERMISSION_GRANTED);
        if (!wanted.isEmpty()) requestPermissions(wanted.toArray(new String[0]), 1);
    }

    private void createLoading() {
        int gap = Math.round(24 * getResources().getDisplayMetrics().density);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(gap, gap, gap, gap);
        box.setBackgroundColor(getColor(R.color.background));
        ImageView image = new ImageView(this);
        image.setImageResource(R.drawable.shizu);
        image.setAdjustViewBounds(true);
        box.addView(image, new LinearLayout.LayoutParams(gap * 11, ViewGroup.LayoutParams.WRAP_CONTENT));
        message = new TextView(this);
        message.setTextColor(Color.rgb(200, 206, 220));
        message.setTextSize(16);
        message.setGravity(Gravity.CENTER);
        message.setPadding(0, gap, 0, 0);
        box.addView(message);
        retry = new Button(this);
        retry.setText("Tekrar dene");
        retry.setVisibility(View.GONE);
        retry.setOnClickListener(view -> {
            retry.setVisibility(View.GONE);
            message.setGravity(Gravity.CENTER);
            message.setTextSize(16);
            message.setText("Yeniden başlatılıyor…");
            EngineService.start(this);
        });
        box.addView(retry, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        loading = box;
        root.addView(loading);
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void createWeb() {
        WebView.setWebContentsDebuggingEnabled(false);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.background));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "MediaShizuApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Bu pencerede yalnızca uygulamanın kendi sayfası açılır.
                if (home != null && request.getUrl().toString().startsWith(home + "/")) return false;
                // Sayfa başka uygulamaları özel bağlantılarla tetikleyemez.
                String scheme = request.getUrl().getScheme();
                if ("https".equals(scheme) || "http".equals(scheme)) open(new Intent(Intent.ACTION_VIEW, request.getUrl()));
                return true;
            }

            /** Tarayıcı süreci çökerse uygulama kapanmaz, arayüz yeniden kurulur. */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                root.removeView(view);
                view.destroy();
                recreate();
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (home == null || !url.startsWith(home)) return;
                pageReady = true;
                loading.setVisibility(View.GONE);
                passShare();
            }
        });
        chrome = new WebChromeClient() {
            private CustomViewCallback callback;

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> next, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = next;
                try {
                    // Bazı dosya yöneticileri .txt türünü tanımadığı için tüm dosyalar gösterilir.
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), 2);
                    return true;
                } catch (ActivityNotFoundException error) {
                    fileCallback = null;
                    return false;
                }
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback next) {
                fullscreen = view;
                callback = next;
                view.setBackgroundColor(Color.BLACK);
                root.addView(view);
                root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
            }

            @Override
            public void onHideCustomView() {
                if (fullscreen == null) return;
                root.removeView(fullscreen);
                root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
                fullscreen = null;
                callback.onCustomViewHidden();
            }
        };
        web.setWebChromeClient(chrome);
        root.addView(web);
    }

    @Override
    public void onStatus(String text) {
        message.setText(text);
    }

    @Override
    public void onReady(String address, String key) {
        if (address.equals(home)) return;
        home = address;
        pageReady = false;
        CookieManager.getInstance().setCookie(address, "mediashizu=" + key + "; Path=/; HttpOnly; SameSite=Strict",
                done -> web.loadUrl(address + "/"));
    }

    @Override
    public void onFailed(String details) {
        home = null;
        pageReady = false;
        loading.setVisibility(View.VISIBLE);
        message.setTextIsSelectable(true);
        message.setGravity(Gravity.START);
        message.setTextSize(13);
        retry.setVisibility(View.VISIBLE);
        message.setText("MediaShizu başlatılamadı. Bu yazının ekran görüntüsünü al:\n\n" + details);
    }

    private void readShare(Intent intent) {
        if (intent != null && Intent.ACTION_SEND.equals(intent.getAction())) sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
    }

    /** Paylaşılan bağlantıyı arayüze verir. */
    private void passShare() {
        if (!pageReady || sharedText == null) return;
        String text = JSONObject.quote(sharedText);
        sharedText = null;
        web.evaluateJavascript("location.hash='indir';takeLinks(" + text + ")||showMessage('Paylaşılan yazıda bağlantı yok.');", null);
    }

    private void open(Intent intent) {
        try {
            startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException error) {
            Toast.makeText(this, "Bunu açacak bir uygulama bulunamadı.", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onBackPressed() {
        if (fullscreen != null) chrome.onHideCustomView();
        else if (!pageReady) moveTaskToBack(true);
        else web.evaluateJavascript("closeTop()", closed -> {
            if ("true".equals(closed)) return;
            if (web.canGoBack()) web.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override
    protected void onDestroy() {
        root.removeAllViews();
        web.destroy();
        super.onDestroy();
    }

    /** Arayüzün telefonla ilgili düğmeleri. */
    private class Bridge {
        @JavascriptInterface
        public String clipboard() {
            ClipData clip = clipboard.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) return "";
            CharSequence text = clip.getItemAt(0).getText();
            return text == null ? "" : text.toString();
        }

        /** Arayüz yalnızca MediaShizu'nun indirdiği dosyaları açıp paylaşabilir. */
        private boolean allowed(String path) {
            try {
                return new File(path).getCanonicalPath().startsWith(EngineService.downloads().getCanonicalPath() + File.separator);
            } catch (IOException error) {
                return false;
            }
        }

        @JavascriptInterface
        public void openFile(String path) {
            if (!allowed(path)) return;
            MediaScannerConnection.scanFile(MainActivity.this, new String[]{path}, null, (name, uri) -> runOnUiThread(() -> {
                if (uri == null) {
                    Toast.makeText(MainActivity.this, "Dosya açılamadı: " + name, Toast.LENGTH_LONG).show();
                    return;
                }
                String type = getContentResolver().getType(uri);
                open(new Intent(Intent.ACTION_VIEW).setDataAndType(uri, type == null ? "*/*" : type)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            }));
        }

        /** Dosyaları WhatsApp gibi uygulamalara göndermek için paylaşım menüsünü açar. */
        @JavascriptInterface
        public void shareFiles(String json) {
            List<String> paths = new ArrayList<>();
            try {
                JSONArray list = new JSONArray(json);
                for (int i = 0; i < list.length(); i++) if (allowed(list.getString(i))) paths.add(list.getString(i));
            } catch (JSONException error) {
                return;
            }
            sharePaths(paths);
        }

        private void sharePaths(List<String> paths) {
            if (paths.isEmpty()) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Dosya paylaşılamadı.", Toast.LENGTH_LONG).show());
                return;
            }
            ArrayList<Uri> found = new ArrayList<>();
            int[] left = {paths.size()};
            MediaScannerConnection.scanFile(MainActivity.this, paths.toArray(new String[0]), null, (name, uri) -> runOnUiThread(() -> {
                if (uri != null) found.add(uri);
                if (--left[0] > 0) return;
                if (found.isEmpty()) {
                    Toast.makeText(MainActivity.this, "Dosya paylaşılamadı.", Toast.LENGTH_LONG).show();
                    return;
                }
                found.sort(null);
                String type = getContentResolver().getType(found.get(0));
                Intent send = new Intent(found.size() > 1 ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND);
                send.setType(type == null ? "*/*" : type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                if (found.size() > 1) send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, found);
                else send.putExtra(Intent.EXTRA_STREAM, found.get(0));
                open(Intent.createChooser(send, "Paylaş"));
            }));
        }

        /** Shizu kartını galeriye kaydedip paylaşım menüsünü açar. */
        @JavascriptInterface
        public void shareImage(String base64) {
            String name = "Shizu-" + System.currentTimeMillis() + ".png";
            try {
                byte[] image = Base64.decode(base64, Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, "image/png");
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, "Pictures/MediaShizu");
                    Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new IOException("Galeri açılamadı");
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        if (out == null) throw new IOException("Galeri açılamadı");
                        out.write(image);
                    }
                    runOnUiThread(() -> open(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("image/png")
                            .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Paylaş")));
                } else {
                    File folder = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "MediaShizu");
                    if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Klasör açılamadı");
                    File file = new File(folder, name);
                    try (OutputStream out = new FileOutputStream(file)) {
                        out.write(image);
                    }
                    sharePaths(Collections.singletonList(file.getPath()));
                }
            } catch (IOException | IllegalArgumentException | SecurityException error) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Kart paylaşılamadı.", Toast.LENGTH_LONG).show());
            }
        }

        @JavascriptInterface
        public void openDownloads() {
            runOnUiThread(() -> open(new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS)));
        }

        @JavascriptInterface
        public void close() {
            runOnUiThread(() -> {
                stopService(new Intent(MainActivity.this, EngineService.class));
                finishAndRemoveTask();
            });
        }
    }
}
