const DOUBAN = 'https://movie.douban.com/';
const PATHS = {
    木偶: ['/index.php/vod/search.html?wd=', '/index.php/vod/detail/id/'],
    玩偶: ['/vodsearch/-------------.html?wd=', '/voddetail/']
};
const CLASSES = [
    {type_id: 'tv', type_name: '热播剧集'},
    {type_id: 'movie', type_name: '热门电影'},
    {type_id: 'tv-small', type_name: '省流剧集'},
    {type_id: 'movie-small', type_name: '省流电影'}
];
const HINTS = {韩剧: ['韩国', '剧集'], 日剧: ['日本', '剧集'], 美剧: ['美国', '剧集'],
    国产剧: ['中国大陆', '剧集'], 电视剧: ['', '剧集'], 剧集: ['', '剧集'],
    电影: ['', '电影'], 综艺: ['', '综艺'], 短剧: ['', '短剧'], 动漫: ['', '动漫']};
let sources = {};
let catalog = [];

async function read(url, referer) {
    const options = {headers: {'User-Agent': 'Mozilla/5.0', Referer: referer}, timeout: 4500};
    try {
        const result = typeof http === 'function' ? await http(url, options) : await req(url, options);
        if (!result || result.error || result.status >= 400 || result.code >= 400) return '';
        return String(result.content || '');
    } catch (error) {
        return '';
    }
}

function text(value) {
    return String(value || '').replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;/gi, ' ')
        .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/[\u200b-\u200f\ufeff]/g, '').replace(/\s+/g, ' ').trim();
}

