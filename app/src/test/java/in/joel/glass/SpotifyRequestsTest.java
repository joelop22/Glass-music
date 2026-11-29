package in.joel.glass;
import org.junit.Test;
import org.json.*;
import static org.junit.Assert.*;
public class SpotifyRequestsTest {
    private static final String ID="1234567890123456789012",URI="spotify:track:"+ID;
    @Test public void rejectsPathInjection()throws Exception {
        for(String id:new String[]{"../../me","123?fields=token",ID+"/items","https://evil.test"}) {
            try{SpotifyRequests.build("playlistItems",new JSONObject().put("id",id));fail("Accepted an unsafe ID");}catch(IllegalArgumentException expected){}
        }
    }
    @Test public void newPlaylistsArePrivateByDefault()throws Exception {
        SpotifyRequests.Request r=SpotifyRequests.build("createPlaylist",new JSONObject().put("name","My music"));
        assertEquals("POST",r.method);assertEquals("/me/playlists",r.path);assertFalse(new JSONObject(r.body).getBoolean("public"));
    }
    @Test public void deletionUsesDocumentedUriAndSnapshot()throws Exception {
        JSONObject p=new JSONObject().put("id",ID).put("uri",URI).put("position",7).put("snapshot","version123");
        JSONObject b=new JSONObject(SpotifyRequests.build("removeItem",p).body);
        assertEquals(URI,b.getJSONArray("items").getJSONObject(0).getString("uri"));
        assertFalse(b.getJSONArray("items").getJSONObject(0).has("positions"));
        assertEquals("version123",b.getString("snapshot_id"));
        p.remove("snapshot");
        try{SpotifyRequests.build("removeItem",p);fail("Missing snapshot accepted");}catch(JSONException expected){}
    }
    @Test public void reorderUsesSpotifyInsertionSemantics()throws Exception {
        JSONObject p=new JSONObject().put("id",ID).put("from",2).put("to",3).put("snapshot","v1");
        assertEquals(4,new JSONObject(SpotifyRequests.build("moveItem",p).body).getInt("insert_before"));
        p.put("to",1);assertEquals(1,new JSONObject(SpotifyRequests.build("moveItem",p).body).getInt("insert_before"));
    }
    @Test public void queryCannotChangeSearchParameters()throws Exception {
        String path=SpotifyRequests.build("search",new JSONObject().put("query","മഴ &type=artist")).path;
        assertTrue(path.contains("%26type%3Dartist"));assertFalse(path.contains("&type=artist"));
    }
    @Test public void mutationRequiresPlayableTrack()throws Exception {
        for(String uri:new String[]{"spotify:local:x","https://evil.test", "spotify:playlist:"+ID}){
            try{SpotifyRequests.build("like",new JSONObject().put("uri",uri));fail();}catch(IllegalArgumentException expected){}
        }
    }
    @Test public void recentPlaybackUsesTheSelectedSongWhenPositionIsUnknown()throws Exception {
        JSONObject b=new JSONObject(SpotifyRequests.build("playContext",new JSONObject().put("context","spotify:playlist:"+ID).put("uri",URI)).body);
        assertEquals(URI,b.getJSONObject("offset").getString("uri"));assertFalse(b.getJSONObject("offset").has("position"));
    }
    @Test public void playlistPlaybackPreservesContext()throws Exception {
        JSONObject b=new JSONObject(SpotifyRequests.build("playContext",new JSONObject().put("context","spotify:playlist:"+ID).put("position",8)).body);
        assertEquals("spotify:playlist:"+ID,b.getString("context_uri"));assertEquals(8,b.getJSONObject("offset").getInt("position"));
    }
}
