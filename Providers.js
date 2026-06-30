function normalizeTranslationText(text) {
	return String(text || "").replace(/\s+/g, "").trim();
}

function buildTranslatedLyrics(baseLyrics, translation) {
	if (!Array.isArray(baseLyrics) || !Array.isArray(translation) || !translation.length) {
		return null;
	}

	const usedIndexes = new Set();
	const maxTimeDiff = 1500;
	const mapped = baseLyrics.map((line, index) => {
		let matchedIndex = -1;
		let matched = null;
		let smallestDiff = Number.POSITIVE_INFINITY;

		for (let i = 0; i < translation.length; i++) {
			if (usedIndexes.has(i)) continue;
			const candidate = translation[i];
			const diff = Math.abs(Number(candidate.startTime || 0) - Number(line.startTime || 0));
			if (diff <= maxTimeDiff && diff < smallestDiff) {
				smallestDiff = diff;
				matchedIndex = i;
				matched = candidate;
			}
		}

		if (!matched && translation.length === baseLyrics.length && !usedIndexes.has(index)) {
			matchedIndex = index;
			matched = translation[index];
		}

		if (matchedIndex >= 0) {
			usedIndexes.add(matchedIndex);
		}

		const translatedText = matched?.text || "";
		return {
			...line,
			text: translatedText || line.text,
			originalText: line.text,
		};
	});

	return mapped.some((line) => normalizeTranslationText(line.text) && normalizeTranslationText(line.text) !== normalizeTranslationText(line.originalText))
		? mapped
		: null;
}

const Providers = {
	netease: async (info) => {
		const result = {
			uri: info.uri,
			karaoke: null,
			synced: null,
			unsynced: null,
			neteaseTranslation: null,
			provider: "Netease",
			copyright: null,
			score: 0,
		};

		let list;
		try {
			list = await ProviderNetease.findLyrics(info);
		} catch (err) {
			console.error("[Lyrics Plus][Netease] provider failed", { info, err });
			result.error = "No lyrics";
			return result;
		}
		result.score = list.score || 0;

		const karaoke = ProviderNetease.getKaraoke(list);
		if (karaoke) {
			result.karaoke = karaoke;
		}
		const synced = ProviderNetease.getSynced(list);
		if (synced) {
			result.synced = synced;
		}
		const unsynced = synced || ProviderNetease.getUnsynced(list);
		if (unsynced) {
			result.unsynced = unsynced;
		}
		const translation = ProviderNetease.getTranslation(list);
		result.neteaseTranslation = buildTranslatedLyrics(synced ?? unsynced, translation);

		return result;
	},
	qq: async (info) => {
		const result = {
			uri: info.uri,
			karaoke: null,
			synced: null,
			unsynced: null,
			qqTranslation: null,
			provider: "QQ音乐",
			copyright: null,
			score: 0,
		};

		let list;
		try {
			list = await ProviderQQ.findLyrics(info);
		} catch (err) {
			console.error("[Lyrics Plus][QQ] provider failed", { info, err });
			result.error = "No lyrics";
			return result;
		}
		result.score = list.score || 0;

		const karaoke = ProviderQQ.getKaraoke(list);
		if (karaoke) {
			result.karaoke = karaoke;
		}
		const synced = ProviderQQ.getSynced(list);
		if (synced) {
			result.synced = synced;
		}
		const unsynced = synced || ProviderQQ.getUnsynced(list);
		if (unsynced) {
			result.unsynced = unsynced;
		}
		const translation = ProviderQQ.getTranslation(list);
		result.qqTranslation = buildTranslatedLyrics(synced ?? unsynced, translation);

		return result;
	},
	lrclib: async (info) => {
		const result = {
			uri: info.uri,
			karaoke: null,
			synced: null,
			unsynced: null,
			provider: "LRCLIB",
			copyright: null,
			score: 0,
		};

		let list;
		try {
			list = await ProviderLRCLIB.findLyrics(info);
		} catch {
			result.error = "No lyrics";
			return result;
		}
		result.score = list.score || 0;

		const synced = ProviderLRCLIB.getSynced(list);
		if (synced) {
			result.synced = synced;
		}

		const unsynced = synced || ProviderLRCLIB.getUnsynced(list);
		if (unsynced) {
			result.unsynced = unsynced;
		}

		return result;
	},
};
