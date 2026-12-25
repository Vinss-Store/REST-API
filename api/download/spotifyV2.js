const axios = require('axios');
const crypto = require('crypto');
const { TextEncoder } = require('util');

const SPOTUBEDL_BASE = 'https://spotubedl.com';
const SPOTUBEDL_UA = 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36';
const SPOTSAVER_BASE = 'https://spotsaver.net';
const SPOTSAVER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const VALID_TYPES = ['track', 'album', 'artist', 'playlist'];
const textEncoder = new TextEncoder();

class SpotubeDL {
    constructor(base = SPOTUBEDL_BASE) {
        this.base = base.replace(/\/$/, '');
        this.serverKey = null;
        this.headers = { 'User-Agent': SPOTUBEDL_UA, Origin: this.base, Referer: `${this.base}/` };
        this.client = axios.create({ baseURL: this.base, validateStatus: () => true });
    }
    _toUint32BE(n) { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; }
    _randomPath() { return `/${crypto.randomBytes(6).toString('hex')}/${crypto.randomBytes(8).toString('hex')}/${crypto.randomBytes(6).toString('hex')}`; }
    _randomHeader() { return `x-${crypto.randomBytes(8).toString('hex')}`; }
    _spdlInfo(kind, pathStr, rid, ver, exp) {
        const prefix = { env: 'spdl-env:1:', req: 'spdl-req:1:', aad: 'spdl-aad:', raqd: 'spdl-req-aad:' }[kind];
        if (kind === 'env' || kind === 'req') return Buffer.concat([textEncoder.encode(prefix), textEncoder.encode(pathStr), Buffer.from([0]), rid]);
        return Buffer.concat([textEncoder.encode(prefix), Buffer.from([ver, 0, 0, 0, 0]), this._toUint32BE(exp), textEncoder.encode(pathStr), Buffer.from([0]), rid]);
    }
    _exportPub(pub) { const jwk = pub.export({ format: 'jwk' }); return Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]); }
    _importPub(raw) {
        if (raw.length !== 65 || raw[0] !== 4) throw new Error('Public key tidak valid');
        return crypto.createPublicKey({
            key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') },
            format: 'jwk'
        });
    }
    _computeShared(priv, peer) { return crypto.diffieHellman({ privateKey: priv, publicKey: this._importPub(peer) }); }
    _deriveKey(secret, salt, input) { return Buffer.from(crypto.hkdfSync('sha256', secret, salt, input, 32)); }
    _gcmEncrypt(key, iv, plain, aad) { const c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(aad); return Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]); }
    _gcmDecrypt(key, iv, ct, aad) { const d = crypto.createDecipheriv('aes-256-gcm', key, iv); d.setAAD(aad); d.setAuthTag(ct.subarray(-16)); return Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]); }
    _packEnvelope(e) { return Buffer.concat([Buffer.from([e.v, e.f]), this._toUint32BE(e.exp), e.rid, e.salt, e.pub, e.iv, this._toUint32BE(e.ct.length), e.ct]); }
    _unpackEnvelope(buf) {
        if (buf.length < 119) throw new Error('Response terenkripsi terlalu pendek');
        const v = buf[0], f = buf[1], exp = buf.readUInt32BE(2), rid = buf.subarray(6, 22), salt = buf.subarray(22, 38), pub = buf.subarray(38, 103), iv = buf.subarray(103, 115), len = buf.readUInt32BE(115), ct = buf.subarray(119);
        if (ct.length !== len) throw new Error('Panjang ciphertext tidak cocok');
        return { v, f, exp, rid, salt, pub, iv, ct };
    }
    async serverPub(timeout = 30000) {
        if (this.serverKey) return this.serverKey;
        const res = await this.client.get(this._randomPath(), {
            headers: { ...this.headers, Accept: 'text/plain', 'Cache-Control': 'no-store' },
            responseType: 'text',
            timeout
        });
        if (res.status < 200 || res.status >= 300) throw new Error(`[spotubedl-key] HTTP ${res.status}`);
        const key = Buffer.from(String(res.data || '').trim(), 'base64');
        if (key.length !== 65 || key[0] !== 4) throw new Error('Public key server tidak valid');
        this.serverKey = key;
        return key;
    }
    async securePost(apiPath, body = null, timeout = 30000) {
        const postPath = this._randomPath();
        const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
        const payload = JSON.stringify({ path: normalizedPath, method: 'POST', body });
        const serverPub = await this.serverPub(timeout);
        const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
        const clientPub = this._exportPub(publicKey);
        const secret = this._computeShared(privateKey, serverPub);
        const rid = crypto.randomBytes(16), salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
        const exp = Math.floor(Date.now() / 1000) + 60;
        const key = this._deriveKey(secret, salt, this._spdlInfo('req', postPath, rid));
        const aad = this._spdlInfo('raqd', postPath, rid, 1, exp);
        const ct = this._gcmEncrypt(key, iv, Buffer.from(payload, 'utf8'), aad);
        const envelope = this._packEnvelope({ v: 1, f: 2, exp, rid, salt, pub: clientPub, iv, ct });
        const res = await this.client.post(postPath, envelope, {
            headers: {
                ...this.headers,
                [this._randomHeader()]: clientPub.toString('base64'),
                'Content-Type': 'application/octet-stream',
                Accept: 'application/octet-stream, application/json'
            },
            responseType: 'arraybuffer',
            timeout
        });
        const rawBuf = Buffer.from(res.data || '');
        if (res.status < 200 || res.status >= 300) { this.serverKey = null; throw new Error(`[spotubedl] HTTP ${res.status}`); }
        let env;
        try { env = this._unpackEnvelope(rawBuf); } catch (err) { this.serverKey = null; throw err; }
        if (env.v !== 1) { this.serverKey = null; throw new Error('Versi envelope tidak didukung'); }
        try {
            const key2 = this._deriveKey(this._computeShared(privateKey, env.pub), env.salt, this._spdlInfo('env', postPath, env.rid));
            const plain = this._gcmDecrypt(key2, env.iv, env.ct, this._spdlInfo('aad', postPath, env.rid, env.v, env.exp));
            return { ok: true, data: JSON.parse(plain.toString('utf8')) };
        } catch (err) { this.serverKey = null; throw err; }
    }
    search(query, timeout = 30000) { return this.securePost('/api/info/search', { query }, timeout); }
}

