package de.teamvacha.tablet;
import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

public class PhotoProvider extends ContentProvider {
    public boolean onCreate() { return true; }
    private File file(Uri uri) {
        if (!"/camera.jpg".equals(uri.getPath())) throw new IllegalArgumentException("Ungültiger Foto-Pfad");
        return new File(getContext().getCacheDir(), "tablet-camera.jpg");
    }
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(uri), mode.startsWith("w") ? ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE | ParcelFileDescriptor.MODE_WRITE_ONLY : ParcelFileDescriptor.MODE_READ_ONLY);
    }
    public String getType(Uri uri) { file(uri); return "image/jpeg"; }
    public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
        File f = file(uri);
        if (projection == null) projection = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor c = new MatrixCursor(projection); Object[] row = new Object[projection.length];
        for (int i=0;i<row.length;i++) if (OpenableColumns.DISPLAY_NAME.equals(projection[i])) row[i]="camera.jpg"; else if (OpenableColumns.SIZE.equals(projection[i])) row[i]=f.length();
        c.addRow(row); return c;
    }
    public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    public int delete(Uri u,String s,String[] a) { throw new UnsupportedOperationException(); }
    public int update(Uri u,ContentValues v,String s,String[] a) { throw new UnsupportedOperationException(); }
}
