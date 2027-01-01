package com.shawnho.syncfit;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.util.Locale;

@CapacitorPlugin(name = "RestAlarm")
public class RestAlarmPlugin extends Plugin {

    public static final String PREFS_NAME = "syncfit_rest_alarm";
    public static final String KEY_END_TIME_MS = "endTimeMs";
    public static final String KEY_LABEL = "label";
    public static final String KEY_CONTEXT = "contextText";
    public static final String KEY_SOUND = "enableSound";
    public static final String KEY_VIBRATE = "enableVibrate";
    public static final String KEY_IS_RINGING = "isRinging";
    public static final String KEY_ACTIVE_TOKEN = "activeToken";
    public static final String KEY_DISMISSED_TOKEN = "dismissedToken";
    public static final String KEY_TONE_URI = "toneUri";
    public static final String KEY_TONE_TITLE = "toneTitle";
    public static final String KEY_TONE_TYPE = "toneType"; // "default" | "system" | "custom"

    private static final long MAX_CUSTOM_TONE_BYTES = 20L * 1024L * 1024L;
    private static final long PREVIEW_DURATION_MS = 4500L;
    private static final String CUSTOM_TONE_PREFIX = "custom_alarm_tone_";

    public static final String ACTION_ALARM_FIRED = "com.shawnho.syncfit.ACTION_ALARM_FIRED";
    public static final String ACTION_STOP_ALARM = "com.shawnho.syncfit.ACTION_STOP_ALARM";
    public static final String ACTION_CANCEL_TIMER = "com.shawnho.syncfit.ACTION_CANCEL_TIMER";

    public static final String CHANNEL_COUNTDOWN = "syncfit_timer_countdown_v1";
    public static final String CHANNEL_ALARM = "syncfit_timer_alarm_v1";

    public static final int NOTIF_ID_COUNTDOWN = 1001;
    public static final int NOTIF_ID_ALARM = 1002;
    private static final int REQ_ALARM = 2001;
    private static final int REQ_OPEN_SHOW = 2002;
    private static final int REQ_CANCEL_ACTION = 2003;
    private static final int REQ_POST_NOTIF_PERM = 9001;

    private MediaPlayer previewPlayer;
    private final Handler previewHandler = new Handler(Looper.getMainLooper());
    private final Runnable stopPreviewRunnable = this::stopPreviewInternal;

    private static WeakReference<RestAlarmPlugin> sInstance;

    @Override
    public void load() {
        super.load();
        sInstance = new WeakReference<>(this);
    }

    public static void notifyAlarmStopped() {
        WeakReference<RestAlarmPlugin> ref = sInstance;
        RestAlarmPlugin plugin = ref != null ? ref.get() : null;
        if (plugin != null) {
            plugin.notifyListeners("alarmStopped", new JSObject());
        }
    }

    @Override
    protected void handleOnDestroy() {
        stopPreviewInternal();
        if (sInstance != null && sInstance.get() == this) {
            sInstance.clear();
            sInstance = null;
        }
        super.handleOnDestroy();
    }

    @PluginMethod
    public void getAlarmTone(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String toneType = prefs.getString(KEY_TONE_TYPE, "default");
        String toneTitle = prefs.getString(KEY_TONE_TITLE, "");
        String toneUri = prefs.getString(KEY_TONE_URI, "");

        if ("custom".equals(toneType) && (toneUri == null || toneUri.isEmpty() || !new File(toneUri).exists())) {
            toneType = "default";
            toneTitle = "";
            prefs.edit()
                .putString(KEY_TONE_TYPE, "default")
                .putString(KEY_TONE_URI, "")
                .putString(KEY_TONE_TITLE, "")
                .apply();
        }
        if (toneType == null || toneType.isEmpty()) {
            toneType = "default";
        }
        JSObject ret = new JSObject();
        ret.put("toneType", toneType);
        ret.put("toneTitle", (toneTitle == null || toneTitle.trim().isEmpty()) ? "系統預設鬧鐘" : toneTitle);
        call.resolve(ret);
    }

