package de.teamvacha.kiosk;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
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
    private static final String TARGET = "de.teamvacha.tablet.print.v1";
    private SharedPreferences prefs;
    private DevicePolicyManager policy;
    private ComponentName admin;
    private LinearLayout layout;
    private final Handler handler = new Handler();
    private boolean resumed, dialog, adminSession, lockStarted;
    private final Runnable relaunch = new Runnable() {
        public void run() { if (resumed && !dialog && !adminSession && active() && owner()) launchTeam(); }
    };
    public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("managed", MODE_PRIVATE);
        policy = (DevicePolicyManager)getSystemService(Context.DEVICE_POLICY_SERVICE);
        admin = new ComponentName(this, KioskAdminReceiver.class);
    }
    private boolean owner() { return policy != null && policy.isDeviceOwnerApp(getPackageName()); }
    private boolean active() { return prefs.getBoolean("active",false); }
    private boolean hasPin() { return prefs.contains("hash"); }
    protected void onResume() {
        super.onResume(); resumed=true;
        if (active() && owner() && !adminSession) enterLock();
        render(); schedule();
    }
    protected void onPause() {
        resumed=false; handler.removeCallbacks(relaunch);
        super.onPause();
    }
    private void enterLock() {
        try {
            if (!policy.isLockTaskPermitted(getPackageName()) || !policy.isLockTaskPermitted(TARGET)) {
                activeError("Die erlaubten Apps sind nicht eingerichtet."); return;
            }
            startLockTask(); lockStarted=true;
        } catch (Exception e) { activeError("Android konnte die Sperre nicht starten."); }
    }
    private void activeError(String text) {
        prefs.edit().putBoolean("active",false).commit();
        handler.post(new Runnable(){public void run(){ message(text); }});
    }
    private void schedule() {
        handler.removeCallbacks(relaunch);
        if (resumed && active() && owner() && !dialog && !adminSession && lockStarted)
            handler.postDelayed(relaunch, 12000);
    }
    private void render() {
        ScrollView scroll=new ScrollView(this);
        layout=new LinearLayout(this); layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER_HORIZONTAL);
        int p=(int)(20*getResources().getDisplayMetrics().density);
        layout.setPadding(p,p,p,p); scroll.addView(layout); setContentView(scroll);
        label("Team Vacha Kiosk · Druck 3",24);
        label(owner() ? "Geräteverwaltung aktiv" : "Geräteverwaltung noch nicht eingerichtet",17);
        if (!hasPin()) {
            label("Zuerst einen eigenen Admin-PIN mit 6 bis 8 Ziffern festlegen.",16);
            button("Admin-PIN festlegen", new View.OnClickListener(){public void onClick(View v){setupPin();}});
            return;
        }
        button("Druck-App prüfen",new View.OnClickListener(){public void onClick(View v){checkTarget();}});
        if (!owner()) {
            label("Geräteverwaltung noch nicht eingerichtet. Die Kiosk-Sperre ist aus.",16);
        }
        if (adminSession) {
            button("Kiosk-Sperre einschalten",new View.OnClickListener(){public void onClick(View v){activate();}});
            button("Kiosk-Sperre ausschalten",new View.OnClickListener(){public void onClick(View v){deactivate();}});
            button("Android-Einstellungen öffnen",new View.OnClickListener(){public void onClick(View v){
                if(active()){message("Bitte zuerst die Kiosk-Sperre ausschalten.");return;}
                try {startActivity(new Intent(Settings.ACTION_SETTINGS));} catch(Exception e){message("Einstellungen nicht verfügbar.");}
            }});
            button("Admin-Bereich schließen",new View.OnClickListener(){public void onClick(View v){adminSession=false;render();schedule();}});
        } else {
            if(active()) {
                label("Kiosk aktiv. Team Vacha Tablet Druck öffnet sich automatisch.",16);
                button("Team Vacha Tablet Druck öffnen",new View.OnClickListener(){public void onClick(View v){launchTeam();}});
            }
            button("Admin-PIN eingeben",new View.OnClickListener(){public void onClick(View v){askPin();}});
        }
    }
    private String targetProblem() {
        try {
            android.content.pm.ApplicationInfo info=getPackageManager().getApplicationInfo(TARGET,0);
            if (!info.enabled) return "Die Druck-App ist für diesen Android-Benutzer deaktiviert.";
            if (getPackageManager().getLaunchIntentForPackage(TARGET)==null)
                return "Die Druck-App ist vorhanden, hat aber keinen startbaren Eintrag für diesen Benutzer.";
            return null;
        } catch (android.content.pm.PackageManager.NameNotFoundException e) {
            return "Die Druck-App ist für diesen Android-Benutzer nicht installiert oder nicht freigegeben.";
        } catch (Exception e) { return "Android konnte die Druck-App nicht prüfen: "+e.getClass().getSimpleName(); }
    }
    private void checkTarget() {
        String problem=targetProblem();
        message(problem==null ? "Team Vacha Tablet Druck ist für diesen Benutzer installiert und startbar." : problem);
    }
    private void activate() {
        if (!owner()) { message("Die Geräteverwaltung ist noch nicht eingerichtet."); return; }
        String problem=targetProblem();
        if (problem!=null) { message(problem); return; }
        try {
            policy.setLockTaskPackages(admin,new String[]{getPackageName(),TARGET});
            prefs.edit().putBoolean("active",true).commit();
            adminSession=false; enterLock(); render();
            if(lockStarted) launchTeam();
        } catch (Exception e) {message("Sperre konnte nicht eingerichtet werden.");}
    }
    private void deactivate() {
        if(!adminSession) return;
        try {
            if(lockStarted) stopLockTask();
            lockStarted=false; prefs.edit().putBoolean("active",false).commit();
            render(); message("Kiosk-Sperre ausgeschaltet. Geräteverwaltung bleibt eingerichtet.");
        } catch(Exception e){message("Sperre konnte nicht ausgeschaltet werden. Bitte erneut versuchen.");}
    }
    private void launchTeam() {
        handler.removeCallbacks(relaunch);
        try {
            Intent i=getPackageManager().getLaunchIntentForPackage(TARGET);
            if(i==null){message("Team Vacha Tablet Druck ist nicht installiert.");return;}
            // Keep the existing kiosk activity as the task root for Android 5.
            i.setFlags(0);
            startActivity(i);
        } catch(Exception e){message("Team Vacha konnte nicht geöffnet werden. Bitte Admin-Bereich prüfen.");}
    }
    private void label(String s,int size){TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setGravity(Gravity.CENTER);t.setPadding(0,8,0,16);layout.addView(t);}
    private void button(String s,View.OnClickListener l){Button b=new Button(this);b.setText(s);b.setOnClickListener(l);layout.addView(b,new LinearLayout.LayoutParams(-1,-2));}
    private EditText pin(String hint){EditText e=new EditText(this);e.setHint(hint);e.setInputType(InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_VARIATION_PASSWORD);e.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(8)});return e;}
    private void setupPin(){
        dialog=true; handler.removeCallbacks(relaunch);
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);
        final EditText a=pin("PIN"),b=pin("PIN wiederholen");box.addView(a);box.addView(b);
        final AlertDialog d=new AlertDialog.Builder(this).setTitle("Admin-PIN festlegen").setView(box).setNegativeButton("Abbrechen",null).setPositiveButton("Speichern",null).create();
        d.setOnDismissListener(x->{dialog=false;schedule();}); d.show();
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String s=a.getText().toString();
            if(!s.matches("[0-9]{6,8}")||!s.equals(b.getText().toString())){a.setError("6–8 Ziffern wählen und identisch wiederholen.");return;}
            try{
                byte[] salt=new byte[16];new SecureRandom().nextBytes(salt);
                prefs.edit().putString("salt",hex(salt)).putString("hash",hex(derive(s,salt))).commit();
                d.dismiss();render();
            }catch(Exception e){a.setError("PIN konnte nicht gespeichert werden.");}
        });
    }
    private void askPin(){
        if(System.currentTimeMillis()<prefs.getLong("blockedUntil",0)){message("Bitte eine Minute warten.");return;}
        dialog=true;handler.removeCallbacks(relaunch);
        final EditText field=pin("Admin-PIN (6–8 Ziffern)");
        final AlertDialog d=new AlertDialog.Builder(this).setTitle("Administrator").setView(field).setNegativeButton("Abbrechen",null).setPositiveButton("Öffnen",null).create();
        d.setOnDismissListener(x->{dialog=false;schedule();});d.show();
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String entered=field.getText().toString();
            if (!entered.matches("[0-9]{6,8}")) { field.setError("Bitte den Admin-PIN mit 6–8 Ziffern eingeben."); return; }
            try{
                if(MessageDigest.isEqual(derive(entered,unhex(prefs.getString("salt",""))),unhex(prefs.getString("hash","")))){
                    prefs.edit().remove("failures").remove("blockedUntil").commit();
                    adminSession=true;d.dismiss();render();return;
                }
            }catch(Exception e){ field.setError("PIN-Prüfung fehlgeschlagen: "+e.getClass().getSimpleName()); return; }
            int fails=prefs.getInt("failures",0)+1;
            if(fails>=5){prefs.edit().putInt("failures",0).putLong("blockedUntil",System.currentTimeMillis()+60000).commit();d.dismiss();message("Bitte eine Minute warten.");}
            else{prefs.edit().putInt("failures",fails).commit();field.setText("");field.setError("PIN falsch");}
        });
    }
    private byte[] derive(String s,byte[] salt)throws Exception{
        PBEKeySpec spec=new PBEKeySpec(s.toCharArray(),salt,100000,256);
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1").generateSecret(spec).getEncoded();
        } catch (java.security.GeneralSecurityException unavailable) {
            // Some older Android providers omit the PBKDF2 factory.
            javax.crypto.Mac mac=javax.crypto.Mac.getInstance("HmacSHA1");
            mac.init(new javax.crypto.spec.SecretKeySpec(s.getBytes("UTF-8"),"HmacSHA1"));
            byte[] out=new byte[32], input=new byte[salt.length+4];
            System.arraycopy(salt,0,input,0,salt.length);
            for (int block=1, offset=0; offset<out.length; block++) {
                input[salt.length+3]=(byte)block;
                byte[] u=mac.doFinal(input), sum=u.clone();
                for(int round=1;round<100000;round++) {
                    u=mac.doFinal(u);
                    for(int j=0;j<sum.length;j++) sum[j]^=u[j];
                }
                int count=Math.min(sum.length,out.length-offset);
                System.arraycopy(sum,0,out,offset,count); offset+=count;
            }
            return out;
        } finally { spec.clearPassword(); }
    }
    private String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte x:b)s.append(String.format(java.util.Locale.US,"%02x",x&255));return s.toString();}
    private byte[] unhex(String s){if(s.length()%2!=0)throw new IllegalArgumentException();byte[] b=new byte[s.length()/2];for(int i=0;i<b.length;i++)b[i]=(byte)Integer.parseInt(s.substring(i*2,i*2+2),16);return b;}
    private void message(String s){new AlertDialog.Builder(this).setMessage(s).setPositiveButton("OK",null).show();}
    @Override public void onBackPressed(){if(adminSession){adminSession=false;render();schedule();}else if(active()){render();schedule();}}
}
