const DOUBAN = 'https://movie.douban.com/';
const FRODO = 'https://frodo.douban.com/rexxar/api/v2';
const FRODO_KEY = 'apikey=0ac44ae016490db2204ce0a042db2916';
const FRODO_REFERER = 'https://servicewechat.com/wx2f9b06c1de1ccfca/84/page-frame.html';
const FRODO_UA = 'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/53.0.2785.143 Safari/537.36 MicroMessenger/7.0.9.501 NetType/WIFI MiniProgramEnv/Windows WindowsWechat';
const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';
const QUARK_TOKEN_API = 'https://drive-pc.quark.cn/1/clouddrive/share/sharepage/token?pr=ucpro&fr=pc';
const QUARK_DEAD_CODES = new Set([404, 41004, 41010, 41011, 41012]);
const CACHE_TTL = 8 * 60 * 1000;
const QUARK_TTL = 30 * 60 * 1000;

const PATHS = {
    木偶: ['/index.php/vod/search.html?wd=', '/index.php/vod/detail/id/'],
    玩偶: ['/vodsearch/-------------.html?wd=', '/voddetail/'],
    多多: ['/index.php/vod/search.html?wd=', '/index.php/vod/detail/id/']
};

const CLASSES = [
    {type_id: 'tv', type_name: '热播剧集'},
    {type_id: 'movie', type_name: '高分热映电影'},
    {type_id: 'anime', type_name: '热门动漫'},
    {type_id: 'variety', type_name: '热播综艺'},
    {type_id: 'doc', type_name: '高分纪录片'},
    {type_id: 'tv-small', type_name: '省流剧集'},
    {type_id: 'movie-small', type_name: '省流电影'}
];

const HINTS = {
    韩剧: ['韩国', '剧集'], 日剧: ['日本', '剧集'], 美剧: ['美国', '剧集'], 英剧: ['英国', '剧集'],
    港剧: ['中国香港', '剧集'], 台剧: ['中国台湾', '剧集'], 国产剧: ['中国大陆', '剧集'],
    电视剧: ['', '剧集'], 剧集: ['', '剧集'], 电影: ['', '电影'], 综艺: ['', '综艺'],
    短剧: ['', '短剧'], 动漫: ['', '动漫'], 动画: ['', '动漫'], 番剧: ['', '动漫'],
    日漫: ['日本', '动漫'], 国漫: ['中国大陆', '动漫'], 纪录片: ['', '纪录片']
};

const ALIAS_GROUPS = [
    ['信号', 'signal'],
    ['海贼王', '航海王'],
    ['胆大党', '当哒当'],
    ['葬送的芙莉莲', '葬送的芙丽莲', '终结的芙莉莲'],
    ['鬼灭之刃', '鬼滅之刃'],
    ['间谍过家家', 'spyfamily'],
    ['神奇宝贝', '宝可梦', '宠物小精灵'],
    ['哆啦a梦', '机器猫']
];

let sources = {};
let catalog = [];
let catvodNet = undefined;
const pageCache = new Map();
const quarkCache = new Map();

function getCached(map, key) {
    const hit = map.get(key);
    if (!hit) return undefined;
    if (Date.now() > hit.exp) {
        map.delete(key);
        return undefined;
    }
    return hit.val;
}

function setCached(map, key, val, ttl) {
    if (map.size >= 160) {
        const first = map.keys().next().value;
        if (first !== undefined) map.delete(first);
    }
    map.set(key, {val, exp: Date.now() + ttl});
    return val;
}

async function resolveCatvodNet() {
    if (catvodNet !== undefined) return catvodNet;
    try {
        const mod = await import('catvod');
        catvodNet = mod && mod.net && typeof mod.net.req === 'function' ? mod.net : null;
    } catch (error) {
        catvodNet = null;
    }
    return catvodNet;
}

async function transport(url, options) {
    const opts = Object.assign({async: true}, options);
    if (typeof http === 'function') return await http(url, opts);
    if (typeof req === 'function') return await req(url, opts);
    if (typeof _http === 'function') {
        return await new Promise(resolve => _http(url, Object.assign({complete: resolve}, opts)));
    }
    const net = await resolveCatvodNet();
    if (net) return await net.req(url, opts);
    return null;
}

