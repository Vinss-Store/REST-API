const axios = require('axios');

const UA = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
const BASE = 'https://profilestalker.app';

async function igstalk(username) {
    const cleanUsername = username.replace(/^@/, '').trim();
    if (!cleanUsername) {
        throw new Error('Username Instagram tidak valid!');
    }

    const { data } = await axios.get(`${BASE}/api/public/profile`, {
        params: { username: cleanUsername },
        headers: {
            Accept: 'application/json',
            'User-Agent': UA,
            Referer: `${BASE}/`,
            Origin: BASE
        },
        timeout: 15000
    });

    const p = data?.profile;
    if (!p) {
        throw new Error('Profil Instagram tidak ditemukan.');
    }

    const avatarUrl = p.profilePictureUrl
        ? (p.profilePictureUrl.startsWith('http') ? p.profilePictureUrl : BASE + p.profilePictureUrl)
        : null;

    return {
        status: true,
        result: {
            username: p.username || cleanUsername,
            name: p.fullName || null,
            bio: p.biography || null,
            avatar: avatarUrl,
            followers: p.followerCount ?? 0,
            following: p.followingCount ?? 0,
            posts: p.mediaCount ?? 0,
            verified: Boolean(p.isVerified),
            private: Boolean(p.isPrivate),
            retrievedAt: data.retrievedAt || null
        }
    };
}

module.exports = {
    name: 'Instagram Stalk',
    desc: 'Stalk profil akun Instagram berdasarkan username',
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

            const result = await igstalk(username);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.response?.data?.error || error.message
            });
        }
    }
};
