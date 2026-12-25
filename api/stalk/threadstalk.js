const axios = require('axios');

const BASE = 'https://tryadlicio.com';
const UA = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';

function extractCookies(response) {
    const setCookie = response?.headers?.['set-cookie'];
    if (!Array.isArray(setCookie)) return '';
    return setCookie.map((c) => c.split(';')[0]).join('; ');
}

async function threadstalk(username) {
    const clean = username.replace(/^@/, '').trim();
    if (!clean) {
        throw new Error('Username Threads tidak valid!');
    }

    const url = `https://www.threads.com/@${clean}`;

    // Ambil cookie session dari halaman tools
    const initRes = await axios.get(`${BASE}/tools/threads-viewer`, {
        timeout: 20000,
        headers: {
            'User-Agent': UA,
            'Accept-Language': 'id,en-US;q=0.9,en;q=0.8'
        }
    });

    const cookies = extractCookies(initRes);

    // POST ke API threads-viewer
    const { data } = await axios.post(
        `${BASE}/api/tools/threads-viewer`,
        { url },
        {
            timeout: 30000,
            headers: {
                'User-Agent': UA,
                'Accept-Language': 'id,en-US;q=0.9,en;q=0.8',
                'Content-Type': 'application/json',
                'Accept': '*/*',
                'Origin': BASE,
                'Referer': `${BASE}/tools/threads-viewer`,
                'sec-ch-ua': '"Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"',
                'sec-ch-ua-mobile': '?1',
                'sec-ch-ua-platform': '"Android"',
                'sec-fetch-dest': 'empty',
                'sec-fetch-mode': 'cors',
                'sec-fetch-site': 'same-origin',
                ...(cookies ? { Cookie: cookies } : {})
            }
        }
    );

    if (!data?.ok || !data?.result?.profile) {
        throw new Error('Profil Threads tidak ditemukan.');
    }

    const p = data.result.profile;

    return {
        status: true,
        result: {
            username: p.username || clean,
            name: p.fullName || null,
            bio: p.bio || null,
            avatar: p.avatar || null,
            followers: p.followers ?? 0,
            verified: Boolean(p.verified),
            private: Boolean(p.isPrivate),
            links: Array.isArray(p.links) ? p.links : [],
            cached: Boolean(data.cached),
            scrapedAt: data.scrapedAt || null,
            posts: (data.result.posts || []).map((v) => ({
                url: v.url || null,
                code: v.code || null,
                link: v.link || null
            }))
        }
    };
}

module.exports = {
    name: 'Threads Stalk',
    desc: 'Stalk profil dan post terbaru akun Threads berdasarkan username',
    category: 'Stalker',
    params: ['username'],
    async run(req, res) {
        try {
            const username = (req.query.username || req.query.q || req.body?.username || '').trim();

            if (!username) {
                return res.status(400).json({
                    status: false,
                    message: 'Parameter username wajib diisi!'
                });
            }

            const result = await threadstalk(username);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.response?.data?.error || error.message
            });
        }
    }
};
