package de.tedivacha.teamvacha.camera;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.Intent;
import android.content.ClipData;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.provider.MediaStore;
import android.util.Log;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.File;
import java.io.FileInputStream;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.Locale;
import java.util.Date;
import java.util.ArrayList;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final int CAMERA_REQUEST = 7021;
    private static final int FILE_CHOOSER_REQUEST = 7022;
    private static final int FILE_CAMERA_REQUEST = 7024;
    private static final String APP_URL = "https://tedivacha2026-ctrl.github.io/vacha-offline/";
    private static final String APP_HOST = "tedivacha2026-ctrl.github.io";
    private static final String UPDATE_MANIFEST_URL = "https://github.com/tedivacha2026-ctrl/vacha-offline/releases/latest/download/app-update.json";
    private static final String EXPECTED_APK_URL = "https://github.com/tedivacha2026-ctrl/vacha-offline/releases/latest/download/app-release.apk";
    private static final String UPDATE_TAG = "TeamVachaUpdate";
    private static final int INSTALL_PERMISSION_REQUEST = 7023;
    private static final long MAX_UPDATE_BYTES = 100L * 1024L * 1024L;

    private WebView webView;
    private NativeCameraBridge bridge;
    private ArrayList<String> pendingPaths;
    private File pendingInstallFile;
    private android.webkit.ValueCallback<Uri[]> pendingFileChooser;
    private File pendingExternalCameraFile;
    private boolean updatePromptVisible;
    private boolean updateCheckRunning;
    private boolean startupUpdateCheckStarted;
    private ProgressDialog updateProgress;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(22, 76, 131));
        getWindow().setNavigationBarColor(Color.rgb(22, 76, 131));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(237, 241, 245));
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setDatabaseEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(true);
        webView.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view,
                                             android.webkit.ValueCallback<Uri[]> filePathCallback,
                                             FileChooserParams fileChooserParams) {
                if (pendingFileChooser != null) pendingFileChooser.onReceiveValue(null);
                pendingFileChooser = filePathCallback;
                try {
                    if (fileChooserParams.isCaptureEnabled() && acceptsImageFiles(fileChooserParams.getAcceptTypes())) {
                        startNativeFileCapture();
                        return true;
                    }
                    Intent picker = fileChooserParams.createIntent();
                    if (picker == null) throw new IllegalStateException("Dateiauswahl nicht verfügbar");
                    if (fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        picker.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    }
                    startActivityForResult(picker, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception error) {
                    pendingFileChooser = null;
                    filePathCallback.onReceiveValue(null);
                    Toast.makeText(MainActivity.this, "Fotoauswahl konnte nicht geöffnet werden.", Toast.LENGTH_LONG).show();
                    Log.w("TeamVachaFileChooser", "Android-Dateiauswahl konnte nicht gestartet werden", error);
                    return false;
                }
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (APP_HOST.equals(uri.getHost()) && "https".equals(uri.getScheme())) return false;
                if (!request.isForMainFrame()) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                hideWebAppAddress(view);
                deliverNativePhotos();
                if (!startupUpdateCheckStarted) {
                    startupUpdateCheckStarted = true;
                    view.postDelayed(() -> checkForUpdate(false), 700);
                }
            }
        });

        bridge = new NativeCameraBridge();
        webView.addJavascriptInterface(bridge, "TeamVachaNativeCamera");
        webView.addJavascriptInterface(new NativeUpdateBridge(), "TeamVachaNativeUpdater");
        setContentView(new FrameLayout(this) {{ addView(webView); }});
        webView.loadUrl(APP_URL);
    }

    private void checkForUpdate(boolean manual) {
        if (updateCheckRunning) {
            if (manual) updateStatus("Update-Prüfung läuft bereits …");
            return;
        }
        updateCheckRunning = true;
        updateStatus("Suche nach Updates …");
        new Thread(() -> {
            HttpURLConnection connection = null;
            UpdateInfo availableUpdate = null;
            String resultStatus;
            String errorMessage = null;
            try {
                connection = (HttpURLConnection) new URL(UPDATE_MANIFEST_URL).openConnection();
                connection.setConnectTimeout(12000);
                connection.setReadTimeout(12000);
                connection.setRequestProperty("Accept", "application/json");
                connection.setInstanceFollowRedirects(true);
                if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) throw new IllegalStateException("Update-Server nicht erreichbar.");
                if (connection.getContentLengthLong() > 64 * 1024) throw new IllegalStateException("Versionsdatei ist zu groß.");
                StringBuilder body = new StringBuilder();
                try (InputStream input = connection.getInputStream()) {
                    byte[] buffer = new byte[4096];
                    int count;
                    while ((count = input.read(buffer)) != -1) {
                        if (body.length() + count > 64 * 1024) throw new IllegalStateException("Versionsdatei ist zu groß.");
                        body.append(new String(buffer, 0, count, java.nio.charset.StandardCharsets.UTF_8));
                    }
                }
                JSONObject manifest = new JSONObject(body.toString());
                if (!getPackageName().equals(manifest.optString("packageName"))) throw new SecurityException("Versionsdatei gehört nicht zu dieser App.");
                int remoteVersion = manifest.optInt("versionCode", -1);
                String versionName = manifest.optString("versionName", "");
                String apkUrl = manifest.optString("apkUrl", "");
                String sha256 = manifest.optString("sha256", "").toLowerCase(Locale.ROOT);
                String notes = manifest.optString("releaseNotes", "");
                if (versionName.isEmpty() || remoteVersion < 1) throw new IllegalStateException("Versionsdaten sind unvollständig.");
                int currentVersion = installedVersionCode();
                if (remoteVersion <= currentVersion) {
                    resultStatus = "App aktuell · " + installedVersionName() + " · geprüft " + updateCheckTime();
                } else {
                    if (!EXPECTED_APK_URL.equals(apkUrl) || !sha256.matches("[a-f0-9]{64}")) throw new SecurityException("Update-Datei konnte nicht sicher geprüft werden.");
                    availableUpdate = new UpdateInfo(remoteVersion, versionName, apkUrl, sha256, notes);
                    resultStatus = "Update " + versionName + " verfügbar · geprüft " + updateCheckTime();
                }
            } catch (Exception error) {
                Log.d(UPDATE_TAG, "Update-Prüfung derzeit nicht möglich", error);
                resultStatus = "Update-Prüfung nicht möglich · geprüft " + updateCheckTime();
                errorMessage = error.getMessage() == null ? "Bitte Internetverbindung prüfen und erneut versuchen." : error.getMessage();
            } finally {
                if (connection != null) connection.disconnect();
            }
            UpdateInfo finalUpdate = availableUpdate;
            String finalStatus = resultStatus;
            String finalError = errorMessage;
            runOnUiThread(() -> {
                updateCheckRunning = false;
                updateStatus(finalStatus);
                if (finalUpdate != null) showUpdatePrompt(finalUpdate);
                else if (manual && finalError != null) {
                    new AlertDialog.Builder(this).setTitle("Update-Prüfung fehlgeschlagen").setMessage(finalError)
                            .setPositiveButton("Erneut versuchen", (dialog, which) -> checkForUpdate(true))
                            .setNegativeButton("Schließen", null).show();
                }
            });
        }, "team-vacha-update-check").start();
    }

    private String installedVersionName() throws Exception {
        PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
        return info.versionName == null ? "" : info.versionName;
    }

    private String updateCheckTime() {
        return new SimpleDateFormat("HH:mm", Locale.GERMANY).format(new Date());
    }

    private void updateStatus(String status) {
        if (webView == null) return;
        webView.evaluateJavascript("(function(){var s=document.getElementById('androidUpdateStatusText');if(s)s.textContent="
                + JSONObject.quote(status) + ";})()", null);
    }

    private int installedVersionCode() throws Exception {
        PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
        return Build.VERSION.SDK_INT >= 28 ? (int) info.getLongVersionCode() : info.versionCode;
    }

    private void showUpdatePrompt(UpdateInfo update) {
        if (isFinishing() || isDestroyed() || updatePromptVisible) return;
        updatePromptVisible = true;
        String message = "Version " + update.versionName + " ist verfügbar.";
        if (!update.releaseNotes.isEmpty()) message += "\n\n" + update.releaseNotes;
        new AlertDialog.Builder(this)
                .setTitle("App-Update verfügbar")
                .setMessage(message)
                .setNegativeButton("Später", (dialog, which) -> updatePromptVisible = false)
                .setPositiveButton("Jetzt aktualisieren", (dialog, which) -> {
                    updatePromptVisible = false;
                    downloadUpdate(update);
                })
                .setOnCancelListener(dialog -> updatePromptVisible = false)
                .show();
    }

    private void downloadUpdate(UpdateInfo update) {
        updateProgress = new ProgressDialog(this);
        updateProgress.setTitle("App-Update");
        updateProgress.setMessage("Update wird sicher heruntergeladen …");
        updateProgress.setIndeterminate(true);
        updateProgress.setCancelable(false);
        updateProgress.show();

        new Thread(() -> {
            File apkFile = null;
            String errorMessage = null;
            try {
                File updateDirectory = new File(getFilesDir(), "updates");
                if (!updateDirectory.exists() && !updateDirectory.mkdirs()) throw new IllegalStateException("Update-Ordner konnte nicht erstellt werden.");
                File partFile = new File(updateDirectory, "team-vacha-update.apk.part");
                apkFile = new File(updateDirectory, "team-vacha-update.apk");
                HttpURLConnection connection = (HttpURLConnection) new URL(update.apkUrl).openConnection();
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(30000);
                connection.setInstanceFollowRedirects(true);
                connection.setRequestProperty("Accept", "application/vnd.android.package-archive");
                int status = connection.getResponseCode();
                String finalHost = connection.getURL().getHost();
                if (status != HttpURLConnection.HTTP_OK) throw new IllegalStateException("Der Download-Server hat das Update nicht bereitgestellt.");
                if (!("github.com".equals(finalHost) || "release-assets.githubusercontent.com".equals(finalHost) || "objects.githubusercontent.com".equals(finalHost))) {
                    throw new SecurityException("Der Download wurde von einer nicht erlaubten Adresse umgeleitet.");
                }
                long total = connection.getContentLengthLong();
                if (total > MAX_UPDATE_BYTES) throw new IllegalStateException("Die Größe der Update-Datei ist ungültig.");

                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long copied = 0;
                try (BufferedInputStream input = new BufferedInputStream(connection.getInputStream());
                     BufferedOutputStream output = new BufferedOutputStream(new FileOutputStream(partFile))) {
                    byte[] buffer = new byte[32768];
                    int count;
                    while ((count = input.read(buffer)) != -1) {
                        copied += count;
                        if (copied > MAX_UPDATE_BYTES) throw new IllegalStateException("Die Update-Datei ist größer als erlaubt.");
                        digest.update(buffer, 0, count);
                        output.write(buffer, 0, count);
                    }
                } finally {
                    connection.disconnect();
                }
                if (total >= 0 && copied != total) throw new IllegalStateException("Der Download ist unvollständig.");
                String actualHash = toHex(digest.digest());
                if (!actualHash.equals(update.sha256)) throw new SecurityException("Die Prüfsumme stimmt nicht. Das Update wurde verworfen.");
                if (!partFile.renameTo(apkFile)) throw new IllegalStateException("Die Update-Datei konnte nicht gespeichert werden.");
            } catch (Exception error) {
                Log.w(UPDATE_TAG, "Update-Download fehlgeschlagen", error);
                errorMessage = error.getMessage() == null ? "Download fehlgeschlagen." : error.getMessage();
                if (apkFile != null) apkFile.delete();
                new File(getFilesDir(), "updates/team-vacha-update.apk.part").delete();
            }

            File downloadedApk = apkFile;
            String downloadError = errorMessage;
            runOnUiThread(() -> {
                if (updateProgress != null && updateProgress.isShowing()) updateProgress.dismiss();
                if (downloadError != null) {
                    new AlertDialog.Builder(this).setTitle("Update fehlgeschlagen").setMessage(downloadError).setPositiveButton("OK", null).show();
                } else if (downloadedApk != null) {
                    pendingInstallFile = downloadedApk;
                    prepareInstall(downloadedApk);
                }
            });
        }, "team-vacha-update-download").start();
    }

    private String toHex(byte[] bytes) {
        StringBuilder value = new StringBuilder(bytes.length * 2);
        for (byte item : bytes) value.append(String.format(Locale.ROOT, "%02x", item & 0xff));
        return value.toString();
    }

    private void prepareInstall(File apkFile) {
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            new AlertDialog.Builder(this)
                    .setTitle("Installation erlauben")
                    .setMessage("Android benötigt einmalig die Erlaubnis, Updates für Team Vacha zu installieren. Aktiviere „Apps aus dieser Quelle erlauben“ und kehre dann hierher zurück.")
                    .setNegativeButton("Abbrechen", (dialog, which) -> pendingInstallFile = null)
                    .setPositiveButton("Einstellungen öffnen", (dialog, which) -> {
                        Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                        startActivityForResult(settings, INSTALL_PERMISSION_REQUEST);
                    })
                    .show();
            return;
        }
        openPackageInstaller(apkFile);
    }

    private void openPackageInstaller(File apkFile) {
        try {
            Uri apkUri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", apkFile);
            Intent install = new Intent(Intent.ACTION_VIEW);
            install.setDataAndType(apkUri, "application/vnd.android.package-archive");
            install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(install);
        } catch (Exception error) {
            Toast.makeText(this, "Android konnte den Installer nicht öffnen.", Toast.LENGTH_LONG).show();
            Log.e(UPDATE_TAG, "Paket-Installer konnte nicht gestartet werden", error);
        }
    }

    private void hideWebAppAddress(WebView view) {
        String script = "(function(){"
                + "var style=document.getElementById('teamVachaAndroidUiOverrides');"
                + "if(!style){style=document.createElement('style');"
                + "style.id='teamVachaAndroidUiOverrides';"
                + "style.textContent='';"
                + "document.head.appendChild(style);}"
                + "var header=document.querySelector('header');"
                + "if(header&&!document.getElementById('androidUpdateRow')){"
                + "var row=document.createElement('div');row.id='androidUpdateRow';"
                + "row.style.cssText='display:flex;align-items:center;gap:8px;margin-top:8px;padding-top:6px;border-top:1px solid #ffffff55;font:12px system-ui,sans-serif';"
                + "var status=document.createElement('span');status.id='androidUpdateStatusText';status.setAttribute('aria-live','polite');"
                + "status.style.cssText='flex:1;min-width:0;line-height:1.25;color:#e3f7e8';status.textContent='Update-Prüfung startet …';"
                + "var button=document.createElement('button');button.type='button';button.textContent='Jetzt prüfen';"
                + "button.style.cssText='width:auto;flex:none;margin:0;padding:5px 8px;border:0;border-radius:6px;background:#fff;color:#164c83;font:600 12px system-ui,sans-serif';"
                + "button.onclick=function(){if(window.TeamVachaNativeUpdater)window.TeamVachaNativeUpdater.checkForUpdates();};"
                + "row.appendChild(status);row.appendChild(button);header.appendChild(row);"
                + "}"
                + "var setup=document.getElementById('setup');"
                + "if(setup)setup.open=false;"
                + "function hideEndpoint(){"
                + "var input=document.getElementById('url');"
                + "if(!input)return;"
                + "input.style.setProperty('display','none','important');"
                + "input.setAttribute('aria-hidden','true');"
                + "var label=input.previousElementSibling;"
                + "if(label&&label.tagName==='LABEL'&&/Web-App-Adresse/i.test(label.textContent)){"
                + "label.style.setProperty('display','none','important');"
                + "label.setAttribute('aria-hidden','true');"
                + "}"
                + "}"
                + "hideEndpoint();"
                + "var observer=new MutationObserver(hideEndpoint);"
                + "observer.observe(document.documentElement,{childList:true,subtree:true});"
                + "setTimeout(function(){observer.disconnect();},15000);"
                + "})();";
        view.evaluateJavascript(script, null);
    }

    private boolean acceptsImageFiles(String[] acceptTypes) {
        if (acceptTypes == null || acceptTypes.length == 0) return true;
        for (String type : acceptTypes) {
            if (type == null) continue;
            String normalized = type.toLowerCase(Locale.ROOT).trim();
            if ("*/*".equals(normalized) || normalized.startsWith("image/")) return true;
        }
        return false;
    }

    private void startNativeFileCapture() throws Exception {
        File output = File.createTempFile("team-vacha-camera-", ".jpg", getCacheDir());
        Uri outputUri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", output);
        Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        intent.putExtra(MediaStore.EXTRA_OUTPUT, outputUri);
        intent.setClipData(ClipData.newRawUri("Team Vacha camera photo", outputUri));
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        pendingExternalCameraFile = output;
        startActivityForResult(intent, FILE_CAMERA_REQUEST);
    }

    private void startNativeCapture(int maximum) {
        Intent intent = new Intent(this, CameraCaptureActivity.class);
        intent.putExtra(CameraCaptureActivity.EXTRA_MAX_PHOTOS, Math.max(1, Math.min(5, maximum)));
        startActivityForResult(intent, CAMERA_REQUEST);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == INSTALL_PERMISSION_REQUEST) {
            if (Build.VERSION.SDK_INT >= 26 && getPackageManager().canRequestPackageInstalls() && pendingInstallFile != null) {
                openPackageInstaller(pendingInstallFile);
            } else {
                pendingInstallFile = null;
                Toast.makeText(this, "Installation wurde nicht freigegeben.", Toast.LENGTH_LONG).show();
            }
            return;
        }
        if (requestCode == FILE_CAMERA_REQUEST) {
            android.webkit.ValueCallback<Uri[]> callback = pendingFileChooser;
            pendingFileChooser = null;
            File image = pendingExternalCameraFile;
            pendingExternalCameraFile = null;
            Uri[] results = null;
            if (callback != null && resultCode == RESULT_OK && image != null && image.isFile() && image.length() > 0) {
                try {
                    Uri imageUri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", image);
                    results = new Uri[]{imageUri};
                    webView.postDelayed(() -> image.delete(), 30 * 60 * 1000L);
                } catch (Exception error) {
                    Log.w("TeamVachaFileChooser", "Kamerafoto konnte nicht an die App übergeben werden", error);
                    Toast.makeText(this, "Kamerafoto konnte nicht übernommen werden.", Toast.LENGTH_LONG).show();
                    image.delete();
                }
            } else if (image != null) {
                image.delete();
            }
            if (callback != null) callback.onReceiveValue(results);
            return;
        }
        if (requestCode == FILE_CHOOSER_REQUEST) {
            android.webkit.ValueCallback<Uri[]> callback = pendingFileChooser;
            pendingFileChooser = null;
            if (callback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK) {
                    try {
                        results = collectFileChooserUris(resultCode, data, null);
                    } catch (Exception error) {
                        Log.w("TeamVachaFileChooser", "Ausgewähltes Foto konnte nicht übernommen werden", error);
                        if (data != null && data.getData() != null) results = new Uri[]{data.getData()};
                    }
                }
                if (resultCode == RESULT_OK && (results == null || results.length == 0)) {
                    Toast.makeText(this, "Die Galerie hat keine Fotos an die App zurückgegeben. Bitte erneut auswählen.", Toast.LENGTH_LONG).show();
                    Log.w("TeamVachaFileChooser", "Galerie-Auswahl war erfolgreich, enthielt aber keine lesbaren Foto-URIs");
                }
                callback.onReceiveValue(results);
            }
            return;
        }
        if (requestCode != CAMERA_REQUEST) return;
        if (resultCode != RESULT_OK || data == null) {
            webView.evaluateJavascript("window.onTeamVachaNativeCaptureCancelled&&window.onTeamVachaNativeCaptureCancelled()", null);
            return;
        }
        setReturnedPhotos(data.getStringArrayListExtra(CameraCaptureActivity.EXTRA_PHOTO_PATHS));
    }

    private Uri[] collectFileChooserUris(int resultCode, Intent data, WebChromeClient.FileChooserParams params) {
        if (resultCode != RESULT_OK || data == null) return null;
        ArrayList<Uri> selected = new ArrayList<>();
        try {
            Uri[] parsed = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            if (parsed != null) {
                for (Uri uri : parsed) if (uri != null && !selected.contains(uri)) selected.add(uri);
            }
        } catch (Exception error) {
            Log.w("TeamVachaFileChooser", "Fotoauswahl konnte nicht vollständig gelesen werden", error);
        }
        android.content.ClipData clips = data.getClipData();
        if (clips != null) {
            for (int i = 0; i < clips.getItemCount(); i++) {
                Uri uri = clips.getItemAt(i).getUri();
                if (uri != null && !selected.contains(uri)) selected.add(uri);
            }
        }
        Uri single = data.getData();
        if (single != null && !selected.contains(single)) selected.add(single);
        if (selected.isEmpty()) return null;
        if (params != null && params.getMode() != WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE && selected.size() > 1) {
            return new Uri[]{selected.get(0)};
        }
        return selected.toArray(new Uri[0]);
    }

    private void deliverNativePhotos() {
        if (pendingPaths == null || webView == null || pendingPaths.isEmpty()) return;
        int count = pendingPaths.size();
        pendingPaths = null;
        webView.evaluateJavascript("window.onTeamVachaNativePhotosReady&&window.onTeamVachaNativePhotosReady(" + count + ")", null);
    }

    private final class NativeCameraBridge {
        private ArrayList<String> photoPaths = new ArrayList<>();

        @JavascriptInterface
        public void startCapture(int maximum) {
            runOnUiThread(() -> startNativeCapture(maximum));
        }

        @JavascriptInterface
        public String readPhotoBase64(int index) {
            if (index < 0 || index >= photoPaths.size()) return "";
            try (FileInputStream input = new FileInputStream(photoPaths.get(index))) {
                java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
                byte[] buffer = new byte[16384];
                int length;
                while ((length = input.read(buffer)) != -1) output.write(buffer, 0, length);
                return android.util.Base64.encodeToString(output.toByteArray(), android.util.Base64.NO_WRAP);
            } catch (Exception error) {
                return "";
            }
        }

        @JavascriptInterface
        public void clearPhotos() {
            runOnUiThread(() -> {
                for (String path : photoPaths) new File(path).delete();
                photoPaths.clear();
            });
        }

        void setPhotos(ArrayList<String> paths) {
            for (String path : photoPaths) new File(path).delete();
            photoPaths = paths == null ? new ArrayList<>() : new ArrayList<>(paths);
        }
    }

    private final class NativeUpdateBridge {
        @JavascriptInterface
        public void checkForUpdates() {
            runOnUiThread(() -> checkForUpdate(true));
        }
    }

    private static final class UpdateInfo {
        final int versionCode;
        final String versionName;
        final String apkUrl;
        final String sha256;
        final String releaseNotes;

        UpdateInfo(int versionCode, String versionName, String apkUrl, String sha256, String releaseNotes) {
            this.versionCode = versionCode;
            this.versionName = versionName;
            this.apkUrl = apkUrl;
            this.sha256 = sha256;
            this.releaseNotes = releaseNotes;
        }
    }

    private void setReturnedPhotos(ArrayList<String> paths) {
        bridge.setPhotos(paths);
        pendingPaths = paths;
        deliverNativePhotos();
    }

}
