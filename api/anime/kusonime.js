const { kusonime } = require('../../lib/anime');

module.exports = {
    name: 'Kusonime Search',
    desc: 'Cari anime batch subtitle Indonesia di Kusonime',
    category: 'Anime',
    params: ['q'],
    async run(req, res) {
        try {
            const source = req.method === 'GET' ? req.query : (req.body || {});
            const query = String(source.q || source.query || '').trim();

            if (!query) {
                return res.status(400).json({
                    status: false,
                    message: 'Parameter q wajib diisi!'
                });
            }

            const result = await kusonime(query);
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
