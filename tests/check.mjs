import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import SpiderClass from '../family.js';

const config = JSON.parse(readFileSync(new URL('../family_quark.json', import.meta.url), 'utf8'));
const nativeConfig = JSON.parse(readFileSync(new URL('../family_native.json', import.meta.url), 'utf8'));
const options = config.sites[0].ext;
const signal = '信号';
const query = '信号 2016 韩剧';

const lookup = async keyword => JSON.parse(await SpiderClass.search(keyword, true, 1)).list;
const open = async item => JSON.parse(await SpiderClass.detail(item.vod_id)).list[0];
const play = async track => JSON.parse(await SpiderClass.play('', track.split('$')[1]));

// 配置结构基线断言
assert.deepEqual(Object.keys(options.sources).sort(), ['多多', '木偶', '玩偶']);
assert.ok(config.sites.some(s => s.key === '厂长影视' && s.quickSearch === 0 && s.searchable === 1));
assert.ok(config.sites.some(s => s.key === 'drpy_js_去看吧' && s.quickSearch === 0 && s.searchable === 1));
assert.ok(Array.isArray(config.rules) && config.rules.length > 0);
assert.ok(!config.rules.some(r => r.name === 'proxy' || r.script));
assert.ok(nativeConfig.sites.length >= 12);

