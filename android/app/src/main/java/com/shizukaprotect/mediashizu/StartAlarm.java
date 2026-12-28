/* Copyright (C) 2026 shizukaprotect
 * SPDX-License-Identifier: GPL-3.0-only */
package com.shizukaprotect.mediashizu;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

/** Telefon uyurken motorun saati durur; ileri bir saate kurulan indirme için telefonu bu alarm uyandırır. */
public class StartAlarm extends BroadcastReceiver {
    /** 0 verilirse kurulu alarm kalkar. Özel izin istenmediği için Android alarmı biraz geciktirebilir. */
    static void set(Context context, long seconds) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent ring = PendingIntent.getBroadcast(context, 0, new Intent(context, StartAlarm.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        if (seconds == 0) alarms.cancel(ring);
        else if (Build.VERSION.SDK_INT < 31) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, seconds * 1000, ring);
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, seconds * 1000, ring);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            EngineService.wake(context);
        } catch (IllegalStateException error) { // Android 12 ve sonrası, kapalı uygulamanın arkadan açılmasını engelleyebilir
            Log.w("MediaShizu", "Arkadan açılamadı", error);
            EngineService.askToOpen(context);
        }
    }
}
