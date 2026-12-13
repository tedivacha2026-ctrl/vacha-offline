package de.tedivacha.teamvacha.camera;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;

import androidx.activity.ComponentActivity;
import androidx.camera.view.CameraController;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.ZoomState;
import androidx.camera.view.LifecycleCameraController;
import androidx.camera.view.PreviewView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.exifinterface.media.ExifInterface;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class CameraCaptureActivity extends ComponentActivity {
    static final String EXTRA_MAX_PHOTOS = "max_photos";
    static final String EXTRA_PHOTO_PATHS = "photo_paths";
    private static final int CAMERA_PERMISSION = 7022;

    private final ArrayList<File> photos = new ArrayList<>();
    private ExecutorService cameraExecutor;
    private LifecycleCameraController controller;
    private PreviewView previewView;
    private TextView countView;
    private TextView zoomValue;
    private Button captureButton;
    private Button doneButton;
    private boolean captureBusy;
    private boolean keepPhotoFiles;
    private int maxPhotos = 5;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(0xff10263b);
        getWindow().setNavigationBarColor(0xff10263b);
        maxPhotos = Math.max(1, Math.min(5, getIntent().getIntExtra(EXTRA_MAX_PHOTOS, 5)));
        cameraExecutor = Executors.newSingleThreadExecutor();
        buildCameraScreen();
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            startCamera();
        } else {
            ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.CAMERA}, CAMERA_PERMISSION);
        }
    }

    private void buildCameraScreen() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xff10263b);
        root.setPadding(dp(12), dp(10), dp(12), dp(10));

        TextView title = new TextView(this);
        title.setText(maxPhotos == 1 ? "Team Vacha · Foto aufnehmen" : "Team Vacha · mehrere Produktfotos");
        title.setTextColor(0xffffffff);
        title.setTextSize(20);
        title.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(title, new LinearLayout.LayoutParams(-1, dp(36)));

        countView = new TextView(this);
        countView.setTextColor(0xffdce9f7);
        countView.setTextSize(15);
        countView.setText("0 von " + maxPhotos + (maxPhotos == 1 ? " Foto" : " Fotos"));
        root.addView(countView, new LinearLayout.LayoutParams(-1, dp(30)));

        LinearLayout zoomRow = new LinearLayout(this);
        zoomRow.setGravity(Gravity.CENTER_VERTICAL);
        zoomValue = new TextView(this);
        zoomValue.setTextColor(0xffffffff);
        zoomValue.setTextSize(15);
        zoomValue.setText("Zoom");
        zoomRow.addView(zoomValue, new LinearLayout.LayoutParams(dp(54), -2));
        SeekBar zoom = new SeekBar(this);
        zoom.setMax(100);
        zoom.setProgress(0);
        zoom.setContentDescription("Kamerazoom");
        zoomRow.addView(zoom, new LinearLayout.LayoutParams(0, dp(44), 1f));
        root.addView(zoomRow, new LinearLayout.LayoutParams(-1, dp(48)));

        previewView = new PreviewView(this);
        previewView.setImplementationMode(PreviewView.ImplementationMode.PERFORMANCE);
        previewView.setScaleType(PreviewView.ScaleType.FILL_CENTER);
        LinearLayout.LayoutParams previewParams = new LinearLayout.LayoutParams(-1, 0, 1f);
        previewParams.setMargins(0, dp(6), 0, dp(8));
        root.addView(previewView, previewParams);

        TextView hint = new TextView(this);
        hint.setText("Auf das Produkt tippen zum Fokussieren · mit zwei Fingern zoomen");
        hint.setTextColor(0xffdce9f7);
        hint.setTextSize(14);
        hint.setGravity(Gravity.CENTER);
        root.addView(hint, new LinearLayout.LayoutParams(-1, dp(32)));

        LinearLayout actions = new LinearLayout(this);
        actions.setGravity(Gravity.CENTER);
        captureButton = new Button(this);
        captureButton.setText("📸 Foto aufnehmen");
        doneButton.setText(maxPhotos == 1 ? "Foto übernehmen" : "Fotos übernehmen");
        LinearLayout.LayoutParams captureParams = new LinearLayout.LayoutParams(0, dp(58), 1f);
        captureParams.setMargins(dp(2), dp(4), dp(4), dp(4));
        actions.addView(captureButton, captureParams);

        doneButton = new Button(this);
        doneButton.setText("Fotos übernehmen");
        doneButton.setEnabled(false);
        LinearLayout.LayoutParams doneParams = new LinearLayout.LayoutParams(0, dp(58), 1f);
        doneParams.setMargins(dp(4), dp(4), dp(2), dp(4));
        actions.addView(doneButton, doneParams);
        root.addView(actions, new LinearLayout.LayoutParams(-1, dp(68)));

        Button cancel = new Button(this);
        cancel.setText("Abbrechen");
        root.addView(cancel, new LinearLayout.LayoutParams(-1, dp(46)));

        setContentView(root);

        captureButton.setOnClickListener(v -> capturePhoto());
        doneButton.setOnClickListener(v -> finishWithPhotos());
        cancel.setOnClickListener(v -> cancelCapture());
        zoom.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                if (fromUser && controller != null) controller.setLinearZoom(progress / 100f);
            }
            @Override public void onStartTrackingTouch(SeekBar bar) {}
            @Override public void onStopTrackingTouch(SeekBar bar) {}
        });
    }

    private void startCamera() {
        controller = new LifecycleCameraController(this);
        controller.setCameraSelector(CameraSelector.DEFAULT_BACK_CAMERA);
        controller.setEnabledUseCases(CameraController.IMAGE_CAPTURE);
        controller.setImageCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY);
        controller.setTapToFocusEnabled(true);
        controller.setPinchToZoomEnabled(true);
        previewView.setController(controller);
        controller.bindToLifecycle(this);
        controller.getZoomState().observe(this, state -> {
            if (state != null && zoomValue != null) zoomValue.setText(String.format(java.util.Locale.GERMANY, "%.1f×", state.getZoomRatio()));
        });
    }

    private void capturePhoto() {
        if (controller == null || captureBusy || photos.size() >= maxPhotos) return;
        captureBusy = true;
        captureButton.setEnabled(false);
        File raw = new File(getCacheDir(), "capture-" + UUID.randomUUID() + ".jpg");
        ImageCapture.OutputFileOptions options = new ImageCapture.OutputFileOptions.Builder(raw).build();
        controller.takePicture(options, cameraExecutor, new ImageCapture.OnImageSavedCallback() {
            @Override public void onImageSaved(ImageCapture.OutputFileResults result) {
                runOnUiThread(() -> {
                    try {
                        File ready = compressPhoto(raw);
                        photos.add(ready);
                        countView.setText(photos.size() + " von " + maxPhotos + " Fotos aufgenommen");
                        doneButton.setEnabled(!photos.isEmpty());
                        captureButton.setText(photos.size() >= maxPhotos ? "Maximal " + maxPhotos + " Fotos" : "📸 Nächstes Foto aufnehmen");
                    } catch (Exception error) {
                        countView.setText("Foto konnte nicht verarbeitet werden. Bitte erneut aufnehmen.");
                    } finally {
                        raw.delete();
                        captureBusy = false;
                        captureButton.setEnabled(photos.size() < maxPhotos);
                    }
                });
            }

            @Override public void onError(ImageCaptureException error) {
                runOnUiThread(() -> {
                    raw.delete();
                    captureBusy = false;
                    captureButton.setEnabled(true);
                    countView.setText("Aufnahme fehlgeschlagen. Bitte erneut versuchen.");
                });
            }
        });
    }

    private File compressPhoto(File source) throws Exception {
        Bitmap bitmap = BitmapFactory.decodeFile(source.getAbsolutePath());
        if (bitmap == null) throw new IllegalStateException("Kamerafoto konnte nicht gelesen werden.");

        ExifInterface exif = new ExifInterface(source.getAbsolutePath());
        int orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
        Matrix matrix = new Matrix();
        if (orientation == ExifInterface.ORIENTATION_ROTATE_90) matrix.postRotate(90);
        else if (orientation == ExifInterface.ORIENTATION_ROTATE_180) matrix.postRotate(180);
        else if (orientation == ExifInterface.ORIENTATION_ROTATE_270) matrix.postRotate(270);
        if (!matrix.isIdentity()) {
            Bitmap rotated = Bitmap.createBitmap(bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), matrix, true);
            bitmap.recycle();
            bitmap = rotated;
        }

        float scale = Math.min(1f, 2100f / Math.max(bitmap.getWidth(), bitmap.getHeight()));
        if (scale < 1f) {
            Bitmap scaled = Bitmap.createScaledBitmap(bitmap, Math.max(1, Math.round(bitmap.getWidth() * scale)), Math.max(1, Math.round(bitmap.getHeight() * scale)), true);
            bitmap.recycle();
            bitmap = scaled;
        }

        File destination = new File(getCacheDir(), "team-vacha-" + UUID.randomUUID() + ".jpg");
        int quality = 92;
        byte[] bytes;
        do {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output);
            bytes = output.toByteArray();
            quality -= 5;
        } while (bytes.length > 1_300_000 && quality >= 52);
        bitmap.recycle();
        if (bytes.length > 1_400_000) throw new IllegalStateException("Foto ist zu groß.");
        try (FileOutputStream output = new FileOutputStream(destination)) {
            output.write(bytes);
        }
        return destination;
    }

    private void finishWithPhotos() {
        if (photos.isEmpty()) return;
        ArrayList<String> paths = new ArrayList<>();
        for (File file : photos) paths.add(file.getAbsolutePath());
        Intent result = new Intent();
        result.putStringArrayListExtra(EXTRA_PHOTO_PATHS, paths);
        keepPhotoFiles = true;
        setResult(RESULT_OK, result);
        finish();
    }

    private void cancelCapture() {
        for (File file : photos) file.delete();
        setResult(RESULT_CANCELED);
        finish();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == CAMERA_PERMISSION) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) startCamera();
            else cancelCapture();
        }
    }

    @Override
    protected void onDestroy() {
        if (!keepPhotoFiles) for (File file : photos) file.delete();
        if (cameraExecutor != null) cameraExecutor.shutdown();
        super.onDestroy();
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
