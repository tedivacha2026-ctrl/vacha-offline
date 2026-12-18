package de.teamvacha.tablet;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

/** APK updates require Android's installer and must match this app's signing certificate. */
public final class ApkUpdates {
    private static final String BASE="https://raw.githubusercontent.com/tedivacha2026-ctrl/vacha-offline/tablet-apk-updates/";
    private final MainActivity activity;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile String state="idle",detail="APK-Update noch nicht geprüft.",hash="";
    private volatile int available;
    private volatile boolean closed,busy;
    ApkUpdates(MainActivity a){activity=a;}
    @JavascriptInterface public String getStatus(){
        JSONObject o=new JSONObject();
        try{o.put("installed",BuildConfig.VERSION_CODE);o.put("available",available);o.put("state",state);o.put("detail",detail);}catch(Exception ignored){}
        return o.toString();
    }
    private void status(String s,String d){state=s;detail=d; if(!closed)activity.updateApkStatus();}
    @JavascriptInterface public synchronized void check(){
        if(closed||busy)return;busy=true;status("checking","Suche nach APK-Updates …");
        worker.execute(()->{
            try{
                JSONObject m=new JSONObject(new String(get("manifest.json",16384),"UTF-8"));
                int v=m.getInt("versionCode");String h=m.getString("sha256");
                if(!h.matches("[a-f0-9]{64}"))throw new IOException("Prüfsumme fehlt");
                available=v;hash=h;
                if(v<=BuildConfig.VERSION_CODE)status("current","Keine neuere APK verfügbar.");
                else if(validCached(v,h))status("ready","Update verfügbar und bereits geladen.");
                else status("available","Update verfügbar.");
            }catch(Exception e){status("error","Update-Prüfung fehlgeschlagen. Internetverbindung prüfen.");}
            finally{busy=false;}
        });
    }
    @JavascriptInterface public synchronized void download(){
        if(closed||busy||available<=BuildConfig.VERSION_CODE||hash.isEmpty())return;
        final int v=available;final String h=hash;busy=true;status("downloading","Update wird geladen …");
        worker.execute(()->{
            File temp=new File(activity.getFilesDir(),"native-update.tmp");
            try{
                byte[] bytes=get("team-vacha-update.apk",24*1024*1024);
                if(!h.equals(hex(MessageDigest.getInstance("SHA-256").digest(bytes))))throw new IOException("Prüfsumme stimmt nicht");
                try(FileOutputStream out=new FileOutputStream(temp)){out.write(bytes);}
                verify(temp,v);
                File dest=ApkProvider.file(activity);
                if(dest.exists()&&!dest.delete())throw new IOException("Datei belegt");
                if(!temp.renameTo(dest))throw new IOException("Speichern fehlgeschlagen");
                status("ready","Update geladen. Installation kann gestartet werden.");
            }catch(Exception e){temp.delete();status("error","Download oder Signaturprüfung fehlgeschlagen. Bitte erneut prüfen.");}
            finally{busy=false;}
        });
    }
    private boolean validCached(int v,String h){
        File f=ApkProvider.file(activity);
        try{
            if(!f.isFile()||f.length()>24*1024*1024)return false;
            ByteArrayOutputStream b=new ByteArrayOutputStream();
            try(InputStream in=new FileInputStream(f)){copy(in,b,24*1024*1024);}
            if(!h.equals(hex(MessageDigest.getInstance("SHA-256").digest(b.toByteArray()))))return false;
            verify(f,v);return true;
        }catch(Exception e){return false;}
    }
    @SuppressWarnings("deprecation") private void verify(File f,int v)throws Exception{
        PackageManager pm=activity.getPackageManager();
        PackageInfo candidate=pm.getPackageArchiveInfo(f.getAbsolutePath(),PackageManager.GET_SIGNATURES);
        PackageInfo installed=pm.getPackageInfo(activity.getPackageName(),PackageManager.GET_SIGNATURES);
        if(candidate==null||!activity.getPackageName().equals(candidate.packageName)||candidate.versionCode!=v||
           v<=installed.versionCode||candidate.signatures==null||installed.signatures==null||
           !Arrays.equals(candidate.signatures,installed.signatures))throw new SecurityException("Paket oder Signatur stimmt nicht");
    }
    @JavascriptInterface public void install(){
        activity.runOnUiThread(()->{
            if(closed||busy||!state.equals("ready"))return;
            try{
                verify(ApkProvider.file(activity),available);
                if(Build.VERSION.SDK_INT>=26&&!activity.getPackageManager().canRequestPackageInstalls()){
                    new AlertDialog.Builder(activity).setMessage("Bitte die Installation aus dieser Quelle erlauben und danach erneut auf Installieren tippen.")
                    .setPositiveButton("Einstellungen",(d,w)->{
                        try{activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+activity.getPackageName())));}catch(Exception ignored){}
                    }).setNegativeButton("Abbrechen",null).show();return;
                }
                Intent i=new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(ApkProvider.URI,"application/vnd.android.package-archive");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                i.setClipData(ClipData.newRawUri("Update",ApkProvider.URI));
                activity.startActivity(i);
            }catch(Exception e){status("error","Android-Installation konnte nicht geöffnet werden.");}
        });
    }
    private static byte[] get(String path,int max)throws Exception{
        try{return request(BASE+path,max,false);}
        catch(Exception first){return request("https://api.github.com/repos/tedivacha2026-ctrl/vacha-offline/contents/"+path+"?ref=tablet-apk-updates",max,true);}
    }
    private static byte[] request(String url,int max,boolean api)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL(url).openConnection();
        c.setSSLSocketFactory(GitHubTls.sockets());c.setInstanceFollowRedirects(false);
        c.setRequestProperty("User-Agent","Team-Vacha-Tablet-Updater/1");
        c.setRequestProperty("Cache-Control","no-cache");
        if(api)c.setRequestProperty("Accept","application/vnd.github.raw+json");
        c.setConnectTimeout(15000);c.setReadTimeout(60000);
        try{int code=c.getResponseCode();if(code!=200)throw new IOException("HTTP "+code);
            try(InputStream in=c.getInputStream()){ByteArrayOutputStream out=new ByteArrayOutputStream();copy(in,out,max);return out.toByteArray();}
        }finally{c.disconnect();}
    }
    private static void copy(InputStream in,OutputStream out,int max)throws IOException{
        byte[] b=new byte[8192];int n,total=0;while((n=in.read(b))!=-1){total+=n;if(total>max)throw new IOException("Datei zu groß");out.write(b,0,n);}
    }
    private static String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte v:b)s.append(String.format(Locale.US,"%02x",v&255));return s.toString();}
    void close(){closed=true;worker.shutdownNow();}
}
