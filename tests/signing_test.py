import importlib.util
import pathlib
import unittest
p=pathlib.Path(__file__).resolve().parents[1]/'scripts'/'verify-signing.py'
spec=importlib.util.spec_from_file_location('verify_signing',p)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class SigningTests(unittest.TestCase):
    def test_only_exact_certificate_is_accepted(self):
        expected=m.fingerprint(b'original')
        self.assertTrue(m.verify(b'original',expected.lower()))
        self.assertFalse(m.verify(b'replacement',expected))
    def test_no_empty_or_partial_fingerprint(self):
        self.assertFalse(m.verify(b'original',''))
        self.assertFalse(m.verify(b'original',m.fingerprint(b'original')[:20]))
if __name__=='__main__':unittest.main()
