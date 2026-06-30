const ProviderNetease = (() => {
	const requestHeader = {
		"User-Agent": "Mozilla/5.0 LyricsPlusCN/0.1",
		Referer: "https://music.163.com/",
	};

	const creditInfo = [
		"\\s?作?\\s*词|\\s?作?\\s*曲|\\s?编\\s*曲?|\\s?监\\s*制?",
		".*编写|.*和音|.*和声|.*合声|.*提琴|.*录|.*工程|.*工作室|.*设计|.*剪辑|.*制作|.*发行|.*出品|.*后期|.*混音|.*缩混",
		"原唱|翻唱|题字|文案|海报|古筝|二胡|钢琴|吉他|贝斯|笛子|鼓|弦乐",
		"lrc|publish|vocal|guitar|program|produce|write|mix",
	];
	const creditInfoRegExp = new RegExp(`^(${creditInfo.join("|")}).*(:|：)`, "i");

	// 兼容 Cosmos 返回字符串或对象的情况。
	function parseResponse(body) {
		if (typeof body !== "string") return body;
		return JSON.parse(body);
	}
	async function findLyrics(info) {
		const cleanTitle = cleanSearchTitle(info.title);
		const searchUrl =
			"https://music.163.com/api/cloudsearch/pc?csrf_token=&type=1&offset=0&limit=10&s=" +
			encodeURIComponent(`${cleanTitle} ${info.artist}`);
		const searchResult = parseResponse(await Spicetify.CosmosAsync.get(searchUrl, null, requestHeader));
		const songs = searchResult?.result?.songs || [];
		const selected = songs
			.map((song) => ({ song, score: scoreSong(info, song, cleanTitle) }))
			.filter((item) => item.song?.id && item.score > 0)
			.sort((a, b) => b.score - a.score)[0];

		if (!selected) throw new Error("网易云音乐未找到歌曲");

		const lyricResult = await fetchLyrics(selected.song.id);
		if (!lyricResult) throw new Error("网易云音乐未找到歌词");
		if (!lyricResult.nolyric && !parseYrc(lyricResult?.yrc?.lyric || "").length && !parseLrc(lyricResult?.lrc?.lyric || "").length) {
			throw new Error("网易云音乐同步歌词为空");
		}
		lyricResult.score = selected.score;
		return lyricResult;
	}

	// 歌词接口优先 v1，失败后回退旧接口。
	async function fetchLyrics(songId) {
		const urls = [
			`https://music.163.com/api/song/lyric/v1?id=${songId}&lv=1&kv=1&tv=1&yv=1&rv=1`,
			`https://music.163.com/api/song/lyric?id=${songId}&lv=1&kv=1&tv=1&yv=1&rv=1`,
		];

		for (const url of urls) {
			const json = parseResponse(await Spicetify.CosmosAsync.get(url, null, requestHeader));
			if (
				json?.lrc?.lyric ||
				json?.yrc?.lyric ||
				json?.nolyric
			) {
				return json;
			}
		}
		return null;
	}

	// YRC 转 karaoke，保留逐字/音节进度能力。
	function getKaraoke(list) {
		const lyricStr = list?.yrc?.lyric;
		if (!lyricStr) return null;
		const karaoke = parseYrc(lyricStr)
			.map((line) => {
				const words = parseWordTokens(line.text);
				return words.length ? { startTime: line.startTime, text: words } : null;
			})
			.filter(Boolean);
		return karaoke.length ? karaoke : null;
	}

	// 同步歌词优先 YRC，缺失时使用 LRC。
	function getSynced(list) {
		if (list?.nolyric) return [{ startTime: 0, text: "♪ 纯音乐 ♪" }];
		const yrc = parseYrc(list?.yrc?.lyric || "").map((line) => ({
			startTime: line.startTime,
			text: stripTimedTokens(line.text) || "♪",
		}));
		if (yrc.length) return yrc;
		const lrc = parseLrc(list?.lrc?.lyric || "");
		return lrc.length ? lrc : null;
	}

	// 非同步歌词从同步歌词降级生成，避免重复解析出不同过滤结果。
	function getUnsynced(list) {
		const synced = getSynced(list);
		return synced?.map((line) => ({ text: line.text })) || null;
	}

	// 翻译仍按时间戳对齐到上层 result.neteaseTranslation。
	function getTranslation(list) {
		const translation = parseLrc(list?.tlyric?.lyric || "");
		return translation.length ? translation : null;
	}

	function parseYrc(raw) {
		if (!raw) return [];
		return raw
			.split(/\r?\n/)
			.map((line) => {
				const match = line.trim().match(/^\[(\d+),(\d+)](.*)$/);
				if (!match) return null;
				const text = match[3].trim();
				const cleanText = stripTimedTokens(text);
				if (!cleanText || cleanText === "纯音乐, 请欣赏" || containCredits(cleanText)) return null;
				return { startTime: Number(match[1]), text };
			})
			.filter(Boolean)
			.sort((a, b) => a.startTime - b.startTime);
	}

	function parseLrc(raw) {
		if (!raw) return [];
		const result = [];
		for (const rawLine of raw.split(/\r?\n/)) {
			const line = rawLine.trim();
			const matches = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?]/g)];
			if (!matches.length) continue;
			const text = line.replace(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?]/g, "").trim();
			if (!text || text === "纯音乐, 请欣赏" || containCredits(text)) continue;
			for (const match of matches) {
				const fraction = (match[3] || "0").padEnd(3, "0").slice(0, 3);
				result.push({
					startTime: Number(match[1]) * 60000 + Number(match[2]) * 1000 + Number(fraction),
					text,
				});
			}
		}
		return result.sort((a, b) => a.startTime - b.startTime);
	}

	function parseWordTokens(text) {
		const prefixTokens = [...text.matchAll(/\((\d+),(\d+)(?:,\d+)?\)([^(]+)/g)]
			.map((match) => ({
				word: stripTimedTokens(match[3]).trim() || " ",
				time: Math.max(Number(match[2]) || 1, 1),
			}))
			.filter((token) => token.word.trim());
		if (prefixTokens.length && String(text || "").trim().startsWith("(")) {
			return prefixTokens;
		}

		const suffixTokens = [...text.matchAll(/([^(]+?)\((\d+),(\d+)(?:,\d+)?\)/g)]
			.map((match) => ({
				word: stripTimedTokens(match[1]).trim() || " ",
				time: Math.max(Number(match[3]) || 1, 1),
			}))
			.filter((token) => token.word.trim());

		return suffixTokens.length ? suffixTokens : prefixTokens;
	}

	function scoreSong(info, song, cleanTitle) {
		const name = normalizeForCompare(song?.name);
		const album = normalizeForCompare(song?.al?.name || song?.album?.name);
		const artists = normalizeForCompare((song?.ar || song?.artists || []).map((artist) => artist?.name || "").join(" "));
		const normalizedTitle = normalizeForCompare(cleanTitle);
		const normalizedArtist = normalizeForCompare(info.artist);
		const normalizedAlbum = normalizeForCompare(info.album);
		const duration = Number(song?.dt || song?.duration || 0);
		const durationDiff = info.duration ? Math.abs(info.duration - duration) : Number.MAX_SAFE_INTEGER;
		let score = 0;

		if (name === normalizedTitle) score += 50;
		else if (normalizedTitle && (name.includes(normalizedTitle) || normalizedTitle.includes(name))) score += 20;
		if (artists && normalizedArtist && artists === normalizedArtist) score += 40;
		else if (artists && normalizedArtist && (artists.includes(normalizedArtist) || normalizedArtist.includes(artists))) score += 25;
		if (album && album === normalizedAlbum) score += 20;
		if (durationDiff < 3000) score += 30;
		else if (durationDiff < 10000) score += 10;

		return score;
	}

	function cleanSearchTitle(value) {
		return String(value || "")
			.replace(/\s*[\[(（].*?(?:remaster|remastered|live|mono|stereo|version|edit|mix|feat\.?|with).*?[\]）)]\s*/gi, "")
			.replace(/\s+(feat\.?|ft\.?|with)\s+.+$/i, "")
			.trim();
	}

	function stripTimedTokens(text) {
		return String(text || "").replace(/<\d{1,2}:\d{2}[.:]\d{1,3}>/g, "").replace(/\(\d+,\d+(?:,\d+)?\)/g, "").trim();
	}

	function normalizeForCompare(value) {
		return String(value || "").toLowerCase().replace(/\s+/g, "");
	}

	function containCredits(text) {
		return creditInfoRegExp.test(text);
	}

	return { findLyrics, getKaraoke, getSynced, getUnsynced, getTranslation };
})();
