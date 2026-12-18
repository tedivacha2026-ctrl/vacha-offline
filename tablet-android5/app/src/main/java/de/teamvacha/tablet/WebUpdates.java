package de.teamvacha.tablet;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.*;
import javax.net.ssl.*;

/** Downloads only web assets published by the project's update workflow. */
public final class WebUpdates {
    private static final String BASE = "https://raw.githubusercontent.com/tedivacha2026-ctrl/vacha-offline/tablet-web-updates/";
    private static final int NATIVE = 4;
    private static final long INTERVAL = 6 * 60 * 60 * 1000L;
    private static final Set<String> FILES = new HashSet<String>(Arrays.asList(
        "index.html","core.js","runtime.js","fetch.js","compat.js","mhd-reminders.js",
        "barcode.js","icon-192.png","icon-512.png"));
    private final File root;
    private final Context context;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private File active;
    private long lastCheck;
    private boolean closed;
    private final Runnable periodic = new Runnable() { public void run() { check(); if (!closed) handler.postDelayed(this, INTERVAL); } };

    public WebUpdates(Context context) {
        this.context = context.getApplicationContext();
        root = new File(context.getFilesDir(), "web-updates");
        root.mkdirs();
        File current = new File(root, "current"), backup = new File(root, "backup"), staged = new File(root, "staged");
        if (!current.exists() && backup.exists()) backup.renameTo(current);
        if (version(staged) > version(current)) {
            remove(backup);
            if (!current.exists() || current.renameTo(backup)) {
                if (!staged.renameTo(current) && backup.exists()) backup.renameTo(current);
            }
        }
        active = version(current) > 0 ? current : null;
        if (active == null) remove(current);
    }
    public InputStream open(String name) throws IOException {
        if (active != null && FILES.contains(name)) return new FileInputStream(new File(active, name));
        return null;
    }
    private static long version(File dir) {
        try {
            FileInputStream in = new FileInputStream(new File(dir, ".version"));
            try { return Long.parseLong(new String(read(in, 100), "UTF-8").trim()); } finally { in.close(); }
        } catch (Exception e) { return 0; }
    }
    public void start() { handler.post(periodic); }
    public void check() {
        long now = System.currentTimeMillis();
        if (closed || (lastCheck != 0 && now - lastCheck < INTERVAL)) return;
        lastCheck = now;
        worker.execute(new Runnable() { public void run() {
            try { download(); } catch (Exception e) { Log.w("TabletUpdates", "Updateprüfung fehlgeschlagen: " + e.getClass().getSimpleName()); }
        }});
    }
    private void download() throws Exception {
        JSONObject manifest = new JSONObject(new String(get("manifest.json?ts=" + System.currentTimeMillis(), 16384), "UTF-8"));
        long next = manifest.getLong("version");
        if (manifest.getInt("minNative") > NATIVE || next <= 0 ||
            next <= Math.max(version(new File(root,"current")), version(new File(root,"staged")))) return;
        String hash = manifest.getString("sha256");
        if (!hash.matches("[0-9a-f]{64}")) throw new IOException("Ungültige Prüfsumme");
        byte[] zip = get("web.zip?ts=" + next, 12 * 1024 * 1024);
        if (!hash.equals(hex(MessageDigest.getInstance("SHA-256").digest(zip)))) throw new IOException("Prüfsumme stimmt nicht");
        File temp = new File(root, "temporary"), staged = new File(root, "staged");
        remove(temp);
        if (!temp.mkdirs()) throw new IOException("Kein Speicher");
        try {
            ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip));
            Set<String> seen = new HashSet<String>(); int total = 0;
            try {
                ZipEntry entry;
                byte[] buffer = new byte[8192];
                while ((entry = in.getNextEntry()) != null) {
                    String name = entry.getName();
                    if (entry.isDirectory() || !FILES.contains(name) || !seen.add(name)) throw new IOException("Ungültige Datei");
                    FileOutputStream out = new FileOutputStream(new File(temp, name));
                    try { int n; while ((n = in.read(buffer)) != -1) {
                        total += n; if (total > 20 * 1024 * 1024) throw new IOException("Update zu groß");
                        out.write(buffer,0,n);
                    }} finally { out.close(); }
                }
            } finally { in.close(); }
            if (!seen.equals(FILES)) throw new IOException("Update unvollständig");
            FileOutputStream marker = new FileOutputStream(new File(temp, ".version"));
            try { marker.write(Long.toString(next).getBytes("UTF-8")); } finally { marker.close(); }
            remove(staged);
            if (!temp.renameTo(staged)) throw new IOException("Update konnte nicht vorgemerkt werden");
            handler.post(new Runnable() { public void run() {
                if (!closed) Toast.makeText(context, "Tablet-Update geladen. App beim nächsten Öffnen aktualisiert.", Toast.LENGTH_LONG).show();
            }});
        } finally { remove(temp); }
    }
    private static byte[] get(String path, int limit) throws Exception {
        HttpsURLConnection c = (HttpsURLConnection) new URL(BASE + path).openConnection();
        SSLContext tls = SSLContext.getInstance("TLSv1.2"); tls.init(null,null,null);
        c.setSSLSocketFactory(tls.getSocketFactory());
        c.setInstanceFollowRedirects(false); c.setUseCaches(false);
        c.setConnectTimeout(15000); c.setReadTimeout(30000);
        try {
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            InputStream in = c.getInputStream();
            try { return read(in, limit); } finally { in.close(); }
        } finally { c.disconnect(); }
    }
    private static byte[] read(InputStream in, int limit) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
        while ((n = in.read(b)) != -1) { if (out.size() + n > limit) throw new IOException("Datei zu groß"); out.write(b,0,n); }
        return out.toByteArray();
    }
    private static String hex(byte[] b) {
        StringBuilder s = new StringBuilder(); for (byte v : b) s.append(String.format(Locale.US,"%02x",v & 255)); return s.toString();
    }
    private static void remove(File f) {
        if (f.isDirectory()) { File[] children = f.listFiles(); if (children != null) for (File child : children) remove(child); }
        if (f.exists()) f.delete();
    }
    public void close() { closed = true; handler.removeCallbacks(periodic); worker.shutdownNow(); }
}
