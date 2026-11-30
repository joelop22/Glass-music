package in.joel.glass;

import android.content.*;
import android.os.*;
import android.widget.Toast;
import com.spotify.android.appremote.api.*;
import com.spotify.protocol.types.PlayerState;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

/** One user-initiated widget command. No notification listener or persistent service. */
final class WidgetPlayback {
    private static final AtomicBoolean busy=new AtomicBoolean();
    static void dispatch(Context context,String action,BroadcastReceiver.PendingResult pending){
        Context app=context.getApplicationContext();
        if(!action.matches("toggle|previous|next")){pending.finish();return;}
        if(!busy.compareAndSet(false,true)){new Handler(Looper.getMainLooper()).post(()->Toast.makeText(app,"Spotify is still responding…",Toast.LENGTH_SHORT).show());pending.finish();return;}
        new Handler(Looper.getMainLooper()).post(()->new Command(app,action,pending).start());
    }
    private static final class Command {
        final Context context;final String action;final BroadcastReceiver.PendingResult pending;
        final Handler handler=new Handler(Looper.getMainLooper());final AtomicBoolean done=new AtomicBoolean();
        volatile SpotifyAppRemote remote;boolean owned,accepted;String client;
        Command(Context c,String a,BroadcastReceiver.PendingResult p){context=c;action=a;pending=p;}
        boolean authorised(){SharedPreferences prefs=context.getSharedPreferences("glass",0);return prefs.getBoolean("playerEnabled",false)&&client!=null&&client.equals(prefs.getString("clientId",""));}
        void start(){
            client=context.getSharedPreferences("glass",0).getString("clientId","");
            if(!client.matches("[a-fA-F0-9]{32}")||!authorised()){fail(null);return;}
            handler.postDelayed(()->fail(null),8000);
            remote=PlayerConnection.available();if(remote!=null){send();return;}
            owned=true;
            try{SpotifyAppRemote.connect(context,new ConnectionParams.Builder(client).setRedirectUri("glassmusic://callback").showAuthView(false).build(),new Connector.ConnectionListener(){
                public void onConnected(SpotifyAppRemote connection){new Handler(Looper.getMainLooper()).post(()->{if(done.get()){SpotifyAppRemote.disconnect(connection);return;}remote=connection;send();});}
                public void onFailure(Throwable error){fail(error);}
            });}catch(Exception error){fail(error);}
        }
        void send(){
            if(Looper.myLooper()!=Looper.getMainLooper()){handler.post(this::send);return;}
            if(done.get())return;if(!authorised()){fail(null);return;}
            try{remote.getPlayerApi().getPlayerState().setResultCallback(this::execute).setErrorCallback(this::fail);}catch(Exception error){fail(error);}
        }
        void execute(PlayerState state){
            if(Looper.myLooper()!=Looper.getMainLooper()){handler.post(()->execute(state));return;}
            if(done.get())return;if(state==null||!authorised()){fail(null);return;}
            try{
                switch(action){
                    case "previous":remote.getPlayerApi().skipPrevious().setResultCallback(value->sent()).setErrorCallback(this::fail);break;
                    case "next":remote.getPlayerApi().skipNext().setResultCallback(value->sent()).setErrorCallback(this::fail);break;
                    case "toggle":if(state.isPaused)remote.getPlayerApi().resume().setResultCallback(value->sent()).setErrorCallback(this::fail);else remote.getPlayerApi().pause().setResultCallback(value->sent()).setErrorCallback(this::fail);break;
                    default:fail(null);
                }
            }catch(Exception error){fail(error);}
        }
        void sent(){if(Looper.myLooper()!=Looper.getMainLooper()){handler.post(this::sent);return;}if(done.get())return;accepted=true;handler.postDelayed(this::refresh,350);}
        void refresh(){
            if(done.get())return;if(!authorised()){finish();return;}
            try{remote.getPlayerApi().getPlayerState().setResultCallback(this::publish).setErrorCallback(this::fail);}catch(Exception error){fail(error);}
        }
        void publish(PlayerState state){
            if(Looper.myLooper()!=Looper.getMainLooper()){handler.post(()->publish(state));return;}
            if(done.get())return;if(!authorised()){finish();return;}
            try{
                if(state.track==null){finish();return;}
                boolean changed=!MediaState.read(context).optString("uri").equals(state.track.uri);
                JSONObject data=new JSONObject().put("title",state.track.name).put("artist",state.track.artist==null?"":state.track.artist.name).put("uri",state.track.uri).put("duration",state.track.duration).put("position",state.playbackPosition).put("paused",state.isPaused);
                MediaState.publish(context,data);
                if(changed&&state.track.imageUri!=null){remote.getImagesApi().getImage(state.track.imageUri).setResultCallback(image->{if(!done.get()&&authorised())MediaState.artwork(context,state.track.uri,image);finish();}).setErrorCallback(error->finish());}else finish();
            }catch(Exception error){fail(error);}
        }
        void fail(Throwable ignored){
            if(Looper.myLooper()!=Looper.getMainLooper()){handler.post(()->fail(ignored));return;}
            if(done.get())return;
            String message=accepted?"Open GLASS to refresh":"Open GLASS to reconnect";
            context.getSharedPreferences("glass.widget",0).edit().putString("error",message).apply();GlassWidget.updateAll(context);
            Toast.makeText(context,message,Toast.LENGTH_SHORT).show();finish(false);
        }
        void finish(){finish(true);}
        void finish(boolean success){
            if(Looper.myLooper()!=Looper.getMainLooper()){handler.post(()->finish(success));return;}
            if(!done.compareAndSet(false,true))return;
            handler.removeCallbacksAndMessages(null);
            if(success){context.getSharedPreferences("glass.widget",0).edit().remove("error").apply();GlassWidget.updateAll(context);}
            if(owned&&remote!=null){try{SpotifyAppRemote.disconnect(remote);}catch(Exception ignored){}remote=null;}
            busy.set(false);pending.finish();
        }
    }
    private WidgetPlayback(){}
}
