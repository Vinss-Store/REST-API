const axios = require('axios');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function extractCookies(response) {
    const setCookie = response?.headers?.['set-cookie'];
    if (!Array.isArray(setCookie)) return '';
    return setCookie.map((c) => c.split(';')[0]).join('; ');
}

async function snackVideoDownloader(url) {
    if (!url || !url.includes('snackvideo.com/')) {
        throw new Error('URL SnackVideo tidak valid!');
    }

    const initRes = await axios.get('https://getsnackvideo.id/', {
        timeout: 20000,
        headers: {
            'User-Agent': UA,
            'Accept': 'text/html,application/xhtml+xml',
            'Accept-Language': 'en-US,en;q=0.9'
        }
    });

    const cookies = extractCookies(initRes);

    const { data } = await axios.post(
        'https://getsnackvideo.id/gsv-api/fetch',
        { url, locale: 'en' },
        {
            timeout: 30000,
            headers: {
                'User-Agent': UA,
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'Origin': 'https://getsnackvideo.id',
                'Referer': 'https://getsnackvideo.id/',
                ...(cookies ? { Cookie: cookies } : {})
            }
        }
    );

    if (!data?.success || !Array.isArray(data?.downloads)) {
        throw new Error('Gagal mendapatkan data video!');
    }

    const media = data.downloads.find((item) => item.type === 'video' && (item.direct_url || item.proxy_url));
    if (!media) {
        throw new Error('Video tidak ditemukan!');
    }

    return {
        status: true,
        result: {
            title: data.title || null,
            thumbnail: data.thumbnail || null,
            url: media.direct_url || media.proxy_url,
            proxy_url: media.proxy_url || null,
            downloads: data.downloads.map((item) => ({
                type: item.type || null,
                quality: item.quality || item.label || null,
                url: item.direct_url || item.proxy_url || null,
                proxy_url: item.proxy_url || null
            }))
        }
    };
}

module.exports = {
    name: 'SnackVideo Downloader',
    desc: 'Ambil info & link download video SnackVideo tanpa watermark (tanpa menyimpan ke server)',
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

            const result = await snackVideoDownloader(url);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.message
            });
        }
    }
};
