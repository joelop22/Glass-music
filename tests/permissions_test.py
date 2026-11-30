import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

class PermissionTests(unittest.TestCase):
    def test_application_has_no_notification_sms_or_accessibility_access(self):
        # Check the source manifest; CI separately checks the merged APK manifest.
        root=ET.parse(Path(__file__).resolve().parents[1]/'app/src/main/AndroidManifest.xml').getroot()
        names=[v for node in root.iter() for k,v in node.attrib.items() if k.endswith('name') or k.endswith('permission')]
        for name in names:
            self.assertNotIn(name,('android.permission.READ_SMS','android.permission.RECEIVE_SMS','android.permission.BIND_NOTIFICATION_LISTENER_SERVICE','android.permission.BIND_ACCESSIBILITY_SERVICE','android.permission.MEDIA_CONTENT_CONTROL','android.service.notification.NotificationListenerService','android.accessibilityservice.AccessibilityService'))
        services=root.findall('.//service')
        self.assertEqual(len(services),2)
        android='{http://schemas.android.com/apk/res/android}'
        self.assertEqual(services[0].get(android+'name'),'.GlassDreamService')
        self.assertEqual(services[0].get(android+'permission'),'android.permission.BIND_DREAM_SERVICE')
        self.assertEqual(services[1].get(android+'name'),'.SleepTimerService')
        self.assertEqual(services[1].get(android+'exported'),'false')
        self.assertEqual(services[1].get(android+'foregroundServiceType'),'specialUse')
        self.assertIsNotNone(services[1].find('property'))
