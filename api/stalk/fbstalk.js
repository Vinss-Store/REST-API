const axios = require('axios');
const cheerio = require('cheerio');

async function fbStalk(username) {
    const cleanUsername = username.replace(/^@/, '').trim();
    if (!cleanUsername) {
        throw new Error('Username Facebook tidak valid!');
    }

    const profileUrl = `https://www.facebook.com/${encodeURIComponent(cleanUsername)}`;
    const { data } = await axios.get(profileUrl, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
        },
        timeout: 25000,
        maxRedirects: 5
    });

    const $ = cheerio.load(data);
    const meta = (prop) =>
        $(`meta[property="${prop}"]`).attr('content') ||
        $(`meta[name="${prop}"]`).attr('content') ||
        null;

    const name = meta('og:title');
    const description = meta('og:description');
    const image = meta('og:image');
    const url = meta('og:url') || profileUrl;
    const title = $('title').text().trim() || null;

    if (!name && !title) {
        throw new Error('Profil Facebook tidak ditemukan atau tidak dapat diakses.');
    }

    return {
        status: true,
        result: {
            username: cleanUsername,
            name,
            description,
            image,
            url,
            title
        }
    };
}

module.exports = {
    name: 'Facebook Stalk',
    desc: 'Stalk informasi publik profil Facebook berdasarkan username (tanpa menyimpan ke server)',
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

            const result = await fbStalk(username);
            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.message
            });
        }
    }
};
