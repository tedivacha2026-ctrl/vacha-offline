package de.tedivacha.teamvacha.camera;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.JSONObject;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

public final class NativeLabelPrinter {
    static final int PERMISSION_REQUEST = 7023;
    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805f9b34fb");
    private final Activity activity;
    private final WebView web;
    private final AtomicBoolean busy = new AtomicBoolean(false);
    private String pendingPayload;
    private String pendingId;

    NativeLabelPrinter(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    @JavascriptInterface
    public void printLabel(String id, String encoded) {
        if (id == null || !id.matches("[a-zA-Z0-9_-]{1,80}")) return;
        if (!busy.compareAndSet(false, true)) {
            reply(id, false, "Ein Druckauftrag läuft bereits.");
            return;
        }
        if (encoded == null || encoded.length() < 20 || encoded.length() > 3000000) {
            finish(id, false, "Ungültige Etikettendaten.");
            return;
        }
        activity.runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= 31 && activity.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                pendingId = id;
                pendingPayload = encoded;
                activity.requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT}, PERMISSION_REQUEST);
            } else {
                send(id, encoded);
            }
        });
    }

    void onPermissionResult() {
        String id = pendingId, payload = pendingPayload;
        pendingId = null;
        pendingPayload = null;
        if (id == null) return;
        if (Build.VERSION.SDK_INT >= 31 && activity.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
            finish(id, false, "Bitte den Zugriff auf Geräte in der Nähe erlauben.");
        } else {
            send(id, payload);
        }
    }

    @SuppressLint("MissingPermission")
    private void send(String id, String encoded) {
        new Thread(() -> {
            BluetoothSocket socket = null;
            ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor();
            ScheduledFuture<?> timeout = null;
            try {
                byte[] data = Base64.decode(encoded, Base64.DEFAULT);
                if (data.length < 20 || data.length > 2200000 || !new String(data, 0, 5, java.nio.charset.StandardCharsets.US_ASCII).equals("SIZE ")) {
                    throw new IllegalArgumentException("Ungültige Etikettendaten.");
                }
                BluetoothManager manager = (BluetoothManager) activity.getSystemService(Activity.BLUETOOTH_SERVICE);
                BluetoothAdapter adapter = manager == null ? null : manager.getAdapter();
                if (adapter == null || !adapter.isEnabled()) throw new IllegalStateException("Bluetooth ist ausgeschaltet oder nicht verfügbar.");
                ArrayList<BluetoothDevice> printers = new ArrayList<>();
                for (BluetoothDevice device : adapter.getBondedDevices()) {
                    String name = device.getName();
                    if (name != null && name.toUpperCase(Locale.ROOT).contains("QR380A")) printers.add(device);
                }
                if (printers.isEmpty()) throw new IllegalStateException("Kein gekoppelter QR380A gefunden. Drucker in Android über Bluetooth koppeln.");
                if (printers.size() > 1) throw new IllegalStateException("Mehrere QR380A sind gekoppelt. Bitte nur den gewünschten Drucker gekoppelt lassen.");
                socket = printers.get(0).createRfcommSocketToServiceRecord(SPP);
                final BluetoothSocket active = socket;
                timeout = timer.schedule(() -> { try { active.close(); } catch (Exception ignored) {} }, 25, TimeUnit.SECONDS);
                socket.connect();
                OutputStream output = socket.getOutputStream();
                for (int offset = 0; offset < data.length; offset += 1024) {
                    output.write(data, offset, Math.min(1024, data.length - offset));
                    if (offset > 0 && offset % 4096 == 0) Thread.sleep(10);
                }
                output.flush();
                if (timeout != null) timeout.cancel(false);
                Thread.sleep(1400);
                finish(id, true, "Druckdaten gesendet. Bitte Ausdruck am Drucker prüfen.");
            } catch (Exception error) {
                String message = error instanceof IllegalStateException || error instanceof IllegalArgumentException
                    ? error.getMessage() : "Bluetooth-Verbindung oder Übertragung fehlgeschlagen. Drucker einschalten und Verbindung prüfen. Vor erneutem Drucken den Ausdruck kontrollieren.";
                finish(id, false, message);
            } finally {
                if (timeout != null) timeout.cancel(false);
                timer.shutdownNow();
                if (socket != null) try { socket.close(); } catch (Exception ignored) {}
            }
        }, "label-printer").start();
    }

    private void finish(String id, boolean ok, String message) {
        busy.set(false);
        reply(id, ok, message);
    }

    private void reply(String id, boolean ok, String message) {
        String script = "window.onTeamVachaNativePrintResult&&window.onTeamVachaNativePrintResult(" +
            JSONObject.quote(id) + "," + ok + "," + JSONObject.quote(message) + ")";
        activity.runOnUiThread(() -> web.evaluateJavascript(script, null));
    }
}
