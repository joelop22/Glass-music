package in.joel.glass;

import android.app.Activity;
import android.content.*;
import android.graphics.Bitmap;
import android.appwidget.AppWidgetManager;
import android.provider.Settings;
import java.util.concurrent.atomic.AtomicInteger;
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
    private boolean standbyWindow;
    private float standbyBrightness=-1f;
    private int batteryLevel=-1;
    private boolean charging;
    private final BroadcastReceiver powerReceiver=new BroadcastReceiver(){
        @Override public void onReceive(Context context,Intent intent){
            int level=intent.getIntExtra(android.os.BatteryManager.EXTRA_LEVEL,-1),scale=intent.getIntExtra(android.os.BatteryManager.EXTRA_SCALE,100);
            batteryLevel=level<0||scale<=0?-1:Math.min(100,Math.max(0,level*100/scale));
            charging=intent.getIntExtra(android.os.BatteryManager.EXTRA_PLUGGED,0)!=0;
            environment();
        }
    };
    private volatile long retryAfter;
    private final AtomicInteger accountEpoch=new AtomicInteger();
    private final Object accountLock=new Object();
    private final BroadcastReceiver mediaReceiver=new BroadcastReceiver(){
        @Override public void onReceive(Context context,Intent intent){if(remote==null)event("media",MediaState.read(MainActivity.this));}
    };
    private final BroadcastReceiver sleepReceiver=new BroadcastReceiver(){@Override public void onReceive(Context context,Intent intent){event("sleep",SleepTimerStore.publicState(MainActivity.this));}};
    private final List<String> pending = new ArrayList<>();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("glass", MODE_PRIVATE);
        wantRemote=prefs.getBoolean("playerEnabled",false);
        web = new WebView(this);
        web.setBackgroundColor(0xff050506);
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
                    if (!Arrays.asList("index.html","app.js","features.js","display-core.js","style.css","core.js","icons.js","demo.js","sleep-core.js","sleep.js").contains(name)) return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
                    try { return new WebResourceResponse(name.endsWith("js")?"application/javascript":name.endsWith("css")?"text/css":name.endsWith("png")?"image/png":"text/html", "UTF-8", getAssets().open(name)); }
                    catch(IOException e) { return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0])); }
                }
                return null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public void onPageFinished(WebView v, String url) {
                ready=true;
                for(String s : pending) web.evaluateJavascript(s,null);
                pending.clear(); settings(); event("resume",obj("status","ready")); handleOpenIntent(getIntent());
            }
        });
        // Size the renderer inside system bars instead of padding its viewport.
        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(getWindow(),false);
        android.widget.FrameLayout safeRoot=new android.widget.FrameLayout(this);
        safeRoot.setBackgroundColor(0xff050506);
        safeRoot.addView(web,new android.widget.FrameLayout.LayoutParams(-1,-1));
        setContentView(safeRoot);
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(safeRoot,(view,insets)->{
            int types=androidx.core.view.WindowInsetsCompat.Type.systemBars()|androidx.core.view.WindowInsetsCompat.Type.displayCutout();
            androidx.core.graphics.Insets safe=insets.getInsetsIgnoringVisibility(types);
            int breathing=(int)(4*getResources().getDisplayMetrics().density+.5f);
            view.setPadding(safe.left,safe.top+breathing,safe.right,safe.bottom);
            return new androidx.core.view.WindowInsetsCompat.Builder(insets).setInsets(types,androidx.core.graphics.Insets.NONE).setInsetsIgnoringVisibility(types,androidx.core.graphics.Insets.NONE).build();
        });
        androidx.core.view.ViewCompat.requestApplyInsets(safeRoot);
        applyRotation();
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::handleBack);
        web.loadUrl("https://glass.local/");
        callback(getIntent());
    }
    @Override protected void onStart() {
        super.onStart(); foreground=true;if(!SleepTimerService.running&&SleepTimerStore.read(this).optBoolean("active")){String token=SleepTimerStore.read(this).optString("token");SleepTimerService.cancel(this);SleepTimerStore.complete(this,token,"Sleep timer was interrupted. Start it again to pause music later.",true);}androidx.core.content.ContextCompat.registerReceiver(this,sleepReceiver,new IntentFilter(SleepTimerStore.ACTION),MediaState.PERMISSION,null,androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED);
        IntentFilter filter=new IntentFilter(MediaState.ACTION);
        androidx.core.content.ContextCompat.registerReceiver(this,mediaReceiver,filter,MediaState.PERMISSION,null,androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED);
        androidx.core.content.ContextCompat.registerReceiver(this,powerReceiver,new IntentFilter(Intent.ACTION_BATTERY_CHANGED),androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED);
        settings(); if(ready)event("resume",obj("status","ready"));
        if(wantRemote)connect(false);
    }
    @Override protected void onStop() { foreground=false;environment();setStandbyWindow(false);unregisterReceiver(powerReceiver);unregisterReceiver(mediaReceiver);unregisterReceiver(sleepReceiver); if(!connecting) disconnect(); super.onStop(); }
    @Override protected void onDestroy() { disconnect(); worker.shutdownNow(); web.removeJavascriptInterface("GlassNative"); web.destroy(); super.onDestroy(); }
    @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); setIntent(intent); callback(intent); if(ready)handleOpenIntent(intent); }

    @Override @SuppressWarnings("deprecation") public void onBackPressed(){handleBack();}
    private void handleBack(){
        web.evaluateJavascript("window.glassBack ? window.glassBack() : false",handled -> {if(!"true".equals(handled))finish();});
    }
    private void handleOpenIntent(Intent intent){
        if(intent==null)return;
        String target=intent.getStringExtra("glass.screen");
        if(target!=null){intent.removeExtra("glass.screen");event("navigate",obj("screen",target));}
    }
    private JSONObject obj(String... values) {
        JSONObject o=new JSONObject(); try { for(int i=0;i<values.length;i+=2)o.put(values[i],values[i+1]); } catch(JSONException ignored){} return o;
    }
    private void event(String type, Object value) {
        String script="window.glassEvent("+JSONObject.quote(type)+","+String.valueOf(value)+");";
        runOnUiThread(() -> { if(isDestroyed())return; if(ready) web.evaluateJavascript(script,null); else pending.add(script); });
    }
    private void error(String message) { event("error",obj("message",message)); }
    private void settings() { event("settings",obj("clientId",prefs.getString("clientId",""),"authorized",String.valueOf(!secret("refresh").isEmpty()),"fingerprint",fingerprint(),"packageName",getPackageName(),"syncEnabled",String.valueOf(prefs.getInt("scopeVersion",0)>=2))); event("preferences",DisplaySettings.read(this));event("sleep",SleepTimerStore.publicState(this));environment(); }
    @Override public void onConfigurationChanged(android.content.res.Configuration configuration){
        super.onConfigurationChanged(configuration);environment();
    }
    private void applyRotation(){
        // Portrait preference changes the player layout; other pages and StandBy can still rotate.
        int mode=android.content.pm.ActivityInfo.SCREEN_ORIENTATION_USER;
        if(getRequestedOrientation()!=mode)setRequestedOrientation(mode);
    }
    private void environment(){
        JSONObject data=new JSONObject();
        try{data.put("foreground",foreground).put("charging",charging).put("level",batteryLevel).put("landscape",getResources().getConfiguration().orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE);}catch(JSONException ignored){}
        event("environment",data);
    }
    private void setStandbyWindow(boolean enabled){
        enabled=enabled&&foreground;
        android.view.WindowManager.LayoutParams attributes=getWindow().getAttributes();
        if(enabled&&!standbyWindow){standbyBrightness=attributes.screenBrightness;getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);}
        if(!enabled&&standbyWindow){getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);attributes.screenBrightness=standbyBrightness;getWindow().setAttributes(attributes);}
        standbyWindow=enabled;
    }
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
        if(remote!=null) {PlayerConnection.clear(remote);SpotifyAppRemote.disconnect(remote);remote=null;}
        current=null; event("connection",obj("status","disconnected"));
    }
    private void connect(boolean prompt) {
        if(!foreground || connecting || (remote!=null && remote.isConnected()))return;
        String id=prefs.getString("clientId","");
        if(!id.matches("[a-fA-F0-9]{32}")){error("Add your Spotify Client ID in Settings first.");return;}
        try {getPackageManager().getPackageInfo("com.spotify.music",0);} catch(Exception e){error("Install Spotify and sign in on this phone first.");return;}
        wantRemote=true; prefs.edit().putBoolean("playerEnabled",true).apply(); connecting=true; final int generation=++connectionGeneration;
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
                connecting=false; remote=appRemote;PlayerConnection.remember(appRemote); event("connection",obj("status","connected"));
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
                                    MediaState.artwork(MainActivity.this,trackUri,bitmap);
                                    ByteArrayOutputStream out=new ByteArrayOutputStream(); bitmap.compress(Bitmap.CompressFormat.JPEG,85,out);
                                    event("artwork",obj("uri",trackUri,"image","data:image/jpeg;base64,"+Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP)));
                                }).setErrorCallback(e -> {});
                            }
                        }
                    } catch(JSONException ignored){}
                    MediaState.publish(MainActivity.this,data); event("player",data);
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
            String scope="app-remote-control playlist-read-private playlist-read-collaborative user-library-read user-library-modify playlist-modify-private playlist-modify-public user-read-recently-played user-read-playback-state user-modify-playback-state";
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
        final int epoch=accountEpoch.get();
        worker.execute(() -> {
            try {
                JSONObject token=request("https://accounts.spotify.com/api/token","POST","grant_type=authorization_code&code="+encode(code)+"&redirect_uri="+encode(REDIRECT)+"&client_id="+prefs.getString("clientId","")+"&code_verifier="+encode(verifier),null);
                synchronized(accountLock){if(epoch!=accountEpoch.get())return;saveToken(token);prefs.edit().putInt("scopeVersion",2).apply();}
                settings();event("authorized",obj("status","ready"));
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
        final int epoch=accountEpoch.get();
        final String clientId=prefs.getString("clientId","");
        String access=secret("access");
        if(!access.isEmpty()&&System.currentTimeMillis()<prefs.getLong("expires",0))return access;
        String refresh=secret("refresh");if(refresh.isEmpty())throw new IOException("Sign in to Spotify in Settings to enable search and playlists.");
        JSONObject refreshed=request("https://accounts.spotify.com/api/token","POST","grant_type=refresh_token&client_id="+clientId+"&refresh_token="+encode(refresh),null);
        synchronized(accountLock){if(epoch!=accountEpoch.get())throw new IOException("Spotify account changed. Please retry.");saveToken(refreshed);}
        return secret("access");
    }
    private static final class SpotifyHttpError extends IOException {
        final int status;
        SpotifyHttpError(int status,String message){super(message);this.status=status;}
    }
    private JSONObject request(String url,String method,String body,String access)throws Exception {
        return (JSONObject)http(url,method,body,access,"application/x-www-form-urlencoded");
    }
    private Object http(String url,String method,String body,String access,String contentType)throws Exception {
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setConnectTimeout(12000);c.setReadTimeout(18000);c.setInstanceFollowRedirects(false);c.setRequestMethod(method);
        try {
            if(access!=null)c.setRequestProperty("Authorization","Bearer "+access);
            if(body!=null){c.setDoOutput(true);c.setRequestProperty("Content-Type",contentType);try(OutputStream o=c.getOutputStream()){o.write(body.getBytes(StandardCharsets.UTF_8));}}
            int status=c.getResponseCode();
            if(status==401)throw new SpotifyHttpError(status,"Spotify session expired. Reconnect your account in Settings.");
            if(status==403)throw new SpotifyHttpError(status,"Spotify denied access. Enable Spotify sync in Settings; also check Dashboard user access and playlist ownership.");
            if(status==404)throw new SpotifyHttpError(status,"No active Spotify player or this item is unavailable. Open Spotify once, then reconnect.");
            if(status==429){
                int seconds=30;try{seconds=Integer.parseInt(c.getHeaderField("Retry-After"));}catch(Exception ignored){}
                seconds=Math.max(1,Math.min(seconds,3600));retryAfter=System.currentTimeMillis()+seconds*1000L;
                throw new SpotifyHttpError(status,"Spotify is busy. Retry after "+seconds+" seconds.");
            }
            if(status<200||status>=300)throw new SpotifyHttpError(status,"Spotify request failed ("+status+"). Reload and try again.");
            if(status==204)return new JSONObject();
            try(InputStream in=c.getInputStream()){
                ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buffer=new byte[4096];int n;
                while((n=in.read(buffer))!=-1){if(out.size()>8*1024*1024)throw new IOException("Spotify response was too large.");out.write(buffer,0,n);}
                String text=out.toString("UTF-8").trim();return text.isEmpty()?new JSONObject():new JSONTokener(text).nextValue();
            }
        } finally {c.disconnect();}
    }
    private Object spotify(SpotifyRequests.Request request)throws Exception {
        if(System.currentTimeMillis()<retryAfter)throw new IOException("Spotify rate limit is active. Waiting before retrying.");
        try{return http("https://api.spotify.com/v1"+request.path,request.method,request.body,token(),"application/json");}
        catch(SpotifyHttpError e){
            if(e.status!=401)throw e;
            prefs.edit().remove("expires").remove("access").apply();
            return http("https://api.spotify.com/v1"+request.path,request.method,request.body,token(),"application/json");
        }
    }
    public class Bridge {
        @JavascriptInterface public void configure(String id){runOnUiThread(() -> {
            if(!id.matches("[a-fA-F0-9]{32}")){error("Client ID should be 32 hexadecimal characters.");return;}
            if(!id.equals(prefs.getString("clientId",""))){wantRemote=false;SleepTimerService.cancel(MainActivity.this);disconnect();synchronized(accountLock){accountEpoch.incrementAndGet();prefs.edit().clear().putString("clientId",id).apply();}MediaState.clear(MainActivity.this);}
            settings();event("notice",obj("message","Client ID saved. You can now connect and sign in."));
        });}
        @JavascriptInterface public void copyFingerprint(){runOnUiThread(() -> {
            ClipboardManager clipboard=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
            if(clipboard!=null){clipboard.setPrimaryClip(ClipData.newPlainText("GLASS signing SHA-1",fingerprint()));event("notice",obj("message","SHA-1 copied."));}
        });}
        @JavascriptInterface public void connect(){runOnUiThread(() -> MainActivity.this.connect(true));}
        @JavascriptInterface public void authorize(){runOnUiThread(() -> MainActivity.this.authorize());}
        @JavascriptInterface public void logout(){runOnUiThread(() -> {wantRemote=false;SleepTimerService.cancel(MainActivity.this);disconnect();synchronized(accountLock){accountEpoch.incrementAndGet();String id=prefs.getString("clientId","");prefs.edit().clear().putString("clientId",id).apply();}MediaState.clear(MainActivity.this);settings();event("logout",obj("status","done"));});}
        @JavascriptInterface public void ready(){runOnUiThread(() -> {settings();event("media",MediaState.read(MainActivity.this));});}
        @JavascriptInterface public void displayOptions(String payload){
            if(payload==null||payload.length()>2048)return;
            runOnUiThread(() -> {
                try{DisplaySettings.update(MainActivity.this,new JSONObject(payload));applyRotation();GlassWidget.updateAll(MainActivity.this);event("preferences",DisplaySettings.read(MainActivity.this));}
                catch(Exception e){error("Could not save display settings.");}
            });
        }
        @JavascriptInterface public void sleepTimer(String action,String payload){
            if(payload==null||payload.length()>1024)return;
            runOnUiThread(()->{try{
                if("status".equals(action)){event("sleep",SleepTimerStore.publicState(MainActivity.this));return;}
                if("cancel".equals(action)){SleepTimerService.cancel(MainActivity.this);event("sleep",SleepTimerStore.publicState(MainActivity.this));return;}
                if("access".equals(action)){if(android.os.Build.VERSION.SDK_INT>=31)startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getPackageName())));return;}
                if(!"start".equals(action)||!foreground)return;
                JSONObject data=new JSONObject(payload);String mode=data.getString("mode");int minutes=0;
                if("duration".equals(mode)){Object value=data.get("minutes");if(!(value instanceof Number)||((Number)value).doubleValue()!=((Number)value).intValue())throw new IllegalArgumentException("Choose whole minutes.");minutes=((Number)value).intValue();SleepTimerPolicy.durationMs(minutes);}
                if(!prefs.getBoolean("playerEnabled",false))throw new IllegalStateException("Connect the Spotify player first.");
                SleepTimerService.start(MainActivity.this,mode,minutes,current!=null&&current.track!=null?current.track.uri:"");
                if(android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED&&!getSharedPreferences("glass.sleep",0).getBoolean("notificationAsked",false)){getSharedPreferences("glass.sleep",0).edit().putBoolean("notificationAsked",true).apply();requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},74);}
            }catch(Exception error){JSONObject status=SleepTimerStore.publicState(MainActivity.this);try{status.put("error",true).put("message",error.getMessage()==null?"Could not start sleep timer.":error.getMessage());}catch(JSONException ignored){}event("sleep",status);}});
        }
        @JavascriptInterface public void standbyWindow(boolean enabled){runOnUiThread(() -> setStandbyWindow(enabled));}
        @JavascriptInterface public void standbyDim(boolean dim){runOnUiThread(() -> {
            if(!standbyWindow)return;
            android.view.WindowManager.LayoutParams attributes=getWindow().getAttributes();
            attributes.screenBrightness=dim?.03f:standbyBrightness;getWindow().setAttributes(attributes);
        });}
        @JavascriptInterface public void screenSaverSettings(){runOnUiThread(() -> {
            try{startActivity(new Intent(Settings.ACTION_DREAM_SETTINGS));}
            catch(android.content.ActivityNotFoundException e){error("OriginOS does not expose screensaver settings on this phone. You can still use in-app StandBy.");}
        });}
        @JavascriptInterface public void systemMediaSettings(){runOnUiThread(() -> {
            startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,"com.spotify.music"));
        });}
        @JavascriptInterface public void pinWidget(String kind){runOnUiThread(() -> {
            AppWidgetManager manager=getSystemService(AppWidgetManager.class);
            if(manager!=null && manager.isRequestPinAppWidgetSupported()) {
                Class<?> widget="basic".equals(kind)?GlassWidget.Basic.class:"expanded".equals(kind)?GlassWidget.Expanded.class:GlassWidget.class;
                manager.requestPinAppWidget(new ComponentName(MainActivity.this,widget),null,null);
            } else error("Long-press your home screen, choose Widgets, then GLASS.");
        });}
        @JavascriptInterface public void library(String id,String action,String payload){
            if(id==null||!id.matches("[0-9]{1,10}")||payload==null||payload.length()>16000)return;
            final int epoch=accountEpoch.get();
            worker.execute(() -> {
                try {
                    if(epoch!=accountEpoch.get())return;
                    SpotifyRequests.Request request=SpotifyRequests.build(action,new JSONObject(payload));
                    Object data=spotify(request);
                    if(epoch!=accountEpoch.get())return;
                    JSONObject response=new JSONObject().put("id",id).put("data",data);event("response",response);
                }catch(Exception e){
                    if(epoch==accountEpoch.get()){
                        JSONObject failure=obj("id",id,"error",e instanceof IOException||e instanceof IllegalArgumentException?e.getMessage():"Could not process this Spotify request. Reload and try again.");
                        try{failure.put("retryAfterMs",Math.max(0,retryAfter-System.currentTimeMillis()));}catch(JSONException ignored){}
                        event("response",failure);
                    }
                }
            });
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
