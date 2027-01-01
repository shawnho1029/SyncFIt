package com.shawnho.syncfit;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import androidx.core.app.NotificationCompat;
import java.io.File;

public class RestAlarmService extends Service {

    private static volatile boolean sRinging = false;
    private static final long AUTO_STOP_MS = 180_000L;
    private static final long WAKE_LOCK_MS = 185_000L;
    private static final int REQ_OPEN_ALARM = 3001;
    private static final int REQ_STOP_ACTION = 3002;

    private MediaPlayer mediaPlayer;
    private Vibrator vibrator;
    private PowerManager.WakeLock wakeLock;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable autoStopRunnable = this::stopSelf;

    public static boolean isRinging() {
        return sRinging;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        SharedPreferences prefs = getSharedPreferences(RestAlarmPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        String label = intent != null ? intent.getStringExtra(RestAlarmPlugin.KEY_LABEL) : null;
        if (label == null || label.trim().isEmpty()) {
            label = prefs.getString(RestAlarmPlugin.KEY_LABEL, "組間休息");
        }
        String contextText = intent != null ? intent.getStringExtra(RestAlarmPlugin.KEY_CONTEXT) : null;
        if (contextText == null) {
            contextText = prefs.getString(RestAlarmPlugin.KEY_CONTEXT, "");
        }
        boolean enableSound = intent != null
            ? intent.getBooleanExtra(RestAlarmPlugin.KEY_SOUND, prefs.getBoolean(RestAlarmPlugin.KEY_SOUND, true))
            : prefs.getBoolean(RestAlarmPlugin.KEY_SOUND, true);
        boolean enableVibrate = intent != null
            ? intent.getBooleanExtra(RestAlarmPlugin.KEY_VIBRATE, prefs.getBoolean(RestAlarmPlugin.KEY_VIBRATE, true))
            : prefs.getBoolean(RestAlarmPlugin.KEY_VIBRATE, true);

        ensureAlarmChannel();
        Notification notification = buildAlarmNotification(label, contextText);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                RestAlarmPlugin.NOTIF_ID_ALARM,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            );
        } else {
            startForeground(RestAlarmPlugin.NOTIF_ID_ALARM, notification);
        }

        sRinging = true;
        prefs.edit().putBoolean(RestAlarmPlugin.KEY_IS_RINGING, true).apply();

        acquireWakeLock();
        handler.removeCallbacks(autoStopRunnable);
        handler.postDelayed(autoStopRunnable, AUTO_STOP_MS);

        if (enableSound) {
            startAlarmSound();
        }
        if (enableVibrate) {
            startAlarmVibration();
        }

