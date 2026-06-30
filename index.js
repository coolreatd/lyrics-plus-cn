// Run "npm i @types/react" to have this type package available in workspace
/// <reference types="react" />
/// <reference path="../../globals.d.ts" />

/** @type {React} */
const react = Spicetify.React;
const { useState, useEffect, useCallback, useMemo, useRef } = react;
/** @type {import("react").ReactDOM} */
const spotifyVersion = Spicetify.Platform.version;

// Define a function called "render" to specify app entry point
// This function will be used to mount app to main view.
function render() {
	return react.createElement(LyricsContainer, null);
}

function getConfig(name, defaultVal = true) {
	const value = localStorage.getItem(name);
	return value ? value === "true" : defaultVal;
}

const APP_NAME = "lyrics-plus";
const KARAOKE = 0;
const SYNCED = 1;
const UNSYNCED = 2;

const CONFIG = {
	visual: {
		"playbar-button": getConfig("lyrics-plus:visual:playbar-button", false),
		colorful: getConfig("lyrics-plus:visual:colorful"),
		noise: getConfig("lyrics-plus:visual:noise"),
		"background-color": localStorage.getItem("lyrics-plus:visual:background-color") || "var(--spice-main)",
		"active-color": localStorage.getItem("lyrics-plus:visual:active-color") || "var(--spice-text)",
		"inactive-color": localStorage.getItem("lyrics-plus:visual:inactive-color") || "rgba(var(--spice-rgb-subtext),0.5)",
		"highlight-color": localStorage.getItem("lyrics-plus:visual:highlight-color") || "var(--spice-button)",
		alignment: localStorage.getItem("lyrics-plus:visual:alignment") || "center",
		"font-size": localStorage.getItem("lyrics-plus:visual:font-size") || "32",
		"translate:translated-lyrics-source": localStorage.getItem("lyrics-plus:visual:translate:translated-lyrics-source") || "none",
		"translate:display-mode": localStorage.getItem("lyrics-plus:visual:translate:display-mode") || "below",
		"fullscreen-key": localStorage.getItem("lyrics-plus:visual:fullscreen-key") || "f12",
		"show-performers": getConfig("lyrics-plus:visual:show-performers", true),
		"global-delay": Number(localStorage.getItem("lyrics-plus:visual:global-delay")) || 0,
		delay: 0,
		},
		providers: {
			netease: {
				on: getConfig("lyrics-plus:provider:netease:on"),
				desc: "网易云音乐歌词源。自动模式下会和 QQ 音乐并发匹配，分数相同优先使用网易云音乐。",
				modes: [KARAOKE, SYNCED, UNSYNCED],
			},
			qq: {
				on: getConfig("lyrics-plus:provider:qq:on"),
				desc: "QQ 音乐歌词源。优先使用 Vkeys 腾讯歌词接口，失败后回退 QQ 官方歌词接口。",
				modes: [KARAOKE, SYNCED, UNSYNCED],
			},
			lrclib: {
				on: getConfig("lyrics-plus:provider:lrclib:on"),
				desc: "LRCLIB 歌词源。仅在网易云音乐和 QQ 音乐都没有命中时作为兜底。",
				modes: [SYNCED, UNSYNCED],
			},
		},
	providersOrder: localStorage.getItem("lyrics-plus:services-order"),
		modes: ["karaoke", "synced", "unsynced"],
	locked: localStorage.getItem("lyrics-plus:lock-mode") || "-1",
};

try {
	CONFIG.providersOrder = JSON.parse(CONFIG.providersOrder);
	if (!Array.isArray(CONFIG.providersOrder) || Object.keys(CONFIG.providers).length !== CONFIG.providersOrder.length) {
		throw "";
	}
	} catch {
		CONFIG.providersOrder = Object.keys(CONFIG.providers);
		localStorage.setItem("lyrics-plus:services-order", JSON.stringify(CONFIG.providersOrder));
	}