    @PluginMethod
    public void pickSystemRingtone(PluginCall call) {
        stopPreviewInternal();
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String toneType = prefs.getString(KEY_TONE_TYPE, "default");
        String toneUri = prefs.getString(KEY_TONE_URI, "");

        Uri defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        Uri existingUri = defaultUri;
        if ("system".equals(toneType) && toneUri != null && !toneUri.isEmpty()) {
            try {
                existingUri = Uri.parse(toneUri);
            } catch (Exception ignored) {
                existingUri = defaultUri;
            }
        }

        Intent intent = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALL);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "選擇計時鬧鐘鈴聲");
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false);
        if (defaultUri != null) {
            intent.putExtra(RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI, defaultUri);
        }
        if (existingUri != null) {
            intent.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, existingUri);
        }
        startActivityForResult(call, intent, "handleRingtonePickerResult");
    }

    @ActivityCallback
    @SuppressWarnings("deprecation")
    private void handleRingtonePickerResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }
        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }
        Uri uri = result.getData().getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
        if (uri == null) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }
        Context ctx = getContext();
        String title = "系統鈴聲";
        try {
            Ringtone ringtone = RingtoneManager.getRingtone(ctx, uri);
            if (ringtone != null) {
                String rtTitle = ringtone.getTitle(ctx);
                if (rtTitle != null && !rtTitle.trim().isEmpty()) {
                    title = rtTitle.trim();
                }
            }
        } catch (Exception ignored) {
            // Keep fallback title
        }

        deleteCustomToneFiles(ctx, null);
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putString(KEY_TONE_TYPE, "system")
            .putString(KEY_TONE_URI, uri.toString())
            .putString(KEY_TONE_TITLE, title)
            .apply();

        JSObject ret = new JSObject();
        ret.put("cancelled", false);
        ret.put("toneType", "system");
        ret.put("toneTitle", title);
        call.resolve(ret);
    }

    @PluginMethod
    public void pickCustomAudio(PluginCall call) {
        stopPreviewInternal();
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("audio/*");
        startActivityForResult(call, intent, "handleCustomAudioResult");
    }

    @ActivityCallback
    private void handleCustomAudioResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }
        if (result == null || result.getResultCode() != Activity.RESULT_OK
            || result.getData() == null || result.getData().getData() == null) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }

        Context ctx = getContext();
        Uri srcUri = result.getData().getData();
        String displayName = queryDisplayName(ctx, srcUri);
        String ext = extractSafeAudioExtension(displayName);
        File outFile = new File(ctx.getFilesDir(), CUSTOM_TONE_PREFIX + System.currentTimeMillis() + ext);

        try (InputStream is = ctx.getContentResolver().openInputStream(srcUri)) {
            if (is == null) {
                call.reject("無法讀取選擇的音檔");
                return;
            }
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                byte[] buf = new byte[8192];
                long total = 0L;
                int n;
                while ((n = is.read(buf)) != -1) {
                    total += n;
                    if (total > MAX_CUSTOM_TONE_BYTES) {
                        fos.close();
                        //noinspection ResultOfMethodCallIgnored
                        outFile.delete();
                        call.reject("音檔超過 20MB 上限");
                        return;
                    }
                    fos.write(buf, 0, n);
                }
                fos.flush();
            }
        } catch (Exception err) {
            if (outFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                outFile.delete();
            }
            call.reject("匯入音檔失敗：" + err.getMessage());
            return;
        }

        deleteCustomToneFiles(ctx, outFile.getName());
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putString(KEY_TONE_TYPE, "custom")
            .putString(KEY_TONE_URI, outFile.getAbsolutePath())
            .putString(KEY_TONE_TITLE, displayName)
            .apply();

        JSObject ret = new JSObject();
        ret.put("cancelled", false);
        ret.put("toneType", "custom");
        ret.put("toneTitle", displayName);
        call.resolve(ret);
    }

    @PluginMethod
    public void resetAlarmTone(PluginCall call) {
        stopPreviewInternal();
        Context ctx = getContext();
        deleteCustomToneFiles(ctx, null);
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putString(KEY_TONE_TYPE, "default")
            .putString(KEY_TONE_URI, "")
            .putString(KEY_TONE_TITLE, "")
            .apply();

        JSObject ret = new JSObject();
        ret.put("toneType", "default");
        ret.put("toneTitle", "系統預設鬧鐘");
        call.resolve(ret);
    }

    @PluginMethod
    public void previewAlarmTone(PluginCall call) {
        stopPreviewInternal();
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String toneType = prefs.getString(KEY_TONE_TYPE, "default");
        String toneUri = prefs.getString(KEY_TONE_URI, "");

        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();

        MediaPlayer mp = tryBuildPreviewPlayer(ctx, attrs, toneType, toneUri);
        if (mp == null) {
            mp = tryBuildPreviewPlayer(ctx, attrs, "default", "");
        }
        if (mp == null) {
            call.reject("無法試聽目前鈴聲");
            return;
        }
        try {
            mp.setOnCompletionListener(player -> stopPreviewInternal());
            mp.setLooping(true);
            mp.start();
            previewPlayer = mp;
            previewHandler.removeCallbacks(stopPreviewRunnable);
            previewHandler.postDelayed(stopPreviewRunnable, PREVIEW_DURATION_MS);
            JSObject ret = new JSObject();
            ret.put("playing", true);
            call.resolve(ret);
        } catch (Exception err) {
            try {
                mp.release();
            } catch (Exception ignored) {
                // Ignore
            }
            call.reject("無法播放鈴聲：" + err.getMessage());
        }
    }

    @PluginMethod
    public void stopPreviewTone(PluginCall call) {
        stopPreviewInternal();
        JSObject ret = new JSObject();
        ret.put("playing", false);
        call.resolve(ret);
    }

    private MediaPlayer tryBuildPreviewPlayer(Context ctx, AudioAttributes attrs, String toneType, String toneUri) {
        MediaPlayer mp = new MediaPlayer();
        try {
            mp.setAudioAttributes(attrs);
            if ("custom".equals(toneType) && toneUri != null && !toneUri.isEmpty()) {
                File f = new File(toneUri);
                if (!f.exists()) {
                    mp.release();
                    return null;
                }
                mp.setDataSource(toneUri);
            } else if ("system".equals(toneType) && toneUri != null && !toneUri.isEmpty()) {
                mp.setDataSource(ctx, Uri.parse(toneUri));
            } else {
                Uri defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (defaultUri == null) {
                    defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                }
                if (defaultUri == null) {
                    defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
                }
                if (defaultUri == null) {
                    mp.release();
                    return null;
                }
                mp.setDataSource(ctx, defaultUri);
            }
            mp.prepare();
            return mp;
        } catch (Exception ignored) {
            try {
                mp.release();
            } catch (Exception releaseIgnored) {
                // Ignore
            }
            return null;
        }
    }

    private void stopPreviewInternal() {
        previewHandler.removeCallbacks(stopPreviewRunnable);
        if (previewPlayer != null) {
            try {
                if (previewPlayer.isPlaying()) {
                    previewPlayer.stop();
                }
            } catch (Exception ignored) {
                // Ignore
            }
            try {
                previewPlayer.release();
            } catch (Exception ignored) {
                // Ignore
            }
            previewPlayer = null;
        }
    }

    private static void deleteCustomToneFiles(Context ctx, String keepFileName) {
        File dir = ctx.getFilesDir();
        if (dir == null) return;
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f.getName().startsWith(CUSTOM_TONE_PREFIX)
                && (keepFileName == null || !f.getName().equals(keepFileName))) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }
    }

    private static String queryDisplayName(Context ctx, Uri uri) {
        String name = "自訂鈴聲";
        try (Cursor cursor = ctx.getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String val = cursor.getString(idx);
                    if (val != null && !val.trim().isEmpty()) {
                        name = val.trim();
                    }
                }
            }
        } catch (Exception ignored) {
            // Keep fallback
        }
        return name;
    }

    private static String extractSafeAudioExtension(String fileName) {
        if (fileName == null) return ".audio";
        int dot = fileName.lastIndexOf('.');
        if (dot < 0 || dot == fileName.length() - 1) return ".audio";
        String ext = fileName.substring(dot).toLowerCase(Locale.ROOT);
        switch (ext) {
            case ".mp3":
            case ".m4a":
            case ".wav":
            case ".ogg":
            case ".flac":
            case ".aac":
            case ".opus":
                return ext;
            default:
                return ".audio";
        }
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        Context ctx = getContext();
        boolean granted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            granted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
            if (!granted && getActivity() != null) {
                ActivityCompat.requestPermissions(
                    getActivity(),
                    new String[]{Manifest.permission.POST_NOTIFICATIONS},
                    REQ_POST_NOTIF_PERM
                );
            }
        }

        boolean exactAlarmAllowed = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            exactAlarmAllowed = am != null && am.canScheduleExactAlarms();
        }

        JSObject ret = new JSObject();
        ret.put("granted", granted);
        ret.put("exactAlarmAllowed", exactAlarmAllowed);
        call.resolve(ret);
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        stopPreviewInternal();
        Context ctx = getContext();
        Long endTimeObj = call.getLong("endTimeMs", 0L);
        long endTimeMs = endTimeObj != null ? endTimeObj : 0L;
        String label = call.getString("label", "組間休息");
        if (label == null || label.trim().isEmpty()) {
            label = "組間休息";
        }
        String contextText = call.getString("contextText", "");
        if (contextText == null) {
            contextText = "";
        }
        boolean enableSound = Boolean.TRUE.equals(call.getBoolean("enableSound", true));
        boolean enableVibrate = Boolean.TRUE.equals(call.getBoolean("enableVibrate", true));

        if (endTimeMs <= System.currentTimeMillis()) {
            SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                .putLong(KEY_ACTIVE_TOKEN, endTimeMs)
                .putLong(KEY_DISMISSED_TOKEN, 0L)
                .apply();
            triggerAlarmInternal(ctx, label, contextText, enableSound, enableVibrate);
            JSObject ret = new JSObject();
            ret.put("scheduled", false);
            ret.put("triggered", true);
            call.resolve(ret);
            return;
        }

        cancelPendingAlarm(ctx);
        stopAlarmService(ctx);

        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putLong(KEY_END_TIME_MS, endTimeMs)
            .putLong(KEY_ACTIVE_TOKEN, endTimeMs)
            .putLong(KEY_DISMISSED_TOKEN, 0L)
            .putString(KEY_LABEL, label)
            .putString(KEY_CONTEXT, contextText)
            .putBoolean(KEY_SOUND, enableSound)
            .putBoolean(KEY_VIBRATE, enableVibrate)
            .putBoolean(KEY_IS_RINGING, false)
            .apply();

        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            PendingIntent triggerPi = buildAlarmBroadcastIntent(ctx, label, contextText, enableSound, enableVibrate);
            PendingIntent showPi = buildOpenAppIntent(ctx, REQ_OPEN_SHOW, false);
            boolean canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
            if (canExact) {
                AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(endTimeMs, showPi);
                am.setAlarmClock(info, triggerPi);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endTimeMs, triggerPi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, endTimeMs, triggerPi);
            }
        }

        showCountdownNotification(ctx, endTimeMs, label, contextText);

        JSObject ret = new JSObject();
        ret.put("scheduled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void triggerNow(PluginCall call) {
        stopPreviewInternal();
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        Long reqEndObj = call.getLong("endTimeMs", 0L);
        long reqEndTimeMs = reqEndObj != null ? reqEndObj : 0L;

        if (RestAlarmService.isRinging()) {
            JSObject ret = new JSObject();
            ret.put("triggered", true);
            ret.put("alreadyDismissed", false);
            call.resolve(ret);
            return;
        }

        long activeToken = prefs.getLong(KEY_ACTIVE_TOKEN, 0L);
        long dismissedToken = prefs.getLong(KEY_DISMISSED_TOKEN, 0L);
        if ((reqEndTimeMs > 0L && reqEndTimeMs == dismissedToken) || activeToken == 0L) {
            JSObject ret = new JSObject();
            ret.put("triggered", false);
            ret.put("alreadyDismissed", true);
            call.resolve(ret);
            return;
        }

        String label = call.getString("label", prefs.getString(KEY_LABEL, "組間休息"));
        if (label == null || label.trim().isEmpty()) {
            label = "組間休息";
        }
        String contextText = call.getString("contextText", prefs.getString(KEY_CONTEXT, ""));
        if (contextText == null) {
            contextText = "";
        }
        boolean enableSound = Boolean.TRUE.equals(call.getBoolean("enableSound", prefs.getBoolean(KEY_SOUND, true)));
        boolean enableVibrate = Boolean.TRUE.equals(call.getBoolean("enableVibrate", prefs.getBoolean(KEY_VIBRATE, true)));

        triggerAlarmInternal(ctx, label, contextText, enableSound, enableVibrate);

        JSObject ret = new JSObject();
        ret.put("triggered", true);
        ret.put("alreadyDismissed", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        cancelAll(getContext());
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getState(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean serviceRinging = RestAlarmService.isRinging();
        boolean prefRinging = prefs.getBoolean(KEY_IS_RINGING, false);
        if (prefRinging && !serviceRinging) {
            prefRinging = false;
            prefs.edit().putBoolean(KEY_IS_RINGING, false).apply();
        }
        boolean isRinging = serviceRinging;
        long endTimeMs = prefs.getLong(KEY_END_TIME_MS, 0L);
        boolean isScheduled = !isRinging && endTimeMs > System.currentTimeMillis();

        JSObject ret = new JSObject();
        ret.put("isRinging", isRinging);
        ret.put("isScheduled", isScheduled);
        ret.put("endTimeMs", isScheduled ? endTimeMs : 0L);
        ret.put("label", prefs.getString(KEY_LABEL, "組間休息"));
        ret.put("contextText", prefs.getString(KEY_CONTEXT, ""));
        call.resolve(ret);
    }

    public static void triggerAlarmInternal(
        Context ctx,
        String label,
        String contextText,
        boolean enableSound,
        boolean enableVibrate
    ) {
        cancelPendingAlarm(ctx);
        NotificationManagerCompat.from(ctx).cancel(NOTIF_ID_COUNTDOWN);

        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putLong(KEY_END_TIME_MS, 0L)
            .putString(KEY_LABEL, label)
            .putString(KEY_CONTEXT, contextText)
            .putBoolean(KEY_SOUND, enableSound)
            .putBoolean(KEY_VIBRATE, enableVibrate)
            .putBoolean(KEY_IS_RINGING, true)
            .apply();

        if (!RestAlarmService.isRinging()) {
            Intent svcIntent = new Intent(ctx, RestAlarmService.class);
            svcIntent.putExtra(KEY_LABEL, label);
            svcIntent.putExtra(KEY_CONTEXT, contextText);
            svcIntent.putExtra(KEY_SOUND, enableSound);
            svcIntent.putExtra(KEY_VIBRATE, enableVibrate);
            ContextCompat.startForegroundService(ctx, svcIntent);
        }
    }

    public static void cancelAll(Context ctx) {
        cancelPendingAlarm(ctx);
        stopAlarmService(ctx);
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        nm.cancel(NOTIF_ID_COUNTDOWN);
        nm.cancel(NOTIF_ID_ALARM);

        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        long activeToken = prefs.getLong(KEY_ACTIVE_TOKEN, 0L);
        SharedPreferences.Editor ed = prefs.edit()
            .putLong(KEY_END_TIME_MS, 0L)
            .putLong(KEY_ACTIVE_TOKEN, 0L)
            .putBoolean(KEY_IS_RINGING, false);
        if (activeToken != 0L) {
            ed.putLong(KEY_DISMISSED_TOKEN, activeToken);
        }
        ed.apply();
        notifyAlarmStopped();
    }

    private static void cancelPendingAlarm(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            Intent intent = new Intent(ctx, RestAlarmReceiver.class);
            intent.setAction(ACTION_ALARM_FIRED);
            PendingIntent pi = PendingIntent.getBroadcast(
                ctx,
                REQ_ALARM,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            am.cancel(pi);
        }
        NotificationManagerCompat.from(ctx).cancel(NOTIF_ID_COUNTDOWN);
    }

    private static void stopAlarmService(Context ctx) {
        ctx.stopService(new Intent(ctx, RestAlarmService.class));
        NotificationManagerCompat.from(ctx).cancel(NOTIF_ID_ALARM);
    }

    private static PendingIntent buildAlarmBroadcastIntent(
        Context ctx,
        String label,
        String contextText,
        boolean enableSound,
        boolean enableVibrate
    ) {
        Intent intent = new Intent(ctx, RestAlarmReceiver.class);
        intent.setAction(ACTION_ALARM_FIRED);
        intent.putExtra(KEY_LABEL, label);
        intent.putExtra(KEY_CONTEXT, contextText);
        intent.putExtra(KEY_SOUND, enableSound);
        intent.putExtra(KEY_VIBRATE, enableVibrate);
        return PendingIntent.getBroadcast(
            ctx,
            REQ_ALARM,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static PendingIntent buildOpenAppIntent(Context ctx, int requestCode, boolean fromAlarm) {
        Intent openIntent = new Intent(ctx, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (fromAlarm) {
            openIntent.putExtra("from_alarm", true);
        }
        return PendingIntent.getActivity(
            ctx,
            requestCode,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static void ensureCountdownChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_COUNTDOWN,
                "組間休息倒數",
                NotificationManager.IMPORTANCE_LOW
            );
            ch.setDescription("顯示正在進行的組間休息倒數計時");
            ch.setSound(null, null);
            ch.enableVibration(false);
            ch.setShowBadge(false);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
    }

    private static void showCountdownNotification(Context ctx, long endTimeMs, String label, String contextText) {
        ensureCountdownChannel(ctx);
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        if (!nm.areNotificationsEnabled()) {
            return;
        }

        Intent cancelIntent = new Intent(ctx, RestAlarmReceiver.class);
        cancelIntent.setAction(ACTION_CANCEL_TIMER);
        PendingIntent cancelPi = PendingIntent.getBroadcast(
            ctx,
            REQ_CANCEL_ACTION,
            cancelIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String body = contextText.isEmpty() ? "組間休息倒數中" : contextText;
        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_COUNTDOWN)
            .setSmallIcon(R.drawable.ic_stat_timer)
            .setContentTitle(label)
            .setContentText(body)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(true)
            .setWhen(endTimeMs)
            .setUsesChronometer(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setContentIntent(buildOpenAppIntent(ctx, REQ_OPEN_SHOW, false))
            .addAction(0, "結束計時", cancelPi);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            builder.setChronometerCountDown(true);
        }

        try {
            nm.notify(NOTIF_ID_COUNTDOWN, builder.build());
        } catch (SecurityException ignored) {
            // Permission may have been revoked between check and notify
        }
    }
}
