import io
import json
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote, unquote

import requests
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CONFIG = json.loads((ROOT / 'family_quark.json').read_text(encoding='utf-8'))
SOURCES = CONFIG['sites'][0]['ext']['sources']
DOUBAN = 'https://movie.douban.com/'
FRODO = 'https://frodo.douban.com/rexxar/api/v2'
FRODO_KEY = 'apikey=0ac44ae016490db2204ce0a042db2916'
FRODO_UA = 'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/53.0.2785.143 Safari/537.36 MicroMessenger/7.0.9.501 NetType/WIFI MiniProgramEnv/Windows WindowsWechat'
FRODO_REF = 'https://servicewechat.com/wx2f9b06c1de1ccfca/84/page-frame.html'
DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36'

PATHS = {
    '木偶': ('/index.php/vod/search.html?wd=', '/index.php/vod/detail/id/'),
    '玩偶': ('/vodsearch/-------------.html?wd=', '/voddetail/'),
    '多多': ('/index.php/vod/search.html?wd=', '/index.php/vod/detail/id/'),
}

KEYWORDS = ['信号', '星际穿越', '葬送的芙莉莲', '凡人修仙传', '海贼王']
EXTRA_SUGGEST = ['航海王']

SESSION = requests.Session()
SESSION.trust_env = False


def fetch(item):
    label, url, headers = item
    start = time.monotonic()
    try:
        response = SESSION.get(url, timeout=6.5, headers=headers)
        response.raise_for_status()
        body = response.content
        if label.startswith('图片'):
            with Image.open(io.BytesIO(body)) as image:
                image.load()
                value = image.size
                info = str(image.size)
        else:
            value = body.decode('utf-8', 'replace')
            src_name = label.split()[0]
            info = f'结果块 {value.count("video-info-header")}' if src_name in SOURCES else ''
        print(f'{label}: HTTP {response.status_code} {time.monotonic() - start:.2f}s {len(body)} B {info}', flush=True)
        return unquote(url), value
    except (requests.RequestException, OSError) as error:
        print(f'{label}: {type(error).__name__}', flush=True)
        return unquote(url), ''


def check_quark_token(pwd_id):
    url = 'https://drive-pc.quark.cn/1/clouddrive/share/sharepage/token?pr=ucpro&fr=pc'
    try:
        r = SESSION.post(
            url,
            json={'pwd_id': pwd_id, 'passcode': ''},
            headers={'User-Agent': DEFAULT_UA, 'Referer': 'https://pan.quark.cn/'},
            timeout=3.5,
        )
        return 'quark_token:' + pwd_id, r.text
    except requests.RequestException:
        return 'quark_token:' + pwd_id, ''


def extract_detail_urls(search_html, source):
    prefix = PATHS[source][1]
    ids = []
    for m in re.finditer(re.escape(prefix) + r'(\d+)\.html', search_html):
        vid = m.group(1)
        if vid not in ids:
            ids.append(vid)
        if len(ids) >= 3:
            break
    return [(f'{source} {vid}', SOURCES[source] + f'{prefix}{vid}.html', {'User-Agent': DEFAULT_UA, 'Referer': SOURCES[source] + '/'}) for vid in ids]


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    responses = {}
    with ThreadPoolExecutor(6) as pool:
        for idx, kw in enumerate(KEYWORDS):
            if idx > 0:
                time.sleep(3.5)
            q = quote(kw)
            batch = [(f'{src}[{kw}]', host + PATHS[src][0] + q, {'User-Agent': DEFAULT_UA, 'Referer': host + '/'}) for src, host in SOURCES.items()]
            batch.append((f'豆瓣建议[{kw}]', DOUBAN + 'j/subject_suggest?q=' + q, {'User-Agent': DEFAULT_UA, 'Referer': DOUBAN}))
            responses.update(dict(pool.map(fetch, batch)))

        extra_jobs = [
            *(
                (f'豆瓣建议[{kw}]', DOUBAN + 'j/subject_suggest?q=' + quote(kw), {'User-Agent': DEFAULT_UA, 'Referer': DOUBAN})
                for kw in EXTRA_SUGGEST
            ),
            ('海报墙_剧集', DOUBAN + 'j/search_subjects?type=tv&tag=' + quote('热门') + '&sort=recommend&page_limit=12&page_start=0', {'User-Agent': DEFAULT_UA, 'Referer': DOUBAN}),
            ('海报墙_动漫frodo', f'{FRODO}/subject_collection/tv_animation/items?start=0&count=12&{FRODO_KEY}', {'User-Agent': FRODO_UA, 'Referer': FRODO_REF}),
            ('海报墙_动漫fallback', DOUBAN + 'j/search_subjects?type=tv&tag=' + quote('日本动画') + '&sort=recommend&page_limit=12&page_start=0', {'User-Agent': DEFAULT_UA, 'Referer': DOUBAN}),
            ('海报墙_高分电影', DOUBAN + 'j/search_subjects?type=movie&tag=' + quote('豆瓣高分') + '&sort=recommend&page_limit=12&page_start=0', {'User-Agent': DEFAULT_UA, 'Referer': DOUBAN}),
        ]
        responses.update(dict(pool.map(fetch, extra_jobs)))

        detail_jobs = []
        seen_detail_urls = set()
        for kw in KEYWORDS:
            for src, host in SOURCES.items():
                key_url = unquote(host + PATHS[src][0] + quote(kw))
                html = responses.get(key_url, '')
                for job in extract_detail_urls(html, src):
                    if job[1] not in seen_detail_urls:
                        seen_detail_urls.add(job[1])
                        detail_jobs.append(job)

        detail_Map = dict(pool.map(fetch, detail_jobs))
        responses.update(detail_Map)

        quark_ids = set()
        for html in detail_Map.values():
            for pid in re.findall(r'https://pan\.quark\.cn/s/([a-zA-Z0-9_-]{6,64})', html):
                if len(quark_ids) < 40:
                    quark_ids.add(pid)
        print(f'抽检实网夸克分享存活状态：{len(quark_ids)} 条', flush=True)
        quark_results = dict(pool.map(check_quark_token, quark_ids))
        alive_cnt = sum(1 for v in quark_results.values() if '"code":0' in v or '"code": 0' in v)
        dead_cnt = sum(1 for v in quark_results.values() if any(c in v for c in ('41010', '41011', '41012', '41004')))
        print(f'夸克分享验活结果：存活 {alive_cnt} 条，确认失效并自动剔除 {dead_cnt} 条', flush=True)
        responses.update(quark_results)

        suggestions = json.loads(responses[DOUBAN + 'j/subject_suggest?q=信号'])
        cover = next(item['img'] for item in suggestions if str(item['id']) == '26310143')
        pictures = [('图片 ' + size, cover.replace('s_ratio_poster', size + '_ratio_poster'), {'User-Agent': DEFAULT_UA, 'Referer': DOUBAN}) for size in 'sml']
        sizes = [result for _, result in pool.map(fetch, pictures)]
        if not all(sizes) or not sizes[0][0] < sizes[1][0] < sizes[2][0]:
            raise ValueError('海报不可用或像素未递增')

    subprocess.run(
        ['node', 'tests/check.mjs', '--live'],
        cwd=ROOT,
        check=True,
        input=json.dumps(responses, ensure_ascii=False).encode('utf-8'),
    )
