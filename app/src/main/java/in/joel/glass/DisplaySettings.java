package in.joel.glass;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.core.graphics.ColorUtils;
import org.json.JSONException;
import org.json.JSONObject;

/** Local display choices. Separate from account credentials and never sent to Spotify. */
final class DisplaySettings {
    private DisplaySettings(){}
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("glass.display",Context.MODE_PRIVATE);}
    static int hue(Context c){return prefs(c).getInt("hue",190);}
    static int accent(Context c){return ColorUtils.HSLToColor(new float[]{hue(c),.90f,.76f});}
    static boolean flag(Context c,String name,boolean fallback){return prefs(c).getBoolean(name,fallback);}
    static String rotation(Context c){return prefs(c).getString("rotation","auto");}
    static JSONObject read(Context c){
        JSONObject out=new JSONObject();
        try{
            out.put("configured",prefs(c).getBoolean("configured",false)).put("hue",hue(c)).put("rotation",rotation(c));
            out.put("reduceEffects",flag(c,"reduceEffects",false));
            out.put("standbyEnabled",flag(c,"standbyEnabled",false));
            out.put("nightDimming",flag(c,"nightDimming",true));
            out.put("clock24",flag(c,"clock24",true));
            out.put("screensaverMusic",flag(c,"screensaverMusic",false));
        }catch(JSONException ignored){}
        return out;
    }
    static void update(Context c,JSONObject value)throws JSONException{
        SharedPreferences.Editor edit=prefs(c).edit();
        if(value.has("hue")){
            Object raw=value.get("hue");
            if(!(raw instanceof Number))throw new IllegalArgumentException("Invalid accent colour.");
            double number=((Number)raw).doubleValue();int hue=(int)number;
            if(number!=hue||hue<0||hue>359)throw new IllegalArgumentException("Invalid accent colour.");
            edit.putInt("hue",hue);
        }
        if(value.has("rotation")){
            String rotation=value.getString("rotation");
            if(!rotation.equals("auto")&&!rotation.equals("portrait"))throw new IllegalArgumentException("Invalid rotation setting.");
            edit.putString("rotation",rotation);
        }
        for(String name:new String[]{"reduceEffects","standbyEnabled","nightDimming","clock24","screensaverMusic"}){
            if(value.has(name)){
                Object raw=value.get(name);
                if(!(raw instanceof Boolean))throw new IllegalArgumentException("Invalid display setting.");
                edit.putBoolean(name,(Boolean)raw);
            }
        }
        edit.putBoolean("configured",true).apply();
    }
}
