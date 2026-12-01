
import os
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
_APP = os.path.join(_ROOT, 'data')
_ASSET = os.path.join(_ROOT, 'assets')
_RAW = os.path.join(_ROOT, 'raw')
import os, time, json, sys
import urllib.request, urllib.error

os.environ['HTTPS_PROXY'] = 'http://127.0.0.1:7892'
os.environ['HTTP_PROXY'] = 'http://127.0.0.1:7892'

URL = 'https://raw.githubusercontent.com/WFCD/warframe-items/master/data/json/Mods.json'
OUT = os.path.join(_RAW, 'Mods.json')
CHUNK = 256 * 1024
EXPECTED = 5769166

os.makedirs(os.path.dirname(OUT), exist_ok=True)


def fetch_range(start, end):
    req = urllib.request.Request(URL, headers={
        'User-Agent': 'curl/8',
        'Range': f'bytes={start}-{end}',
        'Accept-Encoding': 'identity',
    })
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


offset = 0
with open(OUT, 'wb') as f:
    while offset < EXPECTED:
        end = min(offset + CHUNK - 1, EXPECTED - 1)
        for attempt in range(1, 6):
            try:
                data = fetch_range(offset, end)
                if not data:
                    raise RuntimeError('empty chunk')
                f.write(data)
                f.flush()
                offset += len(data)
                print(f'{offset}/{EXPECTED} ({offset*100//EXPECTED}%)', flush=True)
                break
            except Exception as e:
                print(f'retry {attempt} at {offset}: {type(e).__name__} {e}'[:160], flush=True)
                time.sleep(1.5)
        else:
            print('GIVEUP at', offset)
            sys.exit(2)

size = os.path.getsize(OUT)
print('size', size, 'expected', EXPECTED, 'delta', size - EXPECTED)
with open(OUT, 'r', encoding='utf-8') as f:
    data = json.load(f)
print('mods parsed:', len(data))