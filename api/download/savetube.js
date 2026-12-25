const axios = require('axios');

function formatBytes(bytes) {
    if (!bytes || isNaN(bytes)) return null;
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let value = Number(bytes);
    while (value >= 1024 && i < units.length - 1) {
        value /= 1024;
        i++;
    }
    return `${value.toFixed(2)} ${units[i]}`;
}

async function getSaveTubeInfo(downloadUrl) {
    const headers = {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/159.0.0.0 Mobile Safari/537.36',
        'Accept-Encoding': 'identity',
        'Referer': 'https://save-tube.com/youtube-music-downloader/'
    };

    try {
        let response;
        try {
            response = await axios.head(downloadUrl, {
                headers,
                timeout: 15000,
                maxRedirects: 5,
                validateStatus: (status) => status === 200 || status === 206
            });
        } catch {
            // Fallback jika server menolak HEAD request (tanpa menyimpan ke disk)
            response = await axios.get(downloadUrl, {
                headers,
                responseType: 'stream',
                timeout: 15000,
                maxRedirects: 5,
                validateStatus: (status) => status === 200 || status === 206
            });
            response.data.destroy();
        }

        const contentLength = Number(response.headers['content-length']) || null;
        const contentType = response.headers['content-type'] || 'application/octet-stream';

        return {
            status: true,
            message: 'Berhasil mendapatkan media',
            result: {
                url: downloadUrl,
                type: contentType,
                size: contentLength,
                size_formatted: formatBytes(contentLength)
            }
        };
    } catch (error) {
        return {
            status: false,
            message: error.response ? `HTTP ${error.response.status}` : error.message
        };
    }
}

module.exports = {
    name: 'SaveTube Downloader',
    desc: 'Ambil info & link download langsung SaveTube (tanpa menyimpan ke server)',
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

            if (!/^https?:\/\//i.test(url)) {
                return res.status(400).json({
                    status: false,
                    message: 'URL tidak valid. Harus diawali http:// atau https://'
                });
            }

            const result = await getSaveTubeInfo(url);
            return res.status(result.status ? 200 : 500).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.message
            });
        }
    }
};