CONFIG.providersOrder = ["netease", "qq", "lrclib"];
CONFIG.providers.netease.on = true;
CONFIG.providers.qq.on = true;
CONFIG.providers.lrclib.on = true;
localStorage.setItem("lyrics-plus:provider:netease:on", "true");
localStorage.setItem("lyrics-plus:provider:qq:on", "true");
localStorage.setItem("lyrics-plus:provider:lrclib:on", "true");
localStorage.setItem("lyrics-plus:services-order", JSON.stringify(CONFIG.providersOrder));

CONFIG.locked = Number.parseInt(CONFIG.locked);
if (!CONFIG.modes[CONFIG.locked]) {
	CONFIG.locked = -1;
	localStorage.setItem("lyrics-plus:lock-mode", "-1");
}
CONFIG.visual["font-size"] = Number.parseInt(CONFIG.visual["font-size"]);

[
	"lines-before",
	"lines-after",
	"translate",
	"translate:detect-language-override",
	"translation-mode:japanese",
	"translation-mode:korean",
	"translation-mode:chinese",
	"ja-detect-threshold",
	"hans-detect-threshold",
	"musixmatch-translation-language",
	"fade-blur",
	"synced-compact",
	"dual-genius",
].forEach((key) => localStorage.removeItem(`${APP_NAME}:visual:${key}`));

if (!["none", "neteaseTranslation", "qqTranslation"].includes(CONFIG.visual["translate:translated-lyrics-source"])) {
	CONFIG.visual["translate:translated-lyrics-source"] = "none";
	localStorage.setItem(`${APP_NAME}:visual:translate:translated-lyrics-source`, "none");
}
localStorage.removeItem(`${APP_NAME}:provider:musixmatch:token`);
localStorage.removeItem(`${APP_NAME}:provider:musixmatch:on`);
localStorage.removeItem(`${APP_NAME}:provider:genius:on`);
localStorage.removeItem(`${APP_NAME}:musixmatch-languages`);

let CACHE = {};

const emptyState = {
	karaoke: null,
	synced: null,
	unsynced: null,
	currentLyrics: null,
	neteaseTranslation: null,
	qqTranslation: null,
};

let lyricContainerUpdate;
let reloadLyrics;

const fontSizeLimit = { min: 16, max: 256, step: 4 };

class LyricsContainer extends react.Component {
	constructor() {
		super();
		this.state = {
			karaoke: null,
			synced: null,
			unsynced: null,
			currentLyrics: null,
			neteaseTranslation: null,
			qqTranslation: null,
			uri: "",
			provider: "",
			colors: {
				background: "",
				inactive: "",
			},
			tempo: "0.25s",
			explicitMode: -1,
			lockMode: CONFIG.locked,
			mode: -1,
			isLoading: false,
			isFullscreen: false,
			isFADMode: false,
			isCached: false,
			language: null,
		};
		this.currentTrackUri = "";
		this.nextTrackUri = "";
		this.availableModes = [];
		this.styleVariables = {};
		this.fullscreenContainer = document.createElement("div");
		this.fullscreenContainer.id = "lyrics-fullscreen-container";
		this.mousetrap = null;
		this.containerRef = react.createRef(null);
		this.initMoustrap();
		this.reRenderLyricsPage = false;
	}

	infoFromTrack(track) {
		const meta = track?.metadata;
		if (!meta) {
			return null;
		}
		return {
			duration: Number(meta.duration),
			album: meta.album_title,
			artist: meta.artist_name,
			title: meta.title,
			uri: track.uri,
			image: meta.image_url,
		};
	}

	async fetchColors(uri) {
		let vibrant = 0;
		try {
			try {
				const { fetchExtractedColorForTrackEntity } = Spicetify.GraphQL.Definitions;
				const { data } = await Spicetify.GraphQL.Request(fetchExtractedColorForTrackEntity, { uri });
				const { hex } = data.trackUnion.albumOfTrack.coverArt.extractedColors.colorDark;
				vibrant = Number.parseInt(hex.replace("#", ""), 16);
			} catch {
				const colors = await Spicetify.CosmosAsync.get(`https://spclient.wg.spotify.com/colorextractor/v1/extract-presets?uri=${uri}&format=json`);
				vibrant = colors.entries[0].color_swatches.find((color) => color.preset === "VIBRANT_NON_ALARMING").color;
			}
		} catch {
			vibrant = 8747370;
		}

		this.setState({
			colors: {
				background: Utils.convertIntToRGB(vibrant),
				inactive: Utils.convertIntToRGB(vibrant, 3),
			},
		});
	}

