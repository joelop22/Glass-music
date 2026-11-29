package in.joel.glass;

import android.app.KeyguardManager;
import android.content.*;
import android.os.*;
import android.service.dreams.DreamService;
import android.view.MotionEvent;
import android.view.WindowManager;
import com.spotify.android.appremote.api.*;
import com.spotify.protocol.client.Subscription;
import com.spotify.protocol.types.PlayerState;
import org.json.JSONObject;

/** Optional system-launched charging screensaver; never starts itself over the lock screen. */
public final class GlassDreamService extends DreamService {
    private final Handler handler=new Handler(Looper.getMainLooper());
    private StandbyView content;
    private SpotifyAppRemote remote;
    private Subscription<PlayerState> subscription;
    private boolean active,connecting,dimmed,consumeGesture,registered;
    private int generation,battery=-1;
    private final Runnable dim=()->setDim(true);
    private final Runnable tick=new Runnable(){public void run(){if(!active)return;boolean allowed=musicAllowed();if(!allowed&&(remote!=null||connecting))disconnect();else if(allowed)connect();if(content!=null)content.update(battery,remote!=null&&remote.isConnected(),allowed);handler.postDelayed(this,1000);}};
    private final BroadcastReceiver power=new BroadcastReceiver(){public void onReceive(Context c,Intent intent){
        if(intent.getIntExtra(BatteryManager.EXTRA_PLUGGED,0)==0){finish();return;}
        int scale=intent.getIntExtra(BatteryManager.EXTRA_SCALE,100),level=intent.getIntExtra(BatteryManager.EXTRA_LEVEL,-1);battery=scale<=0||level<0?-1:Math.min(100,level*100/scale);
    }};
    private final BroadcastReceiver media=new BroadcastReceiver(){public void onReceive(Context c,Intent i){
        if(!getSharedPreferences("glass",0).getBoolean("playerEnabled",false))disconnect();
        if(content!=null)content.update(battery,remote!=null&&remote.isConnected(),musicAllowed());
    }};
    @Override public void onAttachedToWindow(){super.onAttachedToWindow();setInteractive(true);setFullscreen(true);createContent();}
    private void createContent(){content=new StandbyView(this,this::finish,this::openPlayer,this::command);setContentView(content);}
    @Override public void onDreamingStarted(){
        super.onDreamingStarted();active=true;
        androidx.core.content.ContextCompat.registerReceiver(this,power,new IntentFilter(Intent.ACTION_BATTERY_CHANGED),androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED);
        androidx.core.content.ContextCompat.registerReceiver(this,media,new IntentFilter(MediaState.ACTION),MediaState.PERMISSION,null,androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED);
        registered=true;handler.post(tick);setDim(DisplaySettings.flag(this,"nightDimming",true));
    }
    private boolean musicAllowed(){KeyguardManager manager=getSystemService(KeyguardManager.class);return manager==null||!manager.isDeviceLocked()||DisplaySettings.flag(this,"screensaverMusic",false);}
    private void setDim(boolean value){
        dimmed=value&&DisplaySettings.flag(this,"nightDimming",true);setScreenBright(!dimmed);
        if(getWindow()!=null){WindowManager.LayoutParams p=getWindow().getAttributes();p.screenBrightness=dimmed?.03f:WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;getWindow().setAttributes(p);}
        if(content!=null)content.setAlpha(dimmed?.4f:1f);
    }
    private void wakeControls(){handler.removeCallbacks(dim);setDim(false);if(DisplaySettings.flag(this,"nightDimming",true))handler.postDelayed(dim,10000);}
    @Override public boolean dispatchTouchEvent(MotionEvent event){
        if(event.getActionMasked()==MotionEvent.ACTION_DOWN){consumeGesture=dimmed;wakeControls();}
        if(consumeGesture){if(event.getActionMasked()==MotionEvent.ACTION_UP||event.getActionMasked()==MotionEvent.ACTION_CANCEL)consumeGesture=false;return true;}
        return super.dispatchTouchEvent(event);
    }
    private void openPlayer(){
        KeyguardManager manager=getSystemService(KeyguardManager.class);
        if(manager==null||!manager.isDeviceLocked()){startActivity(new Intent(this,MainActivity.class).putExtra("glass.screen","player").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP));}
        finish(); // A locked device returns to its normal unlock flow. Never dismiss keyguard.
    }
    private void connect(){
        if(!active||connecting||remote!=null||!musicAllowed()||SystemClock.elapsedRealtime()<retryAt)return;
        SharedPreferences p=getSharedPreferences("glass",0);String id=p.getString("clientId","");
        if(!p.getBoolean("playerEnabled",false)||!id.matches("[a-fA-F0-9]{32}"))return;
        connecting=true;final int attempt=++generation;
        handler.postDelayed(()->{if(attempt==generation&&connecting)disconnect();},15000);
        try{SpotifyAppRemote.connect(this,new ConnectionParams.Builder(id).setRedirectUri("glassmusic://callback").showAuthView(false).build(),new Connector.ConnectionListener(){
            public void onConnected(SpotifyAppRemote connection){
                if(!active||attempt!=generation||!musicAllowed()){SpotifyAppRemote.disconnect(connection);return;}
                connecting=false;remote=connection;PlayerConnection.remember(connection);subscription=remote.getPlayerApi().subscribeToPlayerState();
                subscription.setEventCallback(s->{
                    if(!active||attempt!=generation||!musicAllowed()||s.track==null)return;
                    try{
                        JSONObject data=new JSONObject().put("title",s.track.name).put("artist",s.track.artist.name).put("uri",s.track.uri).put("duration",s.track.duration).put("position",s.playbackPosition).put("paused",s.isPaused);
                        boolean changed=!MediaState.read(GlassDreamService.this).optString("uri").equals(s.track.uri);
                        MediaState.publish(GlassDreamService.this,data);
                        if(changed)connection.getImagesApi().getImage(s.track.imageUri).setResultCallback(image->{if(active&&attempt==generation&&musicAllowed())MediaState.artwork(GlassDreamService.this,s.track.uri,image);}).setErrorCallback(e->{});
                    }catch(Exception ignored){}
                });
                subscription.setErrorCallback(e->disconnect());
            }
            public void onFailure(Throwable failure){if(attempt==generation){connecting=false;retryAt=SystemClock.elapsedRealtime()+30000;}}
        });}catch(Exception ignored){connecting=false;retryAt=SystemClock.elapsedRealtime()+30000;}
    }
    private long retryAt;
    private void command(String action){
        if(remote==null||!remote.isConnected()||!musicAllowed())return;
        try{switch(action){
            case "previous":remote.getPlayerApi().skipPrevious().setErrorCallback(e->disconnect());break;
            case "next":remote.getPlayerApi().skipNext().setErrorCallback(e->disconnect());break;
            case "toggle":if(MediaState.read(this).optBoolean("paused",true))remote.getPlayerApi().resume().setErrorCallback(e->disconnect());else remote.getPlayerApi().pause().setErrorCallback(e->disconnect());break;
            default:break;
        }}catch(Exception ignored){disconnect();}
    }
    private void disconnect(){generation++;connecting=false;if(subscription!=null){subscription.cancel();subscription=null;}if(remote!=null){PlayerConnection.clear(remote);SpotifyAppRemote.disconnect(remote);remote=null;}retryAt=SystemClock.elapsedRealtime()+30000;}
    @Override public void onConfigurationChanged(android.content.res.Configuration configuration){super.onConfigurationChanged(configuration);if(getWindow()!=null){createContent();setDim(dimmed);}}
    @Override public void onDreamingStopped(){stop();super.onDreamingStopped();}
    @Override public void onDetachedFromWindow(){stop();super.onDetachedFromWindow();}
    private void stop(){active=false;handler.removeCallbacksAndMessages(null);disconnect();if(registered){unregisterReceiver(power);unregisterReceiver(media);registered=false;}}
}
