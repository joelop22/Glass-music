package in.joel.glass;

import android.content.*;
import android.graphics.Bitmap;
import android.media.*;
import android.media.session.*;
import android.os.*;
import android.service.notification.*;
import org.json.*;
import java.util.*;

public final class SpotifyMediaListener extends NotificationListenerService {
    private MediaSessionManager manager;
    private MediaController controller;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final MediaSessionManager.OnActiveSessionsChangedListener sessions=this::choose;
    private final MediaController.Callback callback=new MediaController.Callback(){
        @Override public void onMetadataChanged(MediaMetadata metadata){publish();}
        @Override public void onPlaybackStateChanged(PlaybackState state){publish();}
        @Override public void onSessionDestroyed(){refresh();}
    };
    @Override public void onListenerConnected(){
        manager=getSystemService(MediaSessionManager.class);
        if(manager!=null){try{manager.addOnActiveSessionsChangedListener(sessions,SpotifyMediaAccess.listener(this),handler);}catch(SecurityException ignored){}}
        refresh();
    }
    @Override public void onNotificationPosted(StatusBarNotification notification){if(SpotifyMediaAccess.SPOTIFY.equals(notification.getPackageName()))refresh();}
    @Override public void onNotificationRemoved(StatusBarNotification notification){if(SpotifyMediaAccess.SPOTIFY.equals(notification.getPackageName()))refresh();}
    private void refresh(){
        try{choose(manager==null?Collections.emptyList():manager.getActiveSessions(SpotifyMediaAccess.listener(this)));}catch(SecurityException e){choose(Collections.emptyList());}
    }
    private void choose(List<MediaController> list){
        MediaController next=null;
        if(list!=null)for(MediaController candidate:list)if(SpotifyMediaAccess.SPOTIFY.equals(candidate.getPackageName())){next=candidate;break;}
        if(controller!=null&&next!=null&&controller.getSessionToken().equals(next.getSessionToken())){publish();return;}
        if(controller!=null)controller.unregisterCallback(callback);
        controller=next;
        if(controller!=null){controller.registerCallback(callback,handler);publish();}
        else {try{JSONObject data=MediaState.read(this);data.put("active",false).put("paused",true);MediaState.publish(this,data);}catch(JSONException ignored){}}
    }
    private void publish(){
        if(controller==null)return;
        MediaMetadata metadata=controller.getMetadata();PlaybackState state=controller.getPlaybackState();
        if(metadata==null)return;
        try {
            String uri=metadata.getString(MediaMetadata.METADATA_KEY_MEDIA_URI);
            if(uri==null)uri=metadata.getString(MediaMetadata.METADATA_KEY_MEDIA_ID);
            if(uri==null||!uri.matches("spotify:track:[A-Za-z0-9]{22}"))uri="";
            String title=metadata.getString(MediaMetadata.METADATA_KEY_TITLE),artist=metadata.getString(MediaMetadata.METADATA_KEY_ARTIST);
            JSONObject data=new JSONObject().put("title",title==null?"Spotify":title).put("artist",artist==null?"":artist).put("uri",uri).put("duration",metadata.getLong(MediaMetadata.METADATA_KEY_DURATION)).put("active",true).put("paused",state==null||state.getState()!=PlaybackState.STATE_PLAYING).put("position",state==null?0:state.getPosition());
            MediaState.publish(this,data);
            Bitmap art=metadata.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART);
            if(art==null)art=metadata.getBitmap(MediaMetadata.METADATA_KEY_ART);
            if(art!=null)MediaState.artwork(this,uri,art);
        }catch(JSONException ignored){}
    }
    @Override public void onListenerDisconnected(){detach();}
    @Override public void onDestroy(){detach();super.onDestroy();}
    private void detach(){if(controller!=null){controller.unregisterCallback(callback);controller=null;}if(manager!=null){manager.removeOnActiveSessionsChangedListener(sessions);manager=null;}}
}
