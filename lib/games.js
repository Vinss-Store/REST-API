const axios = require('axios');
const cheerio = require('cheerio');

const UAs = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15',
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
];

const TIMEOUT = 20000;

function fakeUa() {
    return UAs[Math.floor(Math.random() * UAs.length)];
}

async function fetchHtml(url) {
    const { data } = await axios.get(url, {
        headers: { 'User-Agent': fakeUa() },
        timeout: TIMEOUT
    });
    return cheerio.load(data);
}

function pickResult(list, query = {}) {
    if (!Array.isArray(list) || list.length === 0) {
        throw new Error('Data soal tidak ditemukan.');
    }
    const all = String(query.all || '').toLowerCase() === 'true';
    if (all) return list;
    return list[Math.floor(Math.random() * list.length)];
}

async function tebakGambar() {
    const level = Math.floor(Math.random() * 136);
    const eq = Math.floor(Math.random() * 20);
    const $ = await fetchHtml(`https://jawabantebakgambar.net/level-${level}/`);

    const href = $('ul > * > a').eq(eq);
    const jwbn = href.find('span').text().trim();
    const img = href.find('img').attr('data-src');

    if (!jwbn || !img) {
        throw new Error('Gagal mengambil soal tebak gambar.');
    }

    return {
        image: 'https://jawabantebakgambar.net' + img,
        jawaban: jwbn,
        petunjuk: jwbn.replace(/[AIUEOaiueo]/g, '_')
    };
}

async function asahotak() {
    const $ = await fetchHtml('https://www.cademedia.com/jawaban-tebak-tebakan-asah-otak');
    const result = [];
    const go = $('body').find('div.entry-content').text().split('P:');

    for (let i = 2; i < go.length; i++) {
        const parts = go[i].split('J:');
        if (parts.length < 2) continue;
        const pertanyaan = parts[0].trim();
        const rawAns = parts[1].split('Level')[0];
        const jawaban = (i === 229 ? rawAns.split('Demikian')[0] : rawAns).trim();
        if (pertanyaan && jawaban) {
            result.push({ pertanyaan, jawaban });
        }
    }

    return result;
}

async function family100() {
    const $ = await fetchHtml('https://teknologital.com/kunci-jawaban-ica-ica');
    const result = [];
    const go = $('body').find('article.blog-post > div.row > div').text().split('Jawaban :');

    for (let i = 2; i < go.length; i++) {
        const pertanyaan = go[i - 1].split('\n')[1]?.trim();
        const jawaban = go[i].split('\n')[0]?.trim();
        if (pertanyaan && jawaban) {
            result.push({ pertanyaan, jawaban });
        }
    }

    return result;
}

async function siapakah() {
    const $ = await fetchHtml('https://tutorialaplikasi.com/kunci-jawaban-tebak-siapakah-aku/');
    const result = [];

    $('body').find('li').each((_, el) => {
        const html = $(el).html() || '';
        const x = html.split('<strong>')[0]?.trim();
        const y = $(el).find('strong').text().trim();
        result.push({ pertanyaan: x, jawaban: y });
    });

    return result.slice(11, 111).filter((item) => item.pertanyaan && item.jawaban);
}

async function susunkata() {
    const $ = await fetchHtml('https://www.cademedia.com/jawaban-tebak-tebakan-susun-kata');
    const go = $('body').find('article').text();
    const result = [];

    for (let i = 2; i < 350; i++) {
        if ([21, 51, 101, 151, 201, 251, 301].includes(i)) continue;
        const chunk = go.split('Level ' + i)[1];
        if (!chunk) continue;
        const colonParts = chunk.split(':');
        if (colonParts.length < 2) continue;

        const tipe = colonParts[0];
        const huruf = colonParts[1];
        const afterAnswer = chunk.split('Jawaban')[1];
        if (!afterAnswer) continue;

        const jawaban = [50, 100, 150, 200, 250, 300].includes(i)
            ? afterAnswer.split('Susun')[0]
            : afterAnswer.split('Level')[0];

        result.push({
            tipe: tipe.trim(),
            huruf: huruf.replace(/(Jawaban)/gi, '').trim(),
            jawaban: jawaban.replace(/:/g, '').trim()
        });
    }

    return result.slice(2);
}

async function tekateki() {
    const $ = await fetchHtml('https://www.kabargames.id/kunci-jawaban-tebak-tebakan-2020');
    const x = $('article.Wysiwyg').text();
    const result = [];

    for (let i = 1; i < 201; i++) {
        const chunk = x.split(`Level ${i}\nPertanyaan:`)[1];
        if (!chunk) continue;
        const q = chunk.split('\nJawaban')[0]?.trim();
        const a = chunk.split('\nJawaban: ')[1]?.trim();
        if (q && a) {
            result.push({ pertanyaan: q, jawaban: a.split('\n')[0] });
        }
    }

    return result;
}

async function cakLontong() {
    const $ = await fetchHtml('https://gamedaim.com/tips/kunci-jawaban-tts-cak-lontong-2020/amp/');
    const result = [];

    $('div.amp-wp-article-content').each((_, el) => {
        const xx = $(el).find('p').next().next().next().next().next().next().next().text();
        const pSplit = xx.split(/Pertanyaan:/gi);
        const jSplit = xx.split(/Jawaban:/gi);
        const kSplit = xx.split(/Keterangan:/gi);

        for (let i = 1; i < 100; i++) {
            const pertanyaan = pSplit[i]?.split(/Jawaban:/gi)[0]?.trim();
            const jawaban = jSplit[i]?.split(/Keterangan:/gi)[0]?.trim();
            const keterangan = kSplit[i]?.split(/Pertanyaan:/gi)[0]?.trim();
            if (pertanyaan && jawaban) {
                result.push({ pertanyaan, jawaban, keterangan: keterangan || '' });
            }
        }
    });

    return result;
}

module.exports = {
    fakeUa,
    pickResult,
    tebakGambar,
    asahotak,
    family100,
    siapakah,
    susunkata,
    tekateki,
    cakLontong
};
