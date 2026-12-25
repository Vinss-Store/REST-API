const axios = require('axios');

async function facebookDownloader(url) {
    if (!url || !/^(https?:\/\/)?((www|m|web)\.)?(facebook\.com|fb\.watch)\//i.test(url)) {
        throw new Error('URL Facebook tidak valid!');
    }

    const { data } = await axios.post(
        'https://statusdownloader.com/api/facebook/fetch',
        { url },
        {
            headers: {
                'Accept': '*/*',
                'Content-Type': 'application/json',
                'Origin': 'https://statusdownloader.com',
                'Referer': 'https://statusdownloader.com/facebook-video-downloader',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'
            },
            timeout: 30000
        }
    );

    if (!data?.success || !data?.mediaUrl) {
        throw new Error(data?.message || 'Video tidak ditemukan!');
    }

    return {
        status: true,
        result: {
            title: data.title || null,
            video: data.mediaUrl,
            thumbnail: data.thumbnailUrl || null,
            originalUrl: data.originalUrl || url,
            platform: data.platform || 'facebook'
        }
    };
}

module.exports = {
    name: 'Facebook Downloader',
    desc: 'Ambil info & link download video Facebook (tanpa menyimpan ke server)',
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

            const result = await facebookDownloader(url);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.message
            });
        }
    }
};
