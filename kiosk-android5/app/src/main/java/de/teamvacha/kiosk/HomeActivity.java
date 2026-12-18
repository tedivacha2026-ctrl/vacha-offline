package de.teamvacha.kiosk;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Handler;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import java.security.SecureRandom;
import java.security.MessageDigest;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

public class HomeActivity extends Activity {
    private static final String TARGET = "de.teamvacha.tablet.legacy.v6";
    private SharedPreferences prefs;
    private LinearLayout layout;
    private final Handler handler = new Handler();
    private boolean dialogOpen, adminSession, resumed;
    private final Runnable launch = new Runnable() {
        public void run() {
            if (resumed && !dialogOpen && !adminSession && hasPin()) openTeam();
        }
    };
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("kiosk", MODE_PRIVATE);
    }
    private boolean hasPin() { return prefs.contains("hash"); }
    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        render();
        schedule();
    }
    @Override protected void onPause() {
        resumed = false;
        adminSession = false;
        handler.removeCallbacks(launch);
        super.onPause();
    }
    private void schedule() {
        handler.removeCallbacks(launch);
        if (hasPin() && !adminSession && !dialogOpen && isHome()) handler.postDelayed(launch, 5000);
    }
    private boolean isHome() {
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
        android.content.pm.ResolveInfo info = getPackageManager().resolveActivity(home, android.content.pm.PackageManager.MATCH_DEFAULT_ONLY);
        return info != null && info.activityInfo != null && getPackageName().equals(info.activityInfo.packageName);
    }
    private void render() {
        ScrollView scroll = new ScrollView(this);
        layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER_HORIZONTAL);
        int p = (int)(24 * getResources().getDisplayMetrics().density);
        layout.setPadding(p,p,p,p);
        scroll.addView(layout);
        setContentView(scroll);
        label("Team Vacha Kiosk", 26);
        if (!hasPin()) {
            label("Zuerst einen eigenen Admin-PIN mit 4 bis 8 Ziffern festlegen.", 17);
            button("Admin-PIN festlegen", new View.OnClickListener() { public void onClick(View v) { setupPin(); }});
            return;
        }
        label(adminSession ? "Administratorbereich" : "Team Vacha öffnet sich automatisch, sobald Kiosk als Start-App gewählt ist.", 17);
        button("Team Vacha öffnen", new View.OnClickListener() { public void onClick(View v) { openTeam(); }});
        if (adminSession) {
            button("Android-Einstellungen öffnen", new View.OnClickListener() { public void onClick(View v) {
                try { startActivity(new Intent(Settings.ACTION_SETTINGS)); } catch (Exception e) { message("Einstellungen nicht verfügbar."); }
            }});
            button("Start-App auswählen", new View.OnClickListener() { public void onClick(View v) {
                try { startActivity(new Intent(Settings.ACTION_HOME_SETTINGS)); } catch (Exception e) { message("Bitte in Android unter Einstellungen > Startseite auswählen."); }
            }});
            button("Admin-Bereich schließen", new View.OnClickListener() { public void onClick(View v) { adminSession=false; render(); schedule(); }});
        } else {
            button("Admin-PIN eingeben", new View.OnClickListener() { public void onClick(View v) { askPin(); }});
        }
    }
    private void label(String s, int size) {
        TextView t = new TextView(this); t.setText(s); t.setTextSize(size); t.setGravity(Gravity.CENTER);
        t.setPadding(0,12,0,20); layout.addView(t);
    }
    private void button(String s, View.OnClickListener l) {
        Button b = new Button(this); b.setText(s); b.setOnClickListener(l);
        layout.addView(b, new LinearLayout.LayoutParams(-1,-2));
    }
    private void openTeam() {
        handler.removeCallbacks(launch);
        Intent i = getPackageManager().getLaunchIntentForPackage(TARGET);
        if (i == null) { message("Team Vacha Tablet ist nicht installiert (Paket " + TARGET + ")."); return; }
        try {
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
            startActivity(i);
        } catch (Exception e) { message("Team Vacha konnte nicht geöffnet werden."); }
    }
    private EditText pinField(String hint) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        e.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(8)});
        return e;
    }
    private void setupPin() {
        dialogOpen=true; handler.removeCallbacks(launch);
        LinearLayout box = new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL);
        final EditText a=pinField("PIN"), b=pinField("PIN wiederholen"); box.addView(a); box.addView(b);
        final AlertDialog d = new AlertDialog.Builder(this).setTitle("Admin-PIN festlegen").setView(box)
            .setNegativeButton("Abbrechen", null).setPositiveButton("Speichern", null).create();
        d.setOnDismissListener(x -> { dialogOpen=false; schedule(); });
        d.show();
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String s=a.getText().toString();
            if (!s.matches("[0-9]{4,8}") || !s.equals(b.getText().toString())) { a.setError("4–8 Ziffern, beide PINs müssen gleich sein."); return; }
            try {
                byte[] salt=new byte[16]; new SecureRandom().nextBytes(salt);
                prefs.edit().putString("salt", hex(salt)).putString("hash", hex(derive(s,salt))).commit();
                d.dismiss(); render();
                new AlertDialog.Builder(this).setTitle("Einrichtung").setMessage("Drücke jetzt die Home-Taste und wähle Team Vacha Kiosk als Start-App. Wähle Immer, falls Android fragt. Prüfe danach, ob Kamera und Synchronisierung funktionieren.").setPositiveButton("OK",null).show();
            } catch (Exception e) { message("PIN konnte nicht gespeichert werden."); }
        });
    }
    private void askPin() {
        long until=prefs.getLong("blockedUntil",0);
        if (System.currentTimeMillis() < until) { message("Bitte nach einer Minute erneut versuchen."); return; }
        dialogOpen=true; handler.removeCallbacks(launch);
        final EditText field=pinField("Admin-PIN");
        final AlertDialog d=new AlertDialog.Builder(this).setTitle("Administrator").setView(field)
            .setNegativeButton("Abbrechen",null).setPositiveButton("Öffnen",null).create();
        d.setOnDismissListener(x -> { dialogOpen=false; schedule(); });
        d.show();
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            try {
                byte[] salt=unhex(prefs.getString("salt",""));
                if (MessageDigest.isEqual(derive(field.getText().toString(),salt),unhex(prefs.getString("hash","")))) {
                    prefs.edit().remove("failures").remove("blockedUntil").apply(); adminSession=true; d.dismiss(); render(); return;
                }
            } catch (Exception ignored) {}
            int failures=prefs.getInt("failures",0)+1;
            if (failures >= 5) {
                prefs.edit().putInt("failures",0).putLong("blockedUntil",System.currentTimeMillis()+60000).apply();
                d.dismiss(); message("Zu viele Versuche. Bitte eine Minute warten."); return;
            }
            prefs.edit().putInt("failures",failures).apply();
            field.setText(""); field.setError("PIN falsch");
        });
    }
    private byte[] derive(String s, byte[] salt) throws Exception {
        PBEKeySpec spec=new PBEKeySpec(s.toCharArray(),salt,100000,256);
        try { return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1").generateSecret(spec).getEncoded(); }
        finally { spec.clearPassword(); }
    }
    private String hex(byte[] data) {
        StringBuilder b=new StringBuilder(); for (byte x:data) b.append(String.format(java.util.Locale.US,"%02x",x & 255)); return b.toString();
    }
    private byte[] unhex(String s) {
        if (s.length()%2!=0) throw new IllegalArgumentException();
        byte[] b=new byte[s.length()/2];
        for(int i=0;i<b.length;i++) b[i]=(byte)Integer.parseInt(s.substring(i*2,i*2+2),16);
        return b;
    }
    private void message(String s) { new AlertDialog.Builder(this).setMessage(s).setPositiveButton("OK",null).show(); }
    @Override public void onBackPressed() {
        if (adminSession) { adminSession=false; render(); schedule(); }
    }
}
