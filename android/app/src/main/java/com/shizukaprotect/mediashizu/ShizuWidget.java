/* Copyright (C) 2026 shizukaprotect
 * SPDX-License-Identifier: GPL-3.0-only */
package com.shizukaprotect.mediashizu;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

/** Ana ekranda indirme ilerlemesini gösterir; dokununca uygulamayı açar. */
public class ShizuWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        show(context, "MediaShizu", context.getString(R.string.widget_idle), -1);
    }

    static void show(Context context, String title, String text, int percent) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName name = new ComponentName(context, ShizuWidget.class);
        if (manager == null || manager.getAppWidgetIds(name).length == 0) return;
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget);
        views.setTextViewText(R.id.widget_title, title);
        views.setTextViewText(R.id.widget_text, text);
        views.setViewVisibility(R.id.widget_bar, percent < 0 ? View.GONE : View.VISIBLE);
        views.setProgressBar(R.id.widget_bar, 100, Math.max(0, percent), false);
        views.setOnClickPendingIntent(R.id.widget, PendingIntent.getActivity(context, 1,
                new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(name, views);
    }
}
