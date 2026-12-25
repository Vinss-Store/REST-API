const { mangaSearch } = require('../../lib/anime');

module.exports = {
    name: 'Manga Search',
    desc: 'Cari manga dari mangak.io berdasarkan judul',
    category: 'Anime',
    params: ['q'],
    async run(req, res) {
        try {
            const source = req.method === 'GET' ? req.query : (req.body || {});
            const query = String(source.q || source.query || '').trim();
            const parsedLimit = Number.parseInt(source.limit, 10);
            const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 50) : 24;

            if (!query) {
                return res.status(400).json({
                    status: false,
                    message: 'Parameter q wajib diisi!'
                });
            }

            const result = await mangaSearch(query, limit);
            return res.status(200).json({
                status: true,
                result
            });
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.message
            });
        }
    }
};
