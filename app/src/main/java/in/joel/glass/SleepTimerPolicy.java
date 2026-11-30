package in.joel.glass;

/** Clock and track-boundary rules, independent of Android and Spotify. */
public final class SleepTimerPolicy {
    public static final long MAX_MS=12L*60*60*1000;
    private SleepTimerPolicy(){}
    public static long durationMs(int minutes){if(minutes<1||minutes>720)throw new IllegalArgumentException("Choose 1–720 minutes.");return minutes*60000L;}
    public static long remaining(long deadline,long now){return Math.max(0,deadline-now);}
    public static boolean ended(String original,String current,long previousPosition,long position,long duration,long elapsed){
        if(original==null||original.isEmpty()||current==null||current.isEmpty())return false;
        if(!original.equals(current))return true;
        // Repeat-one can restart the same URI. Require a plausible natural boundary.
        return duration>0&&previousPosition>=0&&position<2000&&elapsed>=Math.max(0,duration-previousPosition-100)&&elapsed<=duration-previousPosition+8000&&(previousPosition-position>1000||(previousPosition<2000&&elapsed>duration-3000));
    }
    public static long trackDelay(long position,long duration){if(duration<=0)throw new IllegalArgumentException("Spotify did not provide this track’s length.");return Math.max(250,duration-Math.max(0,position));}
}
