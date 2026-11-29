package in.joel.glass;

import org.json.*;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/** Builds a closed set of Spotify requests. No caller-supplied URLs or methods. */
public final class SpotifyRequests {
    public static final class Request {
        public final String method, path, body;
        Request(String method,String path,JSONObject body){this.method=method;this.path=path;this.body=body==null?null:body.toString();}
    }
    private SpotifyRequests() {}
    public static String id(String value){if(value==null||!value.matches("[A-Za-z0-9]{22}"))throw new IllegalArgumentException("Invalid Spotify item ID.");return value;}
    public static String track(String value){if(value==null||!value.matches("spotify:track:[A-Za-z0-9]{22}"))throw new IllegalArgumentException("Select a playable Spotify song.");return value;}
    private static String enc(String value){try{return URLEncoder.encode(value,StandardCharsets.UTF_8.name());}catch(Exception e){throw new IllegalArgumentException("Invalid text.");}}
    private static int offset(JSONObject p){int v=p.optInt("offset",0);if(v<0||v>100000)throw new IllegalArgumentException("Invalid page.");return v;}
    private static int position(JSONObject p,String key)throws JSONException{int v=p.getInt(key);if(v<0||v>100000)throw new IllegalArgumentException("Invalid song position.");return v;}
    private static String name(JSONObject p)throws JSONException{String v=p.getString("name").trim();if(v.isEmpty()||v.length()>100)throw new IllegalArgumentException("Use a playlist name of 1–100 characters.");return v;}
    private static String snapshot(JSONObject p)throws JSONException{String s=p.getString("snapshot");if(!s.matches("[A-Za-z0-9+/=_-]{1,256}"))throw new IllegalArgumentException("Reload this playlist before changing songs.");return s;}
    private static Request get(String path){return new Request("GET",path,null);}
    public static Request build(String action,JSONObject p)throws JSONException {
        String path,uri;JSONObject b;
        switch(action){
            case "profile":return get("/me");
            case "liked":return get("/me/tracks?limit=20&offset="+offset(p));
            case "albums":return get("/me/albums?limit=20&offset="+offset(p));
            case "playlists":return get("/me/playlists?limit=20&offset="+offset(p));
            case "playlist":return get("/playlists/"+id(p.getString("id")));
            case "playlistItems":return get("/playlists/"+id(p.getString("id"))+"/items?limit=20&offset="+offset(p));
            case "recent":return get("/me/player/recently-played?limit=20");
            case "search":
                String type=p.optString("type","track"),q=p.getString("query").trim();
                if(!type.matches("track|album|artist")||q.isEmpty()||q.length()>180)throw new IllegalArgumentException("Enter a song, album or artist to search.");
                return get("/search?type="+type+"&limit=10&offset="+offset(p)+"&q="+enc(q));
            case "album":return get("/albums/"+id(p.getString("id")));
            case "albumTracks":return get("/albums/"+id(p.getString("id"))+"/tracks?limit=20&offset="+offset(p));
            case "artistAlbums":return get("/artists/"+id(p.getString("id"))+"/albums?limit=20&offset="+offset(p));
            case "contains":return get("/me/library/contains?uris="+enc(track(p.getString("uri"))));
            case "like":case "unlike":
                return new Request(action.equals("like")?"PUT":"DELETE","/me/library?uris="+enc(track(p.getString("uri"))),null);
            case "createPlaylist":
                String description=p.optString("description","Created with GLASS").trim();if(description.length()>300)throw new IllegalArgumentException("Use a description up to 300 characters.");
                b=new JSONObject().put("name",name(p)).put("public",p.optBoolean("public",false)).put("description",description);
                return new Request("POST","/me/playlists",b);
            case "renamePlaylist":return new Request("PUT","/playlists/"+id(p.getString("id")),new JSONObject().put("name",name(p)));
            case "addItem":
                path="/playlists/"+id(p.getString("id"))+"/items";
                return new Request("POST",path,new JSONObject().put("uris",new JSONArray().put(track(p.getString("uri")))));
            case "removeItem":
                path="/playlists/"+id(p.getString("id"))+"/items";
                b=new JSONObject().put("items",new JSONArray().put(new JSONObject().put("uri",track(p.getString("uri"))))).put("snapshot_id",snapshot(p));
                return new Request("DELETE",path,b);
            case "moveItem":
                int from=position(p,"from"),to=position(p,"to");
                b=new JSONObject().put("range_start",from).put("range_length",1).put("insert_before",to>from?to+1:to).put("snapshot_id",snapshot(p));
                return new Request("PUT","/playlists/"+id(p.getString("id"))+"/items",b);
            case "queue":return get("/me/player/queue");
            case "enqueue":return new Request("POST","/me/player/queue?uri="+enc(track(p.getString("uri"))),null);
            case "devices":return get("/me/player/devices");
            case "transfer":
                String device=p.getString("device");if(!device.matches("[A-Za-z0-9_-]{1,128}"))throw new IllegalArgumentException("Choose an available Spotify device.");
                return new Request("PUT","/me/player",new JSONObject().put("device_ids",new JSONArray().put(device)).put("play",p.optBoolean("play",false)));
            case "current":return get("/me/player");
            case "playContext":
                uri=p.getString("context");if(!uri.matches("spotify:(playlist|album):[A-Za-z0-9]{22}"))throw new IllegalArgumentException("Select an album or playlist.");
                JSONObject offset=p.has("uri")?new JSONObject().put("uri",track(p.getString("uri"))):new JSONObject().put("position",position(p,"position"));
                b=new JSONObject().put("context_uri",uri).put("offset",offset);
                return new Request("PUT","/me/player/play",b);
            default:throw new IllegalArgumentException("Unsupported Spotify operation.");
        }
    }
}
