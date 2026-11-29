package in.joel.glass;

import android.content.*;
import android.media.*;
import android.media.session.*;
import android.os.Bundle;
import android.provider.Settings;
import java.util.*;

/** Reads and controls only Spotify's real system media session, after explicit user access. */
final class SpotifyMediaAccess {
    static final String SPOTIFY="com.spotify.music";
    private SpotifyMediaAccess(){}
    static ComponentName listener(Context c){return new ComponentName(c,SpotifyMediaListener.class);}
    static boolean enabled(Context c){
        String setting=Settings.Secure.getString(c.getContentResolver(),"enabled_notification_listeners");
        if(setting==null)return false;
        for(String entry:setting.split(":")){ComponentName component=ComponentName.unflattenFromString(entry);if(listener(c).equals(component))return true;}
        return false;
    }
    static MediaController controller(Context c){
        if(!enabled(c))return null;
        try {
            MediaSessionManager manager=c.getSystemService(MediaSessionManager.class);
            if(manager!=null)for(MediaController controller:manager.getActiveSessions(listener(c)))if(SPOTIFY.equals(controller.getPackageName()))return controller;
        }catch(SecurityException ignored){}
        return null;
    }
    static boolean dispatch(Context c,String action,String value){
        MediaController controller=controller(c);if(controller==null)return false;
        MediaController.TransportControls controls=controller.getTransportControls();
        PlaybackState state=controller.getPlaybackState();
        try {
            switch(action){
                case "toggle":if(state!=null&&state.getState()==PlaybackState.STATE_PLAYING)controls.pause();else controls.play();break;
                case "next":controls.skipToNext();break;
                case "previous":controls.skipToPrevious();break;
                case "seek":controls.seekTo(Math.max(0,Long.parseLong(value)));break;
                case "play":SpotifyRequests.track(value);controls.playFromUri(android.net.Uri.parse(value),new Bundle());break;
                default:return false;
            }
            return true;
        }catch(Exception e){return false;}
    }
}
