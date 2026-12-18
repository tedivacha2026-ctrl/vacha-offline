package de.teamvacha.tablet;

import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.content.ClipData;
import android.net.Uri;
import android.provider.MediaStore;
import android.webkit.*;
import java.io.*;
import java.util.Locale;

public class MainActivity extends Activity {
    private WebView web;
    private ScriptTransport transport;
    private WebUpdates updates;
    private ApkUpdates apkUpdates;
    private NativeLabelPrinter printer;
    private NativeSeriesCamera seriesCamera;
    int pendingCameraMax=5;
    private ValueCallback<Uri[]> files;
    private static final String ORIGIN = "https://tablet.teamvacha.invalid/";
    private static final Uri PHOTO = Uri.parse("content://de.teamvacha.tablet.print.v1.photo/camera.jpg");
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        updates = new WebUpdates(this);
        apkUpdates = new ApkUpdates(this);
        web = new WebView(this);
        transport = new ScriptTransport(web);
        web.addJavascriptInterface(transport, "TabletScriptTransport");
        printer = new NativeLabelPrinter(this);
        seriesCamera = new NativeSeriesCamera(this);
        web.addJavascriptInterface(seriesCamera, "TeamVachaNativeCamera");
        web.addJavascriptInterface(printer, "TeamVachaNativePrinter");
        web.addJavascriptInterface(updates, "TabletUpdates");
        web.addJavascriptInterface(apkUpdates, "TabletApkUpdates");
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) { if (url != null && url.startsWith(ORIGIN)) { evaluatePrinterJavascript(APK_PANEL); evaluatePrinterJavascript("(function(){var b=document.getElementById('printBluetoothLabel');if(b&&!document.getElementById('tabletPrinterCheck')){var c=document.createElement('button');c.id='tabletPrinterCheck';c.type='button';c.className='secondary';c.textContent='Bluetooth-Verbindung prüfen';c.onclick=function(){window.TeamVachaNativePrinter.checkPrinter();};b.parentNode.appendChild(c);}window.onTeamVachaPrinterCheck=function(ok,msg){var s=document.getElementById('labelStatus');if(s)s.textContent=msg;};})();"); } }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) { return !url.startsWith(ORIGIN); }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
                if (!url.startsWith(ORIGIN)) return null;
                String path = Uri.parse(url).getPath();
                if (path == null || path.contains("..")) return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
                path = path.equals("/") ? "index.html" : path.substring(1);
                String lower = path.toLowerCase(Locale.US);
                String mime = lower.endsWith(".js") ? "application/javascript" : lower.endsWith(".css") ? "text/css" : lower.endsWith(".png") ? "image/png" : lower.endsWith(".jpg") ? "image/jpeg" : "text/html";
                try {
                    InputStream stream = updates.open(path);
                    InputStream content = stream != null ? stream : getAssets().open(path);
                    if ("index.html".equals(path)) content = hideSetupAddress(content);
                    return new WebResourceResponse(mime, "UTF-8", content);
                }
                catch (IOException e) { return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0])); }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (files != null) files.onReceiveValue(null);
                files = callback;
                Intent gallery = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                gallery.addCategory(Intent.CATEGORY_OPENABLE);
                gallery.setType("image/*");
                gallery.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                camera.putExtra(MediaStore.EXTRA_OUTPUT, PHOTO);
                camera.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                camera.setClipData(ClipData.newRawUri("Foto", PHOTO));
                Intent chooser = Intent.createChooser(gallery, "Fotos auswählen");
                if (camera.resolveActivity(getPackageManager()) != null) chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{camera});
                try { startActivityForResult(chooser, 41); }
                catch (Exception e) { files.onReceiveValue(null); files = null; }
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(ORIGIN + "index.html");
        updates.start();
    }
    // Keep the configured endpoint available to sync code without displaying it.
    private static InputStream hideSetupAddress(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try {
            byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
        } finally { in.close(); }
        String html = new String(out.toByteArray(), "UTF-8");
        html = html.replace("<label>Web-App-Adresse (endet auf /exec)</label>", "");
        html = html.replace("<input id=\"url\" type=\"url\"", "<input id=\"url\" type=\"hidden\"");
        return new ByteArrayInputStream(html.getBytes("UTF-8"));
    }
    @Override protected void onResume() {
        super.onResume();
        if (updates != null) updates.check();
        if (apkUpdates != null) apkUpdates.check();
    }
    void cameraCallback(String js) {
        runOnUiThread(() -> { if(web!=null) web.evaluateJavascript(js,null); });
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results) {
        super.onRequestPermissionsResult(request,permissions,results);
        if(request==NativeSeriesCamera.PERMISSION) {
            if(results.length>0 && results[0]==android.content.pm.PackageManager.PERMISSION_GRANTED) seriesCamera.launch(pendingCameraMax);
            else cameraCallback("window.onTeamVachaNativeCaptureCancelled&&window.onTeamVachaNativeCaptureCancelled()");
        }
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if(request==NativeSeriesCamera.CAPTURE) {
            if(result==RESULT_OK && data!=null) {
                int count=Math.max(0,Math.min(5,data.getIntExtra("count",0)));
                cameraCallback("window.onTeamVachaNativePhotosReady&&window.onTeamVachaNativePhotosReady("+count+")");
            } else {
                if(seriesCamera!=null)seriesCamera.clearPhotos();
                cameraCallback("window.onTeamVachaNativeCaptureCancelled&&window.onTeamVachaNativeCaptureCancelled()");
            }
            return;
        }
        if (request != 41 || files == null) return;
        Uri[] resultUris = null;
        if (result == RESULT_OK) {
            if (data != null && data.getClipData() != null) {
                ClipData clip = data.getClipData(); resultUris = new Uri[clip.getItemCount()];
                for (int i = 0; i < resultUris.length; i++) resultUris[i] = clip.getItemAt(i).getUri();
            } else if (data != null && data.getData() != null) resultUris = new Uri[]{data.getData()};
            else resultUris = new Uri[]{PHOTO};
        }
        files.onReceiveValue(resultUris); files = null;
    }
    @Override public void onBackPressed() { if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    void updateApkStatus() {
        runOnUiThread(() -> { if(web!=null) web.evaluateJavascript("window.vachaRefreshApk&&window.vachaRefreshApk()",null); });
    }
    private static final String APK_PANEL =
      "(function(){if(document.getElementById('vachaApkPanel'))return;" +
      "var p=document.createElement('section'),t=document.createElement('strong'),s=document.createElement('small'),b=document.createElement('button');" +
      "p.id='vachaApkPanel';p.style.cssText='padding:8px;margin:6px;background:#e4f1ff;border-radius:8px;color:#183852';" +
      "t.textContent='Tablet-App';s.style.cssText='display:block;margin:4px 0';b.type='button';b.style.cssText='padding:8px;background:#1766aa;color:white;border:0;border-radius:6px';" +
      "p.appendChild(t);p.appendChild(s);p.appendChild(b);document.body.insertBefore(p,document.body.firstChild);" +
      "window.vachaRefreshApk=function(){try{var x=JSON.parse(window.TabletApkUpdates.getStatus());" +
      "t.textContent='Tablet-App · Version '+x.installed;s.textContent=x.detail;b.disabled=x.state==='checking'||x.state==='downloading';" +
      "b.textContent=x.state==='ready'?'Update installieren':x.state==='available'?'Update herunterladen':'APK-Updates prüfen';" +
      "b.onclick=function(){if(x.state==='ready')window.TabletApkUpdates.install();else if(x.state==='available')window.TabletApkUpdates.download();else window.TabletApkUpdates.check();};" +
      "if(b.disabled)setTimeout(window.vachaRefreshApk,1200); }catch(e){}};window.vachaRefreshApk();})();";
    public void evaluatePrinterJavascript(String js) { if (web != null) web.evaluateJavascript(js, null); }
    @Override protected void onDestroy() {
        if (printer != null) printer.close();
        if (transport != null) transport.close();
        if (updates != null) updates.close();
        if (apkUpdates != null) apkUpdates.close();
        super.onDestroy();
    }
}
