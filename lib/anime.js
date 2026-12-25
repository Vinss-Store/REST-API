const axios = require('axios');
const cheerio = require('cheerio');
const { fakeUa } = require('./games');

const TIMEOUT = 15000;
const BASE_ORIGIN = 'https://mangak.io';
const API_ORIGIN = 'https://api.mangak.io';

async function kusonime(query) {
    const page = Math.floor(Math.random() * 2) + 1;
    const { data } = await axios.get(
        `https://kusonime.com/page/${page}/?s=${encodeURIComponent(query)}&post_type=post`,
        {
            headers: { 'User-Agent': fakeUa() },
            timeout: TIMEOUT
        }
    );

    const $ = cheerio.load(data);
    const result = [];

    $('div.rapi > div > ul > div > div').each((_, el) => {
        result.push({
            title: $(el).find('div > a').attr('title') || null,
            genre: $(el).find('div > div.content > p:nth-child(4) > a:nth-child(2)').text().trim() || null,
            thumbnail: $(el).find('div > a > div > img').attr('src') || null,
            url: $(el).find('div > a').attr('href') || null
        });
    });

    return result;
}

async function fetchMangakCookie() {
    try {
        const res = await axios.get(`${BASE_ORIGIN}/`, {
            headers: { 'User-Agent': fakeUa() },
            timeout: TIMEOUT,
            validateStatus: () => true
        });
        const setCookies = res.headers['set-cookie'] || [];
        return setCookies.map((c) => c.split(';')[0].trim()).find((c) => c.startsWith('vid=')) || null;
    } catch (_) {
        return null;
    }
}

async function mangaSearch(query, limit = 24) {
    let vid = await fetchMangakCookie();

    const makeRequest = async (attempt = 0) => {
        const headers = {
            'User-Agent': fakeUa(),
            Accept: 'application/json, text/plain, */*',
            'Accept-Language': 'id,en-US;q=0.9,en;q=0.8',
            Origin: BASE_ORIGIN,
            Referer: `${BASE_ORIGIN}/`,
            'sec-ch-ua': '"Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"',
            'sec-ch-ua-mobile': '?1',
            'sec-ch-ua-platform': '"Android"',
            'sec-fetch-dest': 'empty',
            'sec-fetch-mode': 'cors',
            'sec-fetch-site': 'same-site'
        };
        if (vid) headers.Cookie = vid;

        const res = await axios.get(`${API_ORIGIN}/titles/search`, {
            params: { limit, q: query },
            headers,
            timeout: TIMEOUT,
            validateStatus: () => true
        });

        if ((res.status === 401 || res.status === 403) && attempt < 2) {
            const refreshed = await fetchMangakCookie();
            if (refreshed) vid = refreshed;
            return makeRequest(attempt + 1);
        }

        if (res.status >= 400) {
            throw new Error(`Mangak API error ${res.status}`);
        }
        return res.data;
    };

    const payload = await makeRequest();
    if (!payload || payload.success !== true) {
        throw new Error('Mangak search gagal.');
    }

    return (payload.data?.items || []).map((it) => ({
        id: it.id,
        title: it.name,
        altName: it.alt_name || null,
        slug: it.slug,
        url: `${BASE_ORIGIN}${it.url}`,
        cover: it.cover,
        status: it.status,
        rating: it.rating_avg ?? it.rating ?? 0,
        genres: (it.genres || []).map((g) => g.name),
        summary: (it.summary || '').split(/\r?\n\s*---/)[0].trim() || null,
        chaptersCount: it.stats?.chapters_count ?? 0,
        views: it.stats?.views ?? 0,
        updatedAt: it.updated_at,
        isAdult: it.is_adult ?? false,
        latestChapters: (it.latest_chapters || []).map((c) => ({
            id: c.id,
            name: c.name,
            url: `${BASE_ORIGIN}${c.url}`,
            updatedAt: c.updated_at
        }))
    }));
}

module.exports = {
    kusonime,
    mangaSearch
};
