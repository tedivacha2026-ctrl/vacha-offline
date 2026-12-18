package de.teamvacha.kiosk.simple;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Handler;
import android.provider.Settings;
import android.text.InputFilter;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import java.security.MessageDigest;
import java.security.SecureRandom;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

public class HomeActivity extends Activity {
    private static final String TARGET="de.teamvacha.tablet.print.v1";
    private SharedPreferences prefs;
    private final Handler handler=new Handler();
    private LinearLayout layout;
    private boolean resumed, dialog, admin;
    private final Runnable open=new Runnable(){public void run(){
        if(resumed && !dialog && !admin && hasPin()) launch(false);
    }};
    public void onCreate(Bundle b){super.onCreate(b);prefs=getSharedPreferences("kiosk",MODE_PRIVATE);}
    protected void onResume(){super.onResume();resumed=true;render();schedule();}
    protected void onPause(){resumed=false;admin=false;handler.removeCallbacks(open);super.onPause();}
    private boolean hasPin(){return prefs.contains("hash");}
    private void schedule(){
        handler.removeCallbacks(open);
        if(resumed && !dialog && !admin && hasPin())handler.postDelayed(open,8000);
    }
    private void render(){
        ScrollView scroll=new ScrollView(this);
        layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER_HORIZONTAL);
        int p=(int)(20*getResources().getDisplayMetrics().density);layout.setPadding(p,p,p,p);
        scroll.addView(layout);setContentView(scroll);
        label("Team Vacha Kiosk Druck",24);
        label("Einfache Start-App · Android 5",16);
        if(!hasPin()){
            label("Zuerst den vierstelligen Admin-PIN festlegen.",16);
            button("Admin-PIN festlegen",()->setup());return;
        }
        if(admin){
            label("Administratorbereich",18);
            button("Android-Einstellungen öffnen",()->{
                try{startActivity(new Intent(Settings.ACTION_SETTINGS));}catch(Exception e){msg("Einstellungen nicht verfügbar.");}
            });
            button("Admin-Bereich schließen",()->{admin=false;render();schedule();});
        } else {
            label("Team Vacha Tablet Druck öffnet sich in wenigen Sekunden.",16);
            button("Admin-PIN eingeben",()->ask());
        }
        button("Team Vacha Tablet Druck öffnen",()->launch(true));
        button("Druck-App prüfen",()->msg(getPackageManager().getLaunchIntentForPackage(TARGET)!=null
            ? "Druck-App ist für diesen Benutzer startbar." : "Druck-App fehlt oder ist für diesen Benutzer nicht freigegeben."));
    }
    private void launch(boolean show){
        handler.removeCallbacks(open);
        try{
            Intent i=getPackageManager().getLaunchIntentForPackage(TARGET);
            if(i==null){msg("Team Vacha Tablet Druck ist für diesen Benutzer nicht startbar.");return;}
            startActivity(i);
        }catch(Exception e){if(show)msg("Druck-App konnte nicht geöffnet werden.");}
    }
    private void label(String s,int size){TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setGravity(Gravity.CENTER);t.setPadding(0,8,0,16);layout.addView(t);}
    private void button(String s,Runnable action){Button b=new Button(this);b.setText(s);b.setOnClickListener(v->action.run());layout.addView(b,new LinearLayout.LayoutParams(-1,-2));}
    private EditText pin(String hint){EditText e=new EditText(this);e.setHint(hint);e.setInputType(InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_VARIATION_PASSWORD);e.setFilters(new InputFilter[]{new InputFilter.LengthFilter(4)});return e;}
    private void setup(){
        dialog=true;handler.removeCallbacks(open);
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);
        EditText a=pin("4 Ziffern"),b=pin("PIN wiederholen");box.addView(a);box.addView(b);
        AlertDialog d=new AlertDialog.Builder(this).setTitle("Admin-PIN festlegen").setView(box)
            .setNegativeButton("Abbrechen",null).setPositiveButton("Speichern",null).create();
        d.setOnDismissListener(x->{dialog=false;schedule();});d.show();
        d.getButton(-1).setOnClickListener(v->{
            String s=a.getText().toString();
            if(!s.matches("[0-9]{4}") || !s.equals(b.getText().toString())){a.setError("Vier Ziffern zweimal identisch eingeben.");return;}
            try{
                byte[] salt=new byte[16];new SecureRandom().nextBytes(salt);
                if(!prefs.edit().putString("salt",hex(salt)).putString("hash",hex(hash(s,salt))).commit())throw new Exception();
                d.dismiss();render();
            }catch(Exception e){a.setError("PIN konnte nicht gespeichert werden.");}
        });
    }
    private void ask(){
        if(System.currentTimeMillis()<prefs.getLong("blocked",0)){msg("Bitte eine Minute warten.");return;}
        dialog=true;handler.removeCallbacks(open);EditText e=pin("Vierstelliger Admin-PIN");
        AlertDialog d=new AlertDialog.Builder(this).setTitle("Administrator").setView(e)
            .setNegativeButton("Abbrechen",null).setPositiveButton("Öffnen",null).create();
        d.setOnDismissListener(x->{dialog=false;schedule();});d.show();
        d.getButton(-1).setOnClickListener(v->{
            String s=e.getText().toString();
            if(!s.matches("[0-9]{4}")){e.setError("Vier Ziffern eingeben.");return;}
            try{
                if(MessageDigest.isEqual(hash(s,unhex(prefs.getString("salt",""))),unhex(prefs.getString("hash","")))){
                    prefs.edit().remove("fails").remove("blocked").commit();admin=true;d.dismiss();render();return;
                }
            }catch(Exception ex){e.setError("PIN-Prüfung fehlgeschlagen.");return;}
            int n=prefs.getInt("fails",0)+1;
            if(n>=5){prefs.edit().putInt("fails",0).putLong("blocked",System.currentTimeMillis()+60000).commit();d.dismiss();msg("Bitte eine Minute warten.");}
            else{prefs.edit().putInt("fails",n).commit();e.setText("");e.setError("PIN falsch.");}
        });
    }
    private byte[] hash(String s,byte[] salt)throws Exception{
        PBEKeySpec spec=new PBEKeySpec(s.toCharArray(),salt,100000,256);
        try{return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1").generateSecret(spec).getEncoded();}
        finally{spec.clearPassword();}
    }
    private String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte x:b)s.append(String.format(java.util.Locale.US,"%02x",x&255));return s.toString();}
    private byte[] unhex(String s){byte[] b=new byte[s.length()/2];for(int i=0;i<b.length;i++)b[i]=(byte)Integer.parseInt(s.substring(i*2,i*2+2),16);return b;}
    private void msg(String s){dialog=true;handler.removeCallbacks(open);AlertDialog d=new AlertDialog.Builder(this).setMessage(s).setPositiveButton("OK",null).create();d.setOnDismissListener(x->{dialog=false;schedule();});d.show();}
    @Override public void onBackPressed(){if(admin){admin=false;render();schedule();}else if(hasPin())launch(true);}
}
