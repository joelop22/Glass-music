package in.joel.glass;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.SystemClock;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import org.json.JSONObject;
import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Native charging screen. Displays current metadata, never calculates listen counts. */
final class StandbyView extends LinearLayout {
    private final TextView clock,date,charge,title,artist,hint;
    private final LinearLayout music;
    private final ImageView cover;
    private final ImageButton previous,toggle,next;
    private final ProgressBar progress;
    private final int accent;
    private long artworkStamp=-1;
    private final Context context;

    StandbyView(Context c,Runnable exit,Runnable open,java.util.function.Consumer<String> command){
        super(c);context=c;accent=DisplaySettings.accent(c);
        setOrientation(VERTICAL);setPadding(dp(24),dp(20),dp(24),dp(20));setGravity(Gravity.CENTER_VERTICAL);
        setBackgroundColor(Color.rgb(3,3,4));
        LinearLayout top=new LinearLayout(c);top.setGravity(Gravity.CENTER_VERTICAL);
        TextView heading=text("StandBy",14,0xffa7b2c5);top.addView(heading,new LinearLayout.LayoutParams(0,dp(48),1));
        ImageButton close=image(android.R.drawable.ic_menu_close_clear_cancel,"Exit screensaver",false);close.setOnClickListener(v->exit.run());top.addView(close,new LinearLayout.LayoutParams(dp(48),dp(48)));addView(top);
        boolean landscape=c.getResources().getConfiguration().orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE;
        LinearLayout middle=new LinearLayout(c);middle.setOrientation(landscape?HORIZONTAL:VERTICAL);middle.setGravity(Gravity.CENTER);
        LinearLayout time=new LinearLayout(c);time.setOrientation(VERTICAL);time.setGravity(Gravity.CENTER);time.setPadding(dp(12),dp(20),dp(24),dp(20));
        clock=text("",100,0xfff3f6fc);clock.setTypeface(Typeface.create("sans-serif-light",Typeface.NORMAL));clock.setGravity(Gravity.CENTER);clock.setAutoSizeTextTypeUniformWithConfiguration(48,132,2,TypedValue.COMPLEX_UNIT_SP);
        time.addView(clock,new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT,dp(145)));
        date=text("",14,0xffa7b2c5);date.setGravity(Gravity.CENTER);time.addView(date,new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT,dp(36)));
        charge=text("",14,accent);charge.setGravity(Gravity.CENTER);charge.setPadding(dp(16),dp(12),dp(16),dp(12));charge.setBackground(glass(false));time.addView(charge);
        middle.addView(time,landscape?new LinearLayout.LayoutParams(0,LayoutParams.WRAP_CONTENT,1):new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT,LayoutParams.WRAP_CONTENT));
        music=new LinearLayout(c);music.setOrientation(VERTICAL);music.setPadding(dp(20),dp(12),0,dp(12));
        LinearLayout track=new LinearLayout(c);track.setGravity(Gravity.CENTER_VERTICAL);
        cover=new ImageView(c);cover.setScaleType(ImageView.ScaleType.CENTER_CROP);cover.setContentDescription("Album artwork");cover.setImageResource(R.drawable.icon);track.addView(cover,new LinearLayout.LayoutParams(dp(88),dp(88)));
        LinearLayout names=new LinearLayout(c);names.setOrientation(VERTICAL);names.setPadding(dp(16),0,0,0);
        title=text("Your music, closer.",22,0xfff3f6fc);title.setTypeface(Typeface.DEFAULT,Typeface.BOLD);title.setMaxLines(2);title.setEllipsize(TextUtils.TruncateAt.END);names.addView(title);
        artist=text("Play a song in GLASS",14,0xffa7b2c5);artist.setMaxLines(2);artist.setPadding(0,dp(8),0,0);names.addView(artist);track.addView(names,new LinearLayout.LayoutParams(0,LayoutParams.WRAP_CONTENT,1));music.addView(track);
        LinearLayout controls=new LinearLayout(c);controls.setGravity(Gravity.CENTER);controls.setPadding(dp(8),dp(6),dp(8),dp(6));controls.setBackground(glass(false));
        previous=image(android.R.drawable.ic_media_previous,"Previous song",false);toggle=image(android.R.drawable.ic_media_play,"Play or pause",true);next=image(android.R.drawable.ic_media_next,"Next song",false);previous.setBackgroundColor(Color.TRANSPARENT);next.setBackgroundColor(Color.TRANSPARENT);
        previous.setOnClickListener(v->command.accept("previous"));toggle.setOnClickListener(v->command.accept("toggle"));next.setOnClickListener(v->command.accept("next"));
        for(ImageButton button:new ImageButton[]{previous,toggle,next}){int size=button==toggle?52:42;LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(dp(size),dp(size));lp.setMargins(dp(6),0,dp(6),0);controls.addView(button,lp);}LinearLayout.LayoutParams controlParams=new LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT,LayoutParams.WRAP_CONTENT);controlParams.topMargin=dp(18);controlParams.bottomMargin=dp(16);music.addView(controls,controlParams);
        progress=new ProgressBar(c,null,android.R.attr.progressBarStyleHorizontal);progress.setMax(1000);progress.setProgressTintList(android.content.res.ColorStateList.valueOf(accent));progress.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0xff4e4f54));music.addView(progress,new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT,dp(5)));
        Button openPlayer=new Button(c);openPlayer.setText("Open player");openPlayer.setTextColor(accent);openPlayer.setTextSize(13);openPlayer.setAllCaps(false);openPlayer.setBackground(glass(false));openPlayer.setOnClickListener(v->open.run());LinearLayout.LayoutParams openParams=new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT,dp(48));openParams.topMargin=dp(18);music.addView(openPlayer,openParams);
        middle.addView(music,landscape?new LinearLayout.LayoutParams(0,LayoutParams.WRAP_CONTENT,1.2f):new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT,LayoutParams.WRAP_CONTENT));addView(middle,new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT,0,1));
        hint=text("Tap to brighten",12,0xff8492a8);hint.setGravity(Gravity.CENTER);addView(hint,new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT,dp(32)));
    }
    private int dp(int value){return (int)(value*getResources().getDisplayMetrics().density+.5f);}
    private TextView text(String value,int sp,int colour){TextView view=new TextView(context);view.setText(value);view.setTextSize(sp);view.setTextColor(colour);return view;}
    private GradientDrawable glass(boolean primary){GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TL_BR,primary?new int[]{accent,accent}:new int[]{0xff34363b,0xff0c0d10});d.setCornerRadius(dp(24));d.setStroke(dp(1),primary?accent:0x70d5dce6);return d;}
    private ImageButton image(int drawable,String description,boolean primary){ImageButton v=new ImageButton(context);v.setImageResource(drawable);v.setContentDescription(description);v.setPadding(dp(12),dp(12),dp(12),dp(12));v.setBackground(glass(primary));v.setImageTintList(android.content.res.ColorStateList.valueOf(primary?0xff08121c:0xfff3f6fc));return v;}
    void update(int level,boolean live,boolean showMusic){
        Date now=new Date();clock.setText(new SimpleDateFormat(DisplaySettings.flag(context,"clock24",true)?"HH:mm":"h:mm a",Locale.getDefault()).format(now));
        date.setText(new SimpleDateFormat("EEE, d MMM",Locale.getDefault()).format(now).toUpperCase(Locale.getDefault()));
        charge.setText(level<0?"Charging":"Charging · "+level+"%");
        music.setVisibility(showMusic?View.VISIBLE:View.GONE);hint.setText(showMusic?(live?"Tap to brighten":"Last playback snapshot · Open GLASS to connect"):"Clock only while locked");
        if(!showMusic)return;
        JSONObject state=MediaState.read(context);title.setText(state.optString("title","Your music, closer."));artist.setText(state.optString("artist","Play a song in GLASS"));
        boolean paused=state.optBoolean("paused",true);toggle.setImageResource(paused?android.R.drawable.ic_media_play:android.R.drawable.ic_media_pause);
        previous.setEnabled(live);toggle.setEnabled(live);next.setEnabled(live);previous.setAlpha(live?1f:.4f);toggle.setAlpha(live?1f:.4f);next.setAlpha(live?1f:.4f);
        long duration=state.optLong("duration",0),position=state.optLong("position",0);
        if(live&&!paused)position+=Math.max(0,SystemClock.elapsedRealtime()-state.optLong("observedAt",SystemClock.elapsedRealtime()));
        progress.setProgress(duration<=0?0:(int)Math.max(0,Math.min(1000,position*1000/duration)));
        long stamp=new File(context.getFilesDir(),"widget-cover.jpg").lastModified();
        if(stamp!=artworkStamp){artworkStamp=stamp;android.graphics.Bitmap bitmap=MediaState.artwork(context);if(bitmap!=null)cover.setImageBitmap(bitmap);else cover.setImageResource(R.drawable.icon);}
    }
}
