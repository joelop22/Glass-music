package in.joel.glass;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.*;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import com.spotify.android.appremote.api.*;
import com.spotify.protocol.client.Subscription;
import com.spotify.protocol.types.PlayerState;
import org.json.*;
import java.util.UUID;

/** User-started, bounded Spotify sleep timer. Never creates a media session or plays audio. */
public final class SleepTimerService extends Service {
    private static final String START="sleep.start",DUE="sleep.due",CANCEL="sleep.cancel",CHANNEL="glass.sleep";
    private static final int NOTIFICATION=74;
    static volatile boolean running;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private SpotifyAppRemote remote;private Subscription<PlayerState> subscription;
    private JSONObject state;private int generation;private boolean connecting,finishing;
    private long lastPosition=-1,lastObserved,lastDuration;private PowerManager.WakeLock wake;
    public static void start(Context context,String mode,int minutes,String trackUri){
        if(!mode.equals("duration")&&!mode.equals("track"))throw new IllegalArgumentException("Choose a sleep timer option.");
        if(mode.equals("duration"))SleepTimerPolicy.durationMs(minutes);else if(trackUri==null||trackUri.isEmpty()||trackUri.length()>512)throw new IllegalStateException("Wait for the Spotify player to connect, then choose End of track.");
        if(!SleepTimerStore.canSchedule(context))throw new IllegalStateException("Allow Alarms & reminders, then choose your timer.");
        context.startForegroundService(new Intent(context,SleepTimerService.class).setAction(START).putExtra("mode",mode).putExtra("minutes",minutes).putExtra("track",trackUri));
    }
    public static void cancel(Context c){
        JSONObject old=SleepTimerStore.read(c);String token=old.optString("token","");
        if(!token.isEmpty()){cancelAlarm(c,token);SleepTimerStore.complete(c,token,"Sleep timer canceled.",false);}
        c.stopService(new Intent(c,SleepTimerService.class));
    }
    private static PendingIntent alarmIntent(Context c,String token){return PendingIntent.getForegroundService(c,74,new Intent(c,SleepTimerService.class).setAction(DUE).setData(Uri.parse("glassmusic://sleep/"+token)).putExtra("token",token),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
    private static void cancelAlarm(Context c,String token){AlarmManager manager=c.getSystemService(AlarmManager.class);if(manager!=null&&!token.isEmpty()){PendingIntent operation=alarmIntent(c,token);manager.cancel(operation);operation.cancel();}}
    @Override public void onCreate(){super.onCreate();running=true;NotificationChannel channel=new NotificationChannel(CHANNEL,"Sleep timer",NotificationManager.IMPORTANCE_LOW);channel.setDescription("Active music sleep timer and cancel control");getSystemService(NotificationManager.class).createNotificationChannel(channel);}
    @Override public android.os.IBinder onBind(Intent intent){return null;}
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        String action=intent==null?"restore":intent.getAction();
        if(CANCEL.equals(action)){JSONObject current=SleepTimerStore.read(this);if(intent.getStringExtra("token")!=null&&intent.getStringExtra("token").equals(current.optString("token")))cancel(this);else if(state==null)stopSelf();return START_NOT_STICKY;}
        try{
            if(START.equals(action)){
                String mode=intent.getStringExtra("mode"),client=getSharedPreferences("glass",0).getString("clientId","");
                if(!("duration".equals(mode)||"track".equals(mode))||!client.matches("[a-fA-F0-9]{32}")||!getSharedPreferences("glass",0).getBoolean("playerEnabled",false))throw new IllegalStateException("Connect the Spotify player before starting a timer.");
                if(!SleepTimerStore.canSchedule(this))throw new IllegalStateException("Allow Alarms & reminders before starting a timer.");
                long now=SystemClock.elapsedRealtime(),duration="duration".equals(mode)?SleepTimerPolicy.durationMs(intent.getIntExtra("minutes",0)):SleepTimerPolicy.MAX_MS;
                JSONObject old=SleepTimerStore.read(this);cancelAlarm(this,old.optString("token",""));stopWork();
                state=new JSONObject().put("active",true).put("mode",mode).put("token",UUID.randomUUID().toString()).put("client",client).put("boot",SleepTimerStore.boot(this)).put("deadline",now+duration).put("expires",now+SleepTimerPolicy.MAX_MS).put("uri","track".equals(mode)?intent.getStringExtra("track"):"").put("message","Connecting to Spotify…").put("error",false);
                SleepTimerStore.write(this,state);foreground();arm(state.getLong("deadline"));connect();handler.post(tick);
            }else{
                JSONObject saved=SleepTimerStore.read(this);
                if(DUE.equals(action)&&!saved.optString("token").equals(intent.getStringExtra("token"))){if(state==null)stopSelf();return START_NOT_STICKY;}
                if(!saved.optBoolean("active")||!SleepTimerStore.accountMatches(this,saved)||!SleepTimerStore.canSchedule(this)){if(saved.optBoolean("active"))SleepTimerStore.complete(this,saved.optString("token"),"Timer stopped. Check the connection and timer permission.",true);stopSelf();return START_NOT_STICKY;}
                if(state==null){state=saved;lastPosition=state.optLong("lastPosition",-1);lastObserved=state.optLong("lastObserved",0);lastDuration=state.optLong("lastDuration",0);foreground();handler.post(tick);}
                if(DUE.equals(action)){holdWake();if(SystemClock.elapsedRealtime()+100<state.optLong("deadline")){arm(state.optLong("deadline"));releaseWake();}else if(remote!=null&&remote.isConnected())refresh();else connect();}
                else connect();
            }
        }catch(Exception error){if(state!=null)finish(error.getMessage()==null?"Could not start sleep timer.":error.getMessage(),true);else{JSONObject failed=new JSONObject();try{failed.put("message",error.getMessage()==null?"Could not start sleep timer.":error.getMessage()).put("error",true);}catch(JSONException ignored){}SleepTimerStore.write(this,failed);stopSelf();}}
        return state!=null&&state.optBoolean("active")?START_STICKY:START_NOT_STICKY;
    }
    private boolean valid(){JSONObject latest=SleepTimerStore.read(this);return state!=null&&latest.optBoolean("active")&&latest.optString("token").equals(state.optString("token"))&&SleepTimerStore.accountMatches(this,state)&&SleepTimerStore.canSchedule(this);}
    private void foreground(){int type=Build.VERSION.SDK_INT>=34?ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE:0;ServiceCompat.startForeground(this,NOTIFICATION,notification(),type);}
    private Notification notification(){
        String token=state.optString("token"),title="track".equals(state.optString("mode"))?"Sleep timer · End of track":"Sleep timer";
        Intent open=new Intent(this,MainActivity.class).putExtra("glass.screen","sleep").addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content=PendingIntent.getActivity(this,74,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        PendingIntent cancel=PendingIntent.getService(this,75,new Intent(this,SleepTimerService.class).setAction(CANCEL).setData(Uri.parse("glassmusic://sleep/cancel/"+token)).putExtra("token",token),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder builder=new NotificationCompat.Builder(this,CHANNEL).setSmallIcon(R.drawable.ic_sleep).setContentTitle(title).setContentText("track".equals(state.optString("mode"))?"Pauses when the current track ends or changes.":"Pauses Spotify when the countdown ends.").setContentIntent(content).setOngoing(true).setOnlyAlertOnce(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setCategory(NotificationCompat.CATEGORY_STATUS).addAction(0,"Cancel timer",cancel);
        if("duration".equals(state.optString("mode")))builder.setWhen(System.currentTimeMillis()+SleepTimerPolicy.remaining(state.optLong("deadline"),SystemClock.elapsedRealtime())).setUsesChronometer(true).setChronometerCountDown(true).setShowWhen(true);
        return builder.build();
    }
    private void arm(long when){
        if(!valid())return;if(!SleepTimerStore.canSchedule(this)){finish("Timer permission was removed. Start it again after allowing Alarms & reminders.",true);return;}
        getSystemService(AlarmManager.class).setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP,when,alarmIntent(this,state.optString("token")));
    }
    private void connect(){
        if(connecting||finishing)return;if(!valid()){finish("Sleep timer canceled.",false);return;}
        if(remote!=null&&remote.isConnected()){refresh();return;}
        connecting=true;final int attempt=++generation;
        handler.postDelayed(()->{if(attempt==generation&&connecting)finish("Timer couldn’t connect to Spotify. Open GLASS and reconnect.",true);},10000);
        try{SpotifyAppRemote.connect(this,new ConnectionParams.Builder(state.optString("client")).setRedirectUri("glassmusic://callback").showAuthView(false).build(),new Connector.ConnectionListener(){
            public void onConnected(SpotifyAppRemote connection){handler.post(()->{if(attempt!=generation||!valid()){SpotifyAppRemote.disconnect(connection);return;}connecting=false;remote=connection;PlayerConnection.remember(connection);subscription=connection.getPlayerApi().subscribeToPlayerState();subscription.setEventCallback(value->handler.post(()->{if(attempt==generation)onState(value);})).setErrorCallback(error->handler.post(()->{if(attempt==generation)finish("Spotify connection was lost. Start the timer again after reconnecting.",true);}));refresh();});}
            public void onFailure(Throwable error){handler.post(()->{if(attempt==generation)finish("Timer couldn’t connect to Spotify. Open GLASS and reconnect.",true);});}
        });}catch(Exception error){finish("Could not connect the sleep timer to Spotify.",true);}
    }
    private void refresh(){if(finishing||remote==null)return;final int attempt=generation;try{remote.getPlayerApi().getPlayerState().setResultCallback(value->handler.post(()->{if(attempt==generation)onState(value);})).setErrorCallback(error->handler.post(()->{if(attempt==generation)finish("Sleep timer could not read Spotify playback.",true);}));}catch(Exception error){finish("Sleep timer could not read Spotify playback.",true);}}
    private void onState(PlayerState value){
        if(finishing)return;if(!valid()){finish("Sleep timer canceled.",false);return;}if(value==null||value.track==null){finish("Play a Spotify song before starting a timer.",true);return;}
        long now=SystemClock.elapsedRealtime();String uri=value.track.uri;boolean track="track".equals(state.optString("mode"));if(track&&value.track.duration<=0){finish("Spotify did not provide this track’s length. Choose a duration timer instead.",true);return;}
        try{
            if(track){
                String target=state.optString("uri","");
                if(target.isEmpty()){state.put("uri",uri);SleepTimerPolicy.trackDelay(value.playbackPosition,value.track.duration);}
                else if(!target.equals(uri)||(!state.optBoolean("paused")&&!value.isPaused&&SleepTimerPolicy.ended(target,uri,lastPosition,value.playbackPosition,lastDuration,now-lastObserved))){pause(value);return;}
                if(now>=state.optLong("expires")){finish("End-of-track timer expired without a track ending.",true);return;}
                if(!value.isPaused&&value.playbackPosition>=value.track.duration-150){pause(value);return;}
                state.put("paused",value.isPaused).put("deadline",value.isPaused?state.optLong("expires"):Math.min(state.optLong("expires"),now+SleepTimerPolicy.trackDelay(value.playbackPosition,value.track.duration)));
            }
            state.put("message","").put("lastPosition",value.playbackPosition).put("lastObserved",now).put("lastDuration",value.track.duration);SleepTimerStore.write(this,state);
            boolean changed=!MediaState.read(this).optString("uri").equals(uri);
            MediaState.publish(this,new JSONObject().put("title",value.track.name).put("artist",value.track.artist==null?"":value.track.artist.name).put("uri",uri).put("duration",value.track.duration).put("position",value.playbackPosition).put("paused",value.isPaused));
            if(changed&&value.track.imageUri!=null){final int attempt=generation;remote.getImagesApi().getImage(value.track.imageUri).setResultCallback(image->{if(attempt==generation&&valid())MediaState.artwork(this,uri,image);}).setErrorCallback(error->{});}
            if(!track&&now>=state.optLong("deadline")){pause(value);return;}
            arm(state.optLong("deadline"));
            lastPosition=value.playbackPosition;lastObserved=now;lastDuration=value.track.duration;if(track&&!value.isPaused&&value.track.duration-value.playbackPosition<=2000){holdWake();handler.postDelayed(this::refresh,SleepTimerPolicy.trackDelay(value.playbackPosition,value.track.duration)+50);}else releaseWake();
        }catch(Exception error){finish("Could not arm the Spotify sleep timer.",true);}
    }
    private void pause(PlayerState value){
        if(finishing||!valid())return;finishing=true;holdWake();
        if(value.isPaused){finish("Spotify is paused. Sleep timer finished.",false);return;}
        final int attempt=generation;handler.postDelayed(()->{if(attempt==generation&&finishing)finish("Spotify did not confirm the pause. Open GLASS to check playback.",true);},8000);
        try{remote.getPlayerApi().pause().setResultCallback(result->handler.post(()->{if(attempt!=generation||!valid())return;try{JSONObject media=MediaState.read(this);media.put("paused",true);MediaState.publish(this,media);}catch(JSONException ignored){}finish("Spotify paused. Sleep well.",false);})).setErrorCallback(error->handler.post(()->{if(attempt==generation)finish("Spotify could not pause. Open GLASS to check playback.",true);}));}catch(Exception error){finish("Spotify could not pause. Open GLASS to check playback.",true);}
    }
    private final Runnable tick=new Runnable(){public void run(){if(!valid()){finish("Sleep timer canceled.",false);return;}long now=SystemClock.elapsedRealtime();if("duration".equals(state.optString("mode"))&&now>=state.optLong("deadline")&&!finishing){holdWake();if(remote!=null&&remote.isConnected())refresh();else connect();}else if(now>=state.optLong("expires")){finish("Sleep timer expired.",true);return;}SleepTimerStore.changed(SleepTimerService.this);handler.postDelayed(this,1000);}};
    private void holdWake(){if(wake==null){PowerManager manager=getSystemService(PowerManager.class);wake=manager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"GLASS:SleepPause");wake.setReferenceCounted(false);}if(!wake.isHeld())wake.acquire(25000);}
    private void releaseWake(){if(wake!=null&&wake.isHeld())wake.release();}
    private void finish(String message,boolean error){if(state!=null){cancelAlarm(this,state.optString("token"));SleepTimerStore.complete(this,state.optString("token"),message,error);state=null;}stopWork();stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();}
    private void stopWork(){generation++;handler.removeCallbacksAndMessages(null);if(subscription!=null){subscription.cancel();subscription=null;}if(remote!=null){PlayerConnection.clear(remote);try{SpotifyAppRemote.disconnect(remote);}catch(Exception ignored){}remote=null;}connecting=false;finishing=false;lastPosition=-1;lastObserved=0;lastDuration=0;releaseWake();}
    @Override public void onDestroy(){running=false;stopWork();super.onDestroy();}
}
