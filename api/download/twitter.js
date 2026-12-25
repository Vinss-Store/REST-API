const axios = require('axios');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function extractCookies(response) {
    const setCookie = response?.headers?.['set-cookie'];
    if (!Array.isArray(setCookie)) return '';
    return setCookie.map((c) => c.split(';')[0]).join('; ');
}

async function xdown(url) {
    if (!url || !/^(https?:\/\/)?(www\.)?(x\.com|twitter\.com)\//i.test(url)) {
        throw new Error('URL Twitter/X tidak valid!');
    }

    const initRes = await axios.get('https://betterutils.com/', {
        timeout: 20000,
        headers: {
            'User-Agent': UA,
            'Accept': 'text/html,application/xhtml+xml'
        }
    });

    const cookies = extractCookies(initRes);

    const { data } = await axios.post(
        'https://betterutils.com/api/video-downloader/twitter',
        { url },
        {
            timeout: 30000,
            headers: {
                'User-Agent': UA,
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'Origin': 'https://betterutils.com',
                'Referer': 'https://betterutils.com/',
                ...(cookies ? { Cookie: cookies } : {})
            }
        }
    );

    if (!data?.success || !data?.videos?.length) {
        throw new Error('Video tidak ditemukan.');
    }

    const downloads = data.videos
        .flatMap((v) => v.downloads || [])
        .filter((d) => d.url)
        .sort((a, b) => (b.width || 0) - (a.width || 0));

    if (!downloads.length) {
        throw new Error('Tidak ada link download.');
    }

    const best = downloads[0];

    return {
        status: true,
        result: {
            title: data.title || null,
            thumbnail: data.thumbnail || data.videos[0]?.thumbnail || null,
            quality: best.label || null,
            url: best.url,
            downloads: downloads.map((d) => ({
                label: d.label || null,
                width: d.width || null,
                height: d.height || null,
                url: d.url
            }))
        }
    };
}

module.exports = {
    name: 'Twitter / X Downloader',
    desc: 'Ambil info & link download video Twitter/X (tanpa menyimpan ke server)',
    category: 'Downloader',
    params: ['url'],
    async run(req, res) {
        try {
            const url = (req.query.url || req.body?.url || '').trim();

            if (!url) {
                return res.status(400).json({
                    status: false,
                    message: 'Parameter url wajib diisi!'
                });
            }

            const result = await xdown(url);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.message
            });
        }
    }
};
