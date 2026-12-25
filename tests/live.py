import io
import json
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import unquote

import requests
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CONFIG = json.loads((ROOT / 'family_quark.json').read_text(encoding='utf-8'))
SOURCES = CONFIG['sites'][0]['ext']['sources']
DOUBAN = 'https://movie.douban.com/'
SEARCH = {
    '木偶': SOURCES['木偶'] + '/index.php/vod/search.html?wd=信号',
    '玩偶': SOURCES['玩偶'] + '/vodsearch/-------------.html?wd=信号',
    '豆瓣': DOUBAN + 'j/subject_suggest?q=信号',
    '海报墙': DOUBAN + 'j/search_subjects?type=tv&tag=热门&sort=recommend&page_limit=12&page_start=0',
}
DETAIL = {
    '木偶 1485': SOURCES['木偶'] + '/index.php/vod/detail/id/1485.html',
    '玩偶 75901': SOURCES['玩偶'] + '/voddetail/75901.html',
    '玩偶 137094': SOURCES['玩偶'] + '/voddetail/137094.html',
}
MOVIE = {label: url.replace('信号', '星际穿越') for label, url in SEARCH.items() if label != '海报墙'}
MOVIE_DETAIL = {
    '木偶 312': SOURCES['木偶'] + '/index.php/vod/detail/id/312.html',
    '玩偶 76697': SOURCES['玩偶'] + '/voddetail/76697.html',
}


def fetch(pair):
    label, url = pair
    origin = SOURCES.get(label.split()[0], DOUBAN.rstrip('/')) + '/'
    start = time.monotonic()
    try:
        response = requests.get(url, timeout=4.5, headers={'User-Agent': 'Mozilla/5.0', 'Referer': origin})
        response.raise_for_status()
        body = response.content
        if label.startswith('图片'):
            with Image.open(io.BytesIO(body)) as image:
                image.load()
                value = image.size
                info = str(image.size)
        else:
            value = body.decode('utf-8', 'replace')
            info = f'结果块 {value.count("video-info-header")}' if label in SOURCES else ''
        print(f'{label}: HTTP {response.status_code} {time.monotonic() - start:.2f}s {len(body)} B {info}', flush=True)
        return unquote(url), value
    except (requests.RequestException, OSError) as error:
        print(f'{label}: {type(error).__name__}', flush=True)
        return url, ''


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    with ThreadPoolExecutor(4) as pool:
        responses = dict(pool.map(fetch, SEARCH.items()))
        responses.update(pool.map(fetch, DETAIL.items()))
        print('电影样本：星际穿越', flush=True)
        responses.update(pool.map(fetch, MOVIE.items()))
        responses.update(pool.map(fetch, MOVIE_DETAIL.items()))
        suggestions = json.loads(responses[SEARCH['豆瓣']])
        print('豆瓣同名候选：', [(item['title'], item['year'], item.get('episode')) for item in suggestions], flush=True)
        cover = next(item['img'] for item in suggestions if str(item['id']) == '26310143')
        pictures = [('图片 ' + size, cover.replace('s_ratio_poster', size + '_ratio_poster')) for size in 'sml']
        sizes = [result for url, result in pool.map(fetch, pictures)]
        if not all(sizes) or not sizes[0][0] < sizes[1][0] < sizes[2][0]:
            raise ValueError('海报不可用或像素未递增')
    subprocess.run(['node', 'tests/check.mjs', '--live'], cwd=ROOT, check=True,
                   input=json.dumps(responses, ensure_ascii=False).encode('utf-8'))
