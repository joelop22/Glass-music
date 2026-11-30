package in.joel.glass;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.graphics.*;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class GlassWidget extends AppWidgetProvider {
    private static final String CONTROL="in.joel.glass.WIDGET_CONTROL";
    @Override public void onReceive(Context c,Intent intent){
        super.onReceive(c,intent);
        if(CONTROL.equals(intent.getAction())){String action=intent.getStringExtra("control");if(action!=null&&action.matches("toggle|previous|next"))WidgetPlayback.dispatch(c,action,goAsync());}
    }
    @Override public void onUpdate(Context c,AppWidgetManager manager,int[] ids){for(int id:ids)update(c,manager,id,false);}
    public static final class Expanded extends GlassWidget {
        @Override public void onUpdate(Context c,AppWidgetManager manager,int[] ids){for(int id:ids)update(c,manager,id,true);}
    }
    @Override public void onAppWidgetOptionsChanged(Context c,AppWidgetManager manager,int id,android.os.Bundle options){update(c,manager,id,this instanceof Expanded);}
    static void updateAll(Context c){
        AppWidgetManager manager=AppWidgetManager.getInstance(c);
        for(int id:manager.getAppWidgetIds(new ComponentName(c,GlassWidget.class)))update(c,manager,id,false);
        for(int id:manager.getAppWidgetIds(new ComponentName(c,Expanded.class)))update(c,manager,id,true);
    }
    private static PendingIntent open(Context c,int id){return PendingIntent.getActivity(c,id*10,new Intent(c,MainActivity.class).putExtra("glass.screen","player").addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
    private static PendingIntent control(Context c,int id,String action,int code){return PendingIntent.getBroadcast(c,id*10+code,new Intent(c,GlassWidget.class).setAction(CONTROL).putExtra("control",action),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
    static void update(Context c,AppWidgetManager manager,int id,boolean expanded){
        JSONObject data=MediaState.read(c);int accent=DisplaySettings.accent(c);
        RemoteViews views=new RemoteViews(c.getPackageName(),expanded?R.layout.widget_expanded:R.layout.widget_compact);
        views.setTextViewText(R.id.widget_title,data.optString("title","Your music, closer."));
        views.setTextViewText(R.id.widget_artist,data.optString("artist","Connect Spotify in GLASS"));
        String error=c.getSharedPreferences("glass.widget",0).getString("error","");
        views.setTextViewText(R.id.widget_status,error);views.setViewVisibility(R.id.widget_status,error.isEmpty()?View.GONE:View.VISIBLE);views.setTextColor(R.id.widget_status,accent);
        views.setImageViewBitmap(R.id.widget_previous,tinted(c,R.drawable.ic_previous,0xffe2ebf8));
        views.setImageViewBitmap(R.id.widget_toggle,toggle(c,data.optBoolean("paused",true)?R.drawable.ic_play:R.drawable.ic_pause,accent));
        views.setImageViewBitmap(R.id.widget_next,tinted(c,R.drawable.ic_next,0xffe2ebf8));
        Bitmap artwork=MediaState.artwork(c);android.os.Bundle options=manager.getAppWidgetOptions(id);views.setImageViewBitmap(R.id.widget_background,GlassSurface.widget(artwork,options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,320),options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,expanded?104:64),accent));if(artwork!=null)views.setImageViewBitmap(R.id.widget_art,artwork);else views.setImageViewResource(R.id.widget_art,R.drawable.icon);
        views.setOnClickPendingIntent(R.id.widget_root,open(c,id));views.setOnClickPendingIntent(R.id.widget_art,open(c,id));
        views.setOnClickPendingIntent(R.id.widget_previous,control(c,id,"previous",1));views.setOnClickPendingIntent(R.id.widget_toggle,control(c,id,"toggle",2));views.setOnClickPendingIntent(R.id.widget_next,control(c,id,"next",3));
        if(expanded){
            long duration=data.optLong("duration",0),position=data.optLong("position",0);
            Bitmap bar=Bitmap.createBitmap(600,6,Bitmap.Config.ARGB_8888);Canvas canvas=new Canvas(bar);Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setColor(0xff55565b);canvas.drawRoundRect(0,0,600,6,3,3,paint);paint.setColor(accent);float fraction=duration<=0?0:Math.max(0,Math.min(1,(float)position/duration));canvas.drawRoundRect(0,0,600*fraction,6,3,3,paint);
            views.setImageViewBitmap(R.id.widget_progress,bar);
        }
        manager.updateAppWidget(id,views);
    }
    private static Bitmap toggle(Context context,int resource,int accent){Bitmap image=Bitmap.createBitmap(72,72,Bitmap.Config.ARGB_8888);Canvas canvas=new Canvas(image);Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);p.setColor(accent);canvas.drawCircle(36,36,30,p);android.graphics.drawable.Drawable icon=context.getDrawable(resource).mutate();icon.setTint(0xff071518);icon.setBounds(21,21,51,51);icon.draw(canvas);return image;}
    private static Bitmap tinted(Context context,int resource,int colour){android.graphics.drawable.Drawable d=context.getDrawable(resource).mutate();d.setTint(colour);Bitmap image=Bitmap.createBitmap(72,72,Bitmap.Config.ARGB_8888);d.setBounds(10,10,62,62);d.draw(new Canvas(image));return image;}
}
