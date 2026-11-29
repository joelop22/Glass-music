#!/usr/bin/env python3
"""Compare a DER certificate with the installed v0.1.1 certificate. Never reads a private key."""
import argparse
import hashlib
from pathlib import Path

def fingerprint(certificate: bytes) -> str:
    return ':'.join(f'{b:02X}' for b in hashlib.sha1(certificate).digest())

def verify(certificate: bytes, expected: str) -> bool:
    return fingerprint(certificate).replace(':', '') == expected.strip().upper().replace(':', '')

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('certificate')
    parser.add_argument('--expected', default='signing/installed-v0.1.1.sha1')
    args = parser.parse_args()
    certificate = Path(args.certificate).read_bytes()
    actual = fingerprint(certificate)
    if not verify(certificate, Path(args.expected).read_text()):
        raise SystemExit('Update blocked: this key does not match the installed GLASS certificate. No replacement key will be generated.')
    print('Verified original installation certificate:', actual)