const spotubeClient = new SpotubeDL();

class SpotifyPlay {
    constructor() {
        this.spotsaverBase = SPOTSAVER_BASE;
        this.spotsaverHeaders = {
            'User-Agent': SPOTSAVER_UA,
            Referer: `${this.spotsaverBase}/en/spotify-track-downloader/`,
            Origin: this.spotsaverBase,
            Accept: 'application/json, text/plain, */*',
            'Accept-Language': 'en-US,en;q=0.9,id;q=0.8'
        };
        this.client = axios.create({ timeout: 30000, validateStatus: () => true });
    }
    _snake(obj) {
        if (obj === null || obj === undefined) return obj;
        if (Array.isArray(obj)) return obj.map((i) => this._snake(i));
        if (typeof obj === 'object' && obj.constructor === Object) {
            const r = {};
            for (const k of Object.keys(obj)) r[k.replace(/([a-z])([A-Z])/g, '$1_$2').replace(/@/g, 'at_').toLowerCase()] = this._snake(obj[k]);
            return r;
        }
        return obj;
    }
    _parseBool(val, def = true) {
        if (val === undefined || val === null || val === '') return def;
        if (typeof val === 'boolean') return val;
        const s = String(val).trim().toLowerCase();
        return s !== 'false' && s !== '0' && s !== 'no';
    }
    _formatClock(sec) { const t = Math.max(0, Math.round(Number(sec) || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
    _splitQueryTitleArtist(raw) {
        const text = String(raw || '').trim();
        const m = text.match(/^(.+?)\s+[-–—]\s+(.+)$/);
        return m ? { title: m[1].trim(), artist: m[2].trim() } : { title: text, artist: '' };
    }
    _parseDurationToSeconds(value) {
        if (value === null || value === undefined || value === '') return null;
        if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
        const text = String(value).trim();
        if (/^\d+(?:\.\d+)?$/.test(text)) return Math.round(Number(text));
        if (text.includes(':')) {
            const parts = text.split(':').map(Number);
            if (parts.length >= 2 && parts.every((n) => Number.isFinite(n))) return Math.round(parts.reduce((acc, n) => acc * 60 + n, 0));
        }
        return null;
    }
    _parseReleaseDate(raw) {
        if (!raw) return null;
        if (typeof raw === 'string') return raw.trim() ? raw.trim().slice(0, 10) : null;
        if (typeof raw === 'object' && typeof raw.isoString === 'string') return raw.isoString.trim().slice(0, 10);
        return null;
    }
    _extractEntityId(raw, expectedType) {
        if (!raw || typeof raw !== 'string') return '';
        const t = raw.trim();
        const tp = expectedType || 'track|album|artist|playlist';
        const m1 = t.match(new RegExp(`^spotify:(?:${tp}):([A-Za-z0-9]+)$`, 'i'));
        if (m1?.[1]) return m1[1];
        const m2 = t.match(new RegExp(`open\\.spotify\\.com\\/(?:intl-[a-z0-9-]+\\/)?(?:${tp})\\/([A-Za-z0-9]+)`, 'i'));
        if (m2?.[1]) return m2[1];
        if (/^[A-Za-z0-9]{22}$/.test(t)) return t;
        return '';
    }
    _isSpotifyInput(input) {
        const v = String(input || '').trim();
        if (!v) return false;
        if (/^spotify:(track|album|artist|playlist):[A-Za-z0-9]+$/i.test(v)) return true;
        if (/^[A-Za-z0-9]{22}$/.test(v)) return true;
        return /^https?:\/\/open\.spotify\.com\//i.test(v);
    }
    _parseSpotifyInput(input, expectedType) {
        if (!input?.trim()) throw new Error('URL atau ID Spotify wajib diisi.');
        const v = input.trim();
        const m1 = v.match(/^spotify:(track|album|artist|playlist):([A-Za-z0-9]+)$/i);
        if (m1) { const type = m1[1].toLowerCase(); if (expectedType && type !== expectedType) throw new Error(`Expected ${expectedType}`); return { type, id: m1[2] }; }
        if (/^[A-Za-z0-9]{22}$/.test(v)) { if (!expectedType) throw new Error("Parameter 'type' wajib saat memakai ID."); return { type: expectedType, id: v }; }
        if (!/^https?:\/\//i.test(v)) throw new Error('URL harus domain open.spotify.com');
        const url = new URL(v);
        if (url.hostname.toLowerCase() !== 'open.spotify.com') throw new Error('URL harus domain open.spotify.com');
        const parts = url.pathname.split('/').filter(Boolean);
        const ti = parts.findIndex((p) => VALID_TYPES.includes(p));
        if (ti < 0 || !parts[ti + 1]) throw new Error('URL Spotify tidak valid');
        const type = parts[ti];
        if (expectedType && type !== expectedType) throw new Error(`Expected ${expectedType}`);
        return { type, id: parts[ti + 1] };
    }
    _normalizeImages(item) {
        const rawList = Array.isArray(item.images) ? item.images : Array.isArray(item.album?.images) ? item.album.images : [];
        const urls = rawList.map((img) => (typeof img === 'string' ? img.trim() : img?.url?.trim() || '')).filter(Boolean);
        const direct = [item.cover, item.coverUrl, item.thumbnail, item.image, item.artwork].filter((u) => typeof u === 'string' && u.trim()).map((u) => u.trim());
        const merged = [...new Set([...urls, ...direct])];
        return { cover: merged[0] || null, images: merged };
    }
    _normalizeArtists(item) {
        if (Array.isArray(item.artists)) {
            return item.artists.map((a) => {
                if (typeof a === 'string') return a.trim() ? { id: null, name: a.trim(), url: null } : null;
                if (a && typeof a === 'object') {
                    const id = a.id || this._extractEntityId(a.external_urls?.spotify || a.url || a.uri || '', 'artist') || null;
                    const name = typeof a.name === 'string' ? a.name.trim() : typeof a.title === 'string' ? a.title.trim() : null;
                    const url = a.external_urls?.spotify || (typeof a.url === 'string' ? a.url : null) || (id && /^[A-Za-z0-9]{22}$/.test(String(id)) ? `https://open.spotify.com/artist/${id}` : null);
                    return name || id ? { id, name, url } : null;
                }
                return null;
            }).filter(Boolean);
        }
        const t = typeof item.artists === 'string' ? item.artists : typeof item.artist === 'string' ? item.artist : '';
        if (t.trim()) return t.split(/\s*,\s*/).map((n) => n.trim()).filter(Boolean).map((name) => ({ id: null, name, url: null }));
        return [];
    }
    _normalizeAlbum(item) {
        const rf = this._parseReleaseDate(item.release_date || item.releaseDate);
        if (item.album && typeof item.album === 'object') {
            const id = item.album.id || this._extractEntityId(item.album.external_urls?.spotify || item.album.url || item.album.uri || '', 'album') || null;
            const name = item.album.name || item.album.title || null;
            if (!name && !id) return null;
            return {
                id,
                name,
                releaseDate: this._parseReleaseDate(item.album.release_date || item.album.releaseDate) || rf,
                totalTracks: item.album.total_tracks ?? item.album.totalTracks ?? null,
                url: item.album.external_urls?.spotify || item.album.url || (id ? `https://open.spotify.com/album/${id}` : null)
            };
        }
        const albumName = typeof item.album === 'string' ? item.album.trim() : typeof item.albumName === 'string' ? item.albumName.trim() : '';
        return albumName ? { id: null, name: albumName, releaseDate: rf, totalTracks: null, url: null } : null;
    }
    _parseDurationMs(item) {
        if (typeof item.duration_ms === 'number' && Number.isFinite(item.duration_ms)) return Math.round(item.duration_ms);
        if (typeof item.durationMs === 'number') return Math.round(item.durationMs);
        if (typeof item.duration_sec === 'number') return Math.round(item.duration_sec * 1000);
        if (typeof item.durationSeconds === 'number') return Math.round(item.durationSeconds * 1000);
        if (typeof item.duration === 'number') return item.duration >= 10000 ? Math.round(item.duration) : Math.round(item.duration * 1000);
        if (typeof item.duration === 'string' && item.duration.trim()) { const s = this._parseDurationToSeconds(item.duration); return s !== null ? s * 1000 : null; }
        return null;
    }
    _mapEmbedTrackItem(item, index) {
        if (!item || typeof item !== 'object') return null;
        const rawUri = typeof item.uri === 'string' ? item.uri : '';
        const trackId = item.id || this._extractEntityId(rawUri || item.external_urls?.spotify || item.url || '', 'track') || null;
        const isId = Boolean(trackId && /^[A-Za-z0-9]{22}$/.test(String(trackId)));
        let artists = this._normalizeArtists(item);
        if (!artists.length && typeof item.subtitle === 'string' && item.subtitle.trim()) {
            artists = item.subtitle.replace(/\u00a0/g, ' ').split(',').map((n) => n.trim()).filter(Boolean).map((name) => ({ id: null, name, url: null }));
        }
        const durationMs = this._parseDurationMs(item);
        return {
            index: index + 1,
            id: trackId,
            name: item.title || item.name || null,
            artists,
            durationMs,
            duration: durationMs !== null ? this._formatClock(durationMs / 1000) : null,
            explicit: item.explicit ?? item.isExplicit ?? null,
            previewUrl: item.preview_url || item.previewUrl || item.audioPreview?.url || null,
            url: item.external_urls?.spotify || (isId ? `https://open.spotify.com/track/${trackId}` : null),
            uri: rawUri || (isId ? `spotify:track:${trackId}` : null)
        };
    }
    _mapSpotubeItem(item, type) {
        if (!item || typeof item !== 'object') return null;
        const { cover, images } = this._normalizeImages(item);
        const rawUrl = item.external_urls?.spotify || item.spotifyUrl || (typeof item.url === 'string' ? item.url : null) || null;
        const id = item.id || item.spotifyId || this._extractEntityId(rawUrl || item.uri || '', type) || null;
        const isId = Boolean(id && /^[A-Za-z0-9]{22}$/.test(String(id)));
        const url = rawUrl?.includes('open.spotify.com') ? rawUrl : isId ? `https://open.spotify.com/${type}/${id}` : rawUrl;
        const uri = item.uri || (isId ? `spotify:${type}:${id}` : null);
        const albumObj = this._normalizeAlbum(item);
        const rawTracks = type !== 'track' ? (Array.isArray(item.tracks) ? item.tracks : Array.isArray(item.tracks?.items) ? item.tracks.items.map((e) => (e?.track ? e.track : e)) : Array.isArray(item.trackList) ? item.trackList : []) : [];
        const tracks = rawTracks.map((t, i) => this._mapEmbedTrackItem(t, i)).filter(Boolean);
        const result = {
            type, id, name: item.name || item.title || null, artists: this._normalizeArtists(item), album: albumObj,
            releaseDate: this._parseReleaseDate(item.release_date || item.releaseDate) || albumObj?.releaseDate || null,
            cover, images, durationMs: this._parseDurationMs(item), explicit: item.explicit ?? null, popularity: item.popularity ?? null,
            genres: Array.isArray(item.genres) ? item.genres : [],
            followers: item.followers?.total ?? (typeof item.followers === 'number' ? item.followers : null),
            totalTracks: item.total_tracks ?? item.totalTracks ?? item.tracks?.total ?? (tracks.length || null),
            owner: null, description: item.description || null, previewUrl: item.preview_url || item.previewUrl || null,
            url, uri, source: 'spotubedl'
        };
        if (type !== 'track') result.tracks = tracks;
        return result;
    }
    _extractSpotubeBucket(data, keys) {
        if (!data || typeof data !== 'object') return [];
        for (const k of keys) { if (Array.isArray(data[k])) return data[k]; }
        if (data.data && typeof data.data === 'object') { for (const k of keys) { if (Array.isArray(data.data[k])) return data.data[k]; } }
        return [];
    }
    async search({ query = '', q = '', keyword = '', type = 'all', limit = 10, timeout = 30000 } = {}) {
        const kw = String(query || q || keyword || '').trim();
        if (!kw) throw new Error("Parameter 'q' wajib diisi.");
        const lim = Math.min(Math.max(Number(limit) || 10, 1), 50);
        const reqType = String(type || 'all').toLowerCase();
        const types = reqType === 'all' ? VALID_TYPES : [reqType];
        const bucketKeys = { track: ['tracks', 'results'], album: ['albums'], artist: ['artists'], playlist: ['playlists'] };
        const split = this._splitQueryTitleArtist(kw);
        const candidates = [...new Set([kw, ...(split.artist ? [`${split.title} ${split.artist}`, split.title] : [])])];
        let last = { query: kw, source: 'spotubedl', tracks: [], albums: [], artists: [], playlists: [] };
        for (const cand of candidates) {
            const response = await spotubeClient.search(cand, Number(timeout) || 30000);
            if (!response.ok) throw new Error('Gagal melakukan pencarian');
            const data = response.data || {};
            const result = { query: kw, source: 'spotubedl', tracks: [], albums: [], artists: [], playlists: [] };
            for (const t of VALID_TYPES) {
                if (types.includes(t)) result[`${t}s`] = this._extractSpotubeBucket(data, bucketKeys[t]).slice(0, lim).map((item) => this._mapSpotubeItem(item, t)).filter(Boolean);
            }
            last = result;
            if (result.tracks.length + result.albums.length + result.artists.length + result.playlists.length > 0) break;
        }
        return { status: true, result: this._snake(last) };
    }
    _findEntity(value, type, id, depth = 0) {
        if (!value || typeof value !== 'object' || depth > 12) return null;
        if ((value.id === id || value.uri === `spotify:${type}:${id}`) && (value.name || value.title)) return value;
        for (const child of Object.values(value)) { const f = this._findEntity(child, type, id, depth + 1); if (f) return f; }
        return null;
    }
    async _detailFromEmbed(type, id) {
        const spotifyUrl = `https://open.spotify.com/${type}/${id}`;
        const [oembedRes, embedRes] = await Promise.all([
            this.client.get(`https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`, { headers: { 'User-Agent': 'Mozilla/5.0' } }).catch(() => null),
            this.client.get(`https://open.spotify.com/embed/${type}/${id}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, responseType: 'text' })
        ]);
        const oembed = oembedRes?.status < 400 && typeof oembedRes?.data === 'object' ? oembedRes.data : null;
        const html = String(embedRes.data || '');
        const nd = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
        let entity = null;
        if (nd) { try { const p = JSON.parse(nd[1]); entity = p?.props?.pageProps?.state?.data?.entity || this._findEntity(p, type, id); } catch {} }
        let artists = Array.isArray(entity?.artists)
            ? entity.artists.map((a) => { const aid = a.id || (typeof a.uri === 'string' ? a.uri.split(':').pop() : null); return { id: aid || null, name: a.name || null, url: aid ? `https://open.spotify.com/artist/${aid}` : null }; })
            : [];
        if (!artists.length && typeof entity?.subtitle === 'string') {
            artists = entity.subtitle.replace(/\u00a0/g, ' ').split(',').map((n) => n.trim()).filter(Boolean).map((name) => ({ id: null, name, url: null }));
        }
        const coverSources = Array.isArray(entity?.visualIdentity?.image) ? entity.visualIdentity.image : Array.isArray(entity?.coverArt?.sources) ? entity.coverArt.sources : [];
        const imageUrls = [
            ...(Array.isArray(entity?.images) ? entity.images.map((img) => (typeof img === 'string' ? img : img?.url)) : []),
            ...coverSources.map((img) => (typeof img === 'string' ? img : img?.url)),
            oembed?.thumbnail_url
        ].filter((u) => typeof u === 'string' && u.trim()).map((u) => u.trim());
        const images = [...new Set(imageUrls)];
        const rawList = type !== 'track' && entity ? (Array.isArray(entity.trackList) ? entity.trackList : Array.isArray(entity.tracks?.items) ? entity.tracks.items.map((e) => (e?.track ? e.track : e)) : []) : [];
        const tracks = rawList.map((item, i) => this._mapEmbedTrackItem(item, i)).filter(Boolean);
        const releaseDate = this._parseReleaseDate(entity?.releaseDate || entity?.release_date || entity?.album?.release_date);
        const result = {
            type, id, name: entity?.name || entity?.title || oembed?.title || null, artists,
            album: entity?.album ? {
                id: entity.album.id || null, name: entity.album.name || null,
                releaseDate: this._parseReleaseDate(entity.album.release_date),
                totalTracks: entity.album.total_tracks ?? null,
                url: entity.album.id ? `https://open.spotify.com/album/${entity.album.id}` : null
            } : null,
            releaseDate, cover: images[0] || null, images, durationMs: this._parseDurationMs(entity || {}),
            explicit: entity?.explicit ?? entity?.isExplicit ?? null, popularity: null,
            genres: Array.isArray(entity?.genres) ? entity.genres : [],
            followers: entity?.followers?.total ?? null,
            totalTracks: entity?.total_tracks ?? entity?.totalTracks ?? entity?.tracks?.total ?? (tracks.length || null),
            owner: null, description: typeof entity?.description === 'string' ? entity.description.trim() : null,
            previewUrl: entity?.preview_url || entity?.audioPreview?.url || null,
            url: spotifyUrl, uri: `spotify:${type}:${id}`,
            embedUrl: `https://open.spotify.com/embed/${type}/${id}`, source: 'spotify-embed'
        };
        if (type !== 'track') result.tracks = tracks;
        return result;
    }
    async detail({ url = '', id = '', q = '', query = '', type = '' } = {}) {
        const input = String(url || id || q || query || '').trim();
        if (!input) throw new Error("Parameter 'url' atau 'id' wajib diisi.");
        const expectedType = type ? String(type).toLowerCase() : null;
        if (!this._isSpotifyInput(input) && expectedType) {
            const sr = await this.search({ q: input, type: expectedType, limit: 5 });
            if (!sr.status) return sr;
            const list = sr.result[`${expectedType}s`] || [];
            if (!list.length) throw new Error(`${expectedType} "${input}" tidak ditemukan.`);
            return { status: true, result: list[0] };
        }
        const parsed = this._parseSpotifyInput(input, expectedType);
        const embedResult = await this._detailFromEmbed(parsed.type, parsed.id);
        return { status: true, result: this._snake(embedResult) };
    }
    _mapLyrics(item) {
        return {
            id: item.id || null, name: item.name || item.trackName || null,
            trackName: item.trackName || null, artistName: item.artistName || null, albumName: item.albumName || null,
            duration: item.duration ?? null, instrumental: Boolean(item.instrumental),
            hasWordSync: Boolean(item.hasWordSync), plainLyrics: item.plainLyrics || null,
            syncedLyrics: item.syncedLyrics || null, source: 'lrclib'
        };
    }
    _pickBestLyricsItem(items, durationSec = null) {
        if (!Array.isArray(items) || !items.length) return null;
        const scored = items.map((item) => {
            let s = 0;
            if (!item.instrumental) s += 100;
            if (item.syncedLyrics) s += 50;
            if (item.plainLyrics) s += 20;
            if (durationSec && typeof item.duration === 'number') {
                const d = Math.abs(item.duration - durationSec);
                s += d <= 3 ? 40 : d <= 8 ? 20 : -Math.min(30, d);
            }
            return { item, s };
        });
        scored.sort((a, b) => b.s - a.s);
        return scored[0].item;
    }
    async searchLyrics({ q = '', query = '', track = '', track_name = '', artist = '', artist_name = '', album = '', album_name = '', limit = 10 } = {}) {
        let trackName = String(track_name || track || '').trim();
        let artistName = String(artist_name || artist || '').trim();
        const albumName = String(album_name || album || '').trim();
        const rawQuery = String(q || query || '').trim();
        if (rawQuery) {
            const split = this._splitQueryTitleArtist(rawQuery);
            if (!trackName) trackName = split.title;
            if (!artistName && split.artist) artistName = split.artist;
        }
        if (!trackName && !artistName && !rawQuery) throw new Error("Parameter 'q' wajib diisi.");
        const headers = { 'User-Agent': 'xvnsync-scraper', Accept: 'application/json' };
        let data = [];
        if (trackName || artistName) {
            const params = new URLSearchParams();
            if (trackName) params.set('track_name', trackName);
            if (artistName) params.set('artist_name', artistName);
            if (albumName) params.set('album_name', albumName);
            const res = await this.client.get(`https://lrclib.net/api/search?${params}`, { headers });
            if (res.status < 400 && Array.isArray(res.data)) data = res.data;
        }
        if (!data.length && rawQuery) {
            const res = await this.client.get(`https://lrclib.net/api/search?${new URLSearchParams({ q: rawQuery })}`, { headers });
            if (res.status < 400 && Array.isArray(res.data)) data = res.data;
        }
        const lim = Math.min(Math.max(Number(limit) || 10, 1), 50);
        return {
            status: true,
            result: this._snake({
                query: rawQuery || [trackName, artistName].filter(Boolean).join(' - '),
                source: 'lrclib',
                total: data.length,
                items: data.slice(0, lim).map((i) => this._mapLyrics(i))
            })
        };
    }
    async lyrics({ id = '', duration = '', ...rest } = {}) {
        if (id) {
            const res = await this.client.get(`https://lrclib.net/api/get/${encodeURIComponent(id)}`, { headers: { 'User-Agent': 'xvnsync-scraper', Accept: 'application/json' } });
            if (res.status >= 400) throw new Error(`LRCLIB HTTP ${res.status}`);
            return { status: true, result: this._snake(this._mapLyrics(res.data)) };
        }
        const searched = await this.searchLyrics({ ...rest, limit: 10 });
        if (!searched.status) return searched;
        const items = searched.result?.items || [];
        if (!items.length) throw new Error('Lirik tidak ditemukan.');
        const best = this._pickBestLyricsItem(items, this._parseDurationToSeconds(duration));
        return { status: true, result: best || items[0] };
    }
    _extractSpotifyTrackId(raw) {
        if (!raw || typeof raw !== 'string') return '';
        const t = raw.trim();
        const m1 = t.match(/^spotify:track:([A-Za-z0-9]+)$/i);
        if (m1?.[1]) return m1[1];
        const m2 = t.match(/open\.spotify\.com\/(?:intl-[a-z0-9-]+\/)?track\/([a-zA-Z0-9]+)/i);
        if (m2?.[1]) return m2[1];
        const m3 = t.match(/^([a-zA-Z0-9]{15,30})$/);
        if (m3?.[1]) return m3[1];
        return '';
    }
    async download({ url = '', id = '', q = '', title = '', artist = '', duration = '' } = {}) {
        const raw = String(url || id || q || title || '').trim();
        if (!raw) throw new Error("Parameter 'url', 'id', atau 'title' wajib diisi.");

        const spotifyId = this._extractSpotifyTrackId(url) || this._extractSpotifyTrackId(id) || this._extractSpotifyTrackId(raw);
        const spotifyUrl = spotifyId ? `https://open.spotify.com/track/${spotifyId}` : /^https?:\/\//i.test(raw) ? raw : '';

        const API = 'https://api.spotimp3.com';
        const HEADERS = {
            Accept: '*/*',
            Origin: 'https://spotimp3.com',
            Referer: 'https://spotimp3.com/',
            'User-Agent': SPOTSAVER_UA,
            'sec-ch-ua': '"Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"',
            'sec-ch-ua-mobile': '?1',
            'sec-ch-ua-platform': '"Android"',
            'sec-fetch-dest': 'empty',
            'sec-fetch-mode': 'cors',
            'sec-fetch-site': 'same-site'
        };

        let spotimp3Url = spotifyUrl;
        let resolvedTitle = title || raw;
        let resolvedArtist = artist || '';

        if (spotifyUrl) {
            try {
                const dr = await this.detail({ url: spotifyUrl });
                if (dr.status && dr.result) {
                    resolvedTitle = dr.result.name || resolvedTitle;
                    resolvedArtist = Array.isArray(dr.result.artists) ? dr.result.artists.map((a) => a.name).filter(Boolean).join(', ') : resolvedArtist;
                }
            } catch (_) {}
        }

        try {
            const searchQuery = spotifyUrl ? `${resolvedTitle} ${resolvedArtist}`.trim() : raw;
            const { data: td } = await axios.get('https://open.spotify.com/get_access_token', {
                params: { reason: 'transport', productType: 'web_player' },
                headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://open.spotify.com/' },
                timeout: 10000
            });
            if (td?.accessToken) {
                const { data: sd } = await axios.get('https://api.spotify.com/v1/search', {
                    params: { q: searchQuery, type: 'track', limit: 1 },
                    headers: { Authorization: `Bearer ${td.accessToken}` },
                    timeout: 10000
                });
                const item = sd?.tracks?.items?.[0];
                if (item?.external_urls?.spotify) {
                    spotimp3Url = item.external_urls.spotify;
                    if (!spotifyUrl) {
                        resolvedTitle = item.name || resolvedTitle;
                        resolvedArtist = item.artists?.map((a) => a.name).join(', ') || resolvedArtist;
                    }
                }
            }
        } catch (_) {}

        if (!spotimp3Url) throw new Error('Tidak dapat menemukan track di Spotify.');

        const { data } = await axios.get(`${API}/v1/links`, {
            params: { url: spotimp3Url, quality: 'mp3_128' },
            headers: HEADERS,
            timeout: 30000
        });

        const tracks = data.tracks || [];
        if (!tracks.length) throw new Error('Tidak ada track dari spotimp3.');

        const track = tracks[0];
        if (!track.download_url) throw new Error('download_url tidak tersedia.');

        const dlUrl = track.download_url.startsWith('http') ? track.download_url : `${API}${track.download_url}`;

        return {
            status: true,
            result: {
                title: track.title || resolvedTitle,
                artist: (track.artists || []).join(', ') || resolvedArtist,
                filename: track.filename || `${resolvedTitle}.mp3`,
                quality: data.quality || 'mp3_128',
                downloadUrl: dlUrl,
                spotifyUrl: spotimp3Url,
                thumbnail: track.cover_url || null
            }
        };
    }
    async play({ q = '', query = '', url = '', id = '', include_lyrics = true } = {}) {
        const rawInput = String(url || id || q || query || '').trim();
        if (!rawInput) throw new Error("Parameter 'q' wajib diisi.");
        let spotifyMeta = null;
        if (this._isSpotifyInput(rawInput)) {
            const parsed = this._parseSpotifyInput(rawInput, /^[A-Za-z0-9]{22}$/.test(rawInput) ? 'track' : undefined);
            if (parsed.type === 'track') {
                const r = await this.detail({ url: `https://open.spotify.com/track/${parsed.id}`, type: 'track' });
                if (r.status) spotifyMeta = r.result;
            }
        } else {
            const r = await this.search({ q: rawInput, type: 'track', limit: 1 });
            if (r.status && r.result.tracks.length) spotifyMeta = r.result.tracks[0];
        }
        const metaArtist = Array.isArray(spotifyMeta?.artists) ? spotifyMeta.artists.map((a) => a.name).filter(Boolean).join(', ') : '';
        const metaDurSec = spotifyMeta?.duration_ms ? String(Math.round(spotifyMeta.duration_ms / 1000)) : '';
        const dlRes = await this.download(spotifyMeta ? { url: spotifyMeta.url || rawInput, id: spotifyMeta.id || '', title: spotifyMeta.name || '', artist: metaArtist, duration: metaDurSec } : { q: rawInput });
        if (!dlRes.status) return dlRes;
        const dlData = dlRes.result;
        const title = spotifyMeta?.name || dlData.title || rawInput;
        const artistName = metaArtist || dlData.artist || '';
        const durationSec = this._parseDurationToSeconds(metaDurSec || dlData.duration);
        let lyricData = null;
        if (this._parseBool(include_lyrics, true) && title) {
            const lr = await this.lyrics({ q: artistName ? `${title} - ${artistName}` : title, track: title, artist: artistName, duration: durationSec });
            if (lr.status) lyricData = lr.result;
        }
        return {
            status: true,
            result: this._snake({
                id: spotifyMeta?.id || null,
                spotifyUrl: spotifyMeta?.url || null,
                title,
                artist: artistName || null,
                album: spotifyMeta?.album || null,
                durationSeconds: durationSec,
                duration: durationSec !== null ? this._formatClock(durationSec) : null,
                explicit: spotifyMeta?.explicit ?? null,
                cover: spotifyMeta?.cover || null,
                downloader: { quality: dlData.quality, downloadUrl: dlData.downloadUrl },
                lyrics: lyricData
            })
        };
    }
}

const spotifyApi = new SpotifyPlay();

module.exports = {
    name: 'Spotify Play V2',
    desc: 'Cari, detail, lirik & ambil link download MP3 lagu Spotify via SpotubeDL/Spotimp3 (action: play | search | detail | lyrics | download)',
    category: 'Downloader',
    params: ['query'],
    async run(req, res) {
        try {
            const source = req.method === 'GET' ? req.query : (req.body || {});
            const action = String(source.action || 'play').trim().toLowerCase();
            const query = String(source.query || source.q || source.url || source.id || '').trim();

            if (!query) {
                return res.status(400).json({
                    status: false,
                    message: 'Parameter query wajib diisi!'
                });
            }

            let result;
            if (action === 'play') {
                result = await spotifyApi.play({
                    q: source.query || source.q || '',
                    url: source.url || '',
                    id: source.id || '',
                    include_lyrics: source.include_lyrics
                });
            } else if (action === 'search') {
                result = await spotifyApi.search({
                    q: query,
                    type: source.type || 'all',
                    limit: source.limit || 10
                });
            } else if (action === 'detail') {
                result = await spotifyApi.detail({
                    url: source.url || '',
                    id: source.id || '',
                    q: source.query || source.q || '',
                    type: source.type || ''
                });
            } else if (action === 'lyrics') {
                result = await spotifyApi.lyrics({
                    q: query,
                    id: source.id || '',
                    track: source.track || '',
                    artist: source.artist || '',
                    duration: source.duration || ''
                });
            } else if (action === 'download') {
                result = await spotifyApi.download({
                    q: source.query || source.q || '',
                    url: source.url || '',
                    id: source.id || '',
                    title: source.title || '',
                    artist: source.artist || ''
                });
            } else {
                return res.status(400).json({
                    status: false,
                    message: `Action "${action}" tidak dikenal. Gunakan: play, search, detail, lyrics, download.`
                });
            }

            return res.status(200).json(result);
        } catch (error) {
            return res.status(500).json({
                status: false,
                message: error.response?.data?.message || error.response?.data?.error || error.message
            });
        }
    }
};
