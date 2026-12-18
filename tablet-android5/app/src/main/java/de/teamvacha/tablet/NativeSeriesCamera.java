package de.teamvacha.tablet;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.io.*;

public final class NativeSeriesCamera {
    static final int CAPTURE=42, PERMISSION=73;
    private final MainActivity owner;
    NativeSeriesCamera(MainActivity owner){this.owner=owner;}
    private File folder(){return new File(owner.getCacheDir(),"camera-series");}
    @JavascriptInterface public void startCapture(int remaining){
        final int max=Math.max(1,Math.min(5,remaining));
        owner.runOnUiThread(()->{
            if(Build.VERSION.SDK_INT>=23&&owner.checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED){
                owner.pendingCameraMax=max;owner.requestPermissions(new String[]{Manifest.permission.CAMERA},PERMISSION);
            }else launch(max);
        });
    }
    void launch(int max){
        clearPhotos();
        try{owner.startActivityForResult(new Intent(owner,SeriesCameraActivity.class).putExtra("max",max),CAPTURE);}
        catch(Exception e){owner.cameraCallback("window.onTeamVachaNativeCaptureCancelled&&window.onTeamVachaNativeCaptureCancelled()");}
    }
    @JavascriptInterface public String readPhotoBase64(int i){
        if(i<0||i>=5)return "";
        File f=new File(folder(),"photo"+i+".jpg");
        if(!f.isFile()||f.length()>16000000)return "";
        try{
            byte[] bytes=normalized(f);
            return Base64.encodeToString(bytes,Base64.NO_WRAP);
        }catch(Exception e){return "";}
    }
    private byte[] normalized(File f) throws Exception {
        android.media.ExifInterface exif=new android.media.ExifInterface(f.getAbsolutePath());
        int orientation=exif.getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION,1);
        int degrees=orientation==3?180:orientation==6?90:orientation==8?270:0;
        if(degrees!=0){
            android.graphics.Bitmap original=android.graphics.BitmapFactory.decodeFile(f.getAbsolutePath());
            if(original!=null){
                android.graphics.Matrix matrix=new android.graphics.Matrix();matrix.postRotate(degrees);
                android.graphics.Bitmap rotated=android.graphics.Bitmap.createBitmap(original,0,0,original.getWidth(),original.getHeight(),matrix,true);
                ByteArrayOutputStream out=new ByteArrayOutputStream();
                try{if(rotated.compress(android.graphics.Bitmap.CompressFormat.JPEG,94,out))return out.toByteArray();}
                finally{if(rotated!=original)rotated.recycle();original.recycle();}
            }
        }
        try(FileInputStream in=new FileInputStream(f);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);
            return out.toByteArray();
        }
    }
    @JavascriptInterface public void clearPhotos(){for(int i=0;i<5;i++)new File(folder(),"photo"+i+".jpg").delete();}
}
