const { siapakah, pickResult } = require('../../lib/games');

module.exports = {
    name: 'Siapakah Aku',
    desc: 'Ambil soal game Tebak Siapakah Aku secara acak (tambahkan ?all=true untuk semua soal)',
    category: 'Games',
    params: [],
    async run(req, res) {
        try {
            const list = await siapakah();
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