	async fetchTempo(uri) {
		const audio = await Spicetify.CosmosAsync.get(
			`https://spclient.wg.spotify.com/audio-attributes/v1/audio-features/${uri.split(":")[2]}?format=json`
		);
		let tempo = audio.tempo;

		const MIN_TEMPO = 60;
		const MAX_TEMPO = 150;
		const MAX_PERIOD = 0.4;
		if (!tempo) tempo = 105;
		if (tempo < MIN_TEMPO) tempo = MIN_TEMPO;
		if (tempo > MAX_TEMPO) tempo = MAX_TEMPO;

		let period = MAX_PERIOD - ((tempo - MIN_TEMPO) / (MAX_TEMPO - MIN_TEMPO)) * MAX_PERIOD;
		period = Math.round(period * 100) / 100;

		this.setState({
			tempo: `${String(period)}s`,
		});
	}

		async tryServices(trackInfo, mode = -1) {
			const currentMode = CONFIG.modes[mode] || "";
			let finalData = { ...emptyState, uri: trackInfo.uri };
			console.debug("[Lyrics Plus] tryServices start", {
				trackInfo,
			mode,
			currentMode,
			providersOrder: CONFIG.providersOrder,
				providersOn: Object.fromEntries(Object.entries(CONFIG.providers).map(([id, service]) => [id, Boolean(service.on)])),
			});
			const enabledSources = CONFIG.providersOrder.filter((id) => CONFIG.providers[id]?.on);
			const sourceSupportsMode = (id) => mode === -1 || CONFIG.providers[id]?.modes.includes(mode);
			const hasUsableLyrics = (data) => data && !data.error && (data.karaoke || data.synced || data.unsynced);
			const hasRequestedMode = (data) => mode === -1 || Boolean(data[currentMode]);
			const timedTokenRegex = /<\d{1,2}:\d{2}[.:]\d{1,3}>|\(\d+,\d+(?:,\d+)?\)/;
			const scoreData = (data, id) => {
				const baseScore = Number(data?.score || 0);
				const lyricLines = data?.karaoke || data?.synced || [];
				const hasTimedTokens = lyricLines.some((line) => {
					const text = Array.isArray(line.text) ? line.text.map((item) => item.word || "").join("") : line.text || "";
					return timedTokenRegex.test(text);
				});
				const sourceTieBreaker = id === "netease" ? 1 : 0;
				return baseScore + (hasTimedTokens ? 100 : 0) + sourceTieBreaker;
			};
			const hasUsefulTranslation = (translation) =>
				Array.isArray(translation) &&
				translation.some((line) => {
					const text = String(line?.text || "").replace(/\s+/g, "");
					const originalText = String(line?.originalText || "").replace(/\s+/g, "");
					return text && text !== originalText;
				});
			const mergePrimaryTranslations = (target, sources) => {
				const targetLyrics = target.synced ?? target.unsynced;
				for (const source of sources) {
					if (!source?.data) continue;
					if (!hasUsefulTranslation(target.neteaseTranslation) && hasUsefulTranslation(source.data.neteaseTranslation)) {
						target.neteaseTranslation = buildTranslatedLyrics(targetLyrics, source.data.neteaseTranslation) || source.data.neteaseTranslation;
					}
					if (!hasUsefulTranslation(target.qqTranslation) && hasUsefulTranslation(source.data.qqTranslation)) {
						target.qqTranslation = buildTranslatedLyrics(targetLyrics, source.data.qqTranslation) || source.data.qqTranslation;
					}
				}
				return target;
			};
			const fetchSource = async (id) => {
				if (!enabledSources.includes(id) || !sourceSupportsMode(id)) {
					console.debug("[Lyrics Plus] skip provider", { id, reason: "provider off or mode unsupported", mode, currentMode });
					return null;
				}
				try {
					console.debug("[Lyrics Plus] provider start", { id });
					const data = await Providers[id](trackInfo);
					console.debug("[Lyrics Plus] provider result", {
						id,
						score: data?.score,
						error: data?.error,
						hasKaraoke: Boolean(data?.karaoke),
						hasSynced: Boolean(data?.synced),
						hasUnsynced: Boolean(data?.unsynced),
						provider: data?.provider,
					});
					return hasUsableLyrics(data) ? { id, data } : null;
				} catch (e) {
					console.error("[Lyrics Plus] provider threw", { id, error: e });
					return null;
				}
			};

			if (mode === -1) {
				const primaryResults = await Promise.all([fetchSource("netease"), fetchSource("qq")]);
				const candidates = primaryResults.filter(Boolean);
				if (candidates.length) {
					candidates.sort((a, b) => scoreData(b.data, b.id) - scoreData(a.data, a.id));
					return mergePrimaryTranslations({ ...candidates[0].data }, candidates.slice(1));
				}

				const lrclibResult = await fetchSource("lrclib");
				return lrclibResult?.data || finalData;
			}

			for (const id of ["netease", "qq", "lrclib"]) {
				const result = await fetchSource(id);
				if (!result) continue;
				const data = result.data;
				for (const key in data) {
					if (!finalData[key]) {
						finalData[key] = data[key];
					}
				}
				if (hasRequestedMode(data)) {
					return finalData;
				}
			}

			return finalData;
		}

