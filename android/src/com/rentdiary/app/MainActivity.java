package com.rentdiary.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.provider.Settings;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {

    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String APP_ORIGIN = "https://" + APP_HOST;
    private static final String START_URL = APP_ORIGIN + "/index.html";
    private static final int FILE_CHOOSER_REQUEST = 1001;

    private WebView webView;
    private ValueCallback<Uri[]> fileUploadCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout root = new FrameLayout(this);
        root.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        configureWebView(webView);
        root.addView(webView);
        setContentView(root);

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(START_URL);
        }
    }

    @SuppressWarnings("deprecation")
    private void configureWebView(WebView wv) {
        WebSettings settings = wv.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setSupportMultipleWindows(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMediaPlaybackRequiresUserGesture(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }

        wv.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && APP_HOST.equalsIgnoreCase(uri.getHost())) {
                    return serveLocalAsset(uri.getPath());
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                if (APP_HOST.equalsIgnoreCase(uri.getHost())) {
                    return false;
                }
                openExternalUri(uri);
                return true;
            }
        });

        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileUploadCallback != null) {
                    fileUploadCallback.onReceiveValue(null);
                }
                fileUploadCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (ActivityNotFoundException e) {
                    // Fallback generic document picker
                    try {
                        Intent fallback = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        fallback.addCategory(Intent.CATEGORY_OPENABLE);
                        fallback.setType("*/*");
                        startActivityForResult(fallback, FILE_CHOOSER_REQUEST);
                        return true;
                    } catch (ActivityNotFoundException ex) {
                        fileUploadCallback = null;
                        Toast.makeText(MainActivity.this, "No file picker found on this phone.", Toast.LENGTH_SHORT).show();
                        return false;
                    }
                }
            }
        });

        wv.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url != null && url.startsWith("http") && !url.startsWith(APP_ORIGIN)) {
                openExternalUri(Uri.parse(url));
            }
        });
    }

    private WebResourceResponse serveLocalAsset(String rawPath) {
        String path = (rawPath == null || rawPath.isEmpty() || "/".equals(rawPath)) ? "index.html" : rawPath;
        if (path.startsWith("/")) path = path.substring(1);

        // Prevent path traversal
        if (path.contains("..")) {
            return notFoundResponse();
        }

        AssetManager assets = getAssets();
        try {
            InputStream stream = assets.open("www/" + path);
            String mime = guessMimeType(path);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            return new WebResourceResponse(mime, "UTF-8", 200, "OK", headers, stream);
        } catch (IOException e) {
            return notFoundResponse();
        }
    }

    private WebResourceResponse notFoundResponse() {
        return new WebResourceResponse(
                "text/plain",
                "UTF-8",
                404,
                "Not Found",
                null,
                new ByteArrayInputStream("Not Found".getBytes(StandardCharsets.UTF_8))
        );
    }

    private String guessMimeType(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private void openExternalUri(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Could not open app for this link. Please install WhatsApp.", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (fileUploadCallback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    } else if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    }
                }
                fileUploadCallback.onReceiveValue(results);
                fileUploadCallback = null;
            }
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(function(){ return window.__rentDiaryBack ? window.__rentDiaryBack() : 'exit'; })()",
                value -> {
                    if (!"\"handled\"".equals(value)) {
                        MainActivity.super.onBackPressed();
                    }
                }
        );
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class AndroidBridge {

        @JavascriptInterface
        public boolean saveFile(String filename, String content, String mimeType) {
            String safeName = (filename == null || filename.trim().isEmpty()) ? "rentdiary-export.txt" : filename.replaceAll("[/\\\\:*?\"<>|]", "_");
            String safeMime = (mimeType == null || mimeType.trim().isEmpty()) ? "application/octet-stream" : mimeType.split(";")[0].trim();
            byte[] bytes = (content == null ? "" : content).getBytes(StandardCharsets.UTF_8);

            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, safeMime);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new IOException("MediaStore returned null URI");
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        if (out == null) throw new IOException("Could not open output stream");
                        out.write(bytes);
                    }
                } else {
                    File downloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!downloads.exists()) downloads.mkdirs();
                    File outFile = new File(downloads, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                    }
                }
                final String msg = "Saved to Downloads: " + safeName;
                runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show());
                return true;
            } catch (Exception e) {
                final String err = "Could not save file: " + e.getMessage();
                runOnUiThread(() -> Toast.makeText(MainActivity.this, err, Toast.LENGTH_LONG).show());
                return false;
            }
        }

        @JavascriptInterface
        public boolean saveBinaryFile(String filename, String base64Data, String mimeType) {
            String safeName = (filename == null || filename.trim().isEmpty()) ? "aadhaar-document" : filename.replaceAll("[^a-zA-Z0-9._-]", "_");
            String safeMime = (mimeType == null || mimeType.trim().isEmpty()) ? "application/octet-stream" : mimeType.split(";")[0].trim();
            try {
                byte[] bytes = android.util.Base64.decode(base64Data == null ? "" : base64Data, android.util.Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, safeMime);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new IOException("MediaStore returned null URI");
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        if (out == null) throw new IOException("Could not open output stream");
                        out.write(bytes);
                    }
                } else {
                    File downloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!downloads.exists()) downloads.mkdirs();
                    File outFile = new File(downloads, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                    }
                }
                final String msg = "Saved to Downloads: " + safeName;
                runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show());
                return true;
            } catch (Exception e) {
                final String err = "Could not save file: " + e.getMessage();
                runOnUiThread(() -> Toast.makeText(MainActivity.this, err, Toast.LENGTH_LONG).show());
                return false;
            }
        }

        @JavascriptInterface
        public void openExternal(String url) {
            if (url == null || url.trim().isEmpty()) return;
            runOnUiThread(() -> openExternalUri(Uri.parse(url)));
        }

        @JavascriptInterface
        public void shareText(String text) {
            runOnUiThread(() -> {
                try {
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    sendIntent.setType("text/plain");
                    sendIntent.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
                    startActivity(Intent.createChooser(sendIntent, "Share via"));
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Could not open Share menu.", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void copyText(String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) {
                    cm.setPrimaryClip(ClipData.newPlainText("RentDiary", text == null ? "" : text));
                    Toast.makeText(MainActivity.this, "Message copied!", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void printPage() {
            runOnUiThread(() -> {
                if (webView == null) return;
                PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (printManager == null) {
                    Toast.makeText(MainActivity.this, "Printing not available on this device.", Toast.LENGTH_SHORT).show();
                    return;
                }
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter("RentDiary-Monthly-Report");
                printManager.print("RentDiary Monthly Report", adapter, new PrintAttributes.Builder().build());
            });
        }

        private byte[] buildPdfBytesFromJson(String jsonPayload) throws Exception {
            org.json.JSONObject data = new org.json.JSONObject(jsonPayload);
            if ("report".equalsIgnoreCase(data.optString("kind", ""))) {
                return BillPdfBuilder.buildReportPdfBytes(data);
            }
            return BillPdfBuilder.buildPdfBytes(data);
        }

        private String safePdfName(String jsonPayload) {
            try {
                org.json.JSONObject data = new org.json.JSONObject(jsonPayload);
                String name = data.optString("filename", "RentBill.pdf").replaceAll("[^a-zA-Z0-9._-]", "_");
                if (!name.toLowerCase(Locale.ROOT).endsWith(".pdf")) name += ".pdf";
                return name;
            } catch (Exception e) {
                return "RentBill.pdf";
            }
        }

        private boolean isPackageInstalled(String pkg) {
            try {
                getPackageManager().getPackageInfo(pkg, 0);
                return true;
            } catch (PackageManager.NameNotFoundException e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean saveBillPdf(String jsonPayload) {
            try {
                String safeName = safePdfName(jsonPayload);
                byte[] bytes = buildPdfBytesFromJson(jsonPayload);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf");
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new IOException("MediaStore returned null URI");
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        if (out == null) throw new IOException("Could not open output stream");
                        out.write(bytes);
                    }
                } else {
                    File downloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!downloads.exists()) downloads.mkdirs();
                    File outFile = new File(downloads, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                    }
                }
                final String msg = "Saved PDF to Downloads: " + safeName;
                runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show());
                return true;
            } catch (Exception e) {
                final String err = "Could not create PDF: " + e.getMessage();
                runOnUiThread(() -> Toast.makeText(MainActivity.this, err, Toast.LENGTH_LONG).show());
                return false;
            }
        }

        @JavascriptInterface
        public boolean shareBillPdf(String jsonPayload, String phoneDigits, String caption) {
            try {
                String safeName = safePdfName(jsonPayload);
                byte[] bytes = buildPdfBytesFromJson(jsonPayload);

                File dir = PdfFileProvider.getSharedDir(MainActivity.this);
                File outFile = new File(dir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                }

                Uri contentUri = PdfFileProvider.buildUri(safeName);
                String waPkg = isPackageInstalled("com.whatsapp")
                        ? "com.whatsapp"
                        : isPackageInstalled("com.whatsapp.w4b") ? "com.whatsapp.w4b" : null;

                runOnUiThread(() -> {
                    Intent intent = new Intent(Intent.ACTION_SEND);
                    intent.setType("application/pdf");
                    intent.putExtra(Intent.EXTRA_STREAM, contentUri);
                    if (caption != null && !caption.isEmpty()) {
                        intent.putExtra(Intent.EXTRA_TEXT, caption);
                    }
                    // ClipData ensures Android 10-15 propagates temporary read permission to WhatsApp and Chooser
                    intent.setClipData(ClipData.newRawUri(safeName, contentUri));
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

                    if (waPkg != null) {
                        intent.setPackage(waPkg);
                        grantUriPermission(waPkg, contentUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        String digits = phoneDigits == null ? "" : phoneDigits.replaceAll("\\D", "");
                        if (!digits.isEmpty()) {
                            intent.putExtra("jid", digits + "@s.whatsapp.net");
                        }
                        try {
                            startActivity(intent);
                            return;
                        } catch (Exception ignored) {
                            // Retry without jid shortcut
                            intent.removeExtra("jid");
                            try {
                                startActivity(intent);
                                return;
                            } catch (Exception ignored2) {
                                intent.setPackage(null);
                            }
                        }
                    }

                    try {
                        Intent chooser = Intent.createChooser(intent, "Send Bill PDF via WhatsApp");
                        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(chooser);
                    } catch (Exception ex) {
                        Toast.makeText(MainActivity.this, "Could not open Share menu.", Toast.LENGTH_SHORT).show();
                    }
                });
                return true;
            } catch (Exception e) {
                final String err = "Could not share PDF: " + e.getMessage();
                runOnUiThread(() -> Toast.makeText(MainActivity.this, err, Toast.LENGTH_LONG).show());
                return false;
            }
        }

        @JavascriptInterface
        public boolean emailReportPdf(String jsonPayload, String toEmail, String subject, String body) {
            try {
                String safeName = safePdfName(jsonPayload);
                byte[] bytes = buildPdfBytesFromJson(jsonPayload);

                File dir = PdfFileProvider.getSharedDir(MainActivity.this);
                File outFile = new File(dir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                }

                Uri contentUri = PdfFileProvider.buildUri(safeName);
                String gmailPkg = isPackageInstalled("com.google.android.gm") ? "com.google.android.gm" : null;

                runOnUiThread(() -> {
                    Intent intent = new Intent(Intent.ACTION_SEND);
                    intent.setType("application/pdf");
                    if (toEmail != null && !toEmail.trim().isEmpty()) {
                        intent.putExtra(Intent.EXTRA_EMAIL, new String[]{toEmail.trim()});
                    }
                    if (subject != null && !subject.isEmpty()) {
                        intent.putExtra(Intent.EXTRA_SUBJECT, subject);
                    }
                    if (body != null && !body.isEmpty()) {
                        intent.putExtra(Intent.EXTRA_TEXT, body);
                    }
                    intent.putExtra(Intent.EXTRA_STREAM, contentUri);
                    intent.setClipData(ClipData.newRawUri(safeName, contentUri));
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

                    if (gmailPkg != null) {
                        intent.setPackage(gmailPkg);
                        grantUriPermission(gmailPkg, contentUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        try {
                            startActivity(intent);
                            return;
                        } catch (Exception ignored) {
                            intent.setPackage(null);
                        }
                    }

                    try {
                        Intent chooser = Intent.createChooser(intent, "Send Monthly Report PDF via Email");
                        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(chooser);
                    } catch (Exception ex) {
                        Toast.makeText(MainActivity.this, "No email app found on this phone.", Toast.LENGTH_SHORT).show();
                    }
                });
                return true;
            } catch (Exception e) {
                final String err = "Could not prepare report email: " + e.getMessage();
                runOnUiThread(() -> Toast.makeText(MainActivity.this, err, Toast.LENGTH_LONG).show());
                return false;
            }
        }

        private void emitJs(String script) {
            runOnUiThread(() -> {
                if (webView != null) {
                    webView.evaluateJavascript(script, null);
                }
            });
        }

        private boolean isAllowedApkUrl(String rawUrl) {
            if (rawUrl == null) return false;
            String lower = rawUrl.toLowerCase(Locale.ROOT);
            return lower.startsWith("https://github.com/")
                    || lower.startsWith("https://objects.githubusercontent.com/")
                    || lower.startsWith("https://release-assets.githubusercontent.com/");
        }

        @JavascriptInterface
        public String getAppVersion() {
            try {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                return info.versionName != null ? info.versionName : "1.0.0";
            } catch (Exception e) {
                return "1.0.0";
            }
        }

        @JavascriptInterface
        public void checkForUpdate(String repoSlug) {
            new Thread(() -> {
                org.json.JSONObject result = new org.json.JSONObject();
                try {
                    String safeRepo = (repoSlug == null ? "" : repoSlug.trim()).replaceAll("[^a-zA-Z0-9._/-]", "");
                    if (!safeRepo.contains("/")) throw new IllegalArgumentException("Invalid repo");
                    URL url = new URL("https://api.github.com/repos/" + safeRepo + "/releases/latest");
                    HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(8000);
                    conn.setReadTimeout(8000);
                    conn.setRequestProperty("Accept", "application/vnd.github+json");
                    conn.setRequestProperty("User-Agent", "RentDiary-Android/" + getAppVersion());
                    int code = conn.getResponseCode();
                    if (code != 200) {
                        throw new IOException("HTTP " + code);
                    }
                    StringBuilder sb = new StringBuilder();
                    try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = br.readLine()) != null) sb.append(line);
                    }
                    conn.disconnect();

                    org.json.JSONObject release = new org.json.JSONObject(sb.toString());
                    String tag = release.optString("tag_name", "");
                    String body = release.optString("body", "");
                    String htmlUrl = release.optString("html_url", "");
                    String apkUrl = "";
                    long apkSize = 0;

                    org.json.JSONArray assets = release.optJSONArray("assets");
                    if (assets != null) {
                        for (int i = 0; i < assets.length(); i++) {
                            org.json.JSONObject asset = assets.optJSONObject(i);
                            if (asset == null) continue;
                            String name = asset.optString("name", "").toLowerCase(Locale.ROOT);
                            if (name.endsWith(".apk")) {
                                apkUrl = asset.optString("browser_download_url", "");
                                apkSize = asset.optLong("size", 0);
                                break;
                            }
                        }
                    }

                    result.put("ok", true);
                    result.put("currentVersion", getAppVersion());
                    result.put("latestTag", tag);
                    result.put("notes", body);
                    result.put("releaseUrl", htmlUrl);
                    result.put("apkUrl", apkUrl);
                    result.put("apkSize", apkSize);
                } catch (Exception e) {
                    try {
                        result.put("ok", false);
                        result.put("error", e.getMessage() == null ? "Offline" : e.getMessage());
                    } catch (Exception ignored) {}
                }
                emitJs("window.__onUpdateCheckResult && window.__onUpdateCheckResult(" + result.toString() + ")");
            }).start();
        }

        @JavascriptInterface
        public void downloadAndInstallUpdate(String apkUrl, String versionLabel) {
            if (!isAllowedApkUrl(apkUrl)) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Blocked untrusted update URL.", Toast.LENGTH_LONG).show());
                emitJs("window.__onUpdateProgress && window.__onUpdateProgress(-1, 'Untrusted update URL')");
                return;
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                runOnUiThread(() -> {
                    Toast.makeText(MainActivity.this, "Allow 'Install unknown apps' for RentDiary, then tap Update again.", Toast.LENGTH_LONG).show();
                    try {
                        Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                        permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(permIntent);
                    } catch (Exception ignored) {}
                });
                emitJs("window.__onUpdateProgress && window.__onUpdateProgress(-1, 'Allow app installs and tap Update again.')");
                return;
            }

            new Thread(() -> {
                HttpURLConnection conn = null;
                try {
                    String currentUrl = apkUrl;
                    int redirects = 0;
                    while (redirects < 5) {
                        if (!isAllowedApkUrl(currentUrl)) {
                            throw new SecurityException("Redirected to untrusted host");
                        }
                        conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(12000);
                        conn.setReadTimeout(20000);
                        conn.setRequestProperty("User-Agent", "RentDiary-Android/" + getAppVersion());
                        int status = conn.getResponseCode();
                        if (status == HttpURLConnection.HTTP_MOVED_TEMP || status == HttpURLConnection.HTTP_MOVED_PERM || status == HttpURLConnection.HTTP_SEE_OTHER || status == 307 || status == 308) {
                            String next = conn.getHeaderField("Location");
                            conn.disconnect();
                            if (next == null || next.isEmpty()) throw new IOException("Empty redirect");
                            currentUrl = next;
                            redirects++;
                            continue;
                        }
                        if (status != 200) throw new IOException("Download failed (HTTP " + status + ")");
                        break;
                    }
                    if (conn == null) throw new IOException("Could not connect");

                    long totalBytes = conn.getContentLengthLong();
                    File dir = PdfFileProvider.getSharedDir(MainActivity.this);
                    String safeVer = (versionLabel == null ? "latest" : versionLabel).replaceAll("[^a-zA-Z0-9._-]", "");
                    File outApk = new File(dir, "RentDiary-" + safeVer + ".apk");

                    try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(outApk)) {
                        byte[] buf = new byte[16384];
                        long readTotal = 0;
                        int lastPct = -1;
                        int n;
                        while ((n = in.read(buf)) != -1) {
                            out.write(buf, 0, n);
                            readTotal += n;
                            int pct = totalBytes > 0 ? (int) Math.min(99, (readTotal * 100L) / totalBytes) : 50;
                            if (pct != lastPct) {
                                lastPct = pct;
                                emitJs("window.__onUpdateProgress && window.__onUpdateProgress(" + pct + ", 'Downloading update… " + pct + "%')");
                            }
                        }
                    }
                    conn.disconnect();

                    emitJs("window.__onUpdateProgress && window.__onUpdateProgress(100, 'Opening installer…')");
                    Uri apkUri = PdfFileProvider.buildUri(outApk.getName());
                    runOnUiThread(() -> {
                        Intent installIntent = new Intent(Intent.ACTION_VIEW);
                        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                        installIntent.setClipData(ClipData.newRawUri(outApk.getName(), apkUri));
                        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        try {
                            startActivity(installIntent);
                        } catch (Exception ex) {
                            Toast.makeText(MainActivity.this, "Could not launch installer: " + ex.getMessage(), Toast.LENGTH_LONG).show();
                        }
                    });
                } catch (Exception e) {
                    if (conn != null) conn.disconnect();
                    String msg = (e.getMessage() == null ? "Download failed" : e.getMessage()).replace("'", "");
                    emitJs("window.__onUpdateProgress && window.__onUpdateProgress(-1, '" + msg + "')");
                    runOnUiThread(() -> Toast.makeText(MainActivity.this, "Update failed: " + msg, Toast.LENGTH_LONG).show());
                }
            }).start();
        }
    }
}
