package de.teamvacha.tablet;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.bluetooth.*;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import org.json.JSONObject;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;

public final class NativeLabelPrinter {
    private final MainActivity activity;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor();
    private volatile boolean busy, closed;
    private volatile BluetoothSocket current;
    private static final UUID SPP=UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final Pattern HEADER=Pattern.compile("^SIZE (60|80) mm,40 mm\\r\\nDIRECTION 1\\r\\nCLS\\r\\nBITMAP ([0-9]{1,3}),([0-9]{1,3}),([0-9]{1,3}),([0-9]{1,3}),0,");
    public NativeLabelPrinter(MainActivity a){activity=a;}

    @JavascriptInterface public void printLabel(final String id, final String encoded) {
        if(id==null || !id.matches("[A-Za-z0-9_]{1,80}"))return;
        if(encoded==null || encoded.length()>1000000){reply(id,false,"Etikett ist zu groß.");return;}
        activity.runOnUiThread(new Runnable(){public void run(){choose(id,encoded,false);}});
    }
    @JavascriptInterface public void checkPrinter() {
        activity.runOnUiThread(()->choose("check_status","",true));
    }
    private void choose(final String id, final String encoded, final boolean test) {
        if(closed)return;
        if(busy){reply(id,false,"Ein Druckauftrag läuft bereits.");return;}
        if(Build.VERSION.SDK_INT>=31 && activity.checkSelfPermission("android.permission.BLUETOOTH_CONNECT")!=PackageManager.PERMISSION_GRANTED){
            activity.requestPermissions(new String[]{"android.permission.BLUETOOTH_CONNECT"}, 904);
            reply(id,false,"Bitte Bluetooth erlauben und erneut auf Drucken tippen.");return;
        }
        byte[] data;
        try {data=test?new byte[0]:Base64.decode(encoded,Base64.DEFAULT);if(!test)validate(data);}
        catch(Exception e){reply(id,false,"Ungültige Etikettendaten. Bitte Vorschau neu öffnen.");return;}
        try {
            BluetoothAdapter adapter=BluetoothAdapter.getDefaultAdapter();
            if(adapter==null){reply(id,false,"Dieses Tablet hat kein Bluetooth.");return;}
            if(!adapter.isEnabled()){reply(id,false,"Bitte Bluetooth in Android einschalten und erneut versuchen.");return;}
            List<BluetoothDevice> devices=new ArrayList<BluetoothDevice>();
            List<String> names=new ArrayList<String>();
            for(BluetoothDevice d:adapter.getBondedDevices()){
                String name=d.getName();
                if(name!=null && (name.toUpperCase(Locale.ROOT).contains("QR380A") || name.contains("标签打印机"))){
                    devices.add(d);names.add(name+" · "+d.getAddress());
                }
            }
            if(devices.isEmpty()){reply(id,false,"Kein gekoppelter QR380A gefunden. Drucker zuerst in Android-Bluetooth koppeln.");return;}
            final byte[] payload=data;
            busy=true;
            new AlertDialog.Builder(activity).setTitle(test?"Druckverbindung prüfen":"QR380A auswählen")
                .setItems(names.toArray(new String[0]),(dialog,which)->send(id,payload,devices.get(which),test))
                .setNegativeButton("Abbrechen",(dialog,which)->{busy=false;reply(id,false,"Druck abgebrochen.");})
                .setOnCancelListener(dialog->{busy=false;reply(id,false,"Druck abgebrochen.");}).show();
        }catch(Exception e){busy=false;reply(id,false,"Bluetooth-Zugriff nicht möglich: "+e.getClass().getSimpleName());}
    }
    static void validate(byte[] data)throws Exception {
        if(data.length<40 || data.length>75000)throw new IOException();
        String head=new String(data,0,Math.min(110,data.length),"ISO-8859-1");
        Matcher m=HEADER.matcher(head);
        if(!m.find())throw new IOException();
        int width=Integer.parseInt(m.group(4)), height=Integer.parseInt(m.group(5));
        if(width<1||width>80||height<1||height>320)throw new IOException();
        byte[] end="\r\nPRINT 1,1\r\n".getBytes("US-ASCII");
        int offset=m.end()+width*height;
        if(offset+end.length!=data.length)throw new IOException();
        for(int i=0;i<end.length;i++)if(data[offset+i]!=end[i])throw new IOException();
    }
    private void send(final String id, final byte[] data, final BluetoothDevice device, final boolean test) {
        worker.execute(()->{
            BluetoothSocket socket=null; ScheduledFuture<?> deadline=null;
            boolean wrote=false;
            try{
                socket=device.createRfcommSocketToServiceRecord(SPP); current=socket;
                final BluetoothSocket pending=socket;
                deadline=timer.schedule(()->{try{pending.close();}catch(IOException ignored){}},20,TimeUnit.SECONDS);
                socket.connect();
                if(test){reply(id,true,"Bluetooth-Verbindung zum Drucker hergestellt. Es wurde nichts gedruckt.");return;}
                OutputStream out=socket.getOutputStream();
                for(int off=0;off<data.length;off+=1024){
                    wrote=true;out.write(data,off,Math.min(1024,data.length-off));
                    if(off>0 && off%4096==0)Thread.sleep(10);
                }
                out.flush();Thread.sleep(600);
                reply(id,true,"Etikett an Bluetooth übertragen. Bitte Ausdruck am Drucker prüfen.");
            }catch(Exception e){
                reply(id,false,wrote?"Druckstatus unklar. Bitte Ausdruck prüfen, bevor du erneut sendest.":
                    "Bluetooth-Verbindung fehlgeschlagen. Drucker einschalten und Kopplung prüfen.");
            }finally{
                if(deadline!=null)deadline.cancel(false);
                if(socket!=null)try{socket.close();}catch(IOException ignored){}
                current=null;busy=false;
            }
        });
    }
    private void reply(String id,boolean ok,String message){
        if(closed)return;
        String callback=id.startsWith("check_")?"onTeamVachaPrinterCheck":"onTeamVachaNativePrintResult";
        String js="window."+callback+"&&window."+callback+"("+
            JSONObject.quote(id)+","+ok+","+JSONObject.quote(message)+")";
        activity.runOnUiThread(()->{if(!closed)activity.evaluatePrinterJavascript(js);});
    }
    public void close(){
        closed=true;BluetoothSocket s=current;if(s!=null)try{s.close();}catch(IOException ignored){}
        worker.shutdownNow();timer.shutdownNow();
    }
}