if (process.argv.includes('--live')) {
    const responses = JSON.parse(readFileSync(0, 'utf8'));
    globalThis.http = async (url, opts = {}) => {
        assert.ok(opts.headers && opts.headers.Referer);
        assert.equal(opts.async, true);
        if (opts.method === 'POST' && url.includes('sharepage/token')) {
            const body = JSON.parse(opts.body || '{}');
            const key = 'quark_token:' + body.pwd_id;
            return {status: 200, code: 200, content: responses[key] || ''};
        }
        return {status: 200, code: 200, content: responses[decodeURI(url)] || responses[url] || ''};
    };

    SpiderClass.init(JSON.stringify(options));

    // 1. 剧集三站聚合（木偶/玩偶/多多）
    const result = await lookup(signal);
    console.log('实网剧集：', result.length, '组，前 3：', result.slice(0, 3).map(item => item.vod_name));
    assert.match(result[0].vod_name, /^信号【2016 · 韩国 · 剧集 · 全16集】$/);
    assert.match(result[0].vod_pic, /m_ratio_poster/);
    const filtered = await lookup(query);
    assert.equal(filtered.length, 1);
    const detail = await open(filtered[0]);
    assert.match(detail.vod_pic, /l_ratio_poster/);
    assert.match(detail.vod_play_from, /夸克/);
    console.log('精筛剧集：', filtered[0].vod_name, '线路：', detail.vod_play_from);
    for (const line of detail.vod_play_url.split('$$$')) {
        assert.match((await play(line.split('#')[0])).url, /^push:\/\/https:\/\/pan\.quark\.cn\/s\//);
    }

    // 2. 首页 7 栏目与动漫墙
    const wall = JSON.parse(await SpiderClass.home());
    assert.equal(wall.class.length, 7);
    assert.ok(wall.list.length > 0);
    assert.match(wall.list[0].vod_pic, /m_ratio_poster.+@Referer=https:\/\/movie.douban.com\//);
    const animeWall = JSON.parse(await SpiderClass.category('anime', 1));
    assert.ok(animeWall.list.length > 0);
    assert.match(animeWall.list[0].vod_id, /^msearch:.+ 动漫$/);
    console.log('实网动漫墙：', animeWall.list.length, '张，前 4：', animeWall.list.slice(0, 4).map(x => x.vod_name));

    // 3. 4K 电影
    const movies = await lookup('星际穿越 电影');
    assert.equal(movies[0].vod_name, '星际穿越【2014 · 美国 · 电影】');
    assert.match(movies[0].vod_remarks, /4K/);
    const movie = await open(movies[0]);
    assert.match(movie.vod_play_from, /夸克/);

    // 4. 日漫测试：海报匹配、第 1 季优先排序、混合首页点击回退、夸克存活链接
    const frieren = await lookup('葬送的芙莉莲');
    assert.ok(frieren.length >= 1);
    assert.ok(!/第2季/.test(frieren[0].vod_name), '未指定季数时第 1 季应排在第 2 季前面');
    assert.match(frieren[0].vod_pic, /m_ratio_poster/, '动漫搜索结果应匹配豆瓣封面');
    const frierenFromTvWall = await lookup('葬送的芙莉莲 剧集');
    assert.ok(frierenFromTvWall.length >= 1, '从混合热播剧集墙点击动漫不应搜空');
    const frierenDetail = await open(frieren[0]);
    assert.match(frierenDetail.vod_play_from, /夸克/);
    console.log('实网日漫：', frieren[0].vod_name, '线路：', frierenDetail.vod_play_from);

    // 5. 国漫 4K 与双译名检索测试
    const donghua = await lookup('凡人修仙传');
    assert.ok(donghua.length >= 1);
    assert.match(donghua[0].vod_pic, /m_ratio_poster/, '国漫长番应匹配豆瓣封面');
    const donghuaDetail = await open(donghua[0]);
    assert.match(donghuaDetail.vod_play_from, /夸克/);
    console.log('实网国漫：', donghua[0].vod_name, '线路：', donghuaDetail.vod_play_from);

    const onePiece = await lookup('航海王 动漫');
    assert.ok(onePiece.length >= 1, '搜豆瓣译名航海王应联合命中海贼王正片');
    assert.match(onePiece[0].vod_pic, /m_ratio_poster/, '海贼王应匹配豆瓣航海王封面');
    console.log('双译名动漫：', onePiece[0].vod_name, '海报：', Boolean(onePiece[0].vod_pic));
} else {
    const files = [
        '第二季/信号.S02E10.4K.WEB-DL.x265.内封字幕.mkv',
        '第2季/信号 第三集 【关注公众号：示例】1080p.mp4',
        '第2季/信号.S02E01.[QQ群:123456789].HEVC.mkv',
        '第2季/信号.第02集.2160p.HDR10.DDP5.1.mkv',
        '第2季/花絮.mp4', '使用说明.pdf', '加群领资源.mp4', '字幕.srt', '推广.url'
    ].map((name, index) => ({name, url: 'https://pan.quark.cn/s/sample' + index}));
    files.push(files[0], {name: '错误链接.mp4', url: 'https://example.org/s/123456'});

    const drama = {
        name: '【信号】[夸克网盘][QQ群：1234567] 4K HEVC', year: '2016',
        area: '韩国', kind: '剧集', count: '全十六集', quality: '4K', files
    };
    const catalog = [
        {...drama, name: '心动的信号', kind: '综艺'},
        {...drama, name: '第二个信号'},
        {...drama, year: '2008', area: '澳大利亚', kind: '电影', count: ''},
        {...drama, kind: '短剧'},
        drama,
        {...drama, quality: '1080P'},
        {...drama, name: '信号 第二季', year: '2026', count: '更新至07集', quality: ''}
    ];

    globalThis.http = async () => { throw new Error('模拟断网'); };
    SpiderClass.init({...options, catalog});

    const result = await lookup(signal);
    assert.equal(result.length, 6);
    assert.equal(result[0].vod_name, '信号【2016 · 韩国 · 剧集 · 全16集】');
    assert.match(result[0].vod_remarks, /4K/);
    assert.equal((await lookup(query)).length, 1);
    assert.equal((await lookup('Signal 韩剧 2016'))[0].vod_name, result[0].vod_name);
    assert.equal((await lookup('信号 电影'))[0].vod_year, '2008');
    assert.equal((await lookup('信号 2025 韩剧')).length, 0);
    assert.match((await lookup('信号 第二季'))[0].vod_name, /第2季 · 更新至7集/);

    const detail = await open(result[0]);
    const tracks = detail.vod_play_url.split('#');
    const titles = tracks.map(track => track.split('$')[0]);
    assert.deepEqual(titles, ['第2季 第01集', '第2季 第02集', '第2季 第03集', '第2季 第10集', '第2季 花絮']);
    assert.equal((await play(tracks[0])).url, 'push://' + files[2].url);
    assert.equal((await play('bad$https://example.org/')).url, '');
    assert.deepEqual(JSON.parse(await SpiderClass.home()).list, []);
    console.log('离线基础：', result[0].vod_name, '选集：', titles.join(' / '));

    // 动漫专项：字幕组集号、千位中文集号、篇章保留、第1季优先、画质标签保留、夸克死链剔除、多宿主接口
    const animeFiles = [
        '[ANi] 葬送的芙莉莲 - 01 [1080P][Baha][WEB-DL][AAC AVC][CHT].mp4',
        '[LoliHouse] 葬送的芙莉莲 / Frieren [12v2][WebRip 1080p HEVC-10bit AAC].mkv',
        '海贼王 第一千一百八十话 1080P.mp4'
    ].map((name, idx) => ({name, url: 'https://pan.quark.cn/s/animeep' + idx}));

    const animeCatalog = [
        {name: '葬送的芙莉莲 第二季', year: '2026', area: '日本', kind: '动画', count: '全十话', files: animeFiles},
        {name: '葬送的芙莉莲', year: '2023', area: '日本', kind: '动漫', count: '全二十八话', files: animeFiles},
        {name: '鬼灭之刃', year: '2019', area: '日本', kind: '动漫', count: '全26话', files: animeFiles},
        {name: '鬼灭之刃 柱训练篇', year: '2024', area: '日本', kind: '动漫', count: '全8话', files: animeFiles},
        {name: '海贼王', year: '1999', area: '日本', kind: '动漫', count: '更新至1180话', files: animeFiles},
        {name: '哪吒之魔童闹海', year: '2025', area: '中国大陆', kind: '电影', count: '', quality: '4K', files: animeFiles}
    ];
    SpiderClass.init({skey: 'family', stype: 3, ext: JSON.stringify({sources: {}, catalog: animeCatalog})});

    const fr = await lookup('葬送的芙莉莲');
    assert.equal(fr.length, 2);
    assert.equal(fr[0].vod_name, '葬送的芙莉莲【2023 · 日本 · 动漫 · 全28集】');
    assert.equal(fr[1].vod_name, '葬送的芙莉莲【2026 · 日本 · 动漫 · 第2季 · 全10集】');
    const frEpTitles = (await open(fr[0])).vod_play_url.split('#').map(t => t.split('$')[0]);
    assert.deepEqual(frEpTitles, ['第01集', '第12集', '第1180集']);

    const kny = await lookup('鬼灭之刃 动漫');
    assert.equal(kny.length, 2, '带动漫限定时应保留带篇章副标题的续作');
    assert.equal((await lookup('葬送的芙莉莲 剧集')).length, 2, '混合剧集墙点击动漫应自动回退命中');
    assert.equal((await lookup('哪吒之魔童闹海 动漫')).length, 1, '动画电影搜动漫限定应自动回退命中');
    assert.equal((await lookup('航海王 动漫'))[0].vod_name, '海贼王【1999 · 日本 · 动漫 · 更新至1180集】');

    // 外站模拟：单站故障降级、多目录画质规格区分、夸克 41010/41012 死链剔除、豆瓣动漫海报匹配
    SpiderClass.init(options);
    const searchHtml = [
        '<div class="video-info-header"><a class="video-serial">第28话完结</a>' +
        '<h3><a href="/voddetail/90001.html">葬送的芙莉莲</a></h3><div class="video-info-aux">' +
        '<a>玩偶动画</a><a>2023</a><a>日本</a></div><div class="video-info-main">',
        '<div class="video-info-header"><a class="video-serial">HD</a>' +
        '<h3><a href="/voddetail/90002.html">哪吒之魔童闹海</a></h3><div class="video-info-aux">' +
        '<a>玩偶电影</a><a>2025</a><a>大陆</a></div><div class="video-info-main">'
    ].join('');

    const detailFrierenHtml = [
        '<div class="module-row-info"><a data-clipboard-text="https://pan.quark.cn/s/dead41010"><h4>葬送的芙莉莲 违规死链</h4></a></div>',
        '<div class="module-row-info"><a data-clipboard-text="https://pan.quark.cn/s/alive0001"><h4>葬送的芙莉莲 - 第1集</h4></a></div>'
    ].join('');

    const detailNezhaHtml = [
        '<div class="module-row-info"><a data-clipboard-text="https://pan.quark.cn/s/nezha4kdv"><h4>哪吒之魔童闹海 2025.2160p.DV.60fps.Atmos</h4></a></div>',
        '<div class="module-row-info"><a data-clipboard-text="https://pan.quark.cn/s/nezha4khdr"><h4>哪吒之魔童闹海 2025.2160p.HDR10</h4></a></div>',
        '<div class="module-row-info"><a data-clipboard-text="https://pan.quark.cn/s/nezha1080"><h4>哪吒之魔童闹海 2025.1080p.国语配音</h4></a></div>',
        '<div class="module-row-info"><a data-clipboard-text="https://pan.quark.cn/s/dead41012"><h4>哪吒之魔童闹海 取消分享死链</h4></a></div>'
    ].join('');

    globalThis.http = async (url, opts = {}) => {
        if (url.startsWith(options.sources.木偶) || url.startsWith(options.sources.多多)) {
            throw new Error('模拟其余站点超时');
        }
        if (opts.method === 'POST' && url.includes('sharepage/token')) {
            const {pwd_id} = JSON.parse(opts.body);
            if (pwd_id === 'dead41010') return {content: JSON.stringify({code: 41010, message: '违规'})};
            if (pwd_id === 'dead41012') return {content: JSON.stringify({code: 41012, message: '已取消'})};
            return {content: JSON.stringify({code: 0, data: {stoken: 'ok'}})};
        }
        if (url.includes('vodsearch')) return {content: searchHtml};
        if (url.includes('90001.html')) return {content: detailFrierenHtml};
        if (url.includes('90002.html')) return {content: detailNezhaHtml};
        if (url.includes('subject_suggest')) {
            return {content: JSON.stringify([{
                id: '36092185', title: '葬送的芙莉莲', year: '2023', episode: '28',
                img: 'https://img9.doubanio.com/view/photo/s_ratio_poster/public/p2897565885.jpg'
            }])};
        }
        if (url.includes('search_subjects')) {
            return {content: JSON.stringify({subjects: [{title: signal, cover: 'https://img9.doubanio.com/view/photo/s_ratio_poster/public/test.jpg'}]})};
        }
        return {content: ''};
    };

    const liveSimAnime = await lookup('葬送的芙莉莲 动漫');
    assert.equal(liveSimAnime.length, 1);
    assert.match(liveSimAnime[0].vod_pic, /m_ratio_poster/, '外站动画分类应匹配豆瓣中图海报');
    const openedAnime = await open(liveSimAnime[0]);
    assert.equal(openedAnime.vod_play_url, '打开夸克分享$' + encodeURIComponent('https://pan.quark.cn/s/alive0001'));

    const inst = new SpiderClass();
    const nezhaRes = await inst.searchContent('哪吒之魔童闹海 电影', true, 1);
    const nezhaDet = (await inst.detailContent([nezhaRes.list[0].vod_id])).list[0];
    assert.equal(nezhaDet.vod_play_from, '玩偶 · 4K · 夸克', '详情页 4K 信息应自动回填线路名');
    const nezhaButtons = nezhaDet.vod_play_url.split('#').map(s => s.split('$')[0]);
    assert.deepEqual(nezhaButtons, [
        '哪吒之魔童闹海 2025 [4K·杜比视界·60帧·全景声]',
        '哪吒之魔童闹海 2025 [4K·HDR]',
        '哪吒之魔童闹海 2025 [1080P·国语]'
    ]);
    assert.ok(globalThis.__JS_SPIDER__ && typeof globalThis.__JS_SPIDER__.search === 'function');
    assert.equal(JSON.parse(await SpiderClass.home()).list[0].vod_id, 'msearch:信号 剧集');
    assert.match(JSON.parse(await SpiderClass.category('tv-small', 1)).list[0].vod_pic, /s_ratio_poster/);
    console.log('通过：三站配置、动漫海报、篇章保留、双译名、字幕组集号、画质标签、死链剔除、多宿主兼容');
}
