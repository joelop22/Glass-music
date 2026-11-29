package in.joel.glass;

import android.content.*;
import android.graphics.*;
import android.os.SystemClock;
import org.json.*;
import java.io.*;

/** A current-playback snapshot only. Does not calculate listening history or minutes. */
final class MediaState {
    static final String ACTION="in.joel.glass.MEDIA_CHANGED";
    static final String PERMISSION="in.joel.glass.permission.INTERNAL";
    private MediaState(){}
    static synchronized JSONObject read(Context c){
        try{return new JSONObject(c.getSharedPreferences("glass.media",0).getString("state","{}"));}catch(Exception e){return new JSONObject();}
    }
    static synchronized void publish(Context c,JSONObject data){
        try {
            JSONObject copy=new JSONObject(data.toString());copy.put("observedAt",SystemClock.elapsedRealtime());
            JSONObject old=read(c);
            if(!old.optString("uri","").equals(copy.optString("uri","")) || !old.optString("title","").equals(copy.optString("title","")))new File(c.getFilesDir(),"widget-cover.jpg").delete();
            c.getSharedPreferences("glass.media",0).edit().putString("state",copy.toString()).apply();
            notifyChange(c);
        }catch(Exception ignored){}
    }
    static synchronized void artwork(Context c,String uri,Bitmap image){
        if(!read(c).optString("uri","").equals(uri)||image==null)return;
        try {
            int max=Math.max(image.getWidth(),image.getHeight());float scale=Math.min(1f,256f/max);
            Bitmap small=Bitmap.createScaledBitmap(image,Math.max(1,(int)(image.getWidth()*scale)),Math.max(1,(int)(image.getHeight()*scale)),true);
            File temp=new File(c.getFilesDir(),"widget-cover.tmp");
            try(FileOutputStream out=new FileOutputStream(temp)){small.compress(Bitmap.CompressFormat.JPEG,85,out);}
            if(!temp.renameTo(new File(c.getFilesDir(),"widget-cover.jpg")))temp.delete();
            notifyChange(c);
        }catch(Exception ignored){}
    }
    static Bitmap artwork(Context c){return BitmapFactory.decodeFile(new File(c.getFilesDir(),"widget-cover.jpg").getAbsolutePath());}
    static void notifyChange(Context c){
        GlassWidget.updateAll(c);
        c.sendBroadcast(new Intent(ACTION).setPackage(c.getPackageName()),PERMISSION);
    }
    static synchronized void clear(Context c){c.getSharedPreferences("glass.media",0).edit().clear().apply();new File(c.getFilesDir(),"widget-cover.jpg").delete();notifyChange(c);}
}