async function read(url, referer, extraHeaders = null, timeout = 6500) {
    const headers = Object.assign({'User-Agent': DEFAULT_UA, Referer: referer || DOUBAN}, extraHeaders || {});
    try {
        const result = await transport(url, {headers, timeout});
        if (!result || result.error || result.status >= 400 || result.code >= 400) return '';
        return String(result.content || '');
    } catch (error) {
        return '';
    }
}

async function postJson(url, payload, referer, timeout = 2200) {
    const body = JSON.stringify(payload);
    const headers = {
        'User-Agent': DEFAULT_UA,
        'Content-Type': 'application/json',
        Referer: referer || 'https://pan.quark.cn/'
    };
    try {
        const result = await transport(url, {method: 'POST', headers, body, data: body, timeout});
        if (!result || result.error) return null;
        return JSON.parse(String(result.content || ''));
    } catch (error) {
        return null;
    }
}

function text(value) {
    return String(value || '').replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;/gi, ' ')
        .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/[\u200b-\u200f\ufeff]/g, '').replace(/\s+/g, ' ').trim();
}

function specBadge(value) {
    const raw = text(value);
    const tags = [];
    if (/4K|2160p|UHD/i.test(raw)) tags.push('4K');
    else if (/1080[pi]/i.test(raw)) tags.push('1080P');
    else if (/720p/i.test(raw)) tags.push('720P');
    if (/Dolby[ .-]?Vision|\bDV\b|杜比视界/i.test(raw)) tags.push('杜比视界');
    else if (/HDR10\+|HDR[ .-]?Vivid|\bHDR10?\b/i.test(raw)) tags.push('HDR');
    if (/REMUX|原盘/i.test(raw)) tags.push('原盘');
    if (/60\s*fps|60帧/i.test(raw)) tags.push('60帧');
    else if (/高码|臻彩/i.test(raw)) tags.push('高码');
    if (/Atmos|全景声/i.test(raw)) tags.push('全景声');
    if (/国粤/i.test(raw)) tags.push('国粤');
    else if (/国语|国配/i.test(raw)) tags.push('国语');
    else if (/粤语|粤配/i.test(raw)) tags.push('粤语');
    return tags.join('·');
}

