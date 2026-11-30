package in.joel.glass;
import android.graphics.*;
/** Glass and diffused album colour painted without wallpaper or notification access. */
final class GlassSurface {
 private GlassSurface(){}
 static Bitmap widget(Bitmap art,int width,int height,int accent){return widget(art,width,height,accent,96000);}
 static Bitmap widget(Bitmap art,int width,int height,int accent,int pixelBudget){
  float requestedW=Math.max(96,Math.min(1200,width)),requestedH=Math.max(48,Math.min(500,height));
  float scale=Math.min(1f,(float)Math.sqrt(Math.max(2048,pixelBudget)/(requestedW*requestedH)));
  int w=Math.max(1,Math.round(requestedW*scale)),h=Math.max(1,Math.round(requestedH*scale));float s=scale,r=Math.min(24,requestedH/2)*s;
  Bitmap result=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);Canvas c=new Canvas(result);Paint p=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);RectF bounds=new RectF(s,s,w-s,h-s);Path clip=new Path();clip.addRoundRect(bounds,r,r,Path.Direction.CW);c.save();c.clipPath(clip);c.drawColor(0xd007090c);
  if(art!=null){int layer=c.saveLayer(0,0,w,h,null);Bitmap tiny=Bitmap.createScaledBitmap(art,3,3,true);p.setAlpha(90);c.drawBitmap(tiny,null,new RectF(-w*.2f,-h*.35f,w*.95f,h*1.35f),p);p.setAlpha(255);if(tiny!=art)tiny.recycle();p.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_IN));p.setShader(new LinearGradient(0,0,w,0,new int[]{0xccffffff,0x99ffffff,0x00ffffff},new float[]{0,.35f,1},Shader.TileMode.CLAMP));c.drawRect(0,0,w,h,p);p.setShader(null);p.setXfermode(null);c.restoreToCount(layer);}
  p.setShader(new LinearGradient(0,0,w,h,new int[]{0x34e4eff8,0x02ffffff,0x11000000,0x24eaf7ff},new float[]{0,.3f,.65f,1},Shader.TileMode.CLAMP));c.drawRect(0,0,w,h,p);
  p.setShader(new RadialGradient(r*.7f,0,Math.max(1,h*.7f),new int[]{0x48ffffff,0x00ffffff},null,Shader.TileMode.CLAMP));c.drawRect(0,0,w,h,p);
  p.setShader(new RadialGradient(w-r*.5f,h,Math.max(1,h*.6f),new int[]{0x44eaf5ff,0x00ffffff},null,Shader.TileMode.CLAMP));c.drawRect(0,0,w,h,p);
  p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(Math.max(.55f,1.15f*s));p.setShader(new LinearGradient(0,0,w,h,new int[]{0xf0f9ffff,0x33b2c2d1,0x188d9aa8,0xdde6f6ff},new float[]{0,.32f,.64f,1},Shader.TileMode.CLAMP));c.drawRoundRect(bounds,r,r,p);
  p.setStrokeWidth(Math.max(.55f,1.7f*s));p.setShader(new LinearGradient(0,0,w,h,new int[]{0x70ffffff,0x00ffffff,0x00ffffff,0x88ffffff},new float[]{0,.25f,.68f,1},Shader.TileMode.CLAMP));c.drawRoundRect(new RectF(3*s,3*s,w-3*s,h-3*s),Math.max(0,r-2*s),Math.max(0,r-2*s),p);
  p.setShader(null);p.setColor(0x70ffffff);p.setStrokeWidth(Math.max(.5f,.85f*s));c.drawArc(new RectF(s,s,2*r+s,2*r+s),184,70,false,p);c.drawArc(new RectF(w-2*r-s,h-2*r-s,w-s,h-s),4,70,false,p);c.restore();return result;
 }
}
