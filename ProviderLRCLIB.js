const ProviderLRCLIB = (() => {
	const requestHeader = {
		"x-user-agent": `spicetify v${Spicetify.Config.version} (https://github.com/spicetify/cli)`,
	};
	async function findLyrics(info) {
		const exact = await fetchExact(info).catch((error) => {
			console.warn("[Lyrics Plus][LRCLIB] exact lookup failed", error);
			return null;
		});
		if (exact) return exact;
		const bestMatch = await searchBestMatch(info).catch((error) => {
			console.warn("[Lyrics Plus][LRCLIB] search lookup failed", error);
			return null;
		});
		if (bestMatch) return bestMatch;
		throw new Error("LRCLIB 未找到同步歌词");
	}

	// /api/get 精确匹配当前歌曲元数据。
	async function fetchExact(info) {
		const params = {
			track_name: info.title,
			artist_name: info.artist,
			album_name: info.album,
			duration: Math.round(info.duration / 1000),
		};
		const url = `https://lrclib.net/api/get?${buildQuery(params)}`;
		const response = await requestJson(url);
		if (!response) return null;
		const body = response;
		body.score = calculateScore(info, body);
		return hasUsableLyrics(body) ? body : null;
	}
	async function searchBestMatch(info) {
		const params = {
			track_name: info.title,
			artist_name: info.artist,
		};
		const response = await requestJson(`https://lrclib.net/api/search?${buildQuery(params)}`);
		if (!Array.isArray(response)) return null;
		const candidates = response.filter(hasUsableLyrics);
		let best = null;

		for (const candidate of candidates) {
			const score = calculateScore(info, candidate);
			if (!best || score > best.score) {
				best = { ...candidate, score };
			}
		}

		return best;
	}

	async function requestJson(url) {
		const direct = await fetchJson(url).catch((error) => {
			console.warn("[Lyrics Plus][LRCLIB] direct request failed", { url, error });
			return null;
		});
		if (direct) return direct;

		const proxyUrl = buildProxyUrl(url);
		if (!proxyUrl || proxyUrl === url) return null;
		return fetchJson(proxyUrl).catch((error) => {
			console.warn("[Lyrics Plus][LRCLIB] proxy request failed", { url: proxyUrl, error });
			return null;
		});
	}

	async function fetchJson(url) {
		const response = await fetch(url, { headers: requestHeader });
		if (response.status !== 200) return null;
		return response.json();
	}

	function buildProxyUrl(url) {
		const template = localStorage.getItem("spicetify:corsProxyTemplate") || "https://cors-proxy.spicetify.app/{url}";
		if (!template) return "";
		return template.replace("{url}", encodeURIComponent(url));
	}

	// LRCLIB 的 enhancedLyrics 优先，普通 syncedLyrics 兜底。
	function getSynced(body) {
		if (body?.instrumental) return [{ startTime: 0, text: "♪ 纯音乐 ♪" }];
		const syncedLyrics = body?.enhancedLyrics || body?.syncedLyrics;
		if (!syncedLyrics) return null;
		return Utils.parseLocalLyrics(syncedLyrics).synced;
	}

	function getUnsynced(body) {
		if (body?.instrumental) return [{ text: "♪ 纯音乐 ♪" }];
		const unsyncedLyrics = body?.plainLyrics;
		if (unsyncedLyrics) return Utils.parseLocalLyrics(unsyncedLyrics).unsynced;
		const synced = getSynced(body);
		return synced?.map((line) => ({ text: line.text })) || null;
	}

	function hasUsableLyrics(body) {
		return Boolean(body?.instrumental || body?.enhancedLyrics || body?.syncedLyrics);
	}

	function calculateScore(info, candidate) {
		const name = normalizeForCompare(candidate?.trackName);
		const artist = normalizeForCompare(candidate?.artistName);
		const album = normalizeForCompare(candidate?.albumName);
		const normalizedTitle = normalizeForCompare(info.title);
		const normalizedArtist = normalizeForCompare(info.artist);
		const normalizedAlbum = normalizeForCompare(info.album);
		const durationDiff = info.duration ? Math.abs(info.duration / 1000 - Number(candidate?.duration || 0)) : Number.MAX_SAFE_INTEGER;
		let score = 0;

		if (name === normalizedTitle) score += 50;
		else if (normalizedTitle && (name.includes(normalizedTitle) || normalizedTitle.includes(name))) score += 20;
		if (artist && normalizedArtist && artist === normalizedArtist) score += 40;
		else if (artist && normalizedArtist && (artist.includes(normalizedArtist) || normalizedArtist.includes(artist))) score += 25;
		if (normalizedAlbum && album === normalizedAlbum) score += 20;
		if (durationDiff < 3) score += 30;
		else if (durationDiff < 10) score += 10;

		return score;
	}

	function buildQuery(params) {
		return Object.keys(params)
			.filter((key) => params[key] !== undefined && params[key] !== null && params[key] !== "")
			.map((key) => `${key}=${encodeURIComponent(params[key])}`)
			.join("&");
	}

	function normalizeForCompare(value) {
		return String(value || "").toLowerCase().replace(/\s+/g, "");
	}

	return { findLyrics, getSynced, getUnsynced };
})();
