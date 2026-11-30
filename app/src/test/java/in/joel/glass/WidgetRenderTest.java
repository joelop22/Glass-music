package in.joel.glass;
import android.app.PendingIntent;
import android.content.*;
import android.content.res.Configuration;
import android.graphics.*;
import android.util.SizeF;
import android.view.*;
import android.widget.*;
import java.io.*;
import org.json.JSONObject;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35,qualifiers="mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class WidgetRenderTest {
 private Context context;
 @Before public void setup(){context=RuntimeEnvironment.getApplication();}
 private Bitmap cover(){Bitmap b=Bitmap.createBitmap(160,160,Bitmap.Config.ARGB_8888);Canvas c=new Canvas(b);Paint p=new Paint();p.setShader(new LinearGradient(0,0,160,160,new int[]{0xff8f3d1a,0xffeaa560,0xff281b18},null,Shader.TileMode.CLAMP));c.drawRect(0,0,160,160,p);p.setShader(null);p.setColor(0xff34221b);c.drawCircle(85,65,31,p);c.drawOval(38,87,132,180,p);return b;}
 private View render(int width,int height,float font,String title)throws Exception{
  Configuration config=new Configuration(context.getResources().getConfiguration());config.fontScale=font;Context c=context.createConfigurationContext(config);
  JSONObject state=new JSONObject().put("title",title).put("artist","KAANTHA").put("paused",false).put("duration",258000).put("position",102000);
  RemoteViews remote=GlassWidget.render(c,41,new SizeF(width,height),new GlassWidget.Snapshot(c,state,cover()),96000);
  View root=remote.apply(c,new FrameLayout(c));root.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(height,View.MeasureSpec.EXACTLY));root.layout(0,0,width,height);return root;
 }
 private Rect bounds(View root,View child){Rect r=new Rect(0,0,child.getWidth(),child.getHeight());((ViewGroup)root).offsetDescendantRectToMyCoords(child,r);return r;}
 @Test public void nativeLayoutsFitAcrossSizesAndFontScales()throws Exception{
  int[][] sizes={{110,48},{150,64},{180,72},{260,64},{320,72},{260,128},{344,164},{480,200}};
  for(float scale:new float[]{1,1.5f,1.8f})for(int[] size:sizes){View root=render(size[0],size[1],scale,"A very long song title that must ellipsize without covering playback controls");
   for(int id:new int[]{R.id.widget_title,R.id.widget_artist,R.id.widget_art,R.id.widget_previous,R.id.widget_toggle,R.id.widget_next}){View child=root.findViewById(id);if(child==null||child.getVisibility()!=View.VISIBLE)continue;Rect r=bounds(root,child);String label=size[0]+"x"+size[1]+" @"+scale+" id="+id+" "+r;assertTrue(label,r.left>=0&&r.top>=0&&r.right<=size[0]&&r.bottom<=size[1]);if(child instanceof ImageButton){assertTrue(label,child.getWidth()>=44&&child.getHeight()>=44);assertTrue(child.hasOnClickListeners());}}
   View copy=root.findViewById(R.id.widget_copy),toggle=root.findViewById(R.id.widget_toggle);WidgetLayout fit=WidgetLayout.fit(size[0],size[1],scale);if(fit.kind!=WidgetLayout.Kind.EXPANDED)assertTrue(bounds(root,copy).right<=bounds(root,toggle).left);
  }
 }
 @Test public void rendersActualRemoteViewsForReview()throws Exception{int[][] sizes={{110,48},{180,72},{320,72},{344,164}};String[] names={"basic-2x1-narrow","basic-2x1","compact-4x1","expanded-4x2"};File dir=new File("build/reports/widget-review");assertTrue(dir.mkdirs()||dir.isDirectory());for(int i=0;i<sizes.length;i++){View root=render(sizes[i][0],sizes[i][1],1,"Ee Paradevanaho");Bitmap b=Bitmap.createBitmap(root.getWidth(),root.getHeight(),Bitmap.Config.ARGB_8888);root.draw(new Canvas(b));try(OutputStream out=new FileOutputStream(new File(dir,names[i]+".png"))){assertTrue(b.compress(Bitmap.CompressFormat.PNG,100,out));}}}
 @Test public void coverIsRoundedWithoutDependingOnLauncherClipping()throws Exception{GlassWidget.Snapshot s=new GlassWidget.Snapshot(context,new JSONObject(),cover());assertEquals(0,Color.alpha(s.roundedArtwork.getPixel(0,0)));assertEquals(255,Color.alpha(s.roundedArtwork.getPixel(80,80)));}
 @Test public void buttonsRouteToExplicitImmutableSpotifyControls(){for(String action:new String[]{"previous","toggle","next"}){PendingIntent pi=GlassWidget.control(context,7,action);Intent saved=Shadows.shadowOf(pi).getSavedIntent();assertEquals(new ComponentName(context,GlassWidget.class),saved.getComponent());assertEquals(action,saved.getStringExtra("control"));assertEquals("in.joel.glass.WIDGET_CONTROL",saved.getAction());assertEquals("glassmusic://widget/7/"+action,saved.getDataString());assertTrue(pi.isImmutable());}assertNotEquals(GlassWidget.control(context,7,"toggle"),GlassWidget.control(context,8,"toggle"));}
}
