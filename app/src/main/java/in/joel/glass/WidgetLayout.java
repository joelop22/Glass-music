package in.joel.glass;

/** Sizing decisions in dp, independent of launcher cell dimensions. */
public final class WidgetLayout {
 public enum Kind { BASIC, COMPACT, EXPANDED }
 public final Kind kind;public final boolean artwork,artist;public final int titleLines,coverDp;public final float titleSp;
 private WidgetLayout(Kind kind,boolean artwork,boolean artist,int lines,int cover,float titleSp){this.kind=kind;this.artwork=artwork;this.artist=artist;titleLines=lines;coverDp=cover;this.titleSp=titleSp;}
 public static WidgetLayout fit(float width,float height,float fontScale){
  if(!Float.isFinite(width)||!Float.isFinite(height)||width<=0||height<=0){width=110;height=48;}
  float scale=Float.isFinite(fontScale)&&fontScale>0?fontScale:1;
  float extra=Math.max(0,scale-1);
  if(width>=260&&height>=128+extra*60){
   int cover=(int)Math.max(64,Math.min(112,Math.min(height-48,width*.30f)));
   return new WidgetLayout(Kind.EXPANDED,true,true,height>=160+extra*70?2:1,cover,15);
  }
  Kind kind=width>=260&&(scale<=1.4f||width>=320)?Kind.COMPACT:Kind.BASIC;
  boolean artist=height>=Math.ceil(24*scale*1.25f)+6;
  boolean art=kind==Kind.COMPACT||width>=150;
  float title=Math.min(13,Math.max(8,(height-8)/(1.3f*scale)));
  return new WidgetLayout(kind,art,artist,1,kind==Kind.COMPACT?40:32,title);
 }
}
