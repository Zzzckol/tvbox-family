import argparse
import hashlib
import json
import os
import re
import sys
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
UPSTREAM = 'https://raw.githubusercontent.com/qist/tvbox/master/jsm.json'
MIRROR = 'https://qist.wyfc.qzz.io/'
PROFILES = {'family_quark.json': '夸克精搜 · OK影视', 'family_native.json': '原生兼容 · 影视仓'}
SOURCES = {
    '木偶': ('csp_PanWebShare', 'https://123.666291.xyz'),
    '玩偶': ('csp_Wogg', 'https://woggpan.888484.xyz'),
    '多多': ('csp_PanWebShare', 'https://tv.yydsys.cc'),
}
DIRECT_JS_FALLBACKS = [
    ('厂长影视', './js/厂长资源.js', '厂长 · 秒播直连'),
    ('drpy_js_去看吧', './js/去看吧.js', '去看吧 · 动漫直连'),
]
NATIVE_EXTRA_SPIDERS = [
    ('花卷', 'csp_PanWebShareHJ', '花卷 · 网盘备选'),
    ('爱盼', 'csp_AiPan', '爱盼 · 网盘备选'),
    ('稀饭动漫', 'csp_AnimeXifan', '稀饭 · 动漫直连'),
    ('爱看机器人', 'csp_Ikanbot', '爱看 · 秒播直连'),
]


def fetch(url, limit):
    request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(request, timeout=25) as response:
        data = response.read(limit + 1)
    if not data or len(data) > limit:
        raise ValueError(f'上游响应为空或超限：{url}')
    return data


def upstream():
    raw = fetch(UPSTREAM, 2_000_000).decode('utf-8-sig')
    data = json.loads(re.sub(r'(?m)^\s*//.*$', '', raw))
    match = re.fullmatch(r'\./jar/spider\.jar;md5;([a-fA-F0-9]{32})', data['spider'])
    if not match:
        raise ValueError('上游 JAR 声明已变，请复核')
    jar = fetch(MIRROR + 'jar/spider.jar', 16_000_000)
    if not jar.startswith(b'PK') or hashlib.md5(jar).hexdigest() != match[1].lower():
        raise ValueError('镜像 JAR 与 GitHub 声明不一致，请等同步后重试')
    print(f'上游 {len(data["sites"])} 站，镜像 JAR 已核对：{match[1]}')
    return data


def clean_hls_rules(data):
    rules = []
    for item in data.get('rules', []):
        if item.get('name') == 'proxy' or 'script' in item or 'regex' not in item:
            continue
        rules.append({'name': item['name'], 'hosts': item['hosts'], 'regex': item['regex']})
    ads = [host for host in data.get('ads', []) if isinstance(host, str) and host]
    return rules, ads


def configurations(data):
    def select(key, api):
        matches = [site for site in data['sites'] if site.get('key') == key
                   and site.get('type') == 3 and site.get('api') == api]
        if len(matches) != 1:
            raise ValueError(f'{key}/{api} 缺失或重复，停止发布')
        return matches[0]

    def entry(key, api, search=0, quick=0, change=0):
        site = select(key, api)
        return dict(key=key, name=site['name'], type=3, api=api, searchable=search,
                    quickSearch=quick, changeable=change, filterable=site.get('filterable', 0),
                    **{field: site[field] for field in ('style', 'indexs', 'ext') if field in site})

    utilities = [entry('配置中心', 'csp_Config'), entry('夸克网盘', 'csp_PanQuark'),
                 entry('push_agent', 'csp_Push')]

    native = []
    for key, (api, host) in SOURCES.items():
        if host not in select(key, api)['ext']['site']:
            raise ValueError(f'{key} 已更换域名，请重新测试后更新白名单')
        site = entry(key, api, 1, 1)
        site.update(name=f'{key} · 原生', ext={'site': [host]}, timeout=15)
        native.append(site)

    direct_fallbacks = []
    for key, rel_api, display_name in DIRECT_JS_FALLBACKS:
        site = entry(key, rel_api, search=1, quick=0, change=1)
        site.update(api=MIRROR + rel_api[2:], name=display_name, timeout=15)
        site.pop('ext', None)
        direct_fallbacks.append(site)

    native_extras = []
    for key, api, display_name in NATIVE_EXTRA_SPIDERS:
        site = entry(key, api, search=1, quick=0, change=1)
        site.update(name=display_name, timeout=15)
        native_extras.append(site)

    wall = entry('drpy_js_豆瓣', './js/豆瓣.js')
    wall.update(api=MIRROR + 'js/豆瓣.js', name='豆瓣 · 原版')
    wall.pop('ext', None)

    family = dict(
        key='family', name='夸克精搜 · 豆瓣', type=3, api='./family.js',
        searchable=1, quickSearch=1, filterable=0, changeable=0, timeout=15,
        ext={'sources': {key: SOURCES[key][1] for key in ('木偶', '玩偶', '多多')}},
    )
    spider = MIRROR + data['spider'][2:]
    rules, ads = clean_hls_rules(data)
    return {
        'family_quark.json': dict(
            spider=spider,
            sites=[family, *direct_fallbacks, *utilities],
            rules=rules,
            ads=ads,
        ),
        'family_native.json': dict(
            spider=spider,
            sites=[*native, *native_extras, *direct_fallbacks, *utilities, wall],
            rules=rules,
            ads=ads,
        ),
        'storehouse.json': {'urls': [{'name': name, 'url': './' + file}
                                     for file, name in PROFILES.items()]},
    }


