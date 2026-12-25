const axios = require('axios');

const UA = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ytmp4(url, quality = '720p') {
    if (!url || !/(youtube\.com|youtu\.be)/i.test(url)) {
        throw new Error('URL YouTube tidak valid!');
    }

    let q = String(quality || '720p').trim().toLowerCase();
    if (!q.endsWith('p')) q = `${q}p`;

    const { data: job } = await axios.post(
        'https://hub.convert1s.com/api/download',
        {
            url,
            os: 'android',
            audio: { bitrate: '128k' },
            output: { type: 'video', format: 'mp4', quality: q }
        },
        {
            headers: {
                'Content-Type': 'application/json',
                'Accept': '*/*',
                'Origin': 'https://convert1s.com',
                'Referer': 'https://convert1s.com/',
                'User-Agent': UA
            },
            timeout: 30000
        }
    );

    if (!job?.statusUrl) {
        throw new Error('statusUrl tidak ditemukan.');
    }

    let downloadUrl = null;
    for (let i = 0; i < 40; i++) {
        await sleep(3000);

        const { data: status } = await axios.get(job.statusUrl, {
            headers: { 'User-Agent': UA, 'Referer': 'https://convert1s.com/' },
            timeout: 15000
        });

        if (status?.status === 'completed' && status?.downloadUrl) {
            downloadUrl = status.downloadUrl;
            break;
        }

        if (status?.status === 'error') {
            throw new Error('Server gagal memproses video.');
        }
    }

    if (!downloadUrl) {
        throw new Error('Timeout: konversi video belum selesai.');
    }

    return {
        status: true,
        result: {
            title: job.title || null,
            duration: job.duration || null,
            quality: q,
            thumbnail: job.thumbnail || null,
            url: downloadUrl
        }
    };
}

module.exports = {
    name: 'YouTube MP4',
    desc: 'Konversi & ambil link download video YouTube MP4 (tanpa menyimpan ke server)',
    category: 'Downloader',
    params: ['url', '_quality'],
    async run(req, res) {
        try {
            const url = (req.query.url || req.body?.url || '').trim();
            const quality = (req.query._quality || req.query.quality || req.body?.quality || '720p').trim();

            if (!url) {
                return res.status(400).json({
                    status: false,
                    message: 'Parameter url wajib diisi!'
                });
            }

            const result = await ytmp4(url, quality);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.message
            });
        }
    }
};
