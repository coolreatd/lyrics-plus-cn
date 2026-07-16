const LYRIC_PROVIDER_LABELS = {
	Netease: "网易云音乐",
	"QQ音乐": "QQ 音乐",
	LRCLIB: "LRCLIB",
	local: "本地歌词",
};

const CreditFooter = react.memo(({ provider, copyright, action }) => {
	if (provider === "local") return null;
	const providerName = LYRIC_PROVIDER_LABELS[provider] || provider;
	const credit = [`歌词来源：${providerName}`];
	if (copyright) {
		credit.push(...copyright.split("\n"));
	}

	return (
		provider &&
		react.createElement(
			"div",
			{
				className: "lyrics-lyricsContainer-Provider main-type-mesto",
				dir: "auto",
			},
			react.createElement("span", { className: "lyrics-lyricsContainer-ProviderText" }, credit.join(" • ")),
			action
		)
	);
});

const IdlingIndicator = ({ isActive, progress, delay, className = "", style = {}, innerRef = null }) => {
	return react.createElement(
		"div",
		{
			className: `lyrics-idling-indicator ${isActive === false ? "lyrics-idling-indicator-hidden" : ""} ${className}`.trim(),
			ref: innerRef,
			style: {
				"--indicator-delay": `${delay}ms`,
				...style,
			},
		},
		react.createElement("div", { className: `lyrics-idling-indicator__circle ${progress >= 0.05 ? "active" : ""}` }),
		react.createElement("div", { className: `lyrics-idling-indicator__circle ${progress >= 0.33 ? "active" : ""}` }),
		react.createElement("div", { className: `lyrics-idling-indicator__circle ${progress >= 0.66 ? "active" : ""}` })
	);
};

const emptyLine = {
	startTime: 0,
	endTime: 0,
	text: [],
};

const isPauseLine = (text) => {
	if (!text) return true;
	if (Array.isArray(text)) {
		const joined = text
			.map((w) => (typeof w === "object" ? w.word : w))
			.join("")
			.trim();
		return joined === "♪" || joined === "";
	}
	let str = typeof text === "object" ? text?.props?.children?.[0] : text;
	if (typeof str !== "string") {
		str = String(str || "");
	}
	const trimmed = str.trim();
	return trimmed === "♪" || trimmed === "";
};

const findNextLineStartTime = (lines, fromIndex) => {
	for (let j = fromIndex + 1; j < lines.length; j++) {
		if (!isPauseLine(lines[j].text) && lines[j].startTime != null) {
			return lines[j].startTime;
		}
	}
	return null;
};

const getPauseIndicator = (lyrics, lineNumber, startTime, position, isFocused, isPause) => {
	if (!isFocused || !isPause) return null;

	const nextStart = findNextLineStartTime(lyrics, lineNumber);
	const pauseStart = startTime || 0;
	const pauseDuration = nextStart ? nextStart - pauseStart : 0;
	const progress = pauseDuration > 0 ? (position - pauseStart) / pauseDuration : 0;
	const delay = pauseDuration / 3;

	return react.createElement(IdlingIndicator, {
		progress,
		delay,
	});
};

const LONG_PAUSE_THRESHOLD = 8000; // 8 seconds

const processPauseLines = (lyrics) => {
	if (!lyrics || !lyrics.length) return lyrics;
	const result = [];
	for (let i = 0; i < lyrics.length; i++) {
		const line = lyrics[i];
		const nextLine = lyrics[i + 1];

		if (isPauseLine(line.text)) {
			// Skip consecutive pause lines to consolidate them into one idling indicator
			const lastLine = result[result.length - 1];
			if (lastLine && isPauseLine(lastLine.text)) {
				continue;
			}
			const nextStart = findNextLineStartTime(lyrics, i);
			const pauseStart = line.startTime || 0;
			if (nextStart != null) {
				const pauseDuration = nextStart - pauseStart;
				if (pauseDuration >= LONG_PAUSE_THRESHOLD) {
					result.push(line);
				}
			}
		} else {
			result.push(line);
			const hasLineEndTime = line.endTime != null && line.endTime > line.startTime;
			const endTime = hasLineEndTime ? line.endTime : null;
			if (endTime != null && nextLine && nextLine.startTime != null) {
				const gap = nextLine.startTime - endTime;
				if (gap >= LONG_PAUSE_THRESHOLD && nextLine.startTime > line.startTime && !isPauseLine(nextLine.text)) {
					result.push({
						text: "♪",
						startTime: endTime,
						endTime: nextLine.startTime,
					});
				}
			}
		}
	}
	return result;
};

