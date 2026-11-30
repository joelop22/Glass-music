package in.joel.glass;
import android.graphics.*;
/** Reflected glass painted from the app's own cover art; never reads the wallpaper. */
final class GlassSurface {
 private GlassSurface(){}
 static Bitmap widget(Bitmap artwork,int width,int height,int accent){
  int w=Math.max(240,Math.min(480,width)),h=Math.max(64,Math.min(160,height));
  Bitmap image=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);Canvas c=new Canvas(image);Paint p=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);RectF bounds=new RectF(1,1,w-1,h-1);Path clip=new Path();clip.addRoundRect(bounds,22,22,Path.Direction.CW);c.save();c.clipPath(clip);c.drawColor(0xf5111215);
  if(artwork!=null){Bitmap small=Bitmap.createScaledBitmap(artwork,8,8,true);p.setAlpha(80);c.drawBitmap(small,null,new RectF(-30,-h,w+30,h*2),p);p.setAlpha(255);small.recycle();}
  p.setShader(new LinearGradient(0,0,w,h,new int[]{0x48ecf6ff,0x06ffffff,0x18000000,0x38d7e6f1},new float[]{0,.3f,.66f,1},Shader.TileMode.CLAMP));c.drawRect(0,0,w,h,p);p.setShader(null);p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(1);p.setColor(0x70dbe4ed);c.drawRoundRect(bounds,22,22,p);
  p.setShader(new LinearGradient(0,0,w,0,new int[]{0x99ffffff,0x20ffffff,0x05ffffff,0xb0ffffff},null,Shader.TileMode.CLAMP));c.drawRoundRect(new RectF(1.5f,1.5f,w-1.5f,h-1.5f),21,21,p);p.setShader(null);p.setColor((accent&0xffffff)|0x22000000);c.drawLine(30,h-2,w-30,h-2,p);c.restore();return image;
 }
}
