package com.shawnho.syncfit;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "BackupFile")
public class BackupPlugin extends Plugin {

    @PluginMethod
    public void saveJson(PluginCall call) {
        String content = call.getString("content");
        if (content == null) {
            call.reject("Missing backup content");
            return;
        }
        String rawName = call.getString("filename", "syncfit-backup.json");
        String safeName = sanitizeFilename(rawName);
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        Context ctx = getContext();

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = ctx.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/SyncFit");
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    call.reject("Failed to create download entry");
                    return;
                }

                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os == null) {
                        resolver.delete(uri, null, null);
                        call.reject("Failed to open output stream");
                        return;
                    }
                    os.write(bytes);
                    os.flush();
                } catch (Exception writeErr) {
                    resolver.delete(uri, null, null);
                    throw writeErr;
                }

                ContentValues complete = new ContentValues();
                complete.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(uri, complete, null, null);

                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("location", "Download/SyncFit/" + safeName);
                call.resolve(ret);
            } else {
                File dir = ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) {
                    dir = new File(ctx.getFilesDir(), "downloads");
                }
                if (!dir.exists() && !dir.mkdirs()) {
                    call.reject("Failed to create backup directory");
                    return;
                }
                File outFile = new File(dir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }
                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("location", outFile.getAbsolutePath());
                call.resolve(ret);
            }
        } catch (Exception err) {
            call.reject("Backup save failed: " + err.getMessage(), err);
        }
    }

    private static String sanitizeFilename(String name) {
        if (name == null || name.trim().isEmpty()) {
            return "syncfit-backup.json";
        }
        String clean = name.trim()
            .replace("..", "")
            .replace("/", "_")
            .replace("\\", "_")
            .replaceAll("[^A-Za-z0-9._-]", "_");
        if (clean.isEmpty()) {
            return "syncfit-backup.json";
        }
        if (!clean.toLowerCase().endsWith(".json")) {
            clean = clean + ".json";
        }
        return clean;
    }
}