const isRTLText = (str) => /[\u0591-\u07FF\u200F\u202B\u202E\uFB1D-\uFDFD\uFE70-\uFEFC]/.test(str);

const shouldInsertWordSpace = (previousWord, currentWord) => {
	if (typeof previousWord !== "string" || typeof currentWord !== "string") return false;
	if (!previousWord || !currentWord) return false;
	if (/\s$/.test(previousWord) || /^\s/.test(currentWord)) return false;
	if (/^[,.;:!?，。！？、；：）\])}]/.test(currentWord)) return false;
	if (/[（\[(]$/.test(previousWord)) return false;
	return /[A-Za-z0-9]$/.test(previousWord) && /^[A-Za-z0-9'’]/.test(currentWord);
};

const withWordSpacing = (word, previousWord) => {
	if (typeof word !== "string") return word;
	return `${shouldInsertWordSpace(previousWord, word) ? " " : ""}${word}`;
};

const renderPerformer = (performer, previousPerformer, compact) => {
	if (!CONFIG.visual["show-performers"] || !performer || (!compact && previousPerformer === performer)) return null;
	return react.createElement("span", { className: "lyrics-lyricsContainer-Performer" }, performer);
};

const useTrackPosition = (callback) => {
	const callbackRef = useRef();
	callbackRef.current = callback;

	useEffect(() => {
		const interval = setInterval(callbackRef.current, 50);

		return () => {
			clearInterval(interval);
		};
	}, [callbackRef]);
};

const KaraokeLine = ({ text, isActive, position, startTime, endTime }) => {
	if ((endTime != null && position > endTime) || (!isActive && position > startTime)) {
		return text.map(({ word }, i) => {
			const previousWord = text[i - 1]?.word;
			return typeof word === "string" ? withWordSpacing(word, previousWord) : react.cloneElement(word, { key: i });
		});
	}

	let accumulatedTime = startTime;
	return text.map(({ word, time }, i) => {
		const previousWord = text[i - 1]?.word;
		const displayWord = withWordSpacing(word, previousWord);
		const isRTL = isRTLText(typeof word === "string" ? word : "");
		const isWordActive = position >= accumulatedTime;
		accumulatedTime += time;
		const isWordComplete = isWordActive && position >= accumulatedTime;
		return react.createElement(
			"span",
			{
				key: i,
				className: `lyrics-lyricsContainer-Karaoke-Word${isWordActive ? " lyrics-lyricsContainer-Karaoke-WordActive" : ""}${isRTL ? " lyrics-lyricsContainer-Karaoke-WordRTL" : ""}`,
				style: {
					"--word-duration": `${time}ms`,
					// don't animate unless we have to
					transition: !isWordActive || isWordComplete ? "all 0s linear" : "",
				},
			},
			displayWord
		);
	});
};

class SearchBar extends react.Component {
	constructor() {
		super();
		this.state = {
			hidden: true,
			atNode: 0,
			foundNodes: [],
		};
		this.container = null;
	}

	componentDidMount() {
		this.viewPort = document.querySelector(".main-view-container .os-viewport");
		this.mainViewOffsetTop = document.querySelector(".Root__main-view").offsetTop;
		this.toggleCallback = () => {
			if (!(Spicetify.Platform.History.location.pathname === "/lyrics-plus" && this.container)) return;

			if (this.state.hidden) {
				this.setState({ hidden: false });
				this.container.focus();
			} else {
				this.setState({ hidden: true });
				this.container.blur();
			}
		};
		this.unFocusCallback = () => {
			this.container.blur();
			this.setState({ hidden: true });
		};
		this.loopThroughCallback = (event) => {
			if (!this.state.foundNodes.length) {
				return;
			}

			if (event.key === "Enter") {
				const dir = event.shiftKey ? -1 : 1;
				let atNode = this.state.atNode + dir;
				if (atNode < 0) {
					atNode = this.state.foundNodes.length - 1;
				}
				atNode %= this.state.foundNodes.length;
				const rects = this.state.foundNodes[atNode].getBoundingClientRect();
				this.viewPort.scrollBy(0, rects.y - 100);
				this.setState({ atNode });
			}
		};

		Spicetify.Mousetrap().bind("mod+shift+f", this.toggleCallback);
		Spicetify.Mousetrap(this.container).bind("mod+shift+f", this.toggleCallback);
		Spicetify.Mousetrap(this.container).bind("enter", this.loopThroughCallback);
		Spicetify.Mousetrap(this.container).bind("shift+enter", this.loopThroughCallback);
		Spicetify.Mousetrap(this.container).bind("esc", this.unFocusCallback);
	}

	componentWillUnmount() {
		Spicetify.Mousetrap().unbind("mod+shift+f", this.toggleCallback);
		Spicetify.Mousetrap(this.container).unbind("mod+shift+f", this.toggleCallback);
		Spicetify.Mousetrap(this.container).unbind("enter", this.loopThroughCallback);
		Spicetify.Mousetrap(this.container).unbind("shift+enter", this.loopThroughCallback);
		Spicetify.Mousetrap(this.container).unbind("esc", this.unFocusCallback);
	}

	getNodeFromInput(event) {
		const value = event.target.value.toLowerCase();
		if (!value) {
			this.setState({ foundNodes: [] });
			this.viewPort.scrollTo(0, 0);
			return;
		}

		const lyricsPage = document.querySelector(".lyrics-lyricsContainer-UnsyncedLyricsPage");
		const walker = document.createTreeWalker(
			lyricsPage,
			NodeFilter.SHOW_TEXT,
			(node) => {
				if (node.textContent.toLowerCase().includes(value)) {
					return NodeFilter.FILTER_ACCEPT;
				}
				return NodeFilter.FILTER_REJECT;
			},
			false
		);

		const foundNodes = [];
		while (walker.nextNode()) {
			const range = document.createRange();
			range.selectNodeContents(walker.currentNode);
			foundNodes.push(range);
		}

		if (!foundNodes.length) {
			this.viewPort.scrollBy(0, 0);
		} else {
			const rects = foundNodes[0].getBoundingClientRect();
			this.viewPort.scrollBy(0, rects.y - 100);
		}

		this.setState({ foundNodes, atNode: 0 });
	}

	render() {
		let y = 0;
		let height = 0;
		if (this.state.foundNodes.length) {
			const node = this.state.foundNodes[this.state.atNode];
			const rects = node.getBoundingClientRect();
			y = rects.y + this.viewPort.scrollTop - this.mainViewOffsetTop;
			height = rects.height;
		}
		return react.createElement(
			"div",
			{
				className: `lyrics-Searchbar${this.state.hidden ? " hidden" : ""}`,
			},
			react.createElement("input", {
				ref: (c) => {
					this.container = c;
				},
				onChange: this.getNodeFromInput.bind(this),
			}),
			react.createElement("svg", {
				width: 16,
				height: 16,
				viewBox: "0 0 16 16",
				fill: "currentColor",
				dangerouslySetInnerHTML: {
					__html: Spicetify.SVGIcons.search,
				},
			}),
			react.createElement(
				"span",
				{
					hidden: this.state.foundNodes.length === 0,
				},
				`${this.state.atNode + 1}/${this.state.foundNodes.length}`
			),
			react.createElement("div", {
				className: "lyrics-Searchbar-highlight",
				style: {
					"--search-highlight-top": `${y}px`,
					"--search-highlight-height": `${height}px`,
				},
			})
		);
	}
}

function isInViewport(element) {
	const rect = element.getBoundingClientRect();
	return (
		rect.top >= 0 &&
		rect.left >= 0 &&
		rect.bottom <= (window.innerHeight || document.documentElement.clientHeight) &&
		rect.right <= (window.innerWidth || document.documentElement.clientWidth)
	);
}

// 判断当前歌词是否仍位于真实歌词滚动视口内，不要求处于页面中点。
function isInLyricsViewport(element) {
	const lineRect = element.getBoundingClientRect();
	let viewportTop = 0;
	let viewportBottom = window.innerHeight || document.documentElement.clientHeight;
	let target = element.parentElement;

	while (target && target !== document.body.parentElement) {
		const style = window.getComputedStyle(target);
		const canScroll = /(auto|scroll|overlay)/.test(style.overflowY) && target.scrollHeight > target.clientHeight;
		if (canScroll) {
			const targetRect = target.getBoundingClientRect();
			viewportTop = Math.max(viewportTop, targetRect.top);
			viewportBottom = Math.min(viewportBottom, targetRect.bottom);
			break;
		}
		target = target.parentElement;
	}

	return lineRect.bottom > viewportTop && lineRect.top < viewportBottom;
}

const SyncedExpandedLyricsPage = react.memo(({ trackUri, lyrics, provider, copyright, isKara, translationButton }) => {
	const getPlayerPosition = () => Spicetify.Player.getProgress() + CONFIG.visual["global-delay"] + CONFIG.visual.delay;
	const [position, setPosition] = useState(getPlayerPosition);
	const activeLineRef = useRef(null);
	const pageRef = useRef(null);
	const lastPositionRef = useRef(position);
	const forceScrollRef = useRef(false);
	const positionTrackUriRef = useRef(trackUri);
	const lyricsTrackUriRef = useRef(trackUri);
	const resetTopRef = useRef(false);
	const [scrollAnchor, setScrollAnchor] = useState(0);
	const [showSyncButton, setShowSyncButton] = useState(false);
	const [syncButtonLeft, setSyncButtonLeft] = useState("50%");
	const syncButtonFrameRef = useRef(null);

	const resetPageScrollToTop = () => {
		const resetScroll = () => {
			const scrollTargets = new Set([document.scrollingElement].filter(Boolean));
			// Spotify 滚动容器类名会随版本变化，从歌词页向上找真实可滚动祖先更可靠。
			let target = pageRef.current;
			while (target && target !== document.body.parentElement) {
				if (target.scrollHeight > target.clientHeight || target.scrollTop) {
					scrollTargets.add(target);
				}
				target = target.parentElement;
			}
			document
				.querySelectorAll(
					".Root__main-view .os-viewport, .Root__main-view [data-overlayscrollbars-viewport], .Root__main-view .main-view-container__scroll-node, .lyrics-lyricsContainer-LyricsContainer"
				)
				.forEach((target) => scrollTargets.add(target));
			scrollTargets.forEach((target) => {
				target.scrollTo?.({ top: 0, left: 0, behavior: "auto" });
				target.scrollTo?.(0, 0);
				target.scrollTop = 0;
			});
		};

		// 新歌渲染和 Spotify 主滚动容器更新不同步，多次归顶避免沿用上一首歌的滚动条位置。
		resetScroll();
		requestAnimationFrame(resetScroll);
		setTimeout(resetScroll, 80);
		setTimeout(resetScroll, 240);
		setTimeout(resetScroll, 600);
		setTimeout(resetScroll, 1200);
	};

	useTrackPosition(() => {
		if (!Spicetify.Player.data.is_paused) {
			const nextPosition = getPlayerPosition();
			if (positionTrackUriRef.current !== trackUri) {
				positionTrackUriRef.current = trackUri;
				lastPositionRef.current = nextPosition;
				setPosition(nextPosition);
				return;
			}
			// 拖动进度条或自动切歌会让播放时间大跳变，此时要强制拉回当前歌词行。
			if (Math.abs(nextPosition - lastPositionRef.current) > 1800) {
				forceScrollRef.current = true;
				setScrollAnchor((value) => value + 1);
			}
			lastPositionRef.current = nextPosition;
			setPosition(nextPosition);
		}
	});

	const padded = useMemo(() => [emptyLine, ...processPauseLines(lyrics)], [lyrics]);

	const initialScroll = useRef(true);

	// 歌词内容或歌曲切换时先按新歌开头定位，避免沿用上一首歌点击进度条后的播放时间。
	useEffect(() => {
		initialScroll.current = true;
		forceScrollRef.current = true;
		setScrollAnchor((value) => value + 1);
		// 播放进度 tick 可能先于歌词渲染 effect 更新，歌词切换判断必须使用独立 ref。
		const isNewTrack = lyricsTrackUriRef.current !== trackUri;
		lyricsTrackUriRef.current = trackUri;
		positionTrackUriRef.current = trackUri;
		const nextPosition = isNewTrack ? 0 : getPlayerPosition();
		resetTopRef.current = isNewTrack;
		lastPositionRef.current = nextPosition;
		setPosition(nextPosition);
	}, [lyrics, trackUri]);

	const lyricsId = lyrics[0].text;

	let activeLineIndex = 0;
	for (let i = padded.length - 1; i >= 0; i--) {
		const line = padded[i];
		if (position >= line.startTime) {
			// If this is a pause line and the next one starts at the same time and is NOT a pause line,
			// prefer the next line (the text).
			if (isPauseLine(line.text) && padded[i + 1] && position >= padded[i + 1].startTime && !isPauseLine(padded[i + 1].text)) {
				continue;
			}
			activeLineIndex = i;
			break;
		}
	}

	useEffect(() => {
		if (resetTopRef.current) {
			resetPageScrollToTop();
			initialScroll.current = false;
			forceScrollRef.current = false;
			resetTopRef.current = false;
			return;
		}

		if (activeLineRef.current && (initialScroll.current || forceScrollRef.current || isInViewport(activeLineRef.current))) {
			// 普通首屏加载时跳过很短的前奏占位；切歌和拖进度条的强制定位不跳过。
			if (initialScroll.current && !forceScrollRef.current && activeLineIndex === 0) {
				const nextStart = findNextLineStartTime(padded, 0);
				// If the intro is very short (e.g. less than 300ms), don't focus it
				if (nextStart && nextStart - position < 300) {
					initialScroll.current = false;
					return;
				}
			}

			activeLineRef.current.scrollIntoView({
				behavior: initialScroll.current ? "auto" : "smooth",
				block: "center",
				inline: "nearest",
			});
			initialScroll.current = false;
			forceScrollRef.current = false;
			resetTopRef.current = false;
		}
	}, [activeLineIndex, lyricsId, lyrics, scrollAnchor, trackUri]);

	useEffect(() => {
		// 用户滚动后持续检查当前歌词是否仍在歌词可视区域，避免每次滚动事件都触发 React 更新。
		const updateSyncButton = () => {
			if (syncButtonFrameRef.current) cancelAnimationFrame(syncButtonFrameRef.current);
			syncButtonFrameRef.current = requestAnimationFrame(() => {
				// 第 0 行是歌曲开头的前奏指示器，页面保持顶部属于正常状态，不应提示手动同步。
				const shouldShow = Boolean(activeLineIndex > 0 && activeLineRef.current && !isInLyricsViewport(activeLineRef.current));
				const pageRect = pageRef.current?.getBoundingClientRect();
				const nextLeft = pageRect ? `${Math.round(pageRect.left + pageRect.width / 2)}px` : "50%";
				setShowSyncButton((current) => (current === shouldShow ? current : shouldShow));
				setSyncButtonLeft((current) => (current === nextLeft ? current : nextLeft));
			});
		};

		updateSyncButton();
		// Spotify 不同版本的滚动节点事件行为不同，低频检测用于保证拖动滚动条时也能更新按钮。
		const syncButtonTimer = setInterval(updateSyncButton, 250);
		window.addEventListener("scroll", updateSyncButton, true);
		window.addEventListener("resize", updateSyncButton);
		return () => {
			clearInterval(syncButtonTimer);
			window.removeEventListener("scroll", updateSyncButton, true);
			window.removeEventListener("resize", updateSyncButton);
			if (syncButtonFrameRef.current) cancelAnimationFrame(syncButtonFrameRef.current);
		};
	}, [activeLineIndex, lyricsId, trackUri]);

	// 点击同步按钮后，将播放中的歌词行平滑移动到视口中央。
	const syncToActiveLine = () => {
		activeLineRef.current?.scrollIntoView({
			behavior: "smooth",
			block: "center",
			inline: "nearest",
		});
	};

	// 按钮必须挂载到页面顶层，避免 Spotify 的滚动/变换容器让 fixed 定位随歌词一起移动。
	const syncButton =
		showSyncButton &&
		Spicetify.ReactDOM.createPortal(
			react.createElement(
				"button",
				{
					type: "button",
					className: "lyrics-sync-button",
					onClick: syncToActiveLine,
					style: { left: syncButtonLeft },
					"aria-label": "同步到当前歌词",
				},
				react.createElement(
					"span",
					{ className: "lyrics-sync-button__wave", "aria-hidden": true },
					[9, 16, 24, 16, 9].map((height, index) =>
						react.createElement("span", { key: index, style: { height: `${height}px` } })
					)
				),
				react.createElement("span", { className: "lyrics-sync-button__label" }, "同步")
			),
			document.fullscreenElement || document.body
		);

	return react.createElement(
		"div",
		{
			className: "lyrics-lyricsContainer-UnsyncedLyricsPage",
			key: lyricsId,
			ref: pageRef,
		},
		react.createElement("p", {
			className: "lyrics-lyricsContainer-LyricsUnsyncedPadding",
		}),
		padded.map(({ text, startTime, endTime, originalText, performer }, i) => {
			// Show idling indicator for the initial empty line
			if (i === 0) {
				const nextStart = findNextLineStartTime(padded, 0);
				return react.createElement(IdlingIndicator, {
					key: i,
					isActive: activeLineIndex === 0,
					progress: nextStart ? position / nextStart : 0,
					delay: nextStart ? nextStart / 3 : 0,
					className: "lyrics-lyricsContainer-LyricsLine lyrics-lyricsContainer-LyricsLine-active",
					innerRef: activeLineIndex === 0 ? activeLineRef : null,
					style: { "--position-index": 0, "--animation-index": 1 },
				});
			}

			const isFocused = i === activeLineIndex;
			const isPause = isPauseLine(text);

			// Calculate indicator state for pause lines
			const indicatorEl = getPauseIndicator(padded, i, startTime, position, isFocused, isPause);

			const isPlaying = startTime != null && endTime != null && position >= startTime && position <= endTime;
			const isPast = (endTime != null && position > endTime) || (!isFocused && startTime != null && position > startTime);
			const isActive = isFocused || isPlaying;

			let className = `lyrics-lyricsContainer-LyricsLine${isActive ? " lyrics-lyricsContainer-LyricsLine-active" : ""}${isPast ? " lyrics-lyricsContainer-LyricsLine-past" : ""}`;
			if (isPause && !indicatorEl) {
				className += " lyrics-lyricsContainer-LyricsLine-hidden";
			}

			const showTranslatedBelow = CONFIG.visual["translate:display-mode"] === "below";
			// If we have original text and we are showing translated below, we should show the original text
			// Otherwise we should show the translated text
			const lineText = originalText && showTranslatedBelow ? originalText : text;

			// Convert lyrics to text for comparison
			const belowOrigin = (typeof originalText === "object" ? originalText?.props?.children?.[0] : originalText)?.replace(/\s+/g, "");
			const belowTxt =
				typeof text === "string"
					? text.replace(/\s+/g, "")
					: typeof text?.props?.children?.[0] === "string"
						? text.props.children[0].replace(/\s+/g, "")
						: "";

			const belowMode = showTranslatedBelow && originalText && belowOrigin !== belowTxt;

			return react.createElement(
				"div",
				{
					className,
					key: i,
					style: {
						cursor: "pointer",
					},
					dir: "auto",
					ref: isFocused ? activeLineRef : null,
					onClick: (event) => {
						if (startTime) {
							Spicetify.Player.seek(startTime);
						}
					},
				},
				isPause
					? indicatorEl
					: react.createElement(
							"p",
							{
								onContextMenu: (event) => {
									event.preventDefault();
									Spicetify.Platform.ClipboardAPI.copy(Utils.convertParsedToLRC(lyrics, belowMode).original)
										.then(() => Spicetify.showNotification("Lyrics copied to clipboard"))
										.catch(() => Spicetify.showNotification("Failed to copy lyrics to clipboard"));
								},
							},
							renderPerformer(performer, padded[i - 1]?.performer, false),
							!isKara ? lineText : react.createElement(KaraokeLine, { text, startTime, endTime, position, isActive })
						),
				belowMode &&
					react.createElement(
						"p",
						{
							className: "lyrics-lyricsContainer-TranslationLine",
							onContextMenu: (event) => {
								event.preventDefault();
								Spicetify.Platform.ClipboardAPI.copy(Utils.convertParsedToLRC(lyrics, belowMode).conver)
									.then(() => Spicetify.showNotification("Translated lyrics copied to clipboard"))
									.catch(() => Spicetify.showNotification("Failed to copy translated lyrics to clipboard"));
							},
						},
						text
					)
			);
		}),
		react.createElement("p", {
			className: "lyrics-lyricsContainer-LyricsUnsyncedPadding",
		}),
		react.createElement(CreditFooter, {
			provider,
			copyright,
			action: translationButton,
		}),
		react.createElement(SearchBar, null),
		syncButton
	);
});

const UnsyncedLyricsPage = react.memo(({ lyrics, provider, copyright, translationButton }) => {
	return react.createElement(
		"div",
		{
			className: "lyrics-lyricsContainer-UnsyncedLyricsPage",
		},
		react.createElement("p", {
			className: "lyrics-lyricsContainer-LyricsUnsyncedPadding",
		}),
		lyrics.map(({ text, originalText, performer }, index) => {
			const showTranslatedBelow = CONFIG.visual["translate:display-mode"] === "below";
			// If we have original text and we are showing translated below, we should show the original text
			// Otherwise we should show the translated text
			const lineText = originalText && showTranslatedBelow ? originalText : text;

			// Convert lyrics to text for comparison
			const belowOrigin = (typeof originalText === "object" ? originalText?.props?.children?.[0] : originalText)?.replace(/\s+/g, "");
			const belowTxt =
				typeof text === "string"
					? text.replace(/\s+/g, "")
					: typeof text?.props?.children?.[0] === "string"
						? text.props.children[0].replace(/\s+/g, "")
						: "";

			const belowMode = showTranslatedBelow && originalText && belowOrigin !== belowTxt;

			return react.createElement(
				"div",
				{
					className: "lyrics-lyricsContainer-LyricsLine lyrics-lyricsContainer-LyricsLine-active",
					key: index,
					dir: "auto",
				},
				react.createElement(
					"p",
					{
						onContextMenu: (event) => {
							event.preventDefault();
							Spicetify.Platform.ClipboardAPI.copy(Utils.convertParsedToUnsynced(lyrics, belowMode).original)
								.then(() => Spicetify.showNotification("Lyrics copied to clipboard"))
								.catch(() => Spicetify.showNotification("Failed to copy lyrics to clipboard"));
						},
					},
					renderPerformer(performer, lyrics[index - 1]?.performer, false),
					lineText
				),
				belowMode &&
					react.createElement(
						"p",
						{
							className: "lyrics-lyricsContainer-TranslationLine",
							onContextMenu: (event) => {
								event.preventDefault();
								Spicetify.Platform.ClipboardAPI.copy(Utils.convertParsedToUnsynced(lyrics, belowMode).conver)
									.then(() => Spicetify.showNotification("Translated lyrics copied to clipboard"))
									.catch(() => Spicetify.showNotification("Failed to copy translated lyrics to clipboard"));
							},
						},
						text
					)
			);
		}),
		react.createElement("p", {
			className: "lyrics-lyricsContainer-LyricsUnsyncedPadding",
		}),
		react.createElement(CreditFooter, {
			provider,
			copyright,
			action: translationButton,
		}),
		react.createElement(SearchBar, null)
	);
});

const LoadingIcon = react.createElement(
	"svg",
	{
		width: "200px",
		height: "200px",
		viewBox: "0 0 100 100",
		preserveAspectRatio: "xMidYMid",
	},
	react.createElement(
		"circle",
		{
			cx: "50",
			cy: "50",
			r: "0",
			fill: "none",
			stroke: "currentColor",
			"stroke-width": "2",
		},
		react.createElement("animate", {
			attributeName: "r",
			repeatCount: "indefinite",
			dur: "1s",
			values: "0;40",
			keyTimes: "0;1",
			keySplines: "0 0.2 0.8 1",
			calcMode: "spline",
			begin: "0s",
		}),
		react.createElement("animate", {
			attributeName: "opacity",
			repeatCount: "indefinite",
			dur: "1s",
			values: "1;0",
			keyTimes: "0;1",
			keySplines: "0.2 0 0.8 1",
			calcMode: "spline",
			begin: "0s",
		})
	),
	react.createElement(
		"circle",
		{
			cx: "50",
			cy: "50",
			r: "0",
			fill: "none",
			stroke: "currentColor",
			"stroke-width": "2",
		},
		react.createElement("animate", {
			attributeName: "r",
			repeatCount: "indefinite",
			dur: "1s",
			values: "0;40",
			keyTimes: "0;1",
			keySplines: "0 0.2 0.8 1",
			calcMode: "spline",
			begin: "-0.5s",
		}),
		react.createElement("animate", {
			attributeName: "opacity",
			repeatCount: "indefinite",
			dur: "1s",
			values: "1;0",
			keyTimes: "0;1",
			keySplines: "0.2 0 0.8 1",
			calcMode: "spline",
			begin: "-0.5s",
		})
	)
);
