package de.tedivacha.teamvacha.camera;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.File;
import java.io.FileInputStream;
import java.util.ArrayList;

public final class MainActivity extends Activity {
    private static final int CAMERA_REQUEST = 7021;
    private static final String APP_URL = "https://tedivacha2026-ctrl.github.io/vacha-offline/";
    private static final String APP_HOST = "tedivacha2026-ctrl.github.io";

    private WebView webView;
    private NativeCameraBridge bridge;
    private ArrayList<String> pendingPaths;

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
        webView.getSettings().setAllowContentAccess(false);
        webView.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        webView.setWebChromeClient(new WebChromeClient());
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
            }
        });

        bridge = new NativeCameraBridge();
        webView.addJavascriptInterface(bridge, "TeamVachaNativeCamera");
        setContentView(new FrameLayout(this) {{ addView(webView); }});
        webView.loadUrl(APP_URL);
    }

    private void hideWebAppAddress(WebView view) {
        String script = "(function(){"
                + "var style=document.getElementById('teamVachaAndroidUiOverrides');"
                + "if(!style){style=document.createElement('style');"
                + "style.id='teamVachaAndroidUiOverrides';"
                + "style.textContent='#aiAdminPanel{display:none!important}';"
                + "document.head.appendChild(style);}"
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

    private void startNativeCapture(int maximum) {
        Intent intent = new Intent(this, CameraCaptureActivity.class);
        intent.putExtra(CameraCaptureActivity.EXTRA_MAX_PHOTOS, Math.max(1, Math.min(5, maximum)));
        startActivityForResult(intent, CAMERA_REQUEST);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != CAMERA_REQUEST) return;
        if (resultCode != RESULT_OK || data == null) {
            webView.evaluateJavascript("window.onTeamVachaNativeCaptureCancelled&&window.onTeamVachaNativeCaptureCancelled()", null);
            return;
        }
        setReturnedPhotos(data.getStringArrayListExtra(CameraCaptureActivity.EXTRA_PHOTO_PATHS));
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

    private void setReturnedPhotos(ArrayList<String> paths) {
        bridge.setPhotos(paths);
        pendingPaths = paths;
        deliverNativePhotos();
    }

}