def validate(configs):
    for file in PROFILES:
        config = configs[file]
        sites = config['sites']
        keys = [site['key'] for site in sites]
        required = {'配置中心', '夸克网盘', 'push_agent', '厂长影视', 'drpy_js_去看吧'}
        if len(keys) != len(set(keys)) or not required <= set(keys):
            raise ValueError(f'{file} 站点重复或关键入口缺失')
        fast = [site['key'] for site in sites if site['quickSearch'] and site['searchable']]
        expected_fast = ['family'] if file == 'family_quark.json' else ['木偶', '玩偶', '多多']
        if fast != expected_fast:
            raise ValueError(f'{file} 快搜列表异常：{fast}')
        if not config.get('rules'):
            raise ValueError(f'{file} 缺少 HLS 去广告规则')
        print(file, '站点数：', len(sites), '快搜：', '、'.join(fast))
    quark_sources = set(configs['family_quark.json']['sites'][0]['ext']['sources'].keys())
    if quark_sources != {'木偶', '玩偶', '多多'}:
        raise ValueError('精搜站夸克源未包含木偶/玩偶/多多三站')
    if configs['family_quark.json']['sites'][0]['api'] != './family.js':
        raise ValueError('精搜脚本路径错误')
    if [line['url'] for line in configs['storehouse.json']['urls']] != ['./' + file for file in PROFILES]:
        raise ValueError('多仓链接错误')
    if not (ROOT / 'family.js').is_file():
        raise ValueError('缺少 family.js')


def write(configs, folder):
    folder.mkdir(exist_ok=True)
    for filename, config in configs.items():
        content = json.dumps(config, ensure_ascii=False, indent=2) + '\n'
        (folder / filename).write_text(content, encoding='utf-8', newline='\n')


def publish(base):
    parsed = urlsplit(base)
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.query or parsed.fragment:
        raise ValueError('请设置 TV_BASE_URL 为 Pages 的 HTTPS 地址')
    configs = {name: json.loads((ROOT / name).read_text(encoding='utf-8'))
               for name in [*PROFILES, 'storehouse.json']}
    validate(configs)
    prefix = base.rstrip('/') + '/'
    configs['family_quark.json']['sites'][0]['api'] = prefix + 'family.js'
    for line in configs['storehouse.json']['urls']:
        line['url'] = prefix + line['url'][2:]
    output = ROOT / 'dist'
    write(configs, output)
    (output / 'family.js').write_bytes((ROOT / 'family.js').read_bytes())
    print('发布目录 dist，单仓：' + prefix + 'family_quark.json')


if __name__ == '__main__':
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser()
    parser.add_argument('--publish', action='store_true', help='离线打包已同步的配置到 dist')
    parser.add_argument('--base-url', default=os.getenv('TV_BASE_URL') or os.getenv('CF_PAGES_URL', ''))
    options = parser.parse_args()
    if options.publish:
        publish(options.base_url)
    else:
        output = configurations(upstream())
        validate(output)
        write(output, ROOT)
