const axios = require('axios');

async function capcutDl(url) {
    if (!url || !/capcut\.(com|net)\//i.test(url)) {
        throw new Error('URL CapCut tidak valid!');
    }

    const { data } = await axios.post(
        'https://3bic.com/api/download',
        { url },
        {
            timeout: 30000,
            headers: {
                'Content-Type': 'application/json',
                'Origin': 'https://3bic.com',
                'Referer': 'https://3bic.com/id',
                'User-Agent': 'Mozilla/5.0'
            }
        }
    );

    if (data?.code !== 200 || !data?.originalVideoUrl) {
        throw new Error(data?.message || 'Gagal mengambil data CapCut!');
    }

    const videoUrl = data.originalVideoUrl.startsWith('http')
        ? data.originalVideoUrl
        : `https://3bic.com${data.originalVideoUrl}`;

    return {
        status: true,
        result: {
            title: data.title || null,
            author: data.authorName || data.author || null,
            thumbnail: data.coverUrl || data.thumbnail || null,
            url: videoUrl
        }
    };
}

module.exports = {
    name: 'CapCut Downloader',
    desc: 'Ambil info & link download template/video CapCut tanpa watermark (tanpa menyimpan ke server)',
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

            const result = await capcutDl(url);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.message
            });
        }
    }
};
