package in.joel.glass;

import android.app.*;
import android.appwidget.*;
import android.content.*;
import android.graphics.Bitmap;
import android.os.SystemClock;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class GlassWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context c,AppWidgetManager manager,int[] ids){for(int id:ids)update(c,manager,id,false);}
    public static final class Expanded extends GlassWidget {
        @Override public void onUpdate(Context c,AppWidgetManager m,int[] ids){for(int id:ids)update(c,m,id,true);}
    }
    static void updateAll(Context c){
        AppWidgetManager manager=AppWidgetManager.getInstance(c);
        for(int id:manager.getAppWidgetIds(new ComponentName(c,GlassWidget.class)))update(c,manager,id,false);
        for(int id:manager.getAppWidgetIds(new ComponentName(c,Expanded.class)))update(c,manager,id,true);
    }
    private static PendingIntent open(Context c,String screen,int code){
        Intent intent=new Intent(c,MainActivity.class).putExtra("glass.screen",screen).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c,code,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    static void update(Context c,AppWidgetManager manager,int id,boolean expanded){
        JSONObject data=MediaState.read(c);
        RemoteViews views=new RemoteViews(c.getPackageName(),expanded?R.layout.widget_expanded:R.layout.widget_compact);
        views.setTextViewText(R.id.widget_title,data.optString("title","Your music, closer."));
        views.setTextViewText(R.id.widget_artist,data.optString("artist","Connect Spotify in GLASS"));
        int accent=DisplaySettings.accent(c);
        views.setTextViewText(R.id.widget_status,"Saved snapshot · Tap to open player");
        views.setTextColor(R.id.widget_status,accent);
        views.setImageViewBitmap(R.id.widget_previous,tinted(c,R.drawable.ic_previous,accent));
        views.setImageViewBitmap(R.id.widget_toggle,tinted(c,data.optBoolean("paused",true)?R.drawable.ic_play:R.drawable.ic_pause,accent));
        views.setImageViewBitmap(R.id.widget_next,tinted(c,R.drawable.ic_next,accent));
        Bitmap art=MediaState.artwork(c);if(art!=null)views.setImageViewBitmap(R.id.widget_art,art);else views.setImageViewResource(R.id.widget_art,R.drawable.icon);
        views.setOnClickPendingIntent(R.id.widget_root,open(c,"player",id*10));
        views.setOnClickPendingIntent(R.id.widget_previous,open(c,"player",id*10+1));
        views.setOnClickPendingIntent(R.id.widget_toggle,open(c,"player",id*10+2));
        views.setOnClickPendingIntent(R.id.widget_next,open(c,"player",id*10+3));
        if(expanded){
            long duration=data.optLong("duration",0),position=data.optLong("position",0);
            android.graphics.Bitmap bar=Bitmap.createBitmap(600,8,Bitmap.Config.ARGB_8888);
            android.graphics.Canvas canvas=new android.graphics.Canvas(bar);android.graphics.Paint paint=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
            paint.setColor(0xff263043);canvas.drawRoundRect(0,0,600,8,4,4,paint);
            paint.setColor(accent);float fraction=duration<=0?0:Math.max(0,Math.min(1,(float)position/duration));canvas.drawRoundRect(0,0,600*fraction,8,4,4,paint);
            views.setImageViewBitmap(R.id.widget_progress,bar);
            views.setTextColor(R.id.widget_library,accent);
            long now=SystemClock.elapsedRealtime();
            boolean running=false; // Snapshot only; no background notification/session monitoring.
            views.setChronometer(R.id.widget_elapsed,now-position,null,running);
            views.setTextViewText(R.id.widget_progress_text," / "+time(duration));
            views.setOnClickPendingIntent(R.id.widget_library,open(c,"library",id*10+4));
        }
        manager.updateAppWidget(id,views);
    }
    private static Bitmap tinted(Context context,int resource,int colour){
        android.graphics.drawable.Drawable drawable=context.getDrawable(resource).mutate();drawable.setTint(colour);
        Bitmap bitmap=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888);android.graphics.Canvas canvas=new android.graphics.Canvas(bitmap);drawable.setBounds(8,8,88,88);drawable.draw(canvas);return bitmap;
    }
    private static String time(long ms){long seconds=Math.max(0,ms/1000);return (seconds/60)+":"+(seconds%60<10?"0":"")+(seconds%60);}
}
