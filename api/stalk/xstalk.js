const axios = require('axios');

const UA = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';

async function xstalk(username) {
    const cleanUsername = username.replace(/^@/, '').trim();
    if (!cleanUsername) {
        throw new Error('Username Twitter/X tidak valid!');
    }

    const { data } = await axios.get('https://twexapi.io/api/tools/twitter-viewer', {
        params: { username: cleanUsername },
        headers: {
            Accept: 'application/json',
            'User-Agent': UA,
            Referer: 'https://twexapi.io/twitter-stalker',
            Origin: 'https://twexapi.io'
        },
        timeout: 15000
    });

    const p = data?.profile;
    if (!p) {
        throw new Error('Profil Twitter/X tidak ditemukan.');
    }

    return {
        status: true,
        result: {
            username: p.username || cleanUsername,
            name: p.name || null,
            bio: p.description || null,
            location: p.location || null,
            avatar: p.avatarUrl || null,
            avatarOriginal: p.avatarOriginalUrl || null,
            verified: Boolean(p.verified),
            protected: Boolean(p.protected),
            followers: p.followers ?? 0,
            following: p.following ?? 0,
            posts: p.posts ?? 0,
            createdAt: p.createdAt || null,
            cached: Boolean(data.cached),
            nextCursor: data.nextCursor || null,
            tweets: (data.tweets || []).map((v) => ({
                id: v.id,
                text: v.text,
                createdAt: v.createdAt,
                likes: v.likes ?? 0,
                reposts: v.reposts ?? 0,
                replies: v.replies ?? 0,
                views: v.views ?? 0,
                url: v.url || null
            }))
        }
    };
}

module.exports = {
    name: 'Twitter / X Stalk',
    desc: 'Stalk profil dan tweet terbaru akun Twitter/X berdasarkan username',
    category: 'Stalker',
    params: ['username'],
    async run(req, res) {
        try {
            const username = (req.query.username || req.query.q || req.body?.username || '').trim();

            if (!username) {
                return res.status(400).json({
                    status: false,
                    message: 'Parameter username wajib diisi!'
                });
            }

            const result = await xstalk(username);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.response?.data?.error || error.message
            });
        }
    }
};
