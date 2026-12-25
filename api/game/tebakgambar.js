const { tebakGambar } = require('../../lib/games');

module.exports = {
    name: 'Tebak Gambar',
    desc: 'Ambil soal game Tebak Gambar secara acak beserta jawaban dan petunjuk',
    category: 'Games',
    params: [],
    async run(req, res) {
        try {
            const result = await tebakGambar();
            return res.status(200).json({
                status: true,
                result
            });
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.message
            });
        }
    }
};