function clean(value) {
    return text(value).replace(/(?:https?:\/\/|www\.)\S+|(?:[\w-]+\.)+(?:com|cn|xyz|net|top)\b/gi, ' ')
        .replace(/(?:关注公众号|扫码加群|加群|公众号|群号|微信|QQ群|Q群|TG@|VX[:：]|更多资源|资源群)\s*[:：@]?\s*[^\s【】\[\]《》]*/gi, ' ')
        .replace(/[【\[(（](?:关注|扫码|推广|广告|加微)[^】\])）]*[】\])）]/g, ' ')
        .replace(/(?:夸克网盘|夸克分享|无水印|玩偶哥哥|多多影音|木偶网盘|内封字幕|中英双字|简繁字幕|简体中文|繁体中文|国语配音|中文字幕)/g, ' ')
        .replace(/(?:2160p|1080[pi]|720p|4K|UHD|HDR10?\+?|Dolby[ .-]?Vision|杜比视界|WEB[ .-]?(?:DL|RIP)|Blu[ .-]?Ray|REMUX|HEVC|[hx][ .-]?26[45]|xvid|DTS(?:-HD)?|AAC|DDP?5\.1|Atmos|\d+(?:\.\d+)?\s*[GM]B)\b/gi, ' ')
        .replace(/\.(?:mkv|mp4|avi|ts|mov|m4v|rmvb|flv|webm)\s*$/i, '')
        .replace(/[【】《》\[\]()（）#$|_]/g, ' ').replace(/[.\s]+/g, ' ').replace(/^[- ]+|[- ]+$/g, '');
}

function numberOf(value) {
    if (/^\d+$/.test(value)) return Number(value);
    const digits = '零一二三四五六七八九';
    let total = 0, digit = 0;
    for (const char of value.replace(/两/g, '二').replace(/〇/g, '零')) {
        if (char === '十' || char === '百') {
            total += (digit || 1) * (char === '百' ? 100 : 10);
            digit = 0;
        } else digit = digit * 10 + digits.indexOf(char);
    }
    return total + digit;
}

function seasonOf(value) {
    const match = value.match(/第\s*([零〇一二两三四五六七八九十百\d]+)\s*季|\bS(\d{1,2})(?=E|\b)/i);
    return match ? numberOf(match[1] || match[2]) : 0;
}

function countOf(value) {
    const match = value.match(/(全|共|更新至第?|第)\s*([零〇一二两三四五六七八九十百\d]{1,4})\s*集\s*(完结|全)?/);
    if (!match) return /已完结/.test(value) ? '已完结' : '';
    const prefix = match[3] || /全|共/.test(match[1]) ? '全' : match[1].startsWith('更新') ? '更新至' : '第';
    return prefix + numberOf(match[2]) + '集';
}

function quality(value) {
    return /4K|2160p|UHD/i.test(value) ? '4K' : /1080p/i.test(value) ? '1080P' : '';
}

function episode(path) {
    const file = text(path).split(/[\\/]/).pop();
    if (/\.(?:pdf|docx?|xlsx?|txt|srt|ass|vtt|url|zip|rar|jpe?g|png|nfo|apk|exe)$/i.test(file)
        || /^(?:必读|使用说明|扫码|加群|广告|关注|推广|下载说明|资源群|更多资源|QQ群)/.test(file)) return null;
    const name = clean(file);
    const season = seasonOf(name) || seasonOf(clean(path));
    const match = name.match(/(?:第\s*([零〇一二两三四五六七八九十百\d]{1,4})\s*[集话]|(?:S\d{1,2}\s*)?EP?\s*(\d{1,4})\b|^(\d{1,3})(?=\s|$))/i);
    const index = match ? numberOf(match[1] || match[2] || match[3]) : 0;
    const special = (name.match(/预告|花絮|番外|特别篇|幕后|彩蛋/) || [''])[0];
    const label = index ? '第' + String(index).padStart(2, '0') + '集' : '';
    const part = field(name, /(?:[集话]|E\d+)\s*([上中下])(?:篇|部|集|\s|$)/i);
    const parts = [season ? `第${season}季` : '', label + part, special].filter(Boolean);
    return {season, index, special, label: label || special ? parts.join(' ') : countOf(name) || name};
}

function titleOf(value) {
    return clean(value).replace(/(?:第\s*[零〇一二两三四五六七八九十百\d]+\s*季|\bS\d{1,2}\b|(?:全|共|更新至第?)\s*\d+集|已完结)/gi, ' ')
        .replace(/\s+/g, ' ').trim();
}

function norm(name) {
    return name.replace(/[·\s:：-]/g, '').toLowerCase();
}

function queryOf(keyword) {
    const parts = text(keyword).replace(/[《》]/g, ' ').trim().split(/\s+/);
    const query = {name: '', year: '', kind: '', area: '', season: 0};
    const title = [];
    for (const part of parts) {
        if (parts.length > 1 && Object.prototype.hasOwnProperty.call(HINTS, part)) {
            const [area, kind] = HINTS[part];
            query.area = area || query.area;
            query.kind = kind;
        } else if (parts.length > 1 && /^(19|20)\d{2}$/.test(part)) query.year = part;
        else if (parts.length > 1 && /^(韩国|日本|美国|中国大陆|中国香港|中国台湾)$/.test(part)) query.area = part;
        else title.push(part);
    }
    query.season = seasonOf(title.join(' '));
    query.name = titleOf(title.join(' ')) || text(keyword);
    if (/^signal$/i.test(query.name)) query.name = '信号';
    return query;
}

function field(html, pattern) {
    const match = html.match(pattern);
    return match ? text(match[1]) : '';
}

function parseSearch(html, source) {
    const rows = [];
    for (const block of html.split(/class=["']video-info-header["']/).slice(1, 31)) {
        const header = block.split('video-info-main')[0];
        const link = header.match(/<h3>\s*<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
        if (!link || !link[1].startsWith(PATHS[source][1])) continue;
        const id = field(link[1], /\/(\d+)\.html$/);
        const tags = Array.from(header.split('video-info-aux').pop().matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi), match => text(match[1]));
        const category = tags[0] || '';
        if (!id || /115|百度网盘|阿里云盘|UC网盘/i.test(category)) continue;
        const kind = (category.match(/短剧|综艺|电影|动漫|动画|剧集|电视剧|纪录片/) || ['其他'])[0].replace('电视剧', '剧集');
        const year = field(tags[1] || '', /\b((?:19|20)\d{2})\b/);
        const area = (tags[2] || '').replace(/^(内地|大陆)$/, '中国大陆').slice(0, 12);
        const raw = text(link[2]);
        const status = field(header, /video-serial[^>]*>([\s\S]*?)<\/a>/i);
        let name = titleOf(raw);
        if (year && name.length > 4 && name.endsWith(year)) name = name.slice(0, -4).trim();
        if (!name || name.length > 100) continue;
        rows.push({name, year, area, kind, season: seasonOf(raw), count: countOf(status + ' ' + raw),
            quality: quality(status + ' ' + raw), source, id});
    }
    return rows;
}

function score(row, query) {
    const name = norm(row.name), target = norm(query.name);
    if (!target || !name.includes(target)) return -1;
    if ((query.year || query.area || query.kind || query.season) && name !== target) return -1;
    for (const key of ['year', 'kind', 'area', 'season']) {
        if (query[key] && query[key] !== row[key]) return -1;
    }
    let points = name === target ? 100 : name.startsWith(target) ? 30 : 10;
    if (row.kind === '剧集') points += 20;
    if (row.kind === '电影') points += 10;
    if (row.quality === '4K') points += 5;
    if (row.count.startsWith('全')) points += 2;
    return points;
}

function rank(rows, query) {
    const groups = new Map();
    for (const row of rows.map(row => ({...row, score: score(row, query)}))
        .filter(row => row.score >= 0).sort((left, right) => right.score - left.score)) {
        const key = [norm(row.name), row.year, row.area, row.kind, row.season];
        if (!row.year || !row.area || row.kind === '其他') key.push(row.source, row.id);
        const identity = JSON.stringify(key);
        if (!groups.has(identity)) groups.set(identity, {...row, refs: []});
        const group = groups.get(identity);
        if (!group.refs.some(ref => ref.source === row.source && ref.id === row.id)) {
            group.refs.push({source: row.source, id: row.id, quality: row.quality});
        }
        if (!group.count || (row.count.startsWith('全') && group.count === '已完结')) group.count = row.count;
    }
    return Array.from(groups.values()).slice(0, 15);
}

function poster(url, size = 'm') {
    if (!/^https:\/\/img\d*\.doubanio\.com\//i.test(url || '')) return '';
    const image = url.split('@Referer=')[0].replace(/\/[sml]_ratio_poster\//, `/${size}_ratio_poster/`);
    return image + '@Referer=' + DOUBAN;
}

async function douban(path, key) {
    try {
        const data = JSON.parse(await read(DOUBAN + path, DOUBAN));
        const rows = key ? data[key] : data;
        return Array.isArray(rows) ? rows : [];
    } catch (error) {
        return [];
    }
}

async function wall(category, page) {
    const kind = category.startsWith('movie') ? 'movie' : 'tv';
    const size = category.endsWith('-small') ? 's' : 'm';
    const offset = (page - 1) * 12;
    const path = `j/search_subjects?type=${kind}&tag=${encodeURIComponent('热门')}&sort=recommend&page_limit=12&page_start=${offset}`;
    let items = await douban(path, 'subjects');
    if (!items.length && page === 1) items = await douban(path.replace('sort=recommend', 'sort=time'), 'subjects');
    const list = items.filter(item => item.title).map(item => ({
        vod_name: item.title, vod_id: 'msearch:' + item.title + (kind === 'movie' ? ' 电影' : ' 剧集'),
        vod_pic: poster(item.cover, size), vod_remarks: [kind === 'movie' ? '电影' : '剧集', item.rate].filter(Boolean).join(' · ')
    }));
    return {list, page, limit: 12, pagecount: page + Number(list.length === 12), total: offset + list.length};
}

function card(group, suggestions) {
    const matches = suggestions.filter(item => group.year && String(item.year) === group.year
        && norm(item.title || '') === norm(group.name) && (group.kind === '剧集' ? Number(item.episode) > 0
            : group.kind === '电影' && !item.episode));
    const cover = matches.length === 1 ? poster(matches[0].img) : '';
    const season = group.season ? `第${group.season}季` : '';
    const info = [group.year, group.area, group.kind, season, group.count].filter(Boolean).join(' · ');
    const labels = Array.from(new Set(group.refs.map(ref => ref.source))).join('/');
    return {
        vod_id: 'family:' + encodeURIComponent(JSON.stringify([group.name, info, group.refs.slice(0, 4), cover])),
        vod_name: group.name + '【' + info + '】', vod_pic: cover, vod_year: group.year,
        vod_area: group.area, type_name: group.kind, vod_remarks: [group.quality, group.count, labels].filter(Boolean).join(' · ')
    };
}

async function search(keyword, page) {
    const query = queryOf(keyword);
    if (Number(page) > 1 || !query.name || query.name.length > 80) return {list: []};
    const encoded = encodeURIComponent(query.name);
    const jobs = Object.keys(sources).map(async source => {
        const origin = sources[source];
        const html = await read(origin + PATHS[source][0] + encoded, origin + '/');
        return parseSearch(html, source);
    });
    const [results, suggestions] = await Promise.all([Promise.all(jobs), jobs.length ? douban('j/subject_suggest?q=' + encoded) : []]);
    const rows = catalog.map((item, index) => ({
        name: titleOf(item.name), year: text(item.year), area: text(item.area), kind: text(item.kind) || '其他',
        season: Number(item.season) || seasonOf(item.name), count: countOf(text(item.count)),
        quality: quality(text(item.quality)), source: '自有', id: String(index)
    })).concat(...results);
    const list = rank(rows, query).map(group => card(group, suggestions));
    return {list, page: 1, pagecount: 1, total: list.length, limit: 15};
}

function shareId(url) {
    return field(String(url || ''), /^https:\/\/pan\.quark\.cn\/s\/([a-zA-Z0-9_-]{6,64})(?:\?[^\s"'<>]*)?$/);
}

function parseShares(html) {
    const links = [];
    for (const block of html.split(/class=["']module-row-info["']/).slice(1, 201)) {
        const row = block.split('</a>')[0];
        const url = field(row, /data-clipboard-text=["']([^"']+)["']/);
        if (shareId(url)) links.push({url, name: field(row, /<h4[^>]*>([\s\S]*?)<\/h4>/i)});
    }
    return links;
}

async function resolve(ref) {
    if (!/^\d{1,10}$/.test(ref.id)) return [];
    if (ref.source === '自有') return (catalog[Number(ref.id)] || {}).files || [];
    if (!Object.prototype.hasOwnProperty.call(sources, ref.source)) return [];
    const origin = sources[ref.source];
    return parseShares(await read(origin + PATHS[ref.source][1] + ref.id + '.html', origin + '/'));
}

function playlist(refs, batches) {
    const seen = new Set(), lines = [], names = [];
    batches.forEach((items, batch) => {
        const ref = refs[batch];
        const tracks = [];
        for (const item of items) {
            const id = shareId(item.url), parsed = episode(item.name);
            if (!id || !parsed || seen.has(id)) continue;
            seen.add(id);
            tracks.push({...parsed, url: item.url});
        }
        if (!tracks.length) return;
        tracks.sort((left, right) => Number(!!left.special) - Number(!!right.special)
            || left.season - right.season || left.index - right.index);
        const label = [ref.source, quality(ref.quality), '夸克'].filter(Boolean).join(' · ');
        const number = names.filter(name => name.startsWith(label)).length + 1;
        names.push(number === 1 ? label : label + ' ' + number);
        lines.push(tracks.map((track, index) => {
            const folder = tracks.length === 1 && ref.source !== '自有';
            const title = folder ? '打开夸克分享' : track.label || '分享 ' + (index + 1);
            return title.replace(/[$#]/g, '') + '$' + encodeURIComponent(track.url);
        }).join('#'));
    });
    return {vod_play_from: names.join('$$$'), vod_play_url: lines.join('$$$')};
}

async function detail(id) {
    if (!String(id).startsWith('family:')) return {list: []};
    const [name, info, refs, cover] = JSON.parse(decodeURIComponent(id.slice(7)));
    const selected = refs.slice(0, 4);
    const play = playlist(selected, await Promise.all(selected.map(resolve)));
    return {list: [{vod_id: id, vod_name: name, vod_remarks: info, vod_pic: poster(cover, 'l'),
        vod_content: info + (play.vod_play_url ? '。画质为站点标注，打开后核对实际文件。' : '。未取得夸克分享，请切换原生兼容仓。'), ...play}]};
}

function player(id) {
    const url = decodeURIComponent(id);
    return shareId(url) ? {parse: 0, url: 'push://' + url} : {parse: 0, url: ''};
}

const spider = {
    init(ext) {
        const options = typeof ext === 'string' ? JSON.parse(ext || '{}') : ext || {};
        sources = {};
        for (const source of Object.keys(PATHS)) {
            const host = (options.sources || {})[source];
            if (/^https:\/\/[a-z0-9.-]+$/i.test(host)) sources[source] = host;
        }
        catalog = Array.isArray(options.catalog) ? options.catalog : [];
    },
    async home() {
        return JSON.stringify({class: CLASSES, list: (await wall('tv', 1)).list});
    },
    async homeVod() { return JSON.stringify({list: []}); },
    async category(tid, pg) { return JSON.stringify(await wall(tid, Number(pg) || 1)); },
    async search(wd, quick, pg) { return JSON.stringify(await search(wd, pg)); },
    async detail(id) { return JSON.stringify(await detail(id)); },
    async play(flag, id) { return JSON.stringify(player(id)); }
};

export default spider;