        return START_NOT_STICKY;
    }

    private void ensureAlarmChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel ch = new NotificationChannel(
                RestAlarmPlugin.CHANNEL_ALARM,
                "組間休息鬧鐘",
                NotificationManager.IMPORTANCE_HIGH
            );
            ch.setDescription("組間休息結束時響鈴與震動提醒");
            ch.setSound(null, null);
            ch.enableVibration(false);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
    }

    private Notification buildAlarmNotification(String label, String contextText) {
        PendingIntent openAppPi = RestAlarmPlugin.buildOpenAppIntent(this, REQ_OPEN_ALARM, true);

        Intent stopIntent = new Intent(this, RestAlarmReceiver.class);
        stopIntent.setAction(RestAlarmPlugin.ACTION_STOP_ALARM);
        PendingIntent stopPi = PendingIntent.getBroadcast(
            this,
            REQ_STOP_ACTION,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String body = contextText.isEmpty() ? "點擊開啟 SyncFit 或按下方停止鬧鐘" : contextText;

        return new NotificationCompat.Builder(this, RestAlarmPlugin.CHANNEL_ALARM)
            .setSmallIcon(R.drawable.ic_stat_timer)
            .setContentTitle(label + " · 時間到！")
            .setContentText(body)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(openAppPi)
            .setFullScreenIntent(openAppPi, true)
            .addAction(0, "停止鬧鐘", stopPi)
            .build();
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SyncFit:RestAlarmWakeLock");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(WAKE_LOCK_MS);
            }
        } catch (Exception ignored) {
            // Keep service alive even if wake lock fails
        }
    }

    private void startAlarmSound() {
        stopAlarmSound();
        SharedPreferences prefs = getSharedPreferences(RestAlarmPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        String toneType = prefs.getString(RestAlarmPlugin.KEY_TONE_TYPE, "default");
        String toneUri = prefs.getString(RestAlarmPlugin.KEY_TONE_URI, "");

        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();

        if (!"default".equals(toneType) && tryStartMediaPlayer(attrs, toneType, toneUri)) {
            return;
        }
        tryStartMediaPlayer(attrs, "default", "");
    }

    private boolean tryStartMediaPlayer(AudioAttributes attrs, String toneType, String toneUri) {
        MediaPlayer mp = null;
        try {
            mp = new MediaPlayer();
            mp.setAudioAttributes(attrs);
            if ("custom".equals(toneType) && toneUri != null && !toneUri.isEmpty()) {
                File f = new File(toneUri);
                if (!f.exists()) {
                    mp.release();
                    return false;
                }
                mp.setDataSource(toneUri);
            } else if ("system".equals(toneType) && toneUri != null && !toneUri.isEmpty()) {
                mp.setDataSource(this, Uri.parse(toneUri));
            } else {
                Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (alarmUri == null) {
                    alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                }
                if (alarmUri == null) {
                    alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
                }
                if (alarmUri == null) {
                    mp.release();
                    return false;
                }
                mp.setDataSource(this, alarmUri);
            }
            mp.setLooping(true);
            mp.prepare();
            mp.start();
            mediaPlayer = mp;
            return true;
        } catch (Exception ignored) {
            if (mp != null) {
                try {
                    mp.release();
                } catch (Exception releaseIgnored) {
                    // Ignore
                }
            }
            stopAlarmSound();
            return false;
        }
    }

    private void stopAlarmSound() {
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) {
                    mediaPlayer.stop();
                }
            } catch (Exception ignored) {
                // Ignore
            }
            try {
                mediaPlayer.release();
            } catch (Exception ignored) {
                // Ignore
            }
            mediaPlayer = null;
        }
    }

    @SuppressWarnings("deprecation")
    private void startAlarmVibration() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = vm != null ? vm.getDefaultVibrator() : null;
            } else {
                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator == null || !vibrator.hasVibrator()) {
                return;
            }
            long[] pattern = new long[]{0, 450, 250, 450, 700};
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                VibrationEffect effect = VibrationEffect.createWaveform(pattern, 0);
                VibrationAttributes attrs = new VibrationAttributes.Builder()
                    .setUsage(VibrationAttributes.USAGE_ALARM)
                    .build();
                vibrator.vibrate(effect, attrs);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                VibrationEffect effect = VibrationEffect.createWaveform(pattern, 0);
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
                vibrator.vibrate(effect, attrs);
            } else {
                vibrator.vibrate(pattern, 0);
            }
        } catch (Exception ignored) {
            // Ignore vibration failures
        }
    }

    private void stopAlarmVibration() {
        if (vibrator != null) {
            try {
                vibrator.cancel();
            } catch (Exception ignored) {
                // Ignore
            }
            vibrator = null;
        }
    }

    @Override
    public void onDestroy() {
        sRinging = false;
        SharedPreferences prefs = getSharedPreferences(RestAlarmPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        if (prefs.getBoolean(RestAlarmPlugin.KEY_IS_RINGING, false)) {
            long activeToken = prefs.getLong(RestAlarmPlugin.KEY_ACTIVE_TOKEN, 0L);
            SharedPreferences.Editor ed = prefs.edit().putBoolean(RestAlarmPlugin.KEY_IS_RINGING, false);
            if (activeToken != 0L) {
                ed.putLong(RestAlarmPlugin.KEY_DISMISSED_TOKEN, activeToken);
                ed.putLong(RestAlarmPlugin.KEY_ACTIVE_TOKEN, 0L);
            }
            ed.apply();
            RestAlarmPlugin.notifyAlarmStopped();
        }

        handler.removeCallbacks(autoStopRunnable);
        stopAlarmSound();
        stopAlarmVibration();

        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {
                // Ignore
            }
        }
        wakeLock = null;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