function clean(value) {
    return text(value).replace(/(?:https?:\/\/|www\.)\S+|(?:[\w-]+\.)+(?:com|cn|xyz|net|top)\b/gi, ' ')
        .replace(/(?:关注公众号|扫码加群|加群|公众号|群号|微信|QQ群|Q群|TG@|VX[:：]|更多资源|资源群)\s*[:：@]?\s*[^\s【】\[\]《》]*/gi, ' ')
        .replace(/[【\[(（](?:关注|扫码|推广|广告|加微)[^】\])）]*[】\])）]/g, ' ')
        .replace(/(?:夸克网盘|夸克分享|无水印|玩偶哥哥|多多影音|木偶网盘|内封字幕|中英双字|简繁字幕|简体中文|繁体中文|国语配音|中文字幕)/g, ' ')
        .replace(/(?:2160p|1080[pi]|720p|4K|UHD|HDR10?\+?|HDR[ .-]?Vivid|Dolby[ .-]?Vision|\bDV\b|杜比视界|杜比全景声|60\s*fps|60帧|高码版?|臻彩|原盘|WEB[ .-]?(?:DL|RIP)|Blu[ .-]?Ray|BDRip|REMUX|HEVC|AVC|10bit|[hx][ .-]?26[45]|xvid|DTS(?:-HD)?(?:\.MA)?(?:\.[57]\.1)?|AAC(?:[25]\.[01])?|DDP?[25]\.[01]|Atmos|\d+(?:\.\d+)?\s*[GM]B)\b/gi, ' ')
        .replace(/\.(?:mkv|mp4|avi|ts|mov|m4v|rmvb|flv|webm)\s*$/i, '')
        .replace(/[【】《》\[\]()（）#$|_]/g, ' ').replace(/[.\s]+/g, ' ').replace(/^[- ]+|[- ]+$/g, '');
}

function numberOf(value) {
    if (/^\d+$/.test(value)) return Number(value);
    const digits = '零一二三四五六七八九';
    const units = {十: 10, 百: 100, 千: 1000};
    let total = 0, digit = 0;
    for (const char of String(value || '').replace(/两/g, '二').replace(/〇/g, '零')) {
        if (units[char]) {
            total += (digit || 1) * units[char];
            digit = 0;
        } else {
            const idx = digits.indexOf(char);
            if (idx >= 0) digit = digit * 10 + idx;
        }
    }
    return total + digit;
}

function seasonOf(value) {
    const match = String(value || '').match(/第\s*([零〇一二两三四五六七八九十百\d]+)\s*季|\bS(\d{1,2})(?=E|\b)/i);
    return match ? numberOf(match[1] || match[2]) : 0;
}

function countOf(value) {
    const match = String(value || '').match(/(全|共|更新至第?|第)\s*([零〇一二两三四五六七八九十百千\d]{1,8})\s*([集话期])\s*(完结|全)?/);
    if (!match) return /已完结/.test(value) ? '已完结' : '';
    const unit = match[3] === '期' ? '期' : '集';
    const prefix = match[4] || /全|共/.test(match[1]) ? '全' : match[1].startsWith('更新') ? '更新至' : '第';
    return prefix + numberOf(match[2]) + unit;
}

function quality(value) {
    return /4K|2160p|UHD/i.test(value) ? '4K' : /1080[pi]/i.test(value) ? '1080P' : '';
}

function field(html, pattern) {
    const match = String(html || '').match(pattern);
    return match ? text(match[1]) : '';
}

function fansubIndex(rawFile) {
    for (const m of rawFile.matchAll(/\[(\d{2,3})(?:v\d|\s*END)?\]/gi)) {
        const n = Number(m[1]);
        if (n > 0 && n !== 264 && n !== 265 && n !== 480 && n !== 720) return n;
    }
    const hy = rawFile.match(/(?:^|\s)-\s*(\d{1,4})(?:v\d)?(?=\s|\[|\(|$)/);
    return hy ? Number(hy[1]) : 0;
}

function episode(path) {
    const file = text(path).split(/[\\/]/).pop();
    if (/\.(?:pdf|docx?|xlsx?|txt|srt|ass|vtt|url|zip|rar|jpe?g|png|nfo|apk|exe)$/i.test(file)
        || /^(?:必读|使用说明|扫码|加群|广告|关注|推广|下载说明|资源群|更多资源|QQ群)/.test(file)) return null;
    const spec = specBadge(file);
    const name = clean(file);
    const season = seasonOf(name) || seasonOf(clean(path));
    const match = name.match(/(?:第\s*([零〇一二两三四五六七八九十百千\d]{1,8})\s*[集话期]|(?:S\d{1,2}\s*)?EP?\s*(\d{1,4})(?:v\d)?\b|^(\d{1,4})(?=\s|$))/i);
    const index = match ? numberOf(match[1] || match[2] || match[3]) : fansubIndex(file);
    const special = (name.match(/预告|花絮|番外|特别篇|剧场版|OVA|OAD|SP\b|幕后|彩蛋/i) || [''])[0];
    const padWidth = index >= 100 ? String(index).length : 2;
    const label = index ? '第' + String(index).padStart(padWidth, '0') + '集' : '';
    const part = field(name, /(?:[集话期]|E\d+)\s*([上中下])(?:篇|部|集|\s|$)/i);
    const parts = [season ? `第${season}季` : '', label + part, special].filter(Boolean);
    return {season, index, special, spec, label: label || special ? parts.join(' ') : countOf(name) || name};
}

function titleOf(value) {
    return clean(value).replace(/(?:第\s*[零〇一二两三四五六七八九十百\d]+\s*季|\bS\d{1,2}\b|(?:全|共|更新至第?)\s*[零〇一二两三四五六七八九十百千\d]{1,8}[集话期]|已完结)/gi, ' ')
        .replace(/\s+/g, ' ').trim();
}

function norm(name) {
    return String(name || '').replace(/[·\s:：\-—!！?？,，。'’"“”]/g, '').toLowerCase();
}

const CANONICAL_MAP = (() => {
    const map = new Map();
    for (const group of ALIAS_GROUPS) {
        const primary = norm(group[0]);
        for (const alias of group) map.set(norm(alias), primary);
    }
    return map;
})();

function canonical(name) {
    const key = norm(name);
    return CANONICAL_MAP.get(key) || key;
}

function searchVariants(name) {
    const key = norm(name);
    for (const group of ALIAS_GROUPS) {
        const norms = group.map(norm);
        if (norms.includes(key)) {
            return Array.from(new Set(group.filter(item => !/^[a-z0-9]+$/i.test(item))));
        }
    }
    return [name];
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
        else if (parts.length > 1 && /^(韩国|日本|美国|英国|中国大陆|中国香港|中国台湾)$/.test(part)) query.area = part;
        else title.push(part);
    }
    query.season = seasonOf(title.join(' '));
    query.name = titleOf(title.join(' ')) || text(keyword);
    for (const group of ALIAS_GROUPS) {
        if (group.some(alias => norm(alias) === norm(query.name))) {
            query.name = group[0];
            break;
        }
    }
    return query;
}

function normalizeKind(category) {
    const raw = (String(category || '').match(/短剧|综艺|电影|动漫|动画|番剧|剧集|电视剧|纪录片/) || ['其他'])[0];
    return raw.replace('电视剧', '剧集').replace(/动画|番剧/, '动漫');
}

function parseSearch(html, source) {
    const rows = [];
    for (const block of String(html || '').split(/class=["']video-info-header["']/).slice(1, 35)) {
        const header = block.split('video-info-main')[0];
        const link = header.match(/<h3>\s*<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
        if (!link || !link[1].startsWith(PATHS[source][1])) continue;
        const id = field(link[1], /\/(\d+)\.html$/);
        const tags = Array.from(header.split('video-info-aux').pop().matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi), match => text(match[1]));
        const category = tags[0] || '';
        if (!id || /115|百度网盘|阿里云盘|UC网盘|天翼|移动云盘|迅雷云盘/i.test(category)) continue;
        const kind = normalizeKind(category);
        const year = field(tags[1] || '', /\b((?:19|20)\d{2})\b/);
        const area = (tags[2] || '').replace(/^(内地|大陆)$/, '中国大陆').slice(0, 12);
        const raw = text(link[2]);
        const status = field(header, /video-serial[^>]*>([\s\S]*?)<\/a>/i);
        let name = titleOf(raw);
        if (year && name.length > 4 && name.endsWith(year)) name = name.slice(0, -4).trim();
        if (!name || name.length > 100) continue;
        rows.push({
            name, year, area, kind, season: seasonOf(raw),
            count: countOf(status + ' ' + raw),
            quality: quality(status + ' ' + raw), source, id
        });
    }
    return rows;
}

function score(row, query) {
    const cName = canonical(row.name), cTarget = canonical(query.name);
    const nName = norm(row.name), nTarget = norm(query.name);
    const exact = cName === cTarget || nName === nTarget;
    const prefix = exact || cName.startsWith(cTarget) || nName.startsWith(nTarget);
    const contains = prefix || cName.includes(cTarget) || nName.includes(nTarget);
    if (!cTarget || !contains) return -1;

    const strictIdentity = Boolean(query.year || query.area || query.season);
    if (strictIdentity && !exact) return -1;
    if (query.kind && !strictIdentity && !prefix) return -1;

    for (const key of ['year', 'kind', 'area', 'season']) {
        if (query[key] && query[key] !== row[key]) return -1;
    }

    let points = exact ? 100 : prefix ? 40 : 10;
    if (row.kind === '剧集' || row.kind === '动漫') points += 20;
    else if (row.kind === '电影' || row.kind === '纪录片') points += 10;
    if (row.quality === '4K') points += 5;
    if (row.count.startsWith('全')) points += 2;
    return points;
}

function groupRows(rows, query) {
    const scored = rows.map(row => ({...row, score: score(row, query)}))
        .filter(row => row.score >= 0)
        .sort((left, right) => {
            if (right.score !== left.score) return right.score - left.score;
            if (!query.season && canonical(left.name) === canonical(right.name)) {
                const ls = left.season || 1, rs = right.season || 1;
                if (ls !== rs) return ls - rs;
                if (left.year && right.year && left.year !== right.year) return left.year.localeCompare(right.year);
            }
            return 0;
        });

    const groups = new Map();
    for (const row of scored) {
        const key = [canonical(row.name), row.year, row.area, row.kind, row.season];
        if (!row.year || !row.area || row.kind === '其他') key.push(row.source, row.id);
        const identity = JSON.stringify(key);
        if (!groups.has(identity)) groups.set(identity, {...row, refs: []});
        const group = groups.get(identity);
        if (!group.refs.some(ref => ref.source === row.source && ref.id === row.id)) {
            group.refs.push({source: row.source, id: row.id, quality: row.quality});
        }
        if (!group.quality && row.quality) group.quality = row.quality;
        if (!group.count || (row.count.startsWith('全') && group.count === '已完结')) group.count = row.count;
    }
    return Array.from(groups.values()).slice(0, 15);
}

function rank(rows, query) {
    const primary = groupRows(rows, query);
    if (primary.length || !query.kind || query.year || query.area || query.season) return primary;
    return groupRows(rows, {...query, kind: ''});
}

function poster(url, size = 'm') {
    const cleanUrl = String(url || '').split('@Referer=')[0];
    if (!/^https:\/\/img\d*\.doubanio\.com\//i.test(cleanUrl)) return '';
    const image = cleanUrl.replace(/\/[sml]_ratio_poster\//, `/${size}_ratio_poster/`);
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

async function frodoCollection(collection, start, count = 12) {
    try {
        const url = `${FRODO}/subject_collection/${collection}/items?start=${start}&count=${count}&${FRODO_KEY}`;
        const raw = await read(url, FRODO_REFERER, {'User-Agent': FRODO_UA});
        const data = JSON.parse(raw);
        const items = data.subject_collection_items;
        if (!Array.isArray(items)) return [];
        return items.map(it => ({
            title: it.title || '',
            cover: (it.pic && (it.pic.normal || it.pic.large)) || (it.cover && it.cover.url) || '',
            rate: it.rating && it.rating.value ? String(it.rating.value) : ''
        })).filter(it => it.title);
    } catch (error) {
        return [];
    }
}

function wallHintSuffix(baseCat) {
    if (baseCat === 'movie') return ' 电影';
    if (baseCat === 'anime') return ' 动漫';
    if (baseCat === 'variety') return ' 综艺';
    if (baseCat === 'doc') return ' 纪录片';
    return ' 剧集';
}

function wallRemarkLabel(baseCat) {
    const labels = {movie: '电影', anime: '动漫', variety: '综艺', doc: '纪录片', tv: '剧集'};
    return labels[baseCat] || '剧集';
}

async function wall(category, page) {
    const cacheKey = `wall:${category}:${page}`;
    const hit = getCached(pageCache, cacheKey);
    if (hit) return hit;

    const size = String(category || '').endsWith('-small') ? 's' : 'm';
    const baseCat = String(category || 'tv').replace(/-small$/, '');
    const offset = (page - 1) * 12;
    let items = [];

    if (baseCat === 'anime') {
        items = await frodoCollection('tv_animation', offset, 12);
        if (!items.length) {
            items = await douban(`j/search_subjects?type=tv&tag=${encodeURIComponent('日本动画')}&sort=recommend&page_limit=12&page_start=${offset}`, 'subjects');
        }
    } else if (baseCat === 'variety') {
        items = await frodoCollection('show_hot', offset, 12);
        if (!items.length) {
            items = await douban(`j/search_subjects?type=tv&tag=${encodeURIComponent('综艺')}&sort=recommend&page_limit=12&page_start=${offset}`, 'subjects');
        }
    } else if (baseCat === 'doc') {
        items = await douban(`j/search_subjects?type=tv&tag=${encodeURIComponent('纪录片')}&sort=recommend&page_limit=12&page_start=${offset}`, 'subjects');
    } else if (baseCat === 'movie') {
        items = await frodoCollection('movie_real_time_hotest', offset, 12);
        if (!items.length) {
            items = await douban(`j/search_subjects?type=movie&tag=${encodeURIComponent('豆瓣高分')}&sort=recommend&page_limit=12&page_start=${offset}`, 'subjects');
        }
        if (!items.length) {
            items = await douban(`j/search_subjects?type=movie&tag=${encodeURIComponent('热门')}&sort=recommend&page_limit=12&page_start=${offset}`, 'subjects');
        }
    } else {
        const path = `j/search_subjects?type=tv&tag=${encodeURIComponent('热门')}&sort=recommend&page_limit=12&page_start=${offset}`;
        items = await douban(path, 'subjects');
        if (!items.length && page === 1) items = await douban(path.replace('sort=recommend', 'sort=time'), 'subjects');
    }

    const suffix = wallHintSuffix(baseCat);
    const label = wallRemarkLabel(baseCat);
    const list = items.filter(item => item.title).map(item => ({
        vod_name: item.title,
        vod_id: 'msearch:' + item.title + suffix,
        vod_pic: poster(item.cover, size),
        vod_remarks: [label, item.rate].filter(Boolean).join(' · ')
    }));
    const payload = {list, page, limit: 12, pagecount: page + Number(list.length === 12), total: offset + list.length};
    return list.length ? setCached(pageCache, cacheKey, payload, CACHE_TTL) : payload;
}

function matchPoster(group, suggestions) {
    const target = canonical(group.name);
    const sameTitle = suggestions.filter(item => canonical(titleOf(item.title || '')) === target || canonical(item.title || '') === target);
    if (!sameTitle.length) return '';

    const shapeOk = item => {
        if (group.kind === '剧集') return Number(item.episode) > 0;
        if (group.kind === '电影') return !item.episode;
        return true;
    };

    const strict = sameTitle.filter(item => group.year && String(item.year) === group.year && shapeOk(item));
    if (strict.length === 1) return poster(strict[0].img);
    if (strict.length > 1) {
        const episodic = strict.filter(item => Number(item.episode) > 0);
        if (episodic.length === 1) return poster(episodic[0].img);
    }

    if (group.kind !== '剧集' && group.kind !== '电影') {
        const shaped = sameTitle.filter(shapeOk);
        if (shaped.length === 1) return poster(shaped[0].img);
        const episodic = shaped.filter(item => Number(item.episode) > 0);
        if (episodic.length >= 1) return poster(episodic[0].img);
    }
    return '';
}

function card(group, suggestions) {
    const cover = matchPoster(group, suggestions);
    const season = group.season ? `第${group.season}季` : '';
    const info = [group.year, group.area, group.kind, season, group.count].filter(Boolean).join(' · ');
    const labels = Array.from(new Set(group.refs.map(ref => ref.source))).join('/');
    return {
        vod_id: 'family:' + encodeURIComponent(JSON.stringify([group.name, info, group.refs.slice(0, 4), cover])),
        vod_name: group.name + '【' + info + '】',
        vod_pic: cover,
        vod_year: group.year,
        vod_area: group.area,
        type_name: group.kind,
        vod_remarks: [group.quality, group.count, labels].filter(Boolean).join(' · ')
    };
}

async function search(keyword, page) {
    const query = queryOf(keyword);
    if (Number(page) > 1 || !query.name || query.name.length > 80) return {list: []};

    const cacheKey = `search:${JSON.stringify(query)}`;
    const hit = getCached(pageCache, cacheKey);
    if (hit) return hit;

    const variants = searchVariants(query.name).slice(0, 2);
    const sourceNames = Object.keys(sources);
    const encodedPrimary = encodeURIComponent(query.name);
    const jobs = sourceNames.map(source => {
        const origin = sources[source];
        return read(origin + PATHS[source][0] + encodedPrimary, origin + '/').then(html => parseSearch(html, source));
    });
    const suggestJobs = sourceNames.length
        ? variants.map(kw => douban('j/subject_suggest?q=' + encodeURIComponent(kw)))
        : [];

    const [results, suggestBatches] = await Promise.all([Promise.all(jobs), Promise.all(suggestJobs)]);
    const suggestions = [];
    const seenSuggest = new Set();
    for (const batch of suggestBatches) {
        for (const item of batch) {
            const sid = String(item.id || item.url || (item.title + ':' + item.year));
            if (!seenSuggest.has(sid)) {
                seenSuggest.add(sid);
                suggestions.push(item);
            }
        }
    }

    const rows = catalog.map((item, index) => ({
        name: titleOf(item.name), year: text(item.year), area: text(item.area),
        kind: normalizeKind(text(item.kind) || '其他') === '其他' ? (text(item.kind) || '其他') : normalizeKind(text(item.kind)),
        season: Number(item.season) || seasonOf(item.name), count: countOf(text(item.count)),
        quality: quality(text(item.quality)), source: '自有', id: String(index)
    })).concat(...results);

    const list = rank(rows, query).map(group => card(group, suggestions));
    const payload = {list, page: 1, pagecount: 1, total: list.length, limit: 15};
    return results.some(r => r.length) ? setCached(pageCache, cacheKey, payload, CACHE_TTL) : payload;
}

function shareId(url) {
    return field(String(url || ''), /^https:\/\/pan\.quark\.cn\/s\/([a-zA-Z0-9_-]{6,64})(?:\?[^\s"'<>]*)?$/);
}

function parseShares(html) {
    const links = [];
    for (const block of String(html || '').split(/class=["']module-row-info["']/).slice(1, 201)) {
        const row = block.split('</a>')[0];
        const url = field(row, /data-clipboard-text=["']([^"']+)["']/);
        if (shareId(url)) links.push({url: url.trim(), name: field(row, /<h4[^>]*>([\s\S]*?)<\/h4>/i)});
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

async function checkShareAlive(pwdId) {
    const hit = getCached(quarkCache, pwdId);
    if (hit !== undefined) return hit;
    const res = await postJson(QUARK_TOKEN_API, {pwd_id: pwdId, passcode: ''}, 'https://pan.quark.cn/', 2200);
    if (!res || typeof res.code !== 'number') return true;
    const alive = !QUARK_DEAD_CODES.has(res.code);
    return setCached(quarkCache, pwdId, alive, QUARK_TTL);
}

async function filterAliveBatches(refs, batches) {
    const extIds = new Set();
    batches.forEach((items, idx) => {
        if (refs[idx] && refs[idx].source === '自有') return;
        for (const item of items) {
            const id = shareId(item.url);
            if (id && extIds.size < 16) extIds.add(id);
        }
    });
    if (!extIds.size) return batches;
    const checks = await Promise.all(Array.from(extIds).map(async id => [id, await checkShareAlive(id)]));
    const aliveMap = new Map(checks);
    return batches.map((items, idx) => {
        if (refs[idx] && refs[idx].source === '自有') return items;
        return items.filter(item => {
            const id = shareId(item.url);
            return !id || aliveMap.get(id) !== false;
        });
    });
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

        const inferredQuality = quality(ref.quality) || tracks.map(t => quality(t.spec)).find(Boolean) || '';
        const label = [ref.source, inferredQuality, '夸克'].filter(Boolean).join(' · ');
        const number = names.filter(name => name === label || name.startsWith(label + ' ')).length + 1;
        names.push(number === 1 ? label : label + ' ' + number);

        const titleCounts = new Map();
        lines.push(tracks.map((track, index) => {
            const singleFolder = tracks.length === 1 && ref.source !== '自有';
            let base;
            if (singleFolder) {
                base = track.spec ? `打开夸克分享 [${track.spec}]` : '打开夸克分享';
            } else if (track.index > 0 || track.special) {
                base = track.label;
            } else {
                const folderName = track.label || ('分享 ' + (index + 1));
                base = track.spec ? `${folderName} [${track.spec}]` : folderName;
            }
            base = base.replace(/[$#]/g, '').trim() || ('分享 ' + (index + 1));
            const used = (titleCounts.get(base) || 0) + 1;
            titleCounts.set(base, used);
            const finalTitle = used === 1 ? base : `${base} ${used}`;
            return finalTitle + '$' + encodeURIComponent(track.url);
        }).join('#'));
    });
    return {vod_play_from: names.join('$$$'), vod_play_url: lines.join('$$$')};
}

async function detail(id) {
    const rawId = Array.isArray(id) ? String(id[0] || '') : String(id || '');
    if (!rawId.startsWith('family:')) return {list: []};

    const hit = getCached(pageCache, `detail:${rawId}`);
    if (hit) return hit;

    const [name, info, refs, cover] = JSON.parse(decodeURIComponent(rawId.slice(7)));
    const selected = refs.slice(0, 4);
    const resolved = await Promise.all(selected.map(resolve));
    const verified = await filterAliveBatches(selected, resolved);
    const play = playlist(selected, verified);
    const payload = {
        list: [{
            vod_id: rawId,
            vod_name: name,
            vod_remarks: info,
            vod_pic: poster(cover, 'l'),
            vod_content: info + (play.vod_play_url
                ? '。已过滤失效分享；画质与杜比/HDR标注取自源站，如电视画面偏绿或无声请切1080P线路。'
                : '。未取得有效夸克分享（源站无夸克或分享已失效），请用顶部搜索或切换同仓「去看吧 · 动漫直连 / 厂长 · 秒播直连」。'),
            ...play
        }]
    };
    return play.vod_play_url ? setCached(pageCache, `detail:${rawId}`, payload, CACHE_TTL) : payload;
}

function player(id) {
    const url = decodeURIComponent(String(id || ''));
    return shareId(url) ? {parse: 0, url: 'push://' + url} : {parse: 0, url: ''};
}

function initConfig(ext) {
    pageCache.clear();
    quarkCache.clear();
    const raw = typeof ext === 'string' ? JSON.parse(ext || '{}') : (ext || {});
    const options = (raw && raw.ext !== undefined && !raw.sources && !raw.catalog)
        ? (typeof raw.ext === 'string' ? JSON.parse(raw.ext || '{}') : (raw.ext || {}))
        : raw;
    sources = {};
    for (const source of Object.keys(PATHS)) {
        const host = (options.sources || {})[source];
        if (/^https:\/\/[a-z0-9.-]+$/i.test(host)) sources[source] = host;
    }
    catalog = Array.isArray(options.catalog) ? options.catalog : [];
}

const legacySpider = {
    init(ext) { initConfig(ext); },
    async home() { return JSON.stringify({class: CLASSES, list: (await wall('tv', 1)).list}); },
    async homeVod() { return JSON.stringify({list: []}); },
    async category(tid, pg) { return JSON.stringify(await wall(tid, Number(pg) || 1)); },
    async search(wd, quick, pg) { return JSON.stringify(await search(wd, pg)); },
    async detail(id) { return JSON.stringify(await detail(id)); },
    async play(flag, id) { return JSON.stringify(player(id)); }
};

globalThis['__JS' + '_SPIDER__'] = legacySpider;

class FamilySpider {
    init(ext) { initConfig(ext); }
    async homeContent() { return {class: CLASSES, list: (await wall('tv', 1)).list}; }
    async homeVideoContent() { return {list: []}; }
    async categoryContent(tid, pg) { return await wall(tid, Number(pg) || 1); }
    async searchContent(wd, quick, pg) { return await search(wd, pg); }
    async detailContent(ids) { return await detail(ids); }
    async playerContent(flag, id) { return player(id); }
}

Object.assign(FamilySpider, legacySpider);

export default FamilySpider;