	async fetchLyrics(track, mode = -1, refresh = false) {
		const info = this.infoFromTrack(track);
		if (!info) {
			this.setState({ error: "No track info" });
			return;
		}

		let isCached = this.lyricsSaved(info.uri);

		if (CONFIG.visual.colorful) {
			this.fetchColors(info.uri);
		}

		this.fetchTempo(info.uri);
		this.resetDelay();

		let tempState;
		// if lyrics are cached
		if ((mode === -1 && CACHE[info.uri]) || CACHE[info.uri]?.[CONFIG.modes?.[mode]]) {
			tempState = { ...emptyState, ...CACHE[info.uri], isCached };
			if (CACHE[info.uri]?.mode) {
				this.state.explicitMode = CACHE[info.uri]?.mode;
				tempState = { ...tempState, mode: CACHE[info.uri]?.mode };
			}
		} else {
			this.setState({ ...emptyState, isLoading: true, isCached: false });

			const resp = await this.tryServices(info, mode);
			if (resp.provider) {
				// Cache lyrics
				CACHE[resp.uri] = resp;
			}

			// This True when the user presses the Cache Lyrics button and saves it to localStorage.
			isCached = this.lyricsSaved(resp.uri);

			// In case user skips tracks too fast and multiple callbacks
			// set wrong lyrics to current track.
			if (resp.uri === this.currentTrackUri) {
				tempState = { ...emptyState, ...resp, isLoading: false, isCached };
			} else {
				return;
			}
		}

		let finalMode = mode;
		if (mode === -1) {
			if (this.state.explicitMode !== -1) {
				finalMode = this.state.explicitMode;
			} else if (this.state.lockMode !== -1) {
				finalMode = this.state.lockMode;
			} else {
				// Auto switch
				if (tempState.karaoke) {
					finalMode = KARAOKE;
				} else if (tempState.synced) {
					finalMode = SYNCED;
				} else if (tempState.unsynced) {
					finalMode = UNSYNCED;
				}
			}
		}

		this.lyricsSource(tempState, finalMode);

		// if song changed one time
		if (tempState.uri !== this.state.uri || refresh) {
			const defaultLanguage = Utils.detectLanguage(this.state.currentLyrics);

			// reset and apply
			this.setState(
				{
					neteaseTranslation: null,
					qqTranslation: null,
					...tempState,
					language: defaultLanguage,
				}
			);
			return;
		}

		this.setState({ ...tempState });
	}

	lyricsSource(lyricsState, mode) {
		if (!lyricsState) return;

		const lyrics = lyricsState[CONFIG.modes[mode]];
		const translationSource = CONFIG.visual["translate:translated-lyrics-source"];
		this.state.currentLyrics = lyricsState[translationSource] ?? lyrics;
	}

