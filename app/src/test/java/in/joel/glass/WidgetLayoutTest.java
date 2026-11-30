package in.joel.glass;
import org.junit.Test;
import static org.junit.Assert.*;
public class WidgetLayoutTest {
 @Test public void presetsAdaptToBounds(){assertEquals(WidgetLayout.Kind.BASIC,WidgetLayout.fit(110,48,1).kind);assertEquals(WidgetLayout.Kind.COMPACT,WidgetLayout.fit(300,64,1).kind);assertEquals(WidgetLayout.Kind.EXPANDED,WidgetLayout.fit(300,144,1).kind);assertFalse(WidgetLayout.fit(110,48,1).artwork);assertTrue(WidgetLayout.fit(180,72,1).artwork);}
 @Test public void largeTextKeepsSingleLineAtShortHeight(){assertFalse(WidgetLayout.fit(110,48,1.8f).artist);assertEquals(WidgetLayout.Kind.BASIC,WidgetLayout.fit(260,64,1.8f).kind);assertEquals(WidgetLayout.Kind.COMPACT,WidgetLayout.fit(344,144,1.8f).kind);assertEquals(WidgetLayout.Kind.EXPANDED,WidgetLayout.fit(344,200,1.8f).kind);}
 @Test public void invalidBoundsUseSafeDefault(){assertEquals(WidgetLayout.Kind.BASIC,WidgetLayout.fit(Float.NaN,0,Float.NaN).kind);assertEquals(1,WidgetLayout.fit(300,128,1).titleLines);assertEquals(2,WidgetLayout.fit(344,180,1).titleLines);}
}
