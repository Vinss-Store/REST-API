const axios = require('axios');

async function tiktokStalk(username) {
    const cleanUsername = username.replace(/^@/, '').trim();
    if (!cleanUsername) {
        throw new Error('Username TikTok tidak valid!');
    }

    const res = await axios.get(`https://www.tiktok.com/@${cleanUsername}`, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
            Accept: 'text/html'
        },
        timeout: 20000
    });

    const match = res.data.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([^<]+)<\/script>/);
    if (!match) {
        throw new Error('Tidak dapat parse data TikTok dari HTML');
    }

    const json = JSON.parse(match[1]);
    const userDetail = json?.__DEFAULT_SCOPE__?.['webapp.user-detail'];
    const u = userDetail?.userInfo?.user;
    const stats = userDetail?.userInfo?.stats;

    if (!u) {
        throw new Error('User TikTok tidak ditemukan');
    }

    return {
        status: true,
        result: {
            id: u.id || '',
            username: u.uniqueId || cleanUsername,
            nickname: u.nickname || '',
            bio: u.signature || '',
            avatar: u.avatarLarger || u.avatarMedium || '',
            followers: stats?.followerCount ?? 0,
            following: stats?.followingCount ?? 0,
            likes: stats?.heartCount ?? stats?.heart ?? 0,
            videos: stats?.videoCount ?? 0,
            verified: u.verified || false,
            privateAccount: u.privateAccount || u.secret || false,
            url: `https://www.tiktok.com/@${u.uniqueId || cleanUsername}`
        }
    };
}

module.exports = {
    name: 'TikTok Stalk',
    desc: 'Stalk profil akun TikTok berdasarkan username (tanpa menyimpan ke server)',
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

            const result = await tiktokStalk(username);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.message
            });
        }
    }
};