	getChineseTranslationSource(lyricsState) {
		const sourcePriority = lyricsState.provider === "QQ音乐" ? ["qqTranslation", "neteaseTranslation"] : ["neteaseTranslation", "qqTranslation"];
		return sourcePriority.find((key) => lyricsState[key]);
	}

	enableChineseTranslation() {
		const mode = this.state.mode;
		const lyrics = mode === KARAOKE ? this.state.synced ?? this.state.unsynced ?? this.state.karaoke : this.state[CONFIG.modes[mode]];
		const lang = this.provideLanguageCode(lyrics);
		const friendlyLanguage = lang && new Intl.DisplayNames(["en"], { type: "language" }).of(lang.split("-")[0])?.toLowerCase();
		if (lang?.startsWith("zh") || friendlyLanguage === "chinese") {
			Spicetify.showNotification("当前歌曲已是中文歌词", false, 2000);
			return;
		}

		const translationSource = this.getChineseTranslationSource(this.state);
		if (!translationSource) {
			Spicetify.showNotification("当前歌曲没有可用中文翻译", true, 2500);
			return;
		}

		const isActive = CONFIG.visual["translate:translated-lyrics-source"] === translationSource;
		CONFIG.visual["translate:translated-lyrics-source"] = isActive ? "none" : translationSource;
		CONFIG.visual["translate:display-mode"] = "below";
		localStorage.setItem(`${APP_NAME}:visual:translate:translated-lyrics-source`, CONFIG.visual["translate:translated-lyrics-source"]);
		localStorage.setItem(`${APP_NAME}:visual:translate:display-mode`, "below");
		lyricContainerUpdate?.();
	}

	provideLanguageCode(lyrics) {
		if (!lyrics) return;

		if (this.state.language) {
			return this.state.language;
		}
		return Utils.detectLanguage(lyrics);
	}

	resetDelay() {
		CONFIG.visual.delay = Number(localStorage.getItem(`lyrics-delay:${Spicetify.Player.data.item.uri}`)) || 0;
	}

	saveLocalLyrics(uri, lyrics) {
		const localLyrics = JSON.parse(localStorage.getItem(`${APP_NAME}:local-lyrics`)) || {};
		localLyrics[uri] = lyrics;
		localStorage.setItem(`${APP_NAME}:local-lyrics`, JSON.stringify(localLyrics));
		this.setState({ isCached: true });
	}

	deleteLocalLyrics(uri) {
		const localLyrics = JSON.parse(localStorage.getItem(`${APP_NAME}:local-lyrics`)) || {};
		delete localLyrics[uri];
		localStorage.setItem(`${APP_NAME}:local-lyrics`, JSON.stringify(localLyrics));
		console.log(localLyrics);
		this.setState({ isCached: false });
	}

	lyricsSaved(uri) {
		const localLyrics = JSON.parse(localStorage.getItem(`${APP_NAME}:local-lyrics`)) || {};
		return !!localLyrics[uri];
	}

	processLyricsFromFile(event) {
		const file = event.target.files;
		if (!file.length) return;
		const reader = new FileReader();

		if (file[0].size > 1024 * 1024) {
			Spicetify.showNotification("File too large", true);
			return;
		}

		reader.onload = (e) => {
			try {
				const localLyrics = Utils.parseLocalLyrics(e.target.result);
				const parsedKeys = Object.keys(localLyrics)
					.filter((key) => localLyrics[key])
					.map((key) => key[0].toUpperCase() + key.slice(1))
					.map((key) => `<strong>${key}</strong>`);

				if (!parsedKeys.length) {
					Spicetify.showNotification("Nothing to load", true);
					return;
				}

				this.setState({ ...localLyrics, provider: "local" });
				CACHE[this.currentTrackUri] = { ...localLyrics, provider: "local", uri: this.currentTrackUri };
				this.saveLocalLyrics(this.currentTrackUri, localLyrics);

				Spicetify.showNotification(`Loaded ${parsedKeys.join(", ")} lyrics from file`);
			} catch (e) {
				console.error(e);
				Spicetify.showNotification("Failed to load lyrics", true);
			}
		};

		reader.onerror = (e) => {
			console.error(e);
			Spicetify.showNotification("Failed to read file", true);
		};

		reader.readAsText(file[0]);
		event.target.value = "";
	}
	initMoustrap() {
		if (!this.mousetrap && Spicetify.Mousetrap) {
			this.mousetrap = new Spicetify.Mousetrap();
		}
	}

