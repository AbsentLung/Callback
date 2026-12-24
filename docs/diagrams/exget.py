import sys, struct, json, zlib, base64, urllib.request
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
url, out = sys.argv[1], sys.argv[2]
i, k = url.split('#json=')[1].split(',')
b = urllib.request.urlopen('https://json.excalidraw.com/api/v2/' + i).read()
key = base64.urlsafe_b64decode(k + '=' * (-len(k) % 4))
def split(buf):
    j = 4; o = []
    while j < len(buf):
        n = struct.unpack('>I', buf[j:j+4])[0]; o.append(buf[j+4:j+4+n]); j += 4 + n
    return o
p = split(b); dec = zlib.decompress(AESGCM(key).decrypt(p[1], p[2], None))
json.dump(json.loads(split(dec)[1]), open(out, 'w'))
