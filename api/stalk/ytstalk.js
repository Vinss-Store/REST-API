const axios = require('axios');

const CONFIG = {
    BASE_URL: 'https://tools.watannetwork.com/api/youtube',
    ORIGIN: 'https://tools.watannetwork.com',
    REFERER: 'https://tools.watannetwork.com/data-viewer',
    UA: 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Mobile Safari/537.36',
    TIMEOUT: 30000
};

async function getCookie() {
    try {
        const res = await axios.get(`${CONFIG.ORIGIN}/`, {
            headers: {
                'User-Agent': CONFIG.UA,
                Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'id,en-US;q=0.9,en;q=0.8',
                'Cache-Control': 'no-cache',
                Pragma: 'no-cache'
            },
            timeout: 15000,
            validateStatus: () => true,
            maxRedirects: 0
        });

        const raw = res.headers['set-cookie'];
        if (!raw || !raw.length) return '';
        return raw.map((c) => c.split(';')[0]).join('; ');
    } catch {
        return '';
    }
}

function buildHeaders(cookie) {
    const h = {
        accept: '*/*',
        'accept-language': 'id,en-US;q=0.9,en;q=0.8,ms;q=0.7',
        'cache-control': 'no-cache',
        pragma: 'no-cache',
        referer: CONFIG.REFERER,
        'sec-ch-ua': '"Chromium";v="154", "Google Chrome";v="154", "Not(A:Brand";v="99"',
        'sec-ch-ua-mobile': '?1',
        'sec-ch-ua-platform': '"Android"',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'same-origin',
        'user-agent': CONFIG.UA
    };
    if (cookie) h.cookie = cookie;
    return h;
}

function normalizeChannel(raw) {
    const ch = raw?.channel;
    if (!ch) return null;

    const s = ch.snippet || {};
    const stats = ch.statistics || {};

    return {
        id: ch.id,
        title: s.title,
        customUrl: s.customUrl,
        description: (s.description || '').trim(),
        publishedAt: s.publishedAt,
        country: s.country || null,
        thumbnails: s.thumbnails || {},
        banner: ch.brandingSettings?.image?.bannerExternalUrl || null,
        statistics: {
            viewCount: parseInt(stats.viewCount || '0', 10),
            subscriberCount: parseInt(stats.subscriberCount || '0', 10),
            videoCount: parseInt(stats.videoCount || '0', 10),
            hiddenSubscriberCount: stats.hiddenSubscriberCount ?? false
        },
        uploadsPlaylist: ch.contentDetails?.relatedPlaylists?.uploads || null,
        uploadFrequency: raw.uploadFrequency || null
    };
}

function normalizeVideos(raw) {
    const videos = raw?.popularVideos || [];
    return videos.map((v, i) => {
        const s = v.snippet || {};
        const stats = v.statistics || {};
        const cd = v.contentDetails || {};

        return {
            no: i + 1,
            id: v.id,
            title: s.title,
            publishedAt: s.publishedAt,
            thumbnails: s.thumbnails || {},
            duration: cd.duration || null,
            statistics: {
                viewCount: parseInt(stats.viewCount || '0', 10),
                likeCount: parseInt(stats.likeCount || '0', 10),
                commentCount: parseInt(stats.commentCount || '0', 10)
            },
            url: `https://www.youtube.com/watch?v=${v.id}`
        };
    });
}

function normalizePlaylists(raw) {
    const playlists = raw?.playlists || [];
    return playlists.map((p, i) => ({
        no: i + 1,
        id: p.id,
        title: p.snippet?.title || '',
        publishedAt: p.snippet?.publishedAt || null,
        itemCount: parseInt(p.contentDetails?.itemCount || '0', 10),
        thumbnails: p.snippet?.thumbnails || {},
        url: `https://www.youtube.com/playlist?list=${p.id}`
    }));
}

async function youtubeStalk(input) {
    const cookie = await getCookie();
    const url = `${CONFIG.BASE_URL}?action=channel-full&input=${encodeURIComponent(input)}`;

    const { data, status } = await axios.get(url, {
        headers: buildHeaders(cookie),
        timeout: CONFIG.TIMEOUT,
        validateStatus: () => true
    });

    if (status !== 200) {
        throw new Error(`HTTP ${status}: ${JSON.stringify(data).slice(0, 200)}`);
    }

    const channel = normalizeChannel(data);
    if (!channel) {
        throw new Error('Channel YouTube tidak ditemukan.');
    }

    const videos = normalizeVideos(data);
    const playlists = normalizePlaylists(data);
    const totalViews = videos.reduce((a, v) => a + v.statistics.viewCount, 0);
    const totalLikes = videos.reduce((a, v) => a + v.statistics.likeCount, 0);
    const totalComments = videos.reduce((a, v) => a + v.statistics.commentCount, 0);

    return {
        status: true,
        result: {
            channel,
            stats: {
                channel_subscribers: channel.statistics.subscriberCount,
                channel_total_views: channel.statistics.viewCount,
                channel_video_count: channel.statistics.videoCount,
                popular_videos: videos.length,
                popular_total_views: totalViews,
                popular_total_likes: totalLikes,
                popular_total_comments: totalComments,
                avg_views: videos.length ? Math.round(totalViews / videos.length) : 0,
                avg_likes: videos.length ? Math.round(totalLikes / videos.length) : 0
            },
            videos,
            playlists
        }
    };
}

module.exports = {
    name: 'YouTube Stalk',
    desc: 'Stalk informasi lengkap channel YouTube (tanpa menyimpan ke server)',
    category: 'Stalker',
    params: ['username'],
    async run(req, res) {
        try {
            const username = (req.query.username || req.query.input || req.query.q || req.body?.username || '').trim();

            if (!username) {
                return res.status(400).json({
                    status: false,
                    message: 'Parameter username wajib diisi! Contoh: @VinssBotz'
                });
            }

            const result = await youtubeStalk(username);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.message
            });
        }
    }
};
