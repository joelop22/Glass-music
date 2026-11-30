package in.joel.glass;
import org.junit.Test;
import static org.junit.Assert.*;
public class SleepTimerPolicyTest {
 @Test public void durationBoundsAndOverflow(){assertEquals(60000L,SleepTimerPolicy.durationMs(1));assertEquals(43200000L,SleepTimerPolicy.durationMs(720));for(int value:new int[]{0,-1,721,Integer.MAX_VALUE})try{SleepTimerPolicy.durationMs(value);fail("Invalid duration");}catch(IllegalArgumentException expected){}}
 @Test public void monotonicDeadlineNeverNegative(){assertEquals(30000,SleepTimerPolicy.remaining(31000,1000));assertEquals(0,SleepTimerPolicy.remaining(31000,32000));}
 @Test public void changedTrackEndsOriginalTimer(){assertTrue(SleepTimerPolicy.ended("first","second",12000,0,200000,5));assertFalse(SleepTimerPolicy.ended("","second",12000,0,200000,5));}
 @Test public void seekBackDoesNotPretendTrackFinished(){assertFalse(SleepTimerPolicy.ended("same","same",90000,10000,200000,100));assertFalse(SleepTimerPolicy.ended("same","same",1000,1000,200000,300000));}
 @Test public void repeatOneBoundaryDetectedAfterPredictedEnd(){assertTrue(SleepTimerPolicy.ended("same","same",198000,300,200000,2100));assertTrue(SleepTimerPolicy.ended("same","same",0,200,200000,200200));assertFalse(SleepTimerPolicy.ended("same","same",150000,200,200000,100));}
 @Test public void trackDelayUsesCurrentPosition(){assertEquals(30000,SleepTimerPolicy.trackDelay(170000,200000));assertEquals(250,SleepTimerPolicy.trackDelay(200100,200000));try{SleepTimerPolicy.trackDelay(0,0);fail();}catch(IllegalArgumentException expected){}}
}
