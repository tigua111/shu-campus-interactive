# 依 tools/geo/frame.json 的圖磚範圍，從內政部國土測繪中心「國土測繪圖資服務雲」WMTS
# 介接正射影像（臺灣通用正射影像 PHOTO2，第 19 層），拼接成 tools/geo/ortho_nlsc_19.jpg。
#
# 只有在需要重新產生樹冠資料（tools/canopy.py）或輸出疊圖驗證圖（tools/build_site.py --check）時才需要；
# 一般修改、建置與部署都用不到這個檔案。
#
# 此影像屬國土測繪中心圖資，適用該中心「國土測繪圖資服務雲」的服務使用條款
# （https://maps.nlsc.gov.tw/ →「服務條款」）；第 19 層正射影像不屬於「政府資料開放授權條款」的開放資料圖層。
# 請只作為對位判讀與內部驗證使用，不要把下載的影像放進網站或另行散布。
#
#   python3 tools/fetch_ortho.py              # 下載並拼接到 tools/geo/ortho_nlsc_19.jpg
#   python3 tools/fetch_ortho.py 輸出檔.jpg
import io
import json
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEO = os.environ.get('SHU_GEO') or os.path.join(ROOT, 'tools', 'geo')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(GEO, 'ortho_nlsc_19.jpg')
URL = 'https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/{z}/{y}/{x}'
# 原始影像為 17 × 15 張圖磚（4352 × 3840 像素），涵蓋 site.json 的整個場地範圍
NX, NY = 17, 15

f = json.load(open(os.path.join(GEO, 'frame.json')))
z, tx0, ty0 = f['z'], f['tx0'], f['ty0']


def fetch(ij):
    i, j = ij
    url = URL.format(z=z, x=tx0 + i, y=ty0 + j)
    req = urllib.request.Request(url, headers={'User-Agent': 'shu-campus-tour/1.0 (tools/fetch_ortho.py)'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return i, j, Image.open(io.BytesIO(r.read())).convert('RGB'), None
        except Exception as e:  # 網路暫時失敗時重試
            err = f'{url}（{e}）'
            time.sleep(2)
    return i, j, None, err


canvas = Image.new('RGB', (NX * 256, NY * 256), (128, 128, 128))
jobs = [(i, j) for j in range(NY) for i in range(NX)]
fail = 0
# 同時最多 4 個連線，避免對公共服務造成負擔
with ThreadPoolExecutor(max_workers=4) as pool:
    for k, (i, j, tile, err) in enumerate(pool.map(fetch, jobs), 1):
        if tile:
            canvas.paste(tile, (i * 256, j * 256))
        else:
            fail += 1
            print(f'下載失敗：{err}', file=sys.stderr, flush=True)
        if k % NX == 0 or k == len(jobs):
            print(f'已下載 {k}/{len(jobs)} 張圖磚', flush=True)
canvas.save(OUT, quality=90)
print(f'已輸出 {OUT}（{canvas.size[0]} × {canvas.size[1]}）' + (f'，{fail} 張圖磚下載失敗（以灰色填補）' if fail else ''))