	componentDidMount() {
		this.onQueueChange = async ({ data: queue }) => {
			this.state.explicitMode = this.state.lockMode;
			this.currentTrackUri = queue.current.uri;
			this.fetchLyrics(queue.current, this.state.explicitMode);
			this.viewPort.scrollTo(0, 0);

			// Fetch next track
			const nextTrack = queue.queued?.[0] || queue.nextUp?.[0];
			const nextInfo = this.infoFromTrack(nextTrack);
			// Debounce next track fetch
			if (!nextInfo || nextInfo.uri === this.nextTrackUri) return;
			this.nextTrackUri = nextInfo.uri;
			this.tryServices(nextInfo, this.state.explicitMode).then((resp) => {
				if (resp.provider) {
					// Cache lyrics
					CACHE[resp.uri] = resp;
				}
			});
		};

		if (Spicetify.Player?.data?.item) {
			this.state.explicitMode = this.state.lockMode;
			this.currentTrackUri = Spicetify.Player.data.item.uri;
			this.fetchLyrics(Spicetify.Player.data.item, this.state.explicitMode);
		}

		this.updateVisualOnConfigChange();
		Utils.addQueueListener(this.onQueueChange);

		lyricContainerUpdate = () => {
			this.reRenderLyricsPage = !this.reRenderLyricsPage;
			this.updateVisualOnConfigChange();
			this.forceUpdate();
		};

		reloadLyrics = () => {
			CACHE = {};
			this.updateVisualOnConfigChange();
			this.forceUpdate();
			this.fetchLyrics(Spicetify.Player.data.item, this.state.explicitMode, true);
		};

		this.viewPort =
			document.querySelector(".Root__main-view .os-viewport") ?? document.querySelector(".Root__main-view .main-view-container__scroll-node");

		this.configButton = new Spicetify.Menu.Item("Lyrics Plus config", false, openConfig, "lyrics");
		this.configButton.register();

		this.onFontSizeChange = (event) => {
			if (!event.ctrlKey) return;
			const dir = event.deltaY < 0 ? 1 : -1;
			let temp = CONFIG.visual["font-size"] + dir * fontSizeLimit.step;
			if (temp < fontSizeLimit.min) {
				temp = fontSizeLimit.min;
			} else if (temp > fontSizeLimit.max) {
				temp = fontSizeLimit.max;
			}
			CONFIG.visual["font-size"] = temp;
			localStorage.setItem("lyrics-plus:visual:font-size", temp);
			lyricContainerUpdate();
		};

		this.toggleFullscreen = () => {
			const isEnabled = !this.state.isFullscreen;
			if (isEnabled) {
				document.body.append(this.fullscreenContainer);
				document.documentElement.requestFullscreen();
				this.mousetrap.bind("esc", this.toggleFullscreen);
			} else {
				this.fullscreenContainer.remove();
				document.exitFullscreen();
				this.mousetrap.unbind("esc");
			}

			this.setState({
				isFullscreen: isEnabled,
			});
		};
		this.mousetrap.reset();
		this.mousetrap.bind(CONFIG.visual["fullscreen-key"], this.toggleFullscreen);
		window.addEventListener("fad-request", lyricContainerUpdate);
	}

	componentWillUnmount() {
		Utils.removeQueueListener(this.onQueueChange);
		this.configButton.deregister();
		this.mousetrap.reset();
		window.removeEventListener("fad-request", lyricContainerUpdate);
	}

