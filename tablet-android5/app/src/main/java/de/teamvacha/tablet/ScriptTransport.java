package de.teamvacha.tablet;

import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import javax.net.ssl.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Transport for the configured Google Apps Script endpoint only. */
public final class ScriptTransport {
    private final WebView web;
    private final ExecutorService pool = Executors.newFixedThreadPool(3);
    public ScriptTransport(WebView web) { this.web = web; }
    static boolean endpoint(URL u) {
        return "https".equalsIgnoreCase(u.getProtocol()) && "script.google.com".equalsIgnoreCase(u.getHost())
            && (u.getPort() == -1 || u.getPort() == 443) && u.getUserInfo() == null
            && u.getPath().matches("/macros/s/[A-Za-z0-9_-]+/exec");
    }
    static boolean redirect(URL u) {
        return "https".equalsIgnoreCase(u.getProtocol()) && (u.getPort() == -1 || u.getPort() == 443)
            && u.getUserInfo() == null && ("script.googleusercontent.com".equalsIgnoreCase(u.getHost())
            || "script.google.com".equalsIgnoreCase(u.getHost()));
    }
    @JavascriptInterface public void post(final String id, final String address, final String body) {
        if (id == null || !id.matches("[0-9]{1,12}") || body == null || body.length() > 35000000) return;
        pool.execute(new Runnable() { public void run() {
            int status = 0; String result = "", error = "";
            HttpURLConnection connection = null;
            try {
                URL url = new URL(address);
                if (!endpoint(url)) throw new IOException("Ungültige Apps-Script-Adresse");
                boolean post = true;
                for (int count = 0; count <= 5; count++) {
                    connection = (HttpURLConnection) url.openConnection();
                    if (connection instanceof HttpsURLConnection) {
                        SSLContext tls = SSLContext.getInstance("TLSv1.2");
                        tls.init(null, null, null);
                        ((HttpsURLConnection) connection).setSSLSocketFactory(tls.getSocketFactory());
                    }
                    connection.setInstanceFollowRedirects(false);
                    connection.setConnectTimeout(20000);
                    connection.setReadTimeout(100000);
                    connection.setRequestMethod(post ? "POST" : "GET");
                    if (post) {
                        byte[] bytes = body.getBytes("UTF-8");
                        connection.setDoOutput(true);
                        connection.setRequestProperty("Content-Type", "text/plain;charset=utf-8");
                        connection.setFixedLengthStreamingMode(bytes.length);
                        OutputStream out = connection.getOutputStream();
                        try { out.write(bytes); } finally { out.close(); }
                    }
                    status = connection.getResponseCode();
                    if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                        String location = connection.getHeaderField("Location");
                        if (location == null) throw new IOException("Weiterleitung ohne Ziel");
                        URL next = new URL(url, location);
                        if (!redirect(next)) throw new IOException("Google verlangt möglicherweise eine Anmeldung. /exec-Berechtigung prüfen.");
                        if (post && (status == 307 || status == 308)) throw new IOException("Unerwartete POST-Weiterleitung");
                        connection.disconnect(); connection = null;
                        url = next; post = false; continue;
                    }
                    InputStream in = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
                    if (in != null) {
                        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                        byte[] buffer = new byte[8192]; int n;
                        try { while ((n = in.read(buffer)) != -1) {
                            if (bytes.size() + n > 35000000) throw new IOException("Antwort zu groß");
                            bytes.write(buffer, 0, n);
                        }} finally { in.close(); }
                        result = bytes.toString("UTF-8");
                    }
                    break;
                }
                if (status >= 300 && status < 400) throw new IOException("Zu viele Weiterleitungen");
            } catch (Exception e) {
                status = 0; error = e.getClass().getSimpleName() + ": " + String.valueOf(e.getMessage());
            } finally { if (connection != null) connection.disconnect(); }
            final int s = status;
            final String payload = result, problem = error;
            web.post(new Runnable() { public void run() {
                String js = "window.__tabletReply && window.__tabletReply(" + quote(id) + "," + s + "," + quote(payload) + "," + quote(problem) + ");";
                web.evaluateJavascript(js, null);
            }});
        }});
    }
    private static String quote(String s) {
        return JSONObject.quote(s).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }
    public void close() { pool.shutdownNow(); }
}
