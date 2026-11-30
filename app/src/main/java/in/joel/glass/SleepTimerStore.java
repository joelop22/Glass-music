package in.joel.glass;

import android.app.AlarmManager;
import android.content.*;
import android.os.*;
import android.provider.Settings;
import org.json.*;

final class SleepTimerStore {
    static final String ACTION="in.joel.glass.SLEEP_CHANGED";
    private SleepTimerStore(){}
    static synchronized JSONObject read(Context c){try{return new JSONObject(c.getSharedPreferences("glass.sleep",0).getString("state","{}"));}catch(Exception ignored){return new JSONObject();}}
    static synchronized void write(Context c,JSONObject data){c.getSharedPreferences("glass.sleep",0).edit().putString("state",data.toString()).commit();changed(c);}
    static int boot(Context c){return Settings.Global.getInt(c.getContentResolver(),Settings.Global.BOOT_COUNT,-1);}
    static boolean canSchedule(Context c){AlarmManager manager=c.getSystemService(AlarmManager.class);return manager!=null&&(Build.VERSION.SDK_INT<31||manager.canScheduleExactAlarms());}
    static boolean accountMatches(Context c,JSONObject state){SharedPreferences p=c.getSharedPreferences("glass",0);return p.getBoolean("playerEnabled",false)&&p.getString("clientId","").equals(state.optString("client"))&&state.optInt("boot",-2)==boot(c);}
    static synchronized boolean complete(Context c,String token,String message,boolean error){
        JSONObject state=read(c);if(!token.equals(state.optString("token")))return false;
        try{state.put("active",false).put("message",message).put("error",error);write(c,state);}catch(JSONException ignored){}return true;
    }
    static JSONObject publicState(Context c){
        JSONObject state=read(c),out=new JSONObject();
        try{out.put("active",state.optBoolean("active")&&accountMatches(c,state)&&canSchedule(c)).put("mode",state.optString("mode","off")).put("canExact",canSchedule(c)).put("remainingMs",SleepTimerPolicy.remaining(state.optLong("deadline"),SystemClock.elapsedRealtime())).put("message",state.optString("message","")).put("error",state.optBoolean("error")).put("paused",state.optBoolean("paused",false));}catch(JSONException ignored){}
        return out;
    }
    static void changed(Context c){c.sendBroadcast(new Intent(ACTION).setPackage(c.getPackageName()),MediaState.PERMISSION);}
}
