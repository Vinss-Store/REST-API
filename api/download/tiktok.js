const axios = require('axios');

async function tiktokDl(url) {
    if (!url || !/(tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com)/i.test(url)) {
        throw new Error('URL TikTok tidak valid!');
    }

    const { data } = await axios.get(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`, {
        headers: {
            'User-Agent': 'Mozilla/5.0'
        },
        timeout: 30000
    });

    if (!data || !data.data) {
        throw new Error(data?.msg || 'Video tidak ditemukan!');
    }

    const json = data.data;

    return {
        status: true,
        result: {
            title: json.title || null,
            author: json.author?.nickname || null,
            username: json.author?.unique_id || null,
            views: json.play_count ?? null,
            likes: json.digg_count ?? null,
            comments: json.comment_count ?? null,
            shares: json.share_count ?? null,
            duration: json.duration ?? null,
            cover: json.cover || null,
            video: json.play || null,
            hd_video: json.hdplay || null,
            music: json.music || null,
            images: Array.isArray(json.images) ? json.images : null
        }
    };
}

module.exports = {
    name: 'TikTok Downloader',
    desc: 'Ambil info & link download video/audio/slide TikTok tanpa watermark (tanpa menyimpan ke server)',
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

            const result = await tiktokDl(url);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.msg || error.message
            });
        }
    }
};
