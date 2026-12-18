package de.teamvacha.tablet;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

public final class ApkProvider extends ContentProvider {
    static final Uri URI=Uri.parse("content://de.teamvacha.tablet.print.v1.update/apk");
    static File file(android.content.Context c){return new File(c.getFilesDir(),"native-update.apk");}
    @Override public boolean onCreate(){return true;}
    private void check(Uri u){if(!URI.equals(u))throw new IllegalArgumentException("Unbekannte Datei");}
    @Override public String getType(Uri u){check(u);return "application/vnd.android.package-archive";}
    @Override public ParcelFileDescriptor openFile(Uri u,String mode)throws FileNotFoundException{
        check(u);if(!"r".equals(mode))throw new FileNotFoundException("Nur lesbar");
        return ParcelFileDescriptor.open(file(getContext()),ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri u,String[] cols,String sel,String[] args,String sort){
        check(u);if(cols==null)cols=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
        MatrixCursor c=new MatrixCursor(cols);Object[] row=new Object[cols.length];
        for(int i=0;i<cols.length;i++){
            if(OpenableColumns.DISPLAY_NAME.equals(cols[i]))row[i]="Team-Vacha-Update.apk";
            if(OpenableColumns.SIZE.equals(cols[i]))row[i]=file(getContext()).length();
        }c.addRow(row);return c;
    }
    @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    @Override public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
    @Override public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
}
