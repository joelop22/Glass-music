package in.joel.glass;
import java.lang.ref.WeakReference;
import com.spotify.android.appremote.api.SpotifyAppRemote;
/** Reuse a visible player's connection without keeping its Activity alive. */
final class PlayerConnection {
    private static WeakReference<SpotifyAppRemote> current=new WeakReference<>(null);
    static synchronized void remember(SpotifyAppRemote remote){current=new WeakReference<>(remote);}
    static synchronized void clear(SpotifyAppRemote remote){if(current.get()==remote)current.clear();}
    static synchronized SpotifyAppRemote available(){SpotifyAppRemote remote=current.get();return remote!=null&&remote.isConnected()?remote:null;}
    private PlayerConnection(){}
}