	updateVisualOnConfigChange() {
		this.availableModes = CONFIG.modes.filter((_, id) => {
			return Object.values(CONFIG.providers).some((p) => p.on && p.modes.includes(id));
		});

		if (!CONFIG.visual.colorful) {
			this.styleVariables = {
				"--lyrics-color-active": CONFIG.visual["active-color"],
				"--lyrics-color-inactive": CONFIG.visual["inactive-color"],
				"--lyrics-color-background": CONFIG.visual["background-color"],
				"--lyrics-highlight-background": CONFIG.visual["highlight-color"],
				"--lyrics-background-noise": CONFIG.visual.noise ? "var(--background-noise)" : "unset",
			};
		}

		this.styleVariables = {
			...this.styleVariables,
			"--lyrics-align-text": CONFIG.visual.alignment,
			"--lyrics-font-size": `${CONFIG.visual["font-size"]}px`,
			"--animation-tempo": this.state.tempo,
		};

		this.mousetrap.reset();
		this.mousetrap.bind(CONFIG.visual["fullscreen-key"], this.toggleFullscreen);
	}

	render() {
		const fadLyricsContainer = document.getElementById("fad-lyrics-plus-container");
		this.state.isFADMode = !!fadLyricsContainer;

		if (this.state.isFADMode) {
			// Text colors will be set by FAD extension
			this.styleVariables = {};
		} else if (CONFIG.visual.colorful) {
			this.styleVariables = {
				"--lyrics-color-active": "white",
				"--lyrics-color-inactive": this.state.colors.inactive,
				"--lyrics-color-background": this.state.colors.background || "transparent",
				"--lyrics-highlight-background": this.state.colors.inactive,
				"--lyrics-background-noise": CONFIG.visual.noise ? "var(--background-noise)" : "unset",
			};
		}

		this.styleVariables = {
			...this.styleVariables,
			"--lyrics-align-text": CONFIG.visual.alignment,
			"--lyrics-font-size": `${CONFIG.visual["font-size"]}px`,
			"--animation-tempo": this.state.tempo,
		};

		let mode = -1;
		if (this.state.explicitMode !== -1) {
			mode = this.state.explicitMode;
		} else if (this.state.lockMode !== -1) {
			mode = this.state.lockMode;
		} else {
			// Auto switch
			if (this.state.karaoke) {
				mode = KARAOKE;
			} else if (this.state.synced) {
				mode = SYNCED;
			} else if (this.state.unsynced) {
				mode = UNSYNCED;
			}
		}

		let activeItem;

		this.lyricsSource(this.state, mode);
		const baseLyrics = mode === KARAOKE ? this.state.synced ?? this.state.unsynced ?? this.state.karaoke : this.state[CONFIG.modes[mode]];
		const lang = this.provideLanguageCode(baseLyrics);
		const friendlyLanguage = lang && new Intl.DisplayNames(["en"], { type: "language" }).of(lang.split("-")[0])?.toLowerCase();
		const hasPerformer = !!this.state.currentLyrics?.some((line) => line.performer);
		const isChineseLyrics = lang?.startsWith("zh") || friendlyLanguage === "chinese";
		const chineseTranslationSource = this.getChineseTranslationSource(this.state);
		const canShowChineseTranslation = !isChineseLyrics && (mode === KARAOKE || mode === SYNCED || mode === UNSYNCED);
			const translationButton =
				canShowChineseTranslation &&
				react.createElement(
					Spicetify.ReactComponent.TooltipWrapper,
				{
					label: CONFIG.visual["translate:translated-lyrics-source"] === chineseTranslationSource ? "隐藏中文翻译" : "显示中文翻译",
				},
				react.createElement(
					"button",
					{
						className: `lyrics-config-button lyrics-translate-button${
							CONFIG.visual["translate:translated-lyrics-source"] === chineseTranslationSource ? " active" : ""
						}`,
						onClick: this.enableChineseTranslation.bind(this),
					},
						"译"
					)
				);
			const footerActions = react.createElement(
				"div",
				{
					className: "lyrics-lyricsContainer-ProviderActions",
				},
				translationButton,
				react.createElement(AdjustmentsMenu, { mode, hasPerformer }),
				react.createElement(
					Spicetify.ReactComponent.TooltipWrapper,
					{
						label: this.state.isCached ? "Lyrics cached" : "Cache lyrics",
					},
					react.createElement(
						"button",
						{
							className: "lyrics-config-button",
							onClick: () => {
								const { synced, unsynced, karaoke } = this.state;
								if (!synced && !unsynced && !karaoke) {
									Spicetify.showNotification("No lyrics to cache", true);
									return;
								}

								if (this.state.isCached) {
									this.deleteLocalLyrics(this.currentTrackUri);
									Spicetify.showNotification("Delete lyrics cache");
								} else {
									this.saveLocalLyrics(this.currentTrackUri, { synced, unsynced, karaoke });
									Spicetify.showNotification("Lyrics cached");
								}
							},
						},
						react.createElement("svg", {
							width: 16,
							height: 16,
							viewBox: "0 0 16 16",
							fill: "currentColor",
							dangerouslySetInnerHTML: {
								__html: Spicetify.SVGIcons[this.state.isCached ? "downloaded" : "download"],
							},
						})
					)
				),
				react.createElement(
					Spicetify.ReactComponent.TooltipWrapper,
					{
						label: "Load lyrics from file",
					},
					react.createElement(
						"button",
						{
							className: "lyrics-config-button",
							onClick: () => {
								document.getElementById("lyrics-file-input").click();
							},
						},
						react.createElement("input", {
							type: "file",
							id: "lyrics-file-input",
							accept: ".lrc,.txt",
							onChange: this.processLyricsFromFile.bind(this),
							style: {
								display: "none",
							},
						}),
						react.createElement("svg", {
							width: 16,
							height: 16,
							viewBox: "0 0 16 16",
							fill: "currentColor",
							dangerouslySetInnerHTML: {
								__html: Spicetify.SVGIcons["plus-alt"],
							},
						})
					)
				)
			);

		if (mode !== -1) {
			if (mode === KARAOKE && this.state.karaoke) {
				const showTranslatedKaraoke =
					CONFIG.visual["translate:translated-lyrics-source"] !== "none" && this.state.currentLyrics && this.state.currentLyrics !== this.state.karaoke;
				activeItem = react.createElement(SyncedExpandedLyricsPage, {
					isKara: !showTranslatedKaraoke,
					trackUri: this.state.uri,
					lyrics: showTranslatedKaraoke ? this.state.currentLyrics : this.state.karaoke,
					provider: this.state.provider,
					copyright: this.state.copyright,
					translationButton: footerActions,
					reRenderLyricsPage: this.reRenderLyricsPage,
				});
				} else if (mode === SYNCED && this.state.synced) {
				activeItem = react.createElement(SyncedExpandedLyricsPage, {
					trackUri: this.state.uri,
						lyrics: this.state.currentLyrics,
						provider: this.state.provider,
						copyright: this.state.copyright,
						translationButton: footerActions,
						reRenderLyricsPage: this.reRenderLyricsPage,
					});
				} else if (mode === UNSYNCED && this.state.unsynced) {
				activeItem = react.createElement(UnsyncedLyricsPage, {
					trackUri: this.state.uri,
						lyrics: this.state.currentLyrics,
						provider: this.state.provider,
						copyright: this.state.copyright,
					translationButton: footerActions,
					reRenderLyricsPage: this.reRenderLyricsPage,
				});
			}
		}

		if (!activeItem) {
			activeItem = react.createElement(
				"div",
				{
					className: "lyrics-lyricsContainer-LyricsUnavailablePage",
				},
				react.createElement(
					"span",
					{
						className: "lyrics-lyricsContainer-LyricsUnavailableMessage",
					},
					this.state.isLoading ? LoadingIcon : "(• _ • )"
				)
			);
		}

		this.state.mode = mode;

		const out = react.createElement(
			"div",
			{
				className: `lyrics-lyricsContainer-LyricsContainer${fadLyricsContainer ? " fad-enabled" : ""}`,
				style: this.styleVariables,
				ref: (el) => {
					if (!el) return;
					el.onmousewheel = this.onFontSizeChange;
				},
			},
			react.createElement("div", {
				className: "lyrics-lyricsContainer-LyricsBackground",
			}),
			activeItem,
			null
		);

		if (this.state.isFullscreen) return Spicetify.ReactDOM.createPortal(out, this.fullscreenContainer);
		if (fadLyricsContainer) return Spicetify.ReactDOM.createPortal(out, fadLyricsContainer);
		return out;
	}
}
