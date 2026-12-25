const axios = require('axios');

const BASE = 'https://spotsaver.net';
const UA = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';

function extractCookies(response, existing = '') {
    const map = new Map();
    if (existing) {
        existing.split(';').forEach((pair) => {
            const [k, ...v] = pair.trim().split('=');
            if (k) map.set(k, v.join('='));
        });
    }
    const setCookie = response?.headers?.['set-cookie'];
    if (Array.isArray(setCookie)) {
        setCookie.forEach((c) => {
            const [k, ...v] = c.split(';')[0].trim().split('=');
            if (k) map.set(k, v.join('='));
        });
    }
    return Array.from(map.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

function baseHeaders(cookies = '') {
    return {
        'User-Agent': UA,
        'Accept': '*/*',
        'Accept-Language': 'id,en-US;q=0.9,en;q=0.8',
        'Origin': BASE,
        'sec-ch-ua': '"Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"',
        'sec-ch-ua-mobile': '?1',
        'sec-ch-ua-platform': '"Android"',
        ...(cookies ? { Cookie: cookies } : {})
    };
}

async function spotifyPlayV2(query) {
    // Step 1: Ambil cookie dari homepage
    const initRes = await axios.get(`${BASE}/`, {
        timeout: 20000,
        headers: baseHeaders()
    });
    let cookies = extractCookies(initRes);

    // Step 2: Search track
    const searchRes = await axios.get(`${BASE}/api/spotify/`, {
        params: { q: query },
        timeout: 20000,
        headers: baseHeaders(cookies)
    });
    cookies = extractCookies(searchRes, cookies);

    const search = searchRes.data;
    if (!search?.items?.length) {
        throw new Error('Lagu tidak ditemukan.');
    }

    const track = search.items[0];

    // Step 3: Get YouTube video ID
    const vidRes = await axios.post(
        `${BASE}/api/get-id/`,
        {
            title: track.title,
            artist: track.artist,
            duration: track.duration
        },
        {
            timeout: 25000,
            headers: {
                ...baseHeaders(cookies),
                'Content-Type': 'application/json',
                'Referer': `${BASE}/`
            }
        }
    );
    cookies = extractCookies(vidRes, cookies);

    const vidData = vidRes.data;
    if (!vidData?.success || !vidData?.videoId) {
        throw new Error('Video ID tidak ditemukan.');
    }

    // Step 4: Get download URL
    const title = `${track.title} - ${track.artist}`;
    const dlRes = await axios.post(
        `${BASE}/api/download/`,
        {
            videoId: vidData.videoId,
            candidateIds: vidData.candidateIds,
            format: 'mp3',
            licenseKey: null,
            title
        },
        {
            timeout: 30000,
            headers: {
                ...baseHeaders(cookies),
                'Content-Type': 'application/json',
                'Referer': `${BASE}/results/`
            }
        }
    );

    const dlData = dlRes.data;
    if (!dlData?.success) {
        throw new Error('Gagal mendapatkan link download.');
    }

    const downloadUrl = dlData.downloadUrl || dlData.mediaUrl || dlData.url || null;
    if (!downloadUrl) {
        throw new Error('Link download tidak tersedia.');
    }

    return {
        status: true,
        result: {
            title: track.title || null,
            artist: track.artist || null,
            album: track.album || null,
            duration: track.duration || null,
            thumbnail: track.thumbnail || track.image || track.cover || null,
            videoId: vidData.videoId,
            download_url: downloadUrl
        }
    };
}

module.exports = {
    name: 'Spotify Play V2',
    desc: 'Cari & ambil link download MP3 lagu Spotify berdasarkan judul (tanpa menyimpan ke server)',
    category: 'Downloader',
    params: ['query'],
    async run(req, res) {
        try {
            const query = (req.query.query || req.query.q || req.body?.query || '').trim();

            if (!query) {
                return res.status(400).json({
                    status: false,
                    message: 'Parameter query wajib diisi!'
                });
            }

            const result = await spotifyPlayV2(query);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.response?.data?.error || error.message
            });
        }
    }
};
