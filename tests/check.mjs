import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import spider from '../family.js';

const config = JSON.parse(readFileSync(new URL('../family_quark.json', import.meta.url), 'utf8'));
const options = config.sites[0].ext;
const signal = '信号';
const lookup = async keyword => JSON.parse(await spider.search(keyword, true, 1)).list;
const open = async item => JSON.parse(await spider.detail(item.vod_id)).list[0];
const play = async track => JSON.parse(await spider.play('', track.split('$')[1]));
const query = '信号 2016 韩剧';

if (process.argv.includes('--live')) {
    const responses = JSON.parse(readFileSync(0, 'utf8'));
    globalThis.http = async (url, opts) => {
        assert.ok(opts.headers.Referer);
        return {content: responses[decodeURI(url)] || ''};
    };
    spider.init(JSON.stringify(options));
    const result = await lookup(signal);
    console.log('实网搜索：', result.length, '组，前 3：', result.slice(0, 3).map(item => item.vod_name));
    assert.match(result[0].vod_name, /^信号【2016 · 韩国 · 剧集 · 全16集】$/);
    assert.match(result[0].vod_pic, /m_ratio_poster/);
    const filtered = await lookup(query);
    assert.equal(filtered.length, 1);
    const detail = await open(filtered[0]);
    assert.match(detail.vod_pic, /l_ratio_poster/);
    assert.match(detail.vod_play_from, /夸克/);
    console.log('精筛：', filtered[0].vod_name, '实际分享线路：', detail.vod_play_from);
    for (const line of detail.vod_play_url.split('$$$')) {
        assert.match((await play(line.split('#')[0])).url, /^push:\/\/https:\/\/pan\.quark\.cn\/s\//);
    }
    const wall = JSON.parse(await spider.home());
    assert.ok(wall.list.length > 0);
    assert.match(wall.list[0].vod_pic, /m_ratio_poster.+@Referer=https:\/\/movie.douban.com\//);
    console.log('实网首页：', wall.list.length, '张，首图：', wall.list[0].vod_pic);
    const movies = await lookup('星际穿越 电影');
    assert.equal(movies[0].vod_name, '星际穿越【2014 · 美国 · 电影】');
    assert.match(movies[0].vod_remarks, /4K/);
    const movie = await open(movies[0]);
    console.log('电影：', movies[0].vod_name, movies[0].vod_remarks, '夸克线路：', movie.vod_play_from);
    assert.match(movie.vod_play_from, /夸克/);
} else {
    const files = [
        '第二季/信号.S02E10.4K.WEB-DL.x265.内封字幕.mkv',
        '第2季/信号 第三集 【关注公众号：示例】1080p.mp4',
        '第2季/信号.S02E01.[QQ群:123456789].HEVC.mkv',
        '第2季/信号.第02集.2160p.HDR10.DDP5.1.mkv',
        '第2季/花絮.mp4', '使用说明.pdf', '加群领资源.mp4', '字幕.srt', '推广.url'
    ].map((name, index) => ({name, url: 'https://pan.quark.cn/s/sample' + index}));
    files.push(files[0], {name: '错误链接.mp4', url: 'https://example.org/s/123456'});
    const drama = {name: '【信号】[夸克网盘][QQ群：1234567] 4K HEVC', year: '2016',
        area: '韩国', kind: '剧集', count: '全十六集', quality: '4K', files};
    const catalog = [{...drama, name: '心动的信号', kind: '综艺'}, {...drama, name: '第二个信号'},
        {...drama, year: '2008', area: '澳大利亚', kind: '电影', count: ''},
        {...drama, kind: '短剧'}, drama, {...drama, quality: '1080P'},
        {...drama, name: '信号 第二季', year: '2026', count: '更新至07集', quality: ''}];
    globalThis.http = async () => { throw new Error('模拟断网'); };
    spider.init({...options, catalog});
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
    assert.deepEqual(JSON.parse(await spider.home()).list, []);
    console.log('离线：', result[0].vod_name, '选集：', titles.join(' / '));
    spider.init(options);
    const sample = '<div class="video-info-header"><a class="video-serial">第16集完结</a>' +
        '<h3><a href="/voddetail/75901.html">信号2016</a></h3><div class="video-info-aux">' +
        '<a>玩偶剧集</a><a>2016</a><a>韩国</a></div><div class="video-info-main">';
    globalThis.http = async url => {
        if (url.startsWith(options.sources.木偶)) throw new Error('木偶超时');
        if (url.includes('vodsearch')) return {content: sample};
        if (url.includes('voddetail')) return {content: '<div class="module-row-info"><a data-clipboard-text="' + files[0].url + '"><h4>信号 - 第1集</h4></a></div>'};
        if (url.includes('search_subjects')) return {content: JSON.stringify({subjects: [{title: signal, cover: 'https://img9.doubanio.com/view/photo/s_ratio_poster/public/test.jpg'}]})};
        return {content: '非 JSON'};
    };
    const fallback = await lookup(query);
    assert.equal(fallback[0].vod_name, result[0].vod_name);
    assert.match((await open(fallback[0])).vod_play_url, /^打开夸克分享\$/);
    assert.equal(JSON.parse(await spider.home()).list[0].vod_id, 'msearch:信号 剧集');
    assert.match(JSON.parse(await spider.category('tv-small', 1)).list[0].vod_pic, /s_ratio_poster/);
    console.log('通过：同名筛选、脏标题、去重、链接保真、单站故障、目录误标、海报档位');
}
