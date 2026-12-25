const axios = require('axios');

async function instagramDownloader(url) {
    if (!url || !url.includes('instagram.com/')) {
        throw new Error('URL Instagram tidak valid!');
    }

    const { data } = await axios.post(
        'https://snapinsto.org/igdl-proxy.php',
        { url },
        {
            headers: {
                'Content-Type': 'application/json',
                'Accept': '*/*',
                'Origin': 'https://snapinsta.download',
                'Referer': 'https://snapinsta.download/',
                'User-Agent': 'Mozilla/5.0'
            },
            timeout: 30000
        }
    );

    const mediaList = Array.isArray(data?.media)
        ? data.media.filter((item) => item.download_url)
        : [];

    if (!mediaList.length) {
        throw new Error('Media Instagram tidak ditemukan!');
    }

    const primary = mediaList.find((item) => item.type === 'video') || mediaList[0];

    return {
        status: true,
        result: {
            url: primary.download_url,
            type: primary.type || null,
            thumbnail: primary.thumbnail || primary.thumb || null,
            media: mediaList.map((item) => ({
                type: item.type || null,
                url: item.download_url,
                thumbnail: item.thumbnail || item.thumb || null
            }))
        }
    };
}

module.exports = {
    name: 'Instagram Downloader',
    desc: 'Ambil info & link download reels/post/video Instagram (tanpa menyimpan ke server)',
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

            const result = await instagramDownloader(url);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.message
            });
        }
    }
};
