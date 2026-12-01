
import os
_HERE = os.path.dirname(os.path.abspath(__file__))
_ROOT = os.path.dirname(_HERE)
_APP = os.path.join(_ROOT, 'data')
_ASSET = os.path.join(_ROOT, 'assets')
_RAW = os.path.join(_ROOT, 'raw')
#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
从 Warframe Wiki 抓取官方极性图标（Madurai / Vazarin / Naramon / Zenurik /
Unairu / Umbra / Any），在浏览器里栅格化成 PNG，生成 pol.css（CSS mask）。

为什么要经过浏览器：wiki.warframe.com 有 Cloudflare，Python 直连 403。
用法：python tools/fetch_pol.py
"""
import base64
import os
import sys

from cdp import Chrome

BASE = 'https://wiki.warframe.com/images/'
ICONS = {
    'madurai': 'Madurai_Pol%28xBlack%29.svg',
    'vazarin': 'Vazarin_Pol%28xBlack%29.svg',
    'naramon': 'Naramon_Pol%28xBlack%29.svg',
    'zenurik': 'Zenurik_Pol%28xBlack%29.svg',
    'unairu': 'Unairu_Pol%28xBlack%29.svg',
    'umbra': 'Umbra_Pol%28xBlack%29.svg',
    'any': 'Any_Pol%28xBlack%29.png',
}
SIZE = 96

HERE = os.path.dirname(os.path.abspath(__file__))

RASTER = """(async()=>{
  const src=%r, size=%d;
  const img=new Image();
  img.src=src.startsWith('data:image/svg')?src:'data:image/png;base64,'+src;
  await img.decode();
  const c=document.createElement('canvas'); c.width=size; c.height=size;
  const g=c.getContext('2d');
  g.imageSmoothingQuality='high';
  g.drawImage(img,0,0,size,size);
  return c.toDataURL('image/png').split(',')[1];
})()"""


def grab(chrome, name, path):
    """取回图标，SVG 就地栅格化成 PNG base64"""
    raw = chrome.eval(
        "(async()=>{const r=await fetch(%r);if(!r.ok)return 'HTTP'+r.status;"
        "const b=await r.arrayBuffer();"
        "return btoa(String.fromCharCode(...new Uint8Array(b)));})()" % (BASE + path),
        await_promise=True,
    )
    if raw.startswith('HTTP'):
        raise RuntimeError('%s: %s' % (name, raw))
    if path.endswith('.png'):
        return raw
    svg_uri = 'data:image/svg+xml;base64,' + raw
    return chrome.eval(RASTER % (svg_uri, SIZE), await_promise=True)


def main():
    out = ['/*! 极性图标：Warframe Wiki 官方图标（栅格化为 PNG，作为 CSS mask 使用） */',
           '.pico {',
           '  width: 12px; height: 12px; display: block; flex: none;',
           '  background-color: currentColor;',
           '  -webkit-mask: center / contain no-repeat;',
           '          mask: center / contain no-repeat;',
           '}']
    chrome = Chrome(9280, 900, 700)
    try:
        chrome.goto('https://wiki.warframe.com/w/Polarity', wait=2.0)
        for name, path in ICONS.items():
            png = grab(chrome, name, path)
            data = 'data:image/png;base64,' + png
            out.append('.pico.p-%s {' % name)
            out.append('  -webkit-mask-image: url("%s");' % data)
            out.append('          mask-image: url("%s");' % data)
            out.append('}')
            print('%-8s %6d bytes png' % (name, len(png) * 3 // 4))
    finally:
        chrome.close()

    css = '\n'.join(out) + '\n'
    with open(_ASSET, 'w', encoding='utf-8') as fh:
        fh.write(css)
    print('pol.css %d bytes' % len(css.encode('utf-8')))


if __name__ == '__main__':
    sys.exit(main())