import sys, json, struct, zlib, os, base64, urllib.request
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
d = json.load(open(sys.argv[1]))
def cat(*b):
    o = struct.pack('>I', 1)
    for x in b: o += struct.pack('>I', len(x)) + x
    return o
key = os.urandom(16); iv = os.urandom(12)
enc = AESGCM(key).encrypt(iv, zlib.compress(cat(b'null', json.dumps(d).encode())), None)
p = cat(json.dumps({"version": 2, "compression": "pako@1", "encryption": "AES-GCM"}).encode(), iv, enc)
r = json.loads(urllib.request.urlopen(urllib.request.Request('https://json.excalidraw.com/api/v2/post/', data=p, method='POST')).read())
print(f"https://excalidraw.com/#json={r['id']},{base64.urlsafe_b64encode(key).decode().rstrip('=')}")
