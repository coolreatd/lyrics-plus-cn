const ProviderQQ = (() => {
	const requestHeader = {
		Referer: "https://y.qq.com/",
		"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
	};

	// 统一解析 Cosmos 返回值，兼容字符串和对象两种响应。
	function parseJson(body) {
		if (typeof body !== "string") return body;
		return JSON.parse(body);
	}
	function scoreSong(info, song) {
		const normalizedTitle = normalizeForCompare(info.title);
		const normalizedArtist = normalizeForCompare(info.artist);
		const normalizedAlbum = normalizeForCompare(info.album);
		const name = normalizeForCompare(song?.name);
		const album = normalizeForCompare(song?.album?.name);
		const singers = (song?.singer || []).map((item) => item?.name || "").join(" ");
		const artist = normalizeForCompare(singers);
		const durationDiff = info.duration ? Math.abs(info.duration / 1000 - Number(song?.interval || 0)) : Number.MAX_SAFE_INTEGER;
		let score = 0;

		if (name === normalizedTitle) score += 50;
		else if (normalizedTitle && (name.includes(normalizedTitle) || normalizedTitle.includes(name))) score += 20;
		if (normalizedArtist && (artist.includes(normalizedArtist) || normalizedArtist.includes(artist))) score += 40;
		if (normalizedAlbum && album === normalizedAlbum) score += 20;
		if (durationDiff < 3) score += 30;
		else if (durationDiff < 10) score += 10;

		return score;
	}

	// 先通过 QQ musicu.fcg 搜索 songmid，避免直接按标题猜歌词接口。
	async function searchSongMid(info) {
		const payload = {
			"music.search.SearchCgiService": {
				method: "DoSearchForQQMusicDesktop",
				module: "music.search.SearchCgiService",
				param: {
					query: `${info.title} ${info.artist}`,
					page_num: 1,
					num_per_page: 10,
					search_type: 0,
				},
			},
		};
		const response = parseJson(
			await Spicetify.CosmosAsync.post("https://u.y.qq.com/cgi-bin/musicu.fcg", JSON.stringify(payload), requestHeader)
		);
		const songs = response?.["music.search.SearchCgiService"]?.data?.body?.song?.list || [];
		let best = null;

		for (const song of songs) {
			const score = scoreSong(info, song);
			if (score > 0 && (!best || score > best.score)) {
				best = { mid: song.mid, score };
			}
		}

		return best;
	}

	// 优先走 Vkeys，拿不到时再回退 QQ 官方歌词接口。
	async function findLyrics(info) {
		const searchResult = await searchSongMid(info);
		if (!searchResult?.mid) throw new Error("QQ 音乐未找到歌曲");

		try {
			const vkeys = parseJson(await Spicetify.CosmosAsync.get(`https://api.vkeys.cn/v2/music/tencent/lyric?mid=${searchResult.mid}`, null, requestHeader));
			if (vkeys?.code !== 200) throw new Error(vkeys?.message || "Vkeys 接口异常");
			const data = vkeys?.data || {};
			const rawLyric = data.yrc || data.lrc || "";
			if (!rawLyric) throw new Error("Vkeys 歌词为空");
			return {
				score: searchResult.score,
				lyric: rawLyric,
				trans: data.trans || "",
				roma: data.roma || "",
				source: "vkeys",
			};
		} catch (error) {
			const official = parseJson(
				await Spicetify.CosmosAsync.get(
					`https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${searchResult.mid}&format=json&g_tk=5381`,
					null,
					requestHeader
				)
			);
			const lyric = decodeBase64(official?.lyric || "");
			const trans = decodeBase64(official?.trans || "");
			if (!lyric) throw error;
			return {
				score: searchResult.score,
				lyric: unescapeHtml(lyric),
				trans: unescapeHtml(trans),
				roma: "",
				source: "official",
			};
		}
	}

	// 解析同步歌词，支持 LRC 和 QQ/Vkeys 常见的 YRC 行时间格式。
	function getSynced(body) {
		const lyric = body?.lyric || "";
		if (!lyric) return null;
		const parsed = parseTimedLyrics(lyric).map((line) => ({
			startTime: line.startTime,
			text: stripTimedTokens(line.text) || "♪",
		}));
		return parsed.length ? parsed : null;
	}

	// 将逐字时间戳转成 Lyrics Plus 的 karaoke 数据结构。
	function getKaraoke(body) {
		const lyric = body?.lyric || "";
		if (!lyric || !/\(\d+,\d+(?:,\d+)?\)/.test(lyric)) return null;
		const karaoke = parseTimedLyrics(lyric)
			.map((line) => {
				const words = parseWordTokens(line.text);
				return words.length ? { startTime: line.startTime, text: words } : null;
			})
			.filter(Boolean);
		return karaoke.length ? karaoke : null;
	}

	// QQ 未提供纯文本时，用同步歌词降级生成非同步歌词。
	function getUnsynced(body) {
		const synced = getSynced(body);
		return synced?.map((line) => ({ text: line.text })) || null;
	}

	// 翻译按时间轴对齐，供 Providers 层映射到显示结构。
	function getTranslation(body) {
		const trans = body?.trans || "";
		if (!trans) return null;
		const translation = parseTimedLyrics(trans).map((line) => ({
			startTime: line.startTime,
			text: stripTimedTokens(line.text),
		}));
		return translation.length ? translation : null;
	}

	function parseTimedLyrics(raw) {
		const result = [];
		for (const rawLine of raw.split(/\r?\n/)) {
			const line = rawLine.trim();
			if (!line) continue;
			const yrc = line.match(/^\[(\d+),(\d+)](.*)$/);
			if (yrc) {
				result.push({ startTime: Number(yrc[1]), text: yrc[3].trim() });
				continue;
			}
			const matches = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?]/g)];
			if (!matches.length) continue;
			const text = line.replace(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?]/g, "").trim();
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

	function stripTimedTokens(text) {
		return (text || "").replace(/<\d{1,2}:\d{2}[.:]\d{1,3}>/g, "").replace(/\(\d+,\d+(?:,\d+)?\)/g, "").trim();
	}

	function normalizeForCompare(value) {
		return String(value || "").toLowerCase().replace(/\s+/g, "");
	}

	function decodeBase64(value) {
		if (!value) return "";
		return decodeURIComponent(
			escape(
				atob(value)
			)
		);
	}

	function unescapeHtml(value) {
		if (!value) return "";
		const textarea = document.createElement("textarea");
		textarea.innerHTML = value;
		return textarea.value;
	}

	return { findLyrics, getKaraoke, getSynced, getUnsynced, getTranslation };
})();
