package de.teamvacha.tablet;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.hardware.Camera;
import android.os.Bundle;
import android.os.Handler;
import android.view.Gravity;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.widget.*;
import java.io.*;
import java.util.List;

@SuppressWarnings("deprecation")
public final class SeriesCameraActivity extends Activity implements SurfaceHolder.Callback {
    private Camera camera;
    private SurfaceView surface;
    private TextView count;
    private Button shutter, done, undo;
    private int cameraId=-1, max=5, shots, displayAngle, jpegAngle;
    private boolean ready, taking, surfaceReady;
    private File folder;
    private final Handler handler=new Handler();
    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        max=Math.max(1,Math.min(5,getIntent().getIntExtra("max",5)));
        folder=new File(getCacheDir(),"camera-series");folder.mkdirs();
        while(shots<max && file(shots).isFile()) shots++;
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xff142536);
        count=new TextView(this);count.setTextColor(-1);count.setTextSize(18);count.setGravity(Gravity.CENTER);
        root.addView(count);
        FrameLayout frame=new FrameLayout(this);
        surface=new SurfaceView(this);surface.getHolder().addCallback(this);
        frame.addView(surface,new FrameLayout.LayoutParams(-1,-1,Gravity.CENTER));
        root.addView(frame,new LinearLayout.LayoutParams(-1,0,1));
        LinearLayout controls=new LinearLayout(this);controls.setOrientation(LinearLayout.VERTICAL);
        shutter=button("Foto aufnehmen",v->take());
        done=button("Fertig",v->finishSeries());
        undo=button("Letztes Foto löschen",v->undo());
        controls.addView(shutter);controls.addView(done);controls.addView(undo);
        controls.addView(button("Abbrechen",v->onBackPressed()));
        root.addView(controls);setContentView(root);refresh();
    }
    private Button button(String text, View.OnClickListener action){Button b=new Button(this);b.setText(text);b.setOnClickListener(action);return b;}
    private File file(int i){return new File(folder,"photo"+i+".jpg");}
    private void refresh(){
        count.setText(shots+" von "+max+" Fotos aufgenommen");
        shutter.setEnabled(ready&&!taking&&shots<max);
        done.setEnabled(shots>0&&!taking);undo.setEnabled(shots>0&&!taking);
    }
    @Override protected void onResume(){super.onResume();if(surfaceReady) open();}
    @Override protected void onPause(){handler.removeCallbacksAndMessages(null);closeCamera();super.onPause();}
    public void surfaceCreated(SurfaceHolder h){surfaceReady=true;open();}
    public void surfaceChanged(SurfaceHolder h,int format,int w,int height){}
    public void surfaceDestroyed(SurfaceHolder h){surfaceReady=false;closeCamera();}
    private void open(){
        if(camera!=null||!surfaceReady)return;
        try{
            int n=Camera.getNumberOfCameras();Camera.CameraInfo info=new Camera.CameraInfo();
            for(int i=0;i<n;i++){Camera.getCameraInfo(i,info);if(cameraId<0||info.facing==Camera.CameraInfo.CAMERA_FACING_BACK){cameraId=i;if(info.facing==Camera.CameraInfo.CAMERA_FACING_BACK)break;}}
            if(cameraId<0)throw new IOException("Keine Kamera");
            Camera.getCameraInfo(cameraId,info);camera=Camera.open(cameraId);
            int rot=getWindowManager().getDefaultDisplay().getRotation();
            int degrees=rot==Surface.ROTATION_90?90:rot==Surface.ROTATION_180?180:rot==Surface.ROTATION_270?270:0;
            boolean front=info.facing==Camera.CameraInfo.CAMERA_FACING_FRONT;
            jpegAngle=front?(info.orientation+degrees)%360:(info.orientation-degrees+360)%360;
            displayAngle=front?(360-jpegAngle)%360:jpegAngle;
            camera.setDisplayOrientation(displayAngle);
            Camera.Parameters p=camera.getParameters();
            List<Camera.Size> sizes=p.getSupportedPictureSizes();Camera.Size best=null;
            if(sizes!=null)for(Camera.Size s:sizes){long area=(long)s.width*s.height;if(s.width<=2560&&s.height<=2560&&(best==null||area>(long)best.width*best.height))best=s;}
            if(best!=null)p.setPictureSize(best.width,best.height);
            p.setRotation(jpegAngle);p.setJpegQuality(92);
            List<String> focus=p.getSupportedFocusModes();
            if(focus!=null&&focus.contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE))p.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE);
            else if(focus!=null&&focus.contains(Camera.Parameters.FOCUS_MODE_AUTO))p.setFocusMode(Camera.Parameters.FOCUS_MODE_AUTO);
            try{camera.setParameters(p);}catch(RuntimeException ignored){}
            camera.setPreviewDisplay(surface.getHolder());camera.startPreview();ready=true;refresh();
        }catch(Exception e){closeCamera();if(!isFinishing())new AlertDialog.Builder(this).setMessage("Kamera konnte nicht geöffnet werden. Bitte Kameraberechtigung und andere Kamera-Apps prüfen.").setPositiveButton("Schließen",(d,w)->cancelSeries()).show();}
    }
    private void closeCamera(){ready=false;taking=false;if(camera!=null){try{camera.stopPreview();}catch(Exception ignored){}try{camera.release();}catch(Exception ignored){}camera=null;}if(shutter!=null)refresh();}
    private void take(){
        if(!ready||taking||shots>=max)return;taking=true;refresh();
        final Camera current=camera;
        // Continuous focus stays active. On older cameras use a bounded autofocus attempt.
        String mode="";try{mode=current.getParameters().getFocusMode();}catch(Exception ignored){}
        if(Camera.Parameters.FOCUS_MODE_AUTO.equals(mode)||Camera.Parameters.FOCUS_MODE_MACRO.equals(mode)){
            final boolean[] fired={false};
            Runnable snap=()->{if(!fired[0]&&camera==current&&taking){fired[0]=true;capture(current);}};
            handler.postDelayed(snap,1000);
            try{current.autoFocus((ok,c)->snap.run());}catch(Exception e){snap.run();}
        }else capture(current);
    }
    private void capture(Camera current){
        try{current.takePicture(null,null,(data,c)->{
            try{if(data==null||data.length<4)throw new IOException("Leeres Foto");
                try(FileOutputStream out=new FileOutputStream(file(shots))){out.write(data);}
                shots++;
            }catch(Exception e){Toast.makeText(this,"Foto konnte nicht gespeichert werden.",Toast.LENGTH_LONG).show();}
            taking=false;
            if(shots>=max){finishSeries();return;}
            if(camera==current){try{current.startPreview();ready=true;}catch(Exception e){closeCamera();open();}}
            refresh();
        });}catch(Exception e){taking=false;refresh();Toast.makeText(this,"Aufnahme fehlgeschlagen. Bitte erneut tippen.",Toast.LENGTH_LONG).show();}
    }
    private void undo(){if(taking||shots==0)return;if(file(shots-1).delete())shots--;refresh();}
    private void finishSeries(){if(taking||shots==0)return;setResult(RESULT_OK,new Intent().putExtra("count",shots));finish();}
    private void cancelSeries(){for(int i=0;i<5;i++)file(i).delete();setResult(RESULT_CANCELED);finish();}
    @Override public void onBackPressed(){if(taking)return;if(shots==0){cancelSeries();return;}new AlertDialog.Builder(this).setMessage("Aufnahme und alle Fotos verwerfen?").setNegativeButton("Weiter fotografieren",null).setPositiveButton("Verwerfen",(d,w)->cancelSeries()).show();}
}
