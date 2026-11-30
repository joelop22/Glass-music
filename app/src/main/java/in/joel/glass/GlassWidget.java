package in.joel.glass;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.util.*;
import org.json.JSONObject;

/** Three picker presets; every preset adapts when its launcher bounds change. */
public class GlassWidget extends AppWidgetProvider {
    private static final String CONTROL="in.joel.glass.WIDGET_CONTROL";
    @Override public void onReceive(Context c,Intent intent){
        super.onReceive(c,intent);
        if(CONTROL.equals(intent.getAction())){String action=intent.getStringExtra("control");if(action!=null&&action.matches("toggle|previous|next"))WidgetPlayback.dispatch(c,action,goAsync());}
    }
    public static final class Basic extends GlassWidget {}
    public static final class Expanded extends GlassWidget {}
    @Override public void onUpdate(Context c,AppWidgetManager manager,int[] ids){for(int id:ids)update(c,manager,id,defaults());}
    @Override public void onAppWidgetOptionsChanged(Context c,AppWidgetManager manager,int id,Bundle options){update(c,manager,id,defaults());}
    private SizeF defaults(){return this instanceof Basic?new SizeF(110,48):this instanceof Expanded?new SizeF(300,144):new SizeF(300,64);}
    static void updateAll(Context c){
        AppWidgetManager manager=AppWidgetManager.getInstance(c);
        Class<?>[] providers={Basic.class,GlassWidget.class,Expanded.class};
        SizeF[] sizes={new SizeF(110,48),new SizeF(300,64),new SizeF(300,144)};
        for(int i=0;i<providers.length;i++)for(int id:manager.getAppWidgetIds(new ComponentName(c,providers[i])))update(c,manager,id,sizes[i]);
    }
    static PendingIntent control(Context c,int id,String action){return PendingIntent.getBroadcast(c,0,new Intent(c,GlassWidget.class).setAction(CONTROL).setData(Uri.parse("glassmusic://widget/"+id+"/"+action)).putExtra("control",action),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
    private static PendingIntent open(Context c,int id){return PendingIntent.getActivity(c,0,new Intent(c,MainActivity.class).setData(Uri.parse("glassmusic://widget/"+id+"/open")).putExtra("glass.screen","player").addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
    static void update(Context c,AppWidgetManager manager,int id,SizeF fallback){
        Snapshot data=new Snapshot(c);Bundle options=manager.getAppWidgetOptions(id);
        if(Build.VERSION.SDK_INT>=31){
            Map<SizeF,RemoteViews> variants=new LinkedHashMap<>();ArrayList<SizeF> sizes=options.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
            if(sizes!=null)for(SizeF size:sizes)if(size!=null&&Float.isFinite(size.getWidth())&&Float.isFinite(size.getHeight())&&size.getWidth()>0&&size.getHeight()>0&&variants.size()<16)variants.put(size,null);
            if(variants.isEmpty())for(SizeF size:new SizeF[]{new SizeF(110,48),new SizeF(150,48),new SizeF(260,48),new SizeF(260,128),new SizeF(360,168)})variants.put(size,null);
            int budget=96000/variants.size();for(SizeF size:variants.keySet())variants.put(size,render(c,id,size,data,budget));
            manager.updateAppWidget(id,new RemoteViews(variants));
        }else{
            SizeF portrait=new SizeF(options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,(int)fallback.getWidth()),options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT,(int)fallback.getHeight()));
            SizeF landscape=new SizeF(options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH,(int)fallback.getWidth()),options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,(int)fallback.getHeight()));
            manager.updateAppWidget(id,new RemoteViews(render(c,id,landscape,data,48000),render(c,id,portrait,data,48000)));
        }
    }
    static final class Snapshot {
        final JSONObject state;final Bitmap artwork,roundedArtwork,previous,toggle,next,progress;final String error;
        Snapshot(Context c){this(c,MediaState.read(c),MediaState.artwork(c));}
        Snapshot(Context c,JSONObject state,Bitmap artwork){
            this.state=state;this.artwork=artwork;this.roundedArtwork=rounded(artwork);int accent=DisplaySettings.accent(c);error=c.getSharedPreferences("glass.widget",0).getString("error","");
            previous=tinted(c,R.drawable.ic_previous,0xffedf4f8);next=tinted(c,R.drawable.ic_next,0xffedf4f8);toggle=toggle(c,state.optBoolean("paused",true)?R.drawable.ic_play:R.drawable.ic_pause,accent);
            progress=Bitmap.createBitmap(600,14,Bitmap.Config.ARGB_8888);Canvas canvas=new Canvas(progress);Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);p.setColor(0x555b6c7a);canvas.drawRoundRect(4,5,596,9,2,2,p);
            float fraction=state.optLong("duration",0)<=0?0:Math.max(0,Math.min(1,(float)state.optLong("position",0)/state.optLong("duration")));p.setColor(accent);float x=4+592*fraction;canvas.drawRoundRect(4,5,x,9,2,2,p);if(fraction>0)canvas.drawCircle(x,7,4,p);
        }
    }
    static RemoteViews render(Context c,int id,SizeF size,Snapshot data,int budget){
        WidgetLayout fit=WidgetLayout.fit(size.getWidth(),size.getHeight(),c.getResources().getConfiguration().fontScale);
        boolean basic=fit.kind==WidgetLayout.Kind.BASIC,expanded=fit.kind==WidgetLayout.Kind.EXPANDED;
        RemoteViews views=new RemoteViews(c.getPackageName(),expanded?R.layout.widget_expanded:basic?R.layout.widget_basic:R.layout.widget_compact);
        String title=data.state.optString("title","Your music, closer."),artist=data.error.isEmpty()?data.state.optString("artist","Connect Spotify in GLASS"):"Open GLASS to reconnect";
        views.setTextViewText(R.id.widget_title,!data.error.isEmpty()&&!fit.artist?"Reconnect Spotify":title);views.setTextViewText(R.id.widget_artist,artist);
        views.setTextViewTextSize(R.id.widget_title,TypedValue.COMPLEX_UNIT_SP,fit.titleSp);views.setInt(R.id.widget_title,"setMaxLines",fit.titleLines);
        views.setViewVisibility(R.id.widget_artist,fit.artist?View.VISIBLE:View.GONE);views.setViewVisibility(R.id.widget_art,fit.artwork?View.VISIBLE:View.GONE);
        views.setContentDescription(R.id.widget_root,title+", "+artist+". Open GLASS player");views.setContentDescription(R.id.widget_toggle,data.state.optBoolean("paused",true)?"Play":"Pause");
        views.setImageViewBitmap(R.id.widget_background,GlassSurface.widget(data.artwork,Math.round(size.getWidth()),Math.round(size.getHeight()),DisplaySettings.accent(c),budget));
        if(data.artwork!=null)views.setImageViewBitmap(R.id.widget_art,data.roundedArtwork);else views.setImageViewResource(R.id.widget_art,R.drawable.widget_music);
        if(Build.VERSION.SDK_INT>=31){views.setViewLayoutWidth(R.id.widget_art,fit.coverDp,TypedValue.COMPLEX_UNIT_DIP);views.setViewLayoutHeight(R.id.widget_art,fit.coverDp,TypedValue.COMPLEX_UNIT_DIP);}
        if(!fit.artwork)views.setViewPadding(R.id.widget_copy,0,0,dp(c,4),0);
        views.setOnClickPendingIntent(R.id.widget_root,open(c,id));views.setOnClickPendingIntent(R.id.widget_art,open(c,id));
        views.setImageViewBitmap(R.id.widget_toggle,data.toggle);views.setOnClickPendingIntent(R.id.widget_toggle,control(c,id,"toggle"));
        if(!basic){views.setImageViewBitmap(R.id.widget_previous,data.previous);views.setImageViewBitmap(R.id.widget_next,data.next);views.setOnClickPendingIntent(R.id.widget_previous,control(c,id,"previous"));views.setOnClickPendingIntent(R.id.widget_next,control(c,id,"next"));}
        if(expanded)views.setImageViewBitmap(R.id.widget_progress,data.progress);
        return views;
    }
    private static Bitmap rounded(Bitmap source){
        if(source==null)return null;int size=Math.min(192,Math.min(source.getWidth(),source.getHeight()));
        Bitmap result=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);Canvas canvas=new Canvas(result);Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
        BitmapShader shader=new BitmapShader(source,Shader.TileMode.CLAMP,Shader.TileMode.CLAMP);float scale=Math.max((float)size/source.getWidth(),(float)size/source.getHeight());Matrix matrix=new Matrix();matrix.setScale(scale,scale);matrix.postTranslate((size-source.getWidth()*scale)/2,(size-source.getHeight()*scale)/2);shader.setLocalMatrix(matrix);paint.setShader(shader);canvas.drawRoundRect(0,0,size,size,size*.15f,size*.15f,paint);return result;
    }
    private static int dp(Context c,int n){return Math.round(n*c.getResources().getDisplayMetrics().density);}
    private static Bitmap toggle(Context c,int resource,int accent){Bitmap b=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888);Canvas canvas=new Canvas(b);Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);p.setShader(new LinearGradient(0,8,0,88,new int[]{blend(accent,0xffffffff,.35f),accent,blend(accent,0xff061219,.15f)},null,Shader.TileMode.CLAMP));canvas.drawCircle(48,48,40,p);p.setShader(null);p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(1.4f);p.setColor(0xaaffffff);canvas.drawCircle(48,48,39,p);android.graphics.drawable.Drawable icon=c.getDrawable(resource).mutate();icon.setTint(0xff071518);icon.setBounds(30,30,66,66);icon.draw(canvas);return b;}
    private static int blend(int a,int b,float ratio){return Color.rgb(Math.round(Color.red(a)*(1-ratio)+Color.red(b)*ratio),Math.round(Color.green(a)*(1-ratio)+Color.green(b)*ratio),Math.round(Color.blue(a)*(1-ratio)+Color.blue(b)*ratio));}
    private static Bitmap tinted(Context c,int resource,int colour){android.graphics.drawable.Drawable d=c.getDrawable(resource).mutate();d.setTint(colour);Bitmap image=Bitmap.createBitmap(72,72,Bitmap.Config.ARGB_8888);d.setBounds(18,18,54,54);d.draw(new Canvas(image));return image;}
}
