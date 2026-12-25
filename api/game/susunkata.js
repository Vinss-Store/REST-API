const { susunkata, pickResult } = require('../../lib/games');

module.exports = {
    name: 'Susun Kata',
    desc: 'Ambil soal game Susun Kata secara acak (tambahkan ?all=true untuk semua soal)',
    category: 'Games',
    params: [],
    async run(req, res) {
        try {
            const list = await susunkata();
            return res.status(200).json({
                status: true,
                result: pickResult(list, req.query)
            });
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.message
            });
        }
    }
};
