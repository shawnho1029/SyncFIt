package com.shawnho.syncfit;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

public class RestAlarmReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) {
            return;
        }
        String action = intent.getAction();
        if (RestAlarmPlugin.ACTION_ALARM_FIRED.equals(action)) {
            SharedPreferences prefs = context.getSharedPreferences(RestAlarmPlugin.PREFS_NAME, Context.MODE_PRIVATE);
            String label = intent.getStringExtra(RestAlarmPlugin.KEY_LABEL);
            if (label == null || label.trim().isEmpty()) {
                label = prefs.getString(RestAlarmPlugin.KEY_LABEL, "組間休息");
            }
            String contextText = intent.getStringExtra(RestAlarmPlugin.KEY_CONTEXT);
            if (contextText == null) {
                contextText = prefs.getString(RestAlarmPlugin.KEY_CONTEXT, "");
            }
            boolean enableSound = intent.getBooleanExtra(
                RestAlarmPlugin.KEY_SOUND,
                prefs.getBoolean(RestAlarmPlugin.KEY_SOUND, true)
            );
            boolean enableVibrate = intent.getBooleanExtra(
                RestAlarmPlugin.KEY_VIBRATE,
                prefs.getBoolean(RestAlarmPlugin.KEY_VIBRATE, true)
            );

            RestAlarmPlugin.triggerAlarmInternal(context, label, contextText, enableSound, enableVibrate);
        } else if (RestAlarmPlugin.ACTION_STOP_ALARM.equals(action)
            || RestAlarmPlugin.ACTION_CANCEL_TIMER.equals(action)) {
            RestAlarmPlugin.cancelAll(context);
        }
    }
}
