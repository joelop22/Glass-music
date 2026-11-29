package in.joel.glass;

import android.app.Activity;
import android.content.*;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.webkit.*;
import com.spotify.android.appremote.api.*;
import com.spotify.protocol.client.Subscription;
import com.spotify.protocol.types.PlayerState;
import com.spotify.protocol.types.Repeat;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

public class MainActivity extends Activity {
    private static final String REDIRECT = "glassmusic://callback";
    private WebView web;
    private SharedPreferences prefs;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private SpotifyAppRemote remote;
    private Subscription<PlayerState> subscription;
    private PlayerState current;
    private boolean ready, foreground, connecting, wantRemote;
    private int connectionGeneration;
    private final List<String> pending = new ArrayList<>();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("glass", MODE_PRIVATE);
        web = new WebView(this);
        web.setBackgroundColor(0xff0a1018);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new Bridge(), "GlassNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u=r.getUrl();
                if ("glass.local".equals(u.getHost()) && "https".equals(u.getScheme())) {
                    String name=u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
                    if (!Arrays.asList("index.html","app.js","style.css","core.js").contains(name)) return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
                    try { return new WebResourceResponse(name.endsWith("js")?"application/javascript":name.endsWith("css")?"text/css":"text/html", "UTF-8", getAssets().open(name)); }
                    catch(IOException e) { return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0])); }
                }
                return null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public void onPageFinished(WebView v, String url) {
                ready=true;
                for(String s : pending) web.evaluateJavascript(s,null);
                pending.clear(); settings();
            }
        });
        setContentView(web);
        web.setOnApplyWindowInsetsListener((v, insets) -> { v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom()); return insets.consumeSystemWindowInsets(); });
        web.loadUrl("https://glass.local/");
        callback(getIntent());
    }
    @Override protected void onStart() { super.onStart(); foreground=true; if(wantRemote) connect(false); }
    @Override protected void onStop() { foreground=false; if(!connecting) disconnect(); super.onStop(); }
    @Override protected void onDestroy() { disconnect(); worker.shutdownNow(); web.removeJavascriptInterface("GlassNative"); web.destroy(); super.onDestroy(); }
    @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); setIntent(intent); callback(intent); }

    private JSONObject obj(String... values) {
        JSONObject o=new JSONObject(); try { for(int i=0;i<values.length;i+=2)o.put(values[i],values[i+1]); } catch(JSONException ignored){} return o;
    }
    private void event(String type, Object value) {
        String script="window.glassEvent("+JSONObject.quote(type)+","+String.valueOf(value)+");";
        runOnUiThread(() -> { if(isDestroyed())return; if(ready) web.evaluateJavascript(script,null); else pending.add(script); });
    }
    private void error(String message) { event("error",obj("message",message)); }
    private void settings() { event("settings",obj("clientId",prefs.getString("clientId",""),"authorized",String.valueOf(!secret("refresh").isEmpty()),"fingerprint",fingerprint(),"packageName",getPackageName())); }
    @SuppressWarnings("deprecation")
    private String fingerprint() {
        try {
            Signature[] signatures;
            if(Build.VERSION.SDK_INT >= 28) {
                android.content.pm.PackageInfo info=getPackageManager().getPackageInfo(getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES);
                signatures=info.signingInfo.getApkContentsSigners();
            } else {
                signatures=getPackageManager().getPackageInfo(getPackageName(),PackageManager.GET_SIGNATURES).signatures;
            }
            byte[] digest=MessageDigest.getInstance("SHA-1").digest(signatures[0].toByteArray());
            StringBuilder result=new StringBuilder();
            for(byte b:digest) {if(result.length()>0)result.append(":");result.append(String.format(Locale.US,"%02X",b & 0xff));}
            return result.toString();
        } catch(Exception e) {return "Unavailable"; }
    }
    private void playerFailure(Throwable failure) {
        // Only report exception names and recognised codes; SDK messages may contain credentials.
        StringBuilder types=new StringBuilder();
        boolean serviceUnavailable=false;
        Throwable cause=failure;
        for(int i=0;cause!=null && i<5;i++,cause=cause.getCause()) {
            String name=cause.getClass().getSimpleName().replaceAll("[^A-Za-z0-9_$]","");
            if(types.length()>0)types.append(" / ");
            types.append(name);
            String message=cause.getMessage();
            if(message!=null && message.contains("AUTHENTICATION_SERVICE_UNAVAILABLE"))serviceUnavailable=true;
        }
        String code=types.length()==0?"UnknownConnectionError":types.toString();
        String help="Check this installation's SHA-1 and package in Spotify Dashboard. Also check your Spotify account is allowed to use the development app.";
        if(code.contains("NotLoggedIn"))help="Open Spotify and sign in, then return and tap Connect player.";
        else if(code.contains("OfflineMode"))help="Turn off Offline mode in Spotify and check your internet connection.";
        else if(code.contains("CouldNotFindSpotifyApp") || code.contains("UnsupportedFeatureVersion"))help="Update the official Spotify app from Google Play, open it once, then reconnect.";
        else if(serviceUnavailable) {code+=" / AUTHENTICATION_SERVICE_UNAVAILABLE";help="Spotify's sign-in service is unavailable. Complete Sign in for search & playlists, then reconnect. If it persists, send this error code.";}
        else if(code.contains("UserNotAuthorized"))help="Spotify has not authorised this player connection. Check the package, displayed SHA-1 and Users/Access in Dashboard; then sign in for search & playlists and reconnect.";
        else if(code.contains("TimeoutException"))help="Spotify did not respond in time. Open Spotify, play a song briefly, return and reconnect.";
        event("playerError",obj("code",code,"message",help));
        error("Player connection failed: "+code+". See Settings for details.");
    }
    private void disconnect() {
        connectionGeneration++; connecting=false;
        if(subscription!=null) {subscription.cancel();subscription=null;}
        if(remote!=null) {SpotifyAppRemote.disconnect(remote);remote=null;}
        current=null; event("connection",obj("status","disconnected"));
    }
    private void connect(boolean prompt) {
        if(!foreground || connecting || (remote!=null && remote.isConnected()))return;
        String id=prefs.getString("clientId","");
        if(!id.matches("[a-fA-F0-9]{32}")){error("Add your Spotify Client ID in Settings first.");return;}
        try {getPackageManager().getPackageInfo("com.spotify.music",0);} catch(Exception e){error("Install Spotify and sign in on this phone first.");return;}
        wantRemote=true; connecting=true; final int generation=++connectionGeneration;
        event("connection",obj("status","connecting"));
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if(generation==connectionGeneration && connecting) {
                disconnect();
                playerFailure(new TimeoutException("Connection timed out"));
            }
        },45000);
        ConnectionParams params=new ConnectionParams.Builder(id).setRedirectUri(REDIRECT).showAuthView(prompt).build();
        SpotifyAppRemote.connect(this, params, new Connector.ConnectionListener(){
            public void onConnected(SpotifyAppRemote appRemote){
                if(generation!=connectionGeneration || isDestroyed()){SpotifyAppRemote.disconnect(appRemote);return;}
                connecting=false; remote=appRemote; event("connection",obj("status","connected"));
                // A Spotify approval Activity can briefly cover GLASS while connection completes.
                if(!foreground) new Handler(Looper.getMainLooper()).postDelayed(() -> {
                    if(generation==connectionGeneration && !foreground)disconnect();
                },10000);
                subscription=remote.getPlayerApi().subscribeToPlayerState();
                subscription.setEventCallback(s -> {
                    String old=current==null||current.track==null?"":current.track.uri;
                    current=s; JSONObject data=new JSONObject();
                    try {
                        data.put("paused",s.isPaused).put("position",s.playbackPosition);
                        data.put("shuffle",s.playbackOptions.isShuffling).put("repeat",s.playbackOptions.repeatMode == Repeat.ONE ? 2 : s.playbackOptions.repeatMode == Repeat.ALL ? 1 : 0);
                        if(s.track!=null) {
                            data.put("title",s.track.name).put("artist",s.track.artist.name).put("uri",s.track.uri).put("duration",s.track.duration);
                            if(!old.equals(s.track.uri)) {
                                final String trackUri=s.track.uri;
                                remote.getImagesApi().getImage(s.track.imageUri).setResultCallback(bitmap -> {
                                    if(current==null||current.track==null||!trackUri.equals(current.track.uri))return;
                                    ByteArrayOutputStream out=new ByteArrayOutputStream(); bitmap.compress(Bitmap.CompressFormat.JPEG,85,out);
                                    event("artwork",obj("uri",trackUri,"image","data:image/jpeg;base64,"+Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP)));
                                }).setErrorCallback(e -> {});
                            }
                        }
                    } catch(JSONException ignored){}
                    event("player",data);
                });
                subscription.setErrorCallback(e -> error("Spotify player connection failed. Reconnect in Settings."));
            }
            public void onFailure(Throwable e){if(generation!=connectionGeneration || isDestroyed())return;connecting=false;event("connection",obj("status","disconnected"));playerFailure(e);}
        });
    }
    private String random() {byte[] b=new byte[32];new SecureRandom().nextBytes(b);return Base64.encodeToString(b,Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);}
    private String encode(String s){return Uri.encode(s);}
    private void authorize() {
        String id=prefs.getString("clientId","");
        if(!id.matches("[a-fA-F0-9]{32}")){error("Add your Client ID first.");return;}
        try {
            String verifier=random(), state=random();
            String challenge=Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)),Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);
            prefs.edit().putString("verifier",verifier).putString("state",state).putLong("authStarted",System.currentTimeMillis()).apply();
            String scope="app-remote-control playlist-read-private playlist-read-collaborative";
            startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://accounts.spotify.com/authorize?response_type=code&client_id="+id+"&redirect_uri="+encode(REDIRECT)+"&code_challenge_method=S256&code_challenge="+challenge+"&state="+state+"&scope="+encode(scope))));
        } catch(Exception e){error("Could not open Spotify sign-in.");}
    }
    private void callback(Intent intent) {
        Uri u=intent==null?null:intent.getData();
        if(u==null||!"glassmusic".equals(u.getScheme())||!"callback".equals(u.getHost()))return;
        intent.setData(null);
        String expected=prefs.getString("state",""), received=u.getQueryParameter("state"), verifier=prefs.getString("verifier","");
        long started=prefs.getLong("authStarted",0);
        prefs.edit().remove("state").remove("verifier").remove("authStarted").apply();
        if(expected.isEmpty()||!expected.equals(received)||verifier.isEmpty()||System.currentTimeMillis()-started>600000){error("Sign-in expired or could not be verified. Please sign in again.");return;}
        String code=u.getQueryParameter("code");
        if(code==null){error("Spotify sign-in was cancelled or denied.");return;}
        worker.execute(() -> {
            try {
                JSONObject token=request("https://accounts.spotify.com/api/token","POST","grant_type=authorization_code&code="+encode(code)+"&redirect_uri="+encode(REDIRECT)+"&client_id="+prefs.getString("clientId","")+"&code_verifier="+encode(verifier),null);
                saveToken(token);settings();event("authorized",obj("status","ready"));
                runOnUiThread(() -> connect(true));
            } catch(Exception e){error("Spotify sign-in failed. Verify the redirect URI in your Dashboard and try again.");}
        });
    }
    private javax.crypto.SecretKey key() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(!ks.containsAlias("glass.tokens")) {
            KeyGenerator g=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
            g.init(new KeyGenParameterSpec.Builder("glass.tokens",KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());g.generateKey();
        }
        return (javax.crypto.SecretKey)ks.getKey("glass.tokens",null);
    }
    private String secret(String name) {
        try {
            String stored=prefs.getString(name,"");if(stored.isEmpty())return "";
            String[] parts=stored.split(":");Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));
            return new String(c.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
        } catch(Exception e){return "";}
    }
    private void secret(String name,String value) throws Exception {
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
        prefs.edit().putString(name,Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(value.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP)).apply();
    }
    private void saveToken(JSONObject t) throws Exception {
        secret("access",t.getString("access_token"));
        if(t.has("refresh_token"))secret("refresh",t.getString("refresh_token"));
        prefs.edit().putLong("expires",System.currentTimeMillis()+t.optLong("expires_in",3600)*1000-60000).apply();
    }
    private String token() throws Exception {
        String access=secret("access");
        if(!access.isEmpty()&&System.currentTimeMillis()<prefs.getLong("expires",0))return access;
        String refresh=secret("refresh");if(refresh.isEmpty())throw new IOException("Sign in to Spotify in Settings to enable search and playlists.");
        saveToken(request("https://accounts.spotify.com/api/token","POST","grant_type=refresh_token&client_id="+prefs.getString("clientId","")+"&refresh_token="+encode(refresh),null));
        return secret("access");
    }
    private JSONObject request(String url,String method,String body,String access) throws Exception {
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setConnectTimeout(15000);c.setReadTimeout(20000);c.setInstanceFollowRedirects(false);c.setRequestMethod(method);
        try {
            if(access!=null)c.setRequestProperty("Authorization","Bearer "+access);
            if(body!=null){c.setDoOutput(true);c.setRequestProperty("Content-Type","application/x-www-form-urlencoded");try(OutputStream o=c.getOutputStream()){o.write(body.getBytes(StandardCharsets.UTF_8));}}
            int status=c.getResponseCode();
            if(status==401){prefs.edit().remove("access").remove("expires").apply();throw new IOException("Spotify session expired. Try again or sign in again in Settings.");}
            if(status==403)throw new IOException("Spotify denied this request. Check Dashboard access and scopes. Some playlists are unavailable to development apps.");
            if(status==429)throw new IOException("Spotify rate limit reached. Try again after "+c.getHeaderField("Retry-After")+" seconds.");
            if(status<200||status>=300)throw new IOException("Spotify request failed ("+status+"). Try again.");
            try(InputStream in=c.getInputStream()){ByteArrayOutputStream out=new ByteArrayOutputStream(); byte[] buffer=new byte[4096]; int n; while((n=in.read(buffer))!=-1)out.write(buffer,0,n); return new JSONObject(out.toString("UTF-8"));}
        } finally {c.disconnect();}
    }
    public class Bridge {
        @JavascriptInterface public void configure(String id){runOnUiThread(() -> {
            if(!id.matches("[a-fA-F0-9]{32}")){error("Client ID should be 32 hexadecimal characters.");return;}
            if(!id.equals(prefs.getString("clientId",""))){disconnect();prefs.edit().clear().putString("clientId",id).apply();}
            settings();event("notice",obj("message","Client ID saved. You can now connect and sign in."));
        });}
        @JavascriptInterface public void copyFingerprint(){runOnUiThread(() -> {
            ClipboardManager clipboard=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
            if(clipboard!=null){clipboard.setPrimaryClip(ClipData.newPlainText("GLASS signing SHA-1",fingerprint()));event("notice",obj("message","SHA-1 copied."));}
        });}
        @JavascriptInterface public void connect(){runOnUiThread(() -> MainActivity.this.connect(true));}
        @JavascriptInterface public void authorize(){runOnUiThread(() -> MainActivity.this.authorize());}
        @JavascriptInterface public void logout(){runOnUiThread(() -> {wantRemote=false;disconnect();String id=prefs.getString("clientId","");prefs.edit().clear().putString("clientId",id).apply();settings();event("logout",obj("status","done"));});}
        @JavascriptInterface public void api(String id,String path){
            if(!path.matches("/search\\?type=track&limit=10&q=[A-Za-z0-9%_.~!()*'=-]+") && !path.matches("/me/playlists\\?limit=20&offset=[0-9]{1,5}") && !path.matches("/playlists/[A-Za-z0-9]{22}/items\\?limit=20&offset=[0-9]{1,5}")){event("response",obj("id",id,"error","Unsupported request."));return;}
            worker.execute(() -> {try {JSONObject data=request("https://api.spotify.com/v1"+path,"GET",null,token());JSONObject r=new JSONObject();r.put("id",id).put("data",data);event("response",r);}catch(Exception e){event("response",obj("id",id,"error",e instanceof IOException?e.getMessage():"Network request failed. Check your connection."));}});
        }
        @JavascriptInterface public void command(String action,String value){runOnUiThread(() -> {
            if(remote==null||!remote.isConnected()){error("Connect to Spotify in Settings first.");return;}
            try {
                switch(action){
                    case "play": if(!value.matches("spotify:(track|album|playlist|artist):[A-Za-z0-9]{22}")){error("Use a valid Spotify song, album or playlist link.");return;} remote.getPlayerApi().play(value).setErrorCallback(e -> error("Spotify could not play this item."));break;
                    case "toggle": if(current!=null&& !current.isPaused)remote.getPlayerApi().pause().setErrorCallback(e -> error("Could not pause."));else remote.getPlayerApi().resume().setErrorCallback(e -> error("Could not resume."));break;
                    case "next":remote.getPlayerApi().skipNext().setErrorCallback(e -> error("Could not skip."));break;
                    case "previous":remote.getPlayerApi().skipPrevious().setErrorCallback(e -> error("Could not go back."));break;
                    case "seek":if(current!=null&&current.track!=null)remote.getPlayerApi().seekTo(Math.max(0,Math.min(Long.parseLong(value),current.track.duration))).setErrorCallback(e -> error("Seeking unavailable."));break;
                    case "shuffle":remote.getPlayerApi().setShuffle(Boolean.parseBoolean(value)).setErrorCallback(e -> error("Shuffle unavailable."));break;
                    case "repeat":remote.getPlayerApi().setRepeat("2".equals(value) ? Repeat.ONE : "1".equals(value) ? Repeat.ALL : Repeat.OFF).setErrorCallback(e -> error("Repeat unavailable."));break;
                }
            }catch(Exception e){error("Playback command failed. Reconnect and try again.");}
        });}
    }
}
