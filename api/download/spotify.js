const axios = require('axios');

const API = 'https://api.spotimp3.com';
const HEADERS = {
    Accept: '*/*',
    Origin: 'https://spotimp3.com',
    Referer: 'https://spotimp3.com/',
    'User-Agent': 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36',
    'sec-ch-ua': '"Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"',
    'sec-ch-ua-mobile': '?1',
    'sec-ch-ua-platform': '"Android"',
    'sec-fetch-dest': 'empty',
    'sec-fetch-mode': 'cors',
    'sec-fetch-site': 'same-site'
};

function parseUrl(input) {
    if (!input || !/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(track|album|playlist)\/([a-zA-Z0-9]+)/i.test(input)) {
        throw new Error('URL Spotify tidak valid! Gunakan link track, album, atau playlist.');
    }
    return input;
}

async function spotifyDl(input, quality = 'mp3_128') {
    const url = parseUrl(input);

    const { data } = await axios.get(`${API}/v1/links`, {
        params: { url, quality },
        headers: HEADERS,
        timeout: 30000
    });

    const tracks = Array.isArray(data?.tracks) ? data.tracks : [];
    if (!tracks.length) {
        throw new Error('Tidak ada track ditemukan.');
    }

    const formattedTracks = tracks
        .filter((track) => track.download_url)
        .map((track) => ({
            title: track.title || null,
            artists: Array.isArray(track.artists) ? track.artists : [],
            duration: track.duration || null,
            thumbnail: track.thumbnail || track.cover || null,
            download_url: track.download_url.startsWith('http')
                ? track.download_url
                : `${API}${track.download_url}`
        }));

    if (!formattedTracks.length) {
        throw new Error('Link download track tidak tersedia.');
    }

    return {
        status: true,
        result: {
            collection: data.collection?.name || null,
            quality: data.quality || quality,
            total: formattedTracks.length,
            tracks: formattedTracks
        }
    };
}

module.exports = {
    name: 'Spotify Downloader',
    desc: 'Ambil info & link download track/album/playlist Spotify (tanpa menyimpan ke server)',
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

            const result = await spotifyDl(url);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.response?.data?.error || error.message
            });
        }
    }
};
