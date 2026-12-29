import type { FigureMessages } from "./figure-messages";
import type { FilesMessages } from "./files-messages";
import { globalErrorMessages } from "./global-error-messages";
import { type ToolsMessages, toolsEn } from "./tools-messages";

export type ClientMessages = ToolsMessages & {
	meta: { title: string; description: string };
	og: { cardAlt: string; pageAlt: string };
	assetRefresh: { label: string; hint: string };
	brand: string;
	skip: string;
	backToTop: string;
	loading: string;
	signIn: string;
	signInTaptap: string;
	invite: string;
	inviteUser: string;
	inviteUserHint: string;
	signOut: string;
	signedIn: string;
	credit: { before: string; after: string; heart: string; name: string };
	locale: { en: string; zh: string; ja: string; label: string };
	theme: { label: string; light: string; dark: string; system: string };
	footer: { credit: string; revision: string; more: string; source: string };
	home: {
		eyebrow: string;
		title: string;
		lede: string;
		ledeSignedIn: string;
		lookupsTitle: string;
		lookupsSignedIn: string;
		lookupsSignedOut: string;
		lookups: Record<
			| "b30"
			| "hisb30"
			| "info"
			| "x30"
			| "fc30"
			| "ap30"
			| "ct30"
			| "song"
			| "tags"
			| "simulate"
			| "targets"
			| "profile"
			| "progress"
			| "trend",
			{ name: string; blurb: string }
		>;
		explore: {
			title: string;
			intro: string;
			hint: string;
			items: Record<
				"songs" | "phira" | "score" | "files" | "pv" | "collection" | "guess",
				{ name: string; blurb: string }
			>;
		};
		signInHint: string;
		signingIn: string;
		newLabel: string;
		boardTitle: string;
		layoutsTitle: string;
		boardLede: string;
		layouts: Record<
			"classic" | "table" | "phone",
			{ name: string; blurb: string; alt: string }
		>;
		layoutsLabel: string;
		showFull: string;
		newTab: string;
		closingTitle: string;
		closingCaption: string;
		openDesk: string;
	};
	legal: {
		nav: string;
		terms: string;
		privacy: string;
		updated: string;
		contents: string;
		tldr: string;
		agree: {
			before: string;
			terms: string;
			and: string;
			privacy: string;
			after: string;
		};
	};
	status: {
		title: string;
		lede: string;
		overall: Record<"up" | "degraded" | "down" | "unavailable", string>;
		updated: string;
		range: string;
		range30d: string;
		range24h: string;
		targets: Record<
			"workers" | "kv" | "assets" | "save" | "phira" | "suonasi",
			{ name: string; blurb: string }
		>;
		states: Record<"up" | "degraded" | "down" | "unknown", string>;
		uptime: string;
		latency: string;
		latencyNow: string;
		latencyAvg: string;
		p95: string;
		checks: string;
		noData: string;
		errors: Record<
			| "timeout"
			| "network"
			| "not_configured"
			| "http"
			| "relay_timeout"
			| "relay_network"
			| "save_server",
			string
		>;
		cpu: string;
		memory: string;
		load: string;
		cores: string;
		upFor: string;
		days: string;
		daysOne: string;
		usage: string;
		players: string;
		rooms: string;
		playing: string;
		serverProcess: string;
		playersRooms: string;
		showTable: string;
		time: string;
		utcNote: string;
	};
	mp: {
		title: string;
		lede: string;
		address: string;
		online: string;
		offline: string;
		unknown: string;
		updated: string;
		players: string;
		rooms: string;
		playing: string;
		roomList: string;
		noRooms: string;
		roomsFailed: string;
		states: Record<
			"select_chart" | "waiting_for_ready" | "playing" | "other",
			string
		>;
		locked: string;
		cycle: string;
		chart: string;
		noChart: string;
		host: string;
		members: string;
		noPlayers: string;
		statusLink: string;
		open: string;
		copyRoom: string;
		copiedRoom: string;
		searchLabel: string;
		searchPlaceholder: string;
		openOnly: string;
		noMatch: string;
		chartId: string;
	};
	notice: {
		title: string;
		coffee: string;
		dismiss: string;
		close: string;
		open: string;
		earlier: string;
	};
	toast: {
		signIn: string;
	};
	nav: {
		cards: string;
		menu: string;
		toggle: string;
		tags: string;
		songs: string;
		phira: string;
		phiraCards: string;
		files: string;
		score: string;
		simulate: string;
		targets: string;
		profile: string;
		progress: string;
		trend: string;
		review: string;
		account: string;
		accountOf: string;
		groups: Record<"tools" | "scores" | "files", string>;
		compare: string;
		guess: string;
		timing: string;
		tiers: string;
		pv: string;
		collection: string;
		timeline: string;
		texts: string;
		versions: string;
		charts: string;
		save: string;
		b30: string;
		hisb30: string;
		info: string;
		x30: string;
		fc30: string;
		ap30: string;
		ct30: string;
		song: string;
	};
	score: {
		title: string;
		lede: string;
		chart: string;
		clearChart: string;
		searchPlaceholder: string;
		loadingCharts: string;
		chartsFailed: string;
		notes: string;
		notesShort: string;
		notesHint: string;
		target: string;
		mode: string;
		modeNormal: string;
		modeChallenge: string;
		goalKind: string;
		goalScore: string;
		goalAcc: string;
		accTarget: string;
		accRange: string;
		budgetTitle: string;
		budgetFcGoods: string;
		budgetMaxBreaks: string;
		budgetChallenge: string;
		budgetTable: string;
		budgetMaxGood: string;
		budgetMinPerfect: string;
		budgetTruncated: string;
		challengeHint: string;
		plan: string;
		allSplits: string;
		perfect: string;
		good: string;
		badMiss: string;
		maxCombo: string;
		acc: string;
		exactScore: string;
		tip: string;
		roundingHint: string;
		noteAccuracy: string;
		none: string;
		nearest: string;
		useScore: string;
		chartsFailedHint: string;
		notesRange: string;
		targetRange: string;
		announce: string;
		rankTitle: string;
		rankLoading: string;
		rankResult: string;
		rankTied: string;
		rankNoData: string;
		rankBusy: string;
		rankHint: string;
	};
	chartSearch: {
		label: string;
		viaAlias: string;
		resultsOne: string;
		results: string;
		noResults: string;
	};
	phira: {
		title: string;
		lede: string;
		searchLabel: string;
		searchPlaceholder: string;
		download: string;
		empty: string;
		change: string;
		notes: string;
		levels: string;
		loadingMore: string;
		downloading: string;
		downloadingPct: string;
		downloaded: string;
		missing: string;
		failed: string;
		chartsFailed: string;
		reload: string;
		goneSong: string;
		removedLevel: string;
		version: string;
		versionCurrent: string;
		versionNote: string;
		sameAsCurrent: string;
		mpTitle: string;
		mpBody: string;
		mpCopy: string;
		mpCopied: string;
		mpCopyFailed: string;
		cardsTitle: string;
		cardsBody: string;
		cardsOpen: string;
		offlineTitle: string;
		offlineBody: string;
		offlineSearchLabel: string;
		offlineSearchPlaceholder: string;
		offlineDownload: string;
		offlinePreparing: string;
		offlineLoading: string;
		offlineFailed: string;
		offlineSaved: string;
		offlineEmpty: string;
		offlineNoMatch: string;
		offlineCount: string;
		offlineCommunityLink: string;
	};
	phiraAccount: {
		switchLabel: string;
		phigros: string;
		phira: string;
		bindNav: string;
		bindTitle: string;
		bindLede: string;
		inputLabel: string;
		inputPlaceholder: string;
		search: string;
		searching: string;
		noUsers: string;
		searchFailed: string;
		bindThis: string;
		binding: string;
		bindFailed: string;
		rks: string;
		userId: string;
		profileLink: string;
		openProfile: string;
		unbind: string;
		unbindWarning: string;
		unbindQuestion: string;
		unbindHold: string;
		unbindYes: string;
		unbindDone: string;
		unbinding: string;
		unbindFailed: string;
		refresh: string;
		refreshing: string;
		refreshFailed: string;
		accountTitle: string;
		accountBound: string;
		accountUnbound: string;
		accountOpen: string;
		accountBind: string;
		songSearchLabel: string;
		songSearchPlaceholder: string;
		songPlayed: string;
		songSearchResults: string;
		songNoResults: string;
		songSearchFailed: string;
		songEmptyTitle: string;
		songEmpty: string;
		songChartLink: string;
		poolBest: string;
		poolRecent: string;
	};
	phiraCommunity: {
		tab: string;
		refresh: string;
		refreshing: string;
		refreshFailed: string;
		unavailableTitle: string;
		savedTable: string;
		syncTitle: string;
		syncPhaseCatalog: string;
		syncPhaseScanning: string;
		syncPhaseCharts: string;
		syncNote: string;
		syncErrorTitle: string;
		syncFailed: string;
		offlineTitle: string;
		offlineCount: string;
		offlineEntered: string;
		offlineUnsaved: string;
		offlineHint: string;
		offlineSearchLabel: string;
		offlineSearchPlaceholder: string;
		offlineFilterAll: string;
		offlineFilterEntered: string;
		offlineDiscard: string;
		offlineSave: string;
		offlineSaving: string;
		offlineSaved: string;
		offlineSaveFailed: string;
		offlineFixErrors: string;
		offlineBothRequired: string;
		offlineBadAcc: string;
		offlineBadScore: string;
		offlineNoEntered: string;
		offlineNoMatch: string;
		offlineAccLabel: string;
		offlineScoreLabel: string;
		offlineClear: string;
		offlineClearChart: string;
		offlineFromSuonasi: string;
		offlineRksPreview: string;
		offlineDownloadPack: string;
		manualOnline: string;
		manualOffline: string;
		manualSynced: string;
		manualHidden: string;
		manualEdited: string;
		manualRevert: string;
		manualRevertChart: string;
		manualBelowSynced: string;
		manualFilterOffline: string;
		manualShowMore: string;
		manualDropped: string;
	};
	simulate: {
		listLabel: string;
		moreCharts: string;
		title: string;
		lede: string;
		notice: string;
		basedOn: string;
		stale: string;
		sync: string;
		syncing: string;
		syncConfirm: string;
		syncHint: string;
		synced: string;
		alreadyLatest: string;
		syncFailed: string;
		reset: string;
		resetConfirm: string;
		importPractice: string;
		importPracticeDone: string;
		importPracticeEmpty: string;
		savePractice: string;
		savePracticeDone: string;
		savePracticePartial: string;
		savePracticeFull: string;
		savePracticeFailed: string;
		viewPractice: string;
		resetDone: string;
		addChart: string;
		searchPlaceholder: string;
		full: string;
		alreadyListed: string;
		noRecord: string;
		newAcc: string;
		currentAcc: string;
		chartRks: string;
		removeRow: string;
		clearRow: string;
		added: string;
		removed: string;
		cleared: string;
		noGain: string;
		unknown: string;
		rksBefore: string;
		rksAfter: string;
		p3Title: string;
		p3None: string;
		listTitle: string;
		listLede: string;
		scoreHint: string;
		slot: string;
		chart: string;
		acc: string;
		score: string;
		ap: string;
		after: string;
		out: string;
		isNew: string;
		movedUp: string;
		movedDown: string;
		storageOff: string;
		loading: string;
	};
	manual: {
		title: string;
		lede: string;
		notice: string;
		playerName: string;
		playerNamePlaceholder: string;
		addChart: string;
		searchPlaceholder: string;
		empty: string;
		acc: string;
		score: string;
		scoreEstimated: string;
		fc: string;
		rks: string;
		remove: string;
		charts: string;
		chartsOne: string;
		save: string;
		saving: string;
		saveFailed: string;
		edit: string;
		clear: string;
		clearConfirm: string;
		editTitle: string;
		editLede: string;
		editNotice: string;
		editSave: string;
		editDiscard: string;
		editDiscardConfirm: string;
		editLower: string;
		editEdited: string;
		editAdded: string;
		editSynced: string;
		editSyncedScore: string;
		editCount: string;
		editFull: string;
		revert: string;
		revertRow: string;
		reverted: string;
		deskEdited: string;
		clearQuestion: string;
		clearHold: string;
		clearYes: string;
		clearDone: string;
		clearing: string;
		clearFailed: string;
		deskNote: string;
		invalid: string;
		accRequired: string;
		accInvalid: string;
		scoreInvalid: string;
		removeRow: string;
		added: string;
		removed: string;
		loading: string;
		catalogFailed: string;
		catalogFailedEmpty: string;
		full: string;
		listLabel: string;
		order: string;
		orderDesc: string;
		orderAsc: string;
		filterPlaceholder: string;
		filterLevel: string;
		filterAll: string;
		filterEmpty: string;
		profileTitle: string;
		challengeColor: string;
		challengeNone: string;
		challengeSum: string;
		avatar: string;
		avatarDefault: string;
		selfIntro: string;
		selfIntroPlaceholder: string;
		importButton: string;
		importHint: string;
		importFrom: string;
		importAdded: string;
		importImproved: string;
		importKept: string;
		importSkipped: string;
		importUnknown: string;
		importInvalid: string;
		importRepeated: string;
		importFull: string;
		importSep: string;
		importNotSaved: string;
		importNothing: string;
		importApply: string;
		importCancel: string;
		importApplied: string;
		importErrors: {
			too_large: string;
			unreadable: string;
			empty: string;
			raw_save: string;
			unknown_format: string;
			newer_version: string;
			bad_json: string;
			bad_csv: string;
			too_many_rows: string;
		};
	};
	tags: {
		title: string;
		lede: string;
		empty: string;
		index: string;
		count: string;
		countOne: string;
		plainTitle: string;
		plain: string[];
		howTitle: string;
		how: { term: string; formula?: string; text: string }[];
		readTitle: string;
		read: string[];
		profileLink: string;
		guide: string;
		loading: string;
		clipIntro: string;
		clipFor: string;
		clipNote: string;
		clipVotes: string;
		clipSong: string;
		clipReplay: string;
		exampleTitle: string;
		exampleLede: string;
		exampleCaption: string;
		exampleChart: string;
		exampleAcc: string;
		exampleSteps: Record<
			| "pool"
			| "lost"
			| "gap"
			| "share"
			| "average"
			| "net"
			| "centre"
			| "shown"
			| "read"
			| "rks"
			| "listed",
			{ term: string; text: string }
		>;
	};
	songs: {
		title: string;
		lede: string;
		songPage: string;
		songPageFor: string;
		label: string;
		placeholder: string;
		search: string;
		clear: string;
		cleared: string;
		loading: string;
		failed: string;
		unavailable: string;
		countOne: string;
		count: string;
		countTop: string;
		refine: string;
		none: string;
		noneHint: string;
		shared: string;
		viaAlias: string;
		viaId: string;
		viaComposer: string;
		viaFuzzy: string;
		removed: string;
		special: string;
		composer: string;
		levels: string;
		nicknames: string;
		noNicknames: string;
		matched: string;
		card: string;
		cardFor: string;
		exampleFinds: string;
		examplesTitle: string;
		examplesBody: string;
		allTitle: string;
		allBody: string;
		allSong: string;
		allComposer: string;
		aboutTitle: string;
		aboutBody: string;
		proposeBody: string;
		proposeLink: string;
	};
	me: {
		title: string;
		banned: string;
		rks: string;
		lastSynced: string;
		savePhibotHint: string;
		cachedSave: string;
		timeZone: string;
		more: string;
		moreLabel: string;
		bannedTitle: string;
		noSaveTitle: string;
		noSaveBody: string;
		loading: string;
	};
	bind: {
		title: string;
		lede: string;
		server: string;
		cn: string;
		gb: string;
		qr: string;
		cancel: string;
		starting: string;
		waitingTap: string;
		scan: string;
		scanned: string;
		openLink: string;
		copyLink: string;
		copied: string;
		copyFailed: string;
		link: string;
		expires: string;
		qrAlt: string;
		tokenLabel: string;
		tokenPlaceholder: string;
		tokenHint: string;
		tokenSubmit: string;
		binding: string;
		tokenNeeds: string;
		tokenTooLong: string;
		tokenInvalid: string;
		tokenReady: string;
		qrTitle: string;
		tokenTitle: string;
		openPhoneHint: string;
		or: string;
		failed: string;
		manualTitle: string;
		manualLede: string;
		manualStart: string;
		relayTitle: string;
		relayLede: string;
		relayStart: string;
		unbind: string;
		unbindConfirm: string;
		unbindQuestion: string;
		unbindHold: string;
		unbindYes: string;
		unbindNo: string;
		unbindDone: string;
		unbinding: string;
		unbindFailed: string;
	};
	tapLogin: {
		title: string;
		lede: string;
		qrTitle: string;
		signingIn: string;
		failed: string;
		discordTitle: string;
		discordLede: string;
	};
	account: {
		title: string;
		lede: string;
		discord: string;
		taptap: string;
		thisLogin: string;
		linked: string;
		notLinked: string;
		linkDiscord: string;
		linkDiscordLede: string;
		tapLinked: string;
		tapHint: string;
		discordHere: string;
		tapHere: string;
		linkedOk: string;
		discord_taken: string;
		link_expired: string;
		link_failed: string;
		sessionToken: string;
		sessionTokenLede: string;
		sessionTokenNone: string;
		tokenShow: string;
		tokenHide: string;
		tokenLoading: string;
		tokenHidden: string;
		tokenFailed: string;
		migrateTitle: string;
		migrateLede: string;
		migrateOpen: string;
		save: string;
		phibotSave: string;
		savePhibotLede: string;
		saveTaptapLede: string;
		saveNone: string;
		savePhibotOffer: string;
		deviceOpen: string;
	};
	tunnels: {
		title: string;
		lede: string;
		guide: string;
		back: string;
		discordOnly: string;
		loading: string;
		unavailable: string;
		endingOne: string;
		endingMany: string;
		endingBody: string;
		renew: string;
		renewAll: string;
		renewing: string;
		renewDone: string;
		renewFrom: string;
		devicesTitle: string;
		count: string;
		none: string;
		stateActive: string;
		stateEnding: string;
		stateNew: string;
		stateIdle: string;
		ends: string;
		lastUsed: string;
		never: string;
		made: string;
		renewedOn: string;
		port: string;
		setup: string;
		setupHow: string;
		download: string;
		copy: string;
		copied: string;
		copyFailed: string;
		qrAlt: string;
		keepPrivate: string;
		rename: string;
		renameLabel: string;
		save: string;
		cancel: string;
		invalidate: string;
		invalidateConfirm: string;
		invalidateYes: string;
		invalidating: string;
		addTitle: string;
		addBody: string;
		nameLabel: string;
		namePlaceholder: string;
		create: string;
		creating: string;
		limit: string;
		full: string;
		fullUntil: string;
		nameTaken: string;
		notYet: string;
		notYetUntil: string;
		gone: string;
		failed: string;
		certTitle: string;
		certBody: string;
		certDownload: string;
		certHow: string;
		backupsTitle: string;
		backupsBody: string;
		keepLabel: string;
		keepHint: string;
		saving: string;
		current: string;
		backup: string;
		pinned: string;
		noDetails: string;
		replacedAt: string;
		rks: string;
		challenge: string;
		tallies: string;
		gameVer: string;
		size: string;
		diffLoading: string;
		diffFailed: string;
		diffSame: string;
		diffSummary: string;
		diffMore: string;
		diffGain: string;
		diffLoss: string;
		diffAdded: string;
		diffRemoved: string;
		noBackups: string;
		noSave: string;
		downloadSave: string;
		restore: string;
		restoreConfirm: string;
		restoreYes: string;
		restoring: string;
		restored: string;
		restoredHere: string;
		pin: string;
		unpin: string;
		pinLimit: string;
		unpinFirst: string;
		delete: string;
		deleteConfirm: string;
		deleteYes: string;
		deleting: string;
		noSummary: string;
		isCurrent: string;
		backupGone: string;
		revokeTitle: string;
		revokeBody: string;
		revoke: string;
		revokeConfirm: string;
		revokeYes: string;
		revoking: string;
		revokeDone: string;
		revokeRebind: string;
		revokeNoAccount: string;
		revokeFailed: string;
		eyebrow: string;
		statDevices: string;
		statNext: string;
		statSync: string;
		statBackups: string;
		statNone: string;
		statBackupsValue: string;
		statPinned: string;
		checklistTitle: string;
		checklist: string[];
		checklistGuide: string;
		more: string;
		addCta: string;
		lifeLeft: string;
	};
	tunnelReminder: {
		label: string;
		soon: string;
		lastDay: string;
		open: string;
		later: string;
	};
	saveGuide: {
		title: string;
		lede: string;
		howTitle: string;
		how: string[];
		needTitle: string;
		need: string[];
		videosTitle: string;
		videoAndroid: string;
		videoIpad: string;
		step1Title: string;
		step1: string[];
		step2Title: string;
		step2: string[];
		step2Note: string;
		tunnelOpen: string;
		step3Title: string;
		step3Lede: string;
		certDownload: string;
		androidTitle: string;
		androidSteps: string[];
		androidNote: string;
		iosTitle: string;
		iosSteps: string[];
		iosNote: string;
		step4Title: string;
		step4: string[];
		step5Title: string;
		step5Body: string;
		afterTitle: string;
		after: string[];
		troubleTitle: string;
		trouble: string[];
		back: string;
		eyebrow: string;
		facts: string[];
		toc: string;
		stepsTitle: string;
		certTabs: string;
	};
	migrate: {
		title: string;
		lede: string;
		back: string;
		fromTitle: string;
		fromLede: string;
		toTitle: string;
		toLede: string;
		useBound: string;
		boundNote: string;
		otherFrom: string;
		tokenHint: string;
		tokenSubmit: string;
		connecting: string;
		failed: string;
		change: string;
		realName: string;
		previewTitle: string;
		previewLede: string;
		compare: string;
		field: string;
		source: string;
		target: string;
		player: string;
		rks: string;
		challenge: string;
		modified: string;
		none: string;
		noSave: string;
		challengeColors: string[];
		overwrite: string;
		fresh: string;
		newer: string;
		changed: string;
		wait: string;
		run: string;
		running: string;
		restart: string;
		doneTitle: string;
		doneLede: string;
		doneSteps: string[];
		doneBound: string;
		bindTitle: string;
		bindSwitch: string;
		bindNew: string;
		bindYes: string;
		bindNo: string;
		bindDone: string;
		bindFailed: string;
		bindTap: string;
		bindTapMoves: string;
		doneBind: string;
		serverCn: string;
		serverGb: string;
		serverPhibot: string;
		whereLabel: string;
		whereTap: string;
		wherePhibot: string;
		phibotFrom: string;
		phibotTo: string;
		phibotUse: string;
		phibotSame: string;
		phibotBoundHint: string;
		phibotNote: string;
		doneStepsPhibot: string[];
		guide: string;
	};
	public: {
		hint: string;
		cta: string;
		ctaLede: string;
		metaDescription: string;
	};
	card: {
		options: string;
		optionsSaving: string;
		saveFailed: string;
		savedWhere: string;
		charts: string;
		background: string;
		backgroundRandom: string;
		backgroundSearch: string;
		backgroundNone: string;
		backgroundResults: string;
		backgroundCurrent: string;
		style: string;
		styleNames: Record<
			"classic" | "table" | "portrait" | "timeline" | "summary",
			string
		>;
		styleHints: Record<
			| "classic"
			| "table"
			| "portrait"
			| "timeline"
			| "summary"
			| "classicHistory"
			| "classicInfo",
			string
		>;
		styleFailed: string;
		show: string;
		peer: string;
		peerNames: Record<"none" | "all" | "top" | "rank", string>;
		peerHints: Record<"none" | "all" | "top" | "rank", string>;
		rankScope: string;
		rankScopeNames: Record<"all" | "band" | "both", string>;
		rankScopeHints: Record<"all" | "band" | "both", string>;
		rankBandShow: string;
		rankBandShowNames: Record<"place" | "percent", string>;
		rankBandShowHints: Record<"place" | "percent", string>;
		peerWaitLegend: string;
		peerWait: string;
		peerWaitHint: string;
		peerColor: string;
		peerColorNames: Record<"blue" | "red" | "gold" | "green", string>;
		apiUsageLegend: string;
		apiUsage: string;
		apiUsageHint: string;
		b30Filter: string;
		b30FilterNames: Record<"all" | "ap" | "99" | "98", string>;
		b30Analysis: string;
		download: string;
		share: string;
		shareFailed: string;
		openFull: string;
		zoom: string;
		fullScreen: string;
		original: string;
		zoomScreen: string;
		zoomFit: string;
		zoomActual: string;
		zoomHint: string;
		zoomHintMouse: string;
		zoomArea: string;
		close: string;
		size: string;
		tagProfile: string;
		recordStats: string;
		stddev: string;
		stddevExcludeP3: string;
		stddevHint: string;
		rendering: string;
		waitingPhib19: string;
		missingData: string;
		missingParts: Record<"peers" | "tags" | "song", string>;
		missingJoin: string;
		staleData: string;
		emptyData: string;
		elapsed: string;
		slow: string;
		renderFailed: string;
		unreachable: string;
		retry: string;
		ready: string;
		failed: string;
		alt: string;
		titles: Record<
			"b30" | "x30" | "fc30" | "ap30" | "ct30" | "hisb30" | "info" | "song",
			string
		>;
		songChart: string;
		songSearch: string;
		songLevel: string;
		songNoLevel: string;
		songUnknown: string;
		songEmptyTitle: string;
		songEmpty: string;
		songNotFoundTitle: string;
		songNotFound: string;
		songTitle: string;
		diagnostics: string;
		statsHit: string;
		statsMiss: string;
		statsCache: string;
		statsStoreR2: string;
		statsStoreBrowser: string;
		statsRender: string;
		statsHeight: string;
		statsLookup: string;
		statsData: string;
		statsHtml: string;
		statsAssets: string;
		statsMeasure: string;
		statsRaster: string;
		statsEncode: string;
		statsPaint: string;
		statsServer: string;
		statsExternal: string;
		statsWait: string;
		statsHintCache: string;
		statsHintHeight: string;
		statsHintLookup: string;
		statsHintData: string;
		statsHintHtml: string;
		statsHintAssets: string;
		statsHintMeasure: string;
		statsHintRaster: string;
		statsHintEncode: string;
		statsHintPaint: string;
		statsHintServer: string;
		statsHintExternal: string;
		statsHintWait: string;
	};
	refresh: {
		save: string;
		pending: string;
		waitingTap: string;
		wait: string;
		failed: string;
		bypass: string;
		bypassFailed: string;
		bypassHint: string;
		bypassQuestion: string;
		bypassHold: string;
		bypassYes: string;
		bypassNo: string;
		bypassDone: string;
		dismiss: string;
		same: string;
		sumRks: string;
		sumCharts: string;
		sumFc: string;
		sumAp: string;
		sumPractice: string;
		seePractice: string;
		sumNone: string;
		seeChanges: string;
	};
	share: {
		menu: string;
		creating: string;
		link: string;
		hint: string;
		open: string;
		copy: string;
		copied: string;
		copyFailed: string;
		failed: string;
		revoke: string;
		revokeFailed: string;
		on: string;
	};
	notFound: { title: string; body: string; home: string };
	error: {
		code: string;
		title: string;
		body: string;
		retry: string;
		home: string;
		digest: string;
	};
	errors: {
		unauthorized: string;
		unknown_card: string;
		not_bound: string;
		banned: string;
		no_save: string;
		refresh_cooldown: string;
		cache_bypass_cooldown: string;
		refresh_failed: string;
		rate_limit: string;
		share_not_found: string;
		render_failed: string;
		reload_needed: string;
		already_bound: string;
		invalid_token: string;
		qr_busy: string;
		qr_expired: string;
		qr_missing: string;
		bind_failed: string;
		unbind_failed: string;
		tapapi_unavailable: string;
		tapapi_rate_limited: string;
		migrate_rejected: string;
		migrate_no_source_save: string;
		migrate_same_account: string;
		migrate_expired: string;
		migrate_busy: string;
		migrate_changed: string;
		migrate_unconfirmed: string;
		migrate_failed: string;
		migrate_unverified: string;
		migrate_bind_expired: string;
		bad_request: string;
		too_many: string;
		unknown_chart: string;
		invalid_id: string;
		user_not_found: string;
		phira_rate_limited: string;
		phira_unavailable: string;
		suonasi_not_configured: string;
		suonasi_unavailable: string;
		invalid_input: string;
	};
};

export type Messages = ClientMessages & FilesMessages & FigureMessages;

export const en: ClientMessages = {
	...toolsEn,
	meta: {
		title: "PhiBot · Phigros B30 cards, RKS and game files",
		description:
			"Look up your Phigros B30, history, and player info. The same cards as the Discord bot.",
	},
	og: {
		cardAlt:
			"A PhiBot B30 card: player header, then the best charts with score and accuracy",
		pageAlt: "{title}, on PhiBot",
	},
	assetRefresh: {
		label: "Refresh files",
		hint: "Load illustrations, music, videos and packs again instead of using the copies this browser keeps",
	},
	brand: globalErrorMessages.en.brand,
	skip: "Skip to content",
	backToTop: "Back to top",
	loading: "Loading…",
	signIn: "Continue with Discord",
	signInTaptap: "Continue with TapTap",
	invite: "Add to Discord",
	inviteUser: "Add to my apps",
	inviteUserHint:
		"Use PhiBot's commands in any server or DM, even where the bot is not a member",
	signOut: "Sign out",
	signedIn: "signed in",
	credit: {
		before: "Made with",
		after: "by",
		heart: "love",
		name: "MiyukiYue",
	},
	locale: { en: "EN", zh: "中文", ja: "日本語", label: "Language" },
	theme: {
		label: "Color theme",
		light: "Light",
		dark: "Dark",
		system: "System",
	},
	footer: {
		credit: "Credit",
		revision: "Revision",
		more: "More",
		source: "Source code",
	},
	home: {
		eyebrow: "Phigros cards for Discord and the web",
		title: "After the last chart.\nYour *B30* is ready.",
		lede: "Sign in with *TapTap* and your save is bound on the way in. Or use *Discord* and bind TapTap once. Your B30, history and player card open here, or in Discord with */b30*.",
		ledeSignedIn:
			"Your *B30*, history and player card open here, or in Discord with */b30*.",
		lookupsTitle: "What you can open.",
		lookupsSignedIn: "Each one opens your own card.",
		lookupsSignedOut:
			"Pick one to sign in with Discord. You come back to that card afterwards.",
		lookups: {
			b30: { name: "B30", blurb: "Best 30, plus three phi slots." },
			hisb30: {
				name: "History",
				blurb: "Recent score updates and your RKS trend.",
			},
			info: { name: "Info", blurb: "Name, RKS, player card." },
			x30: { name: "x30", blurb: "Best if a 1-Good still counts." },
			fc30: { name: "fc30", blurb: "Best Full Combo charts." },
			ap30: { name: "ap30", blurb: "Best All Perfect charts." },
			ct30: {
				name: "ct30",
				blurb:
					"Charts above your RKS that you played but could not make count.",
			},
			song: {
				name: "Song rank",
				blurb:
					"Where your accuracy on one chart places among the records on phib19.top.",
			},
			tags: {
				name: "Chart tags",
				blurb: "What each label on your B30 tag profile means.",
			},
			simulate: {
				name: "Simulation",
				blurb:
					"Try better scores on some charts and see what your RKS becomes.",
			},
			targets: {
				name: "Next targets",
				blurb: "The accuracy each chart needs to push your RKS up a step.",
			},
			profile: {
				name: "Player profile",
				blurb:
					"Your B30 card as text, with every chart tag and the charts behind it.",
			},
			progress: {
				name: "Progress",
				blurb: "Clears, full combos and APs by difficulty and constant.",
			},
			trend: {
				name: "RKS trend",
				blurb: "Your RKS over time and the scores that went up.",
			},
		},
		explore: {
			title: "Open to everyone.",
			intro:
				"No sign-in. Charts, videos and the game's story, from today's version and older ones.",
			hint: "No sign-in",
			items: {
				songs: {
					name: "Nicknames",
					blurb: "Search songs by the names players use, like 无限光 or ASA.",
				},
				phira: {
					name: "Phira packs",
					blurb:
						"Any chart as a .pez pack: older versions back to 1.2.0, April Fools, removed songs and Legacy.",
				},
				score: {
					name: "Score control",
					blurb:
						"The Perfect, Good, Bad and Miss split that lands exactly on a target score.",
				},
				files: {
					name: "Files",
					blurb:
						"Illustrations, music, chart packs and chart JSON, to view or download.",
				},
				pv: {
					name: "PV",
					blurb:
						"The chapter and event videos, with the in-game overlay. Play Deduction tap by tap.",
				},
				collection: {
					name: "Collection",
					blurb:
						"Every entry and its clues, by chapter, in any of the game's five languages. Searchable.",
				},
				guess: {
					name: "Guess the song",
					blurb:
						"A daily puzzle: name the song from a blurred, recoloured close-up of its illustration.",
				},
			},
		},
		signInHint: "Sign in",
		signingIn: "Opening Discord…",
		newLabel: "New",
		boardTitle: "Your B30, drawn for you.",
		layoutsTitle: "Three layouts.",
		boardLede:
			"Player card, best 30 with overflow, and an RKS breakdown in one image. Run /b30 in Discord or open it here.",
		layouts: {
			classic: {
				name: "Classic",
				blurb: "Chart tiles with jacket art, score and accuracy.",
				alt: "Sample B30 card in the Classic layout: a player header with RKS 16.7073, then rows of chart tiles, each with jacket art, score and accuracy.",
			},
			table: {
				name: "Table",
				blurb: "One row per chart, with the accuracy you need to push.",
				alt: "Sample B30 card in the Table layout: a player header with RKS 16.7073, then one row per chart with its level, score, accuracy, RKS and push accuracy.",
			},
			phone: {
				name: "Phone",
				blurb: "A narrow card you can read on a phone without zooming.",
				alt: "Sample B30 card in the Phone layout: a narrow player header with RKS 16.7073, then one chart per row in a single column.",
			},
		},
		layoutsLabel: "Card layouts",
		showFull: "See the full render",
		newTab: "opens in a new tab",
		closingTitle: "Open your B30",
		closingCaption: "one more chart, then sleep.",
		openDesk: "Open your cards",
	},
	legal: {
		nav: "Legal",
		terms: "Terms of use",
		privacy: "Privacy policy",
		updated: "Last updated",
		contents: "On this page",
		tldr: "TL;DR",
		agree: {
			before: "By signing in, you agree to the ",
			terms: "terms of use",
			and: " and the ",
			privacy: "privacy policy",
			after: ".",
		},
	},
	status: {
		title: "Status",
		lede: "Live health of the services behind PhiBot, checked every minute.",
		overall: {
			up: "All systems are working.",
			degraded: "Some systems are slow.",
			down: "Some systems are down.",
			unavailable:
				"Status data is unavailable right now. Try again in a minute.",
		},
		updated: "Updated",
		range: "Range",
		range30d: "30 days",
		range24h: "24 hours",
		targets: {
			workers: {
				name: "Workers",
				blurb:
					"The Cloudflare Worker that syncs song art and relays TapTap requests.",
			},
			kv: {
				name: "KV storage",
				blurb: "Cloudflare KV, where bindings, saves and settings are kept.",
			},
			assets: {
				name: "Assets worker",
				blurb: "The machine that runs the asset pipeline.",
			},
			save: {
				name: "PhiBot Save",
				blurb:
					"The relay your phone connects through, and the server that keeps your saves.",
			},
			phira: {
				name: "Multiplayer server",
				blurb: "PhiBot's own Phira multiplayer server.",
			},
			suonasi: {
				name: "Suonasi API",
				blurb:
					"The outside service that provides Phira community ratings and offline charts.",
			},
		},
		states: {
			up: "Operational",
			degraded: "Degraded",
			down: "Down",
			unknown: "No data",
		},
		uptime: "Uptime",
		latency: "Latency",
		latencyNow: "Now",
		latencyAvg: "Average",
		p95: "p95",
		checks: "checks",
		noData: "No data",
		errors: {
			timeout: "Timed out",
			network: "Unreachable",
			not_configured: "Not configured",
			http: "HTTP {code}",
			relay_timeout: "The relay isn't answering",
			relay_network: "The relay isn't answering",
			save_server: "The save server isn't answering",
		},
		cpu: "CPU",
		memory: "Memory",
		load: "Load",
		cores: "Cores",
		upFor: "Up for",
		days: "{n} days",
		daysOne: "1 day",
		usage: "CPU and memory",
		players: "Players",
		rooms: "Rooms",
		playing: "{n} playing",
		serverProcess: "Server process {v}",
		playersRooms: "Players and rooms",
		showTable: "Show as table",
		time: "Time",
		utcNote: "Times are in UTC. Checks run every minute.",
	},
	mp: {
		title: "Multiplayer server",
		lede: "Who's playing on PhiBot's Phira multiplayer server right now. The page updates every 15 seconds.",
		address: "Server address",
		online: "The server is online.",
		offline: "Can't reach the server right now. Try again in a minute.",
		unknown: "Can't check the server right now.",
		updated: "Updated",
		players: "Players online",
		rooms: "Rooms",
		playing: "{n} playing",
		roomList: "Rooms",
		noRooms: "No rooms are open right now.",
		roomsFailed: "The room list is unavailable right now.",
		states: {
			select_chart: "Choosing a chart",
			waiting_for_ready: "Getting ready",
			playing: "Playing",
			other: "Unknown",
		},
		locked: "Locked",
		cycle: "Host rotates",
		chart: "Chart",
		noChart: "No chart chosen yet",
		host: "Host",
		members: "Players ({n})",
		noPlayers: "Nobody here yet",
		statusLink: "Uptime history is on the Status page.",
		open: "See rooms and players",
		copyRoom: "Copy ID",
		copiedRoom: "Copied",
		searchLabel: "Filter rooms",
		searchPlaceholder: "Room ID, chart or player",
		openOnly: "Open to join only",
		noMatch: "No rooms match those filters.",
		chartId: "ID #{id}",
	},
	notice: {
		title: "What's new",
		coffee: "Buy me a coffee",
		dismiss: "Got it",
		close: "Close",
		open: "What's new",
		earlier: "Earlier updates",
	},
	toast: {
		signIn: "Sign in to open that page.",
	},
	nav: {
		cards: "Cards",
		menu: "Pages",
		toggle: "Menu",
		tags: "Tags",
		songs: "Songs",
		phira: "Phira",
		phiraCards: "Phira cards",
		files: "Files",
		score: "Score control",
		simulate: "Simulation",
		targets: "Targets",
		profile: "Profile",
		progress: "Progress",
		trend: "Trend",
		review: "{year} Recap",
		account: "Account",
		accountOf: "Account: {name}",
		groups: { tools: "Tools", scores: "Scores", files: "Files" },
		compare: "Compare players",
		guess: "Guess the song",
		timing: "Timing test",
		tiers: "Tier lists",
		pv: "PV",
		collection: "Collection",
		timeline: "Story timeline",
		texts: "Other resources",
		versions: "Version changes",
		charts: "Chart browser",
		save: "PhiBot Save",
		b30: "B30",
		hisb30: "History",
		info: "Info",
		x30: "x30",
		fc30: "fc30",
		ap30: "ap30",
		ct30: "ct30",
		song: "Song rank",
	},
	score: {
		title: "Score control",
		lede: "Find the Perfect / Good / Bad / Miss split and the max combo that land exactly on a target score.",
		chart: "Chart",
		clearChart: "Clear chart",
		searchPlaceholder: "Title, nickname or composer",
		loadingCharts: "Loading chart list…",
		chartsFailed: "Chart list unavailable.",
		notes: "Notes",
		notesShort: "notes",
		notesHint: "Total notes in the chart. Picking a song fills it in.",
		target: "Target score",
		mode: "Mode",
		modeNormal: "Normal",
		modeChallenge: "Challenge",
		goalKind: "Solve for",
		goalScore: "Exact score",
		goalAcc: "Accuracy budget",
		accTarget: "Target accuracy (%)",
		accRange: "Enter an accuracy from 0 to 100.",
		budgetTitle: "Allowed misses & Goods",
		budgetFcGoods: "Max Goods (FC)",
		budgetMaxBreaks: "Max Bad / Miss",
		budgetChallenge: "Challenge score (FC)",
		budgetTable: "Trade-off table",
		budgetMaxGood: "Max Good",
		budgetMinPerfect: "Min Perfect",
		budgetTruncated: "Showing the first {n} Bad / Miss counts.",
		challengeHint:
			"Challenge mode scores judgements only, so combo does not matter.",
		plan: "Closest split",
		allSplits: "All splits ({n})",
		perfect: "Perfect",
		good: "Good",
		badMiss: "Bad / Miss",
		maxCombo: "Max combo",
		acc: "Accuracy",
		exactScore: "Exact score",
		tip: "Sorted by distance to the target, then fewest Goods, then a max combo close to the Perfect count.",
		roundingHint:
			"The game shows a whole number but does not always round the exact score to the nearest one (1671 notes, FC with 5 Goods is 999057.45 and shows as 999058). Every split within 1 point of the target is listed with its exact score and offset.",
		noteAccuracy:
			"Accuracy is shown in full. In game and on the cards it is rounded to two decimals; the save keeps more digits.",
		none: "No split of {notes} notes lands within 1 point of {score}.",
		nearest: "Closest reachable",
		useScore: "Use {score}",
		chartsFailedHint:
			"The chart list didn't load, so songs can't be searched. Type the note count instead.",
		notesRange: "Enter a note count from 1 to 5000.",
		targetRange: "Enter a score from 0 to 1000000.",
		announce:
			"Closest split: {perfect} Perfect, {good} Good, {badMiss} Bad or Miss. Exact score {exact}.",
		rankTitle: "Rank at this accuracy",
		rankLoading: "Looking up phib19 records…",
		rankResult: "#{rank} of {of} · top {percent}%",
		rankTied: "tied with {n} others",
		rankNoData: "phib19 has no records for this chart yet.",
		rankBusy: "The rank lookup didn't answer.",
		rankHint:
			"Where this accuracy would place among the anonymous records on phib19.top, with you added.",
	},
	chartSearch: {
		label: "Search songs",
		viaAlias: "Nickname",
		resultsOne: "1 song found",
		results: "{n} songs found",
		noResults: "No matching songs",
	},
	phira: {
		title: "Phira chart",
		lede: "Search a song and download one difficulty as a .pez pack.",
		searchLabel: "Song",
		searchPlaceholder: "Title, nickname or composer",
		download: "Download .pez",
		empty: "Pick a song to see its difficulties.",
		change: "Change song",
		notes: "{n} notes",
		levels: "Difficulties",
		loadingMore: "Looking for Legacy, SP and older versions of these charts…",
		downloading: "Downloading…",
		downloadingPct: "Downloading {pct}%",
		downloaded: "Saved {file}",
		missing: "There is no .pez pack for this difficulty yet.",
		failed: "Download failed. Check your connection and try again.",
		chartsFailed: "The chart list didn't load, so songs can't be searched.",
		reload: "Reload page",
		goneSong:
			"The game no longer has this song. These charts come from version {v}.",
		removedLevel: "Removed · from {v}",
		version: "Game version",
		versionCurrent: "Current ({v})",
		versionNote:
			"Charts as they were in that version. Legacy charts show whichever version you pick.",
		sameAsCurrent: "Same as current",
		mpTitle: "Multiplayer server",
		mpBody:
			"PhiBot now runs its own Phira multiplayer server. In Phira's settings, turn on multiplayer and set the server address to this one.",
		mpCopy: "Copy",
		mpCopied: "Copied",
		mpCopyFailed: "Couldn't copy. Select the address and copy it.",
		cardsTitle: "Phira score cards",
		cardsBody:
			"Bind your public Phira account by user ID or username to render B30, History, Info, x30, FC30, AP30, CT30, and Song cards.",
		cardsOpen: "Open Phira cards",
		offlineTitle: "Community offline charts",
		offlineBody:
			"Unlisted charts from the Suonasi community rating table, cached on PhiBot for direct download.",
		offlineSearchLabel: "Filter offline charts",
		offlineSearchPlaceholder: "Filter by title or chart ID",
		offlineDownload: "Download",
		offlinePreparing: "Preparing…",
		offlineLoading: "Loading community offline charts…",
		offlineFailed: "Couldn't load the community offline chart list right now.",
		offlineSaved:
			"Suonasi isn't responding right now, so this list is from {time}. Some downloads may not work until it's back.",
		offlineEmpty: "No downloadable offline charts are available right now.",
		offlineNoMatch: "No offline charts match that filter.",
		offlineCount: "{n} charts",
		offlineCommunityLink: "Open community rating cards",
	},
	phiraAccount: {
		switchLabel: "Game",
		phigros: "Phigros",
		phira: "Phira",
		bindNav: "Phira account",
		bindTitle: "Bind a Phira account",
		bindLede:
			"Enter your Phira user ID, profile link, or username. PhiBot reads only public Phira profile and score data — no password needed.",
		inputLabel: "Phira ID, profile URL, or username",
		inputPlaceholder: "e.g. 44, phira.moe/user/44, or username",
		search: "Search",
		searching: "Searching…",
		noUsers: "No Phira player matched that query.",
		searchFailed: "Could not search Phira right now. Try again shortly.",
		bindThis: "Bind account",
		binding: "Binding…",
		bindFailed: "Could not bind this Phira account.",
		rks: "RKS {rks}",
		userId: "#{id}",
		profileLink: "Phira #{id}",
		openProfile: "Open on Phira",
		unbind: "Unbind Phira",
		unbindWarning:
			"This also deletes your Phira score history and any community scores you entered by hand.",
		unbindQuestion: "Unbind Phira?",
		unbindHold: "Hold to unbind",
		unbindYes: "Unbind",
		unbindDone: "Unbound",
		unbinding: "Unbinding…",
		unbindFailed: "Could not unbind your Phira account.",
		refresh: "Refresh Phira",
		refreshing: "Refreshing…",
		refreshFailed: "Could not refresh your Phira scores.",
		accountTitle: "Phira",
		accountBound: "Bound to {name} (#{id}) · RKS {rks}.",
		accountUnbound:
			"Bind a public Phira account to render B30, History, Info, x30, FC30, AP30, CT30, and Song cards.",
		accountOpen: "Open Phira cards",
		accountBind: "Bind Phira account",
		songSearchLabel: "Phira chart",
		songSearchPlaceholder: "Chart title, #ID, or phira.moe/chart/…",
		songPlayed: "Your played charts",
		songSearchResults: "Search results",
		songNoResults: "No Phira charts matched that query.",
		songSearchFailed: "Could not search Phira charts right now.",
		songEmptyTitle: "Pick a Phira chart",
		songEmpty:
			"Choose one of your played charts above or search any Phira chart by name or ID.",
		songChartLink: "Chart #{id}",
		poolBest: "Best 20",
		poolRecent: "Recent 10",
	},
	phiraCommunity: {
		tab: "Phira Community",
		refresh: "Refresh community",
		refreshing: "Refreshing…",
		refreshFailed: "Could not refresh Phira community scores.",
		unavailableTitle: "Community rating table unavailable",
		savedTable:
			"Suonasi isn't responding right now, so these cards use the rating table from {time}.",
		syncTitle: "Syncing Phira community scores",
		syncPhaseCatalog: "Loading Suonasi community rating table…",
		syncPhaseScanning:
			"Scanning online charts: {done} / {total} ({found} played)",
		syncPhaseCharts: "Loading chart metadata for {n} played charts…",
		syncNote:
			"Only runs on first visit or when you click Refresh. Subsequent visits load immediately from cache.",
		syncErrorTitle: "Could not sync community scores",
		syncFailed: "Failed to scan Phira community charts. Try again shortly.",
		offlineTitle: "Manual input",
		offlineCount: "{n} charts",
		offlineEntered: "{n} entered",
		offlineUnsaved: "{n} unsaved",
		offlineHint:
			"Enter a score for any chart in the table, online or offline. A synced Phira or Suonasi score stays unless yours is higher, and your entry drops off once a sync matches it. Cards that use hand-entered scores are marked Manually edited.",
		offlineSearchLabel: "Filter charts",
		offlineSearchPlaceholder: "Filter by title, #ID, or constant…",
		offlineFilterAll: "All ({n})",
		offlineFilterEntered: "Entered ({n})",
		offlineDiscard: "Discard",
		offlineSave: "Save & re-render",
		offlineSaving: "Saving…",
		offlineSaved: "Scores saved. Card is refreshing.",
		offlineSaveFailed: "Could not save scores.",
		offlineFixErrors: "Fix highlighted rows before saving.",
		offlineBothRequired: "Enter both accuracy and score, or clear both.",
		offlineBadAcc: "Accuracy must be a number between 0 and 100.",
		offlineBadScore: "Score must be an integer between 0 and 1,000,000.",
		offlineNoEntered: "No hand-entered scores yet.",
		offlineNoMatch: "No charts match your search.",
		offlineAccLabel: "Accuracy (%)",
		offlineScoreLabel: "Score",
		offlineClear: "Clear",
		offlineClearChart: "Clear {name}",
		offlineFromSuonasi: "Suonasi",
		offlineRksPreview: "RKS {rks}",
		offlineDownloadPack: "Download pack",
		manualOnline: "Online",
		manualOffline: "Offline",
		manualSynced: "{source} {acc}% · {score}",
		manualHidden: "Suonasi score hidden",
		manualEdited: "Edited",
		manualRevert: "Use synced score",
		manualRevertChart: "Use the synced score for {name}",
		manualBelowSynced:
			"Your synced score is higher. Entries only count when they beat it.",
		manualFilterOffline: "Offline ({n})",
		manualShowMore: "Show {n} more ({shown} of {total} shown)",
		manualDropped:
			"Saved. {n} entries were not kept because a synced score is as good or better.",
	},
	simulate: {
		listLabel: "Charts to edit",
		moreCharts: "Show {n} more played charts ({shown} of {total} shown)",
		title: "Song simulation",
		lede: "Type a better accuracy or score for some charts to see what your RKS and your P3 + B27 would become.",
		notice:
			"Nothing here changes your real save. The simulation is kept in this browser only.",
		basedOn: "Based on the save from",
		stale:
			"Your save was updated after you started this simulation. Sync to load it; that resets your simulated changes.",
		sync: "Sync to latest save",
		syncing: "Syncing…",
		syncHint:
			"Loads the save PhiBot holds now and resets every simulated change. To pull a newer save from TapTap, use Refresh on Cards first.",
		syncConfirm: "Reset your {n} simulated changes and load the latest save?",
		synced: "Synced to the latest save. All simulated changes were reset.",
		alreadyLatest: "Already on the latest save.",
		syncFailed: "Could not load the latest save. Try again.",
		reset: "Reset simulation",
		resetConfirm: "Remove every simulated accuracy?",
		importPractice: "Load practice list",
		importPracticeDone: "Loaded {n} charts from your practice list.",
		importPracticeEmpty: "No open accuracy or AP goals on your practice list.",
		savePractice: "Save improvements to Practice list",
		savePracticeDone: "Saved {n} charts to your practice list.",
		savePracticePartial: "Saved {n} charts; the practice list is full ({max}).",
		savePracticeFull:
			"Your practice list is full ({max}). Remove a chart first.",
		savePracticeFailed: "Could not save to the practice list. Try again.",
		viewPractice: "Open practice list",
		resetDone: "Simulation reset.",
		addChart: "Add a chart that is not listed below",
		searchPlaceholder: "Search a song to simulate",
		full: "A simulation holds up to {n} charts.",
		alreadyListed: "{chart} is in the list below. Edit it there.",
		noRecord: "No record yet",
		newAcc: "New accuracy",
		currentAcc: "Now",
		chartRks: "Chart RKS",
		removeRow: "Remove {chart}",
		clearRow: "Clear the edit of {chart}",
		added: "Added {chart}.",
		removed: "Removed {chart}.",
		cleared: "Cleared {chart}.",
		noGain: "Not above your best, so nothing changes.",
		unknown: "No difficulty known for this chart.",
		rksBefore: "RKS now",
		rksAfter: "RKS simulated",
		p3Title: "P3 after the simulation",
		p3None: "No AP chart.",
		listTitle: "Your P3 + B27",
		listLede:
			"Every row starts from your current accuracy and score. Edit either one and the other follows, or tick AP. Rows keep their place while you edit; the After column shows where each chart lands. Enter and the arrow keys move down and up a column.",
		scoreHint:
			"A score is read as a full combo, the lowest accuracy it can mean, so your RKS is never overstated.",
		slot: "Now",
		chart: "Chart",
		acc: "Accuracy",
		score: "Score",
		ap: "AP",
		after: "After",
		out: "Out",
		isNew: "New",
		movedUp: "Up from {from}",
		movedDown: "Down from {from}",
		storageOff:
			"This browser would not store the simulation, so it is lost when you close the page.",
		loading: "Loading your save…",
	},
	manual: {
		title: "Manual scores",
		lede: "Type each chart's accuracy — the two decimals the game shows, or the exact value if you have it. Score and FC are optional; a blank score is estimated from the accuracy.",
		notice:
			"Accuracy typed with two decimals is what the game shows, not the exact value it stores, so RKS drawn from it can differ slightly from the in-game value.",
		playerName: "Player name",
		playerNamePlaceholder: "Shown on the cards",
		addChart: "Add a chart",
		searchPlaceholder: "Title, nickname or composer",
		empty: "No charts yet. Search above to add one.",
		acc: "ACC %",
		score: "Score",
		scoreEstimated: "estimated",
		fc: "FC",
		rks: "RKS",
		remove: "Remove",
		charts: "{n} charts",
		chartsOne: "1 chart",
		save: "Save and draw cards",
		saving: "Saving…",
		saveFailed: "Could not save.",
		edit: "Edit scores",
		editTitle: "Edit synced scores",
		editLede:
			"Your synced save is listed below. Raise a chart's accuracy or score, or add a chart you played somewhere the sync can't see. Score and FC are optional; a blank score is estimated from the accuracy.",
		editNotice:
			"Edits sit on top of your synced save and never change it. An edit drops off once a sync brings an equal or better score, and every card drawn from an edited save is marked Manually edited.",
		editSave: "Save edits",
		editDiscard: "Discard all edits",
		editDiscardConfirm: "Remove every edit and go back to your synced scores?",
		editLower: "Your synced score is higher. Edits can only raise a score.",
		editEdited: "Edited",
		editAdded: "Added",
		editSynced: "Synced {acc}%",
		editSyncedScore: "Synced {score}",
		editCount: "{n} edited",
		editFull: "That's the limit of {n} edits.",
		revert: "Revert",
		revertRow: "Revert {chart} to the synced score",
		reverted: "Reverted {chart}.",
		deskEdited:
			"Hand-edited charts: {n}. Cards are marked Manually edited, and an edit drops off once a sync brings an equal or better score.",
		clear: "Delete manual scores",
		clearConfirm: "Delete every manually entered score for this login?",
		clearQuestion: "Delete scores?",
		clearHold: "Hold to delete",
		clearYes: "Delete",
		clearDone: "Deleted",
		clearing: "Deleting…",
		clearFailed: "Could not delete.",
		deskNote:
			"Manual mode: cards are drawn from the accuracy you typed. If it was the two-decimal in-game figure, RKS here is approximate.",
		invalid:
			"Check the highlighted rows: accuracy is 0–100 and score is 0–1000000.",
		accRequired: "Enter the accuracy.",
		accInvalid: "Accuracy is 0–100, up to 6 decimals.",
		scoreInvalid: "Score is 0–1000000, or leave it blank.",
		removeRow: "Remove {chart}",
		added: "Added {chart}.",
		removed: "Removed {chart}.",
		loading: "Loading your charts…",
		catalogFailed:
			"The chart list didn't load. Your saved scores are below and can still be saved, but song names and RKS may be missing.",
		catalogFailedEmpty:
			"The chart list didn't load, so charts can't be added right now.",
		full: "That's the limit of {n} charts.",
		listLabel: "Your charts",
		order: "Order",
		orderDesc: "Constant, high to low",
		orderAsc: "Constant, low to high",
		filterPlaceholder: "Filter your charts",
		filterLevel: "Level",
		filterAll: "All",
		filterEmpty: "No charts in your list match that filter.",
		profileTitle: "Card profile (optional)",
		challengeColor: "Challenge color",
		challengeNone: "None",
		challengeSum: "Challenge rank (3–54)",
		avatar: "Avatar",
		avatarDefault: "Default (Introduction)",
		selfIntro: "Self-intro",
		selfIntroPlaceholder: "Shown on your info card",
		importButton: "Import a records file",
		importHint:
			"The CSV or JSON file from PhiBot's records download. A score replaces yours only when its accuracy is higher, and nothing is removed.",
		importFrom: "From {file}",
		importAdded: "New charts: {n}",
		importImproved: "Better scores: {n}",
		importKept: "Unchanged, yours is as good or better: {n}",
		importSkipped: "Skipped: {n} ({reasons})",
		importUnknown: "not in the chart list: {n}",
		importInvalid: "rows that could not be read: {n}",
		importRepeated: "repeated rows: {n}",
		importFull: "over the {max}-chart limit: {n}",
		importSep: "; ",
		importNotSaved: 'Nothing is saved until you press "Save and draw cards".',
		importNothing: "Nothing in this file is better than what you have.",
		importApply: "Add to my list",
		importCancel: "Cancel",
		importApplied:
			'Added to the list. New charts: {added}, better scores: {improved}. Press "Save and draw cards" to keep them.',
		importErrors: {
			too_large: "The file is larger than {mb} MB, so it was not read.",
			unreadable: "The file could not be read.",
			empty: "The file has no scores in it.",
			raw_save:
				"This is a raw cloud save, which contains your TapTap login token. It was discarded and nothing was imported. Use the CSV or JSON from PhiBot's records download, and do not share the raw save with anyone.",
			unknown_format: "This is not a PhiBot records file.",
			newer_version:
				"This file was made by a newer version of the site. Reload the page and try again.",
			bad_json: "The JSON in this file is damaged.",
			bad_csv: "The CSV in this file is damaged.",
			too_many_rows: "The file has more than {max} rows.",
		},
	},
	tags: {
		title: "Chart tags",
		lede: "Labels on the B30 tag profile. The labels, their descriptions and the votes come from kyou.net.cn.",
		empty: "The tag list is not available right now.",
		index: "Categories",
		count: "{n} tags",
		countOne: "1 tag",
		plainTitle: "In plain words",
		plain: [
			"The chart profile looks for the kinds of charts you play better or worse than your usual. It only compares you with yourself, never with other players.",
			"The kinds come from tags that players vote onto each chart at kyou.net.cn, such as stairs, long jacks or several judgment lines at once.",
			"PhiBot first works out how much accuracy you usually keep at each constant. A chart where you did better than that counts in favour of its tags; one where you did worse counts against them. Many charts together make a pattern.",
			"Each tag then gets an RKS. Say you are at RKS 15.20: a tag at 15.35 suits you.",
			"A tag is only listed when it is on at least four of your charts and keeps pointing the same way when your scores are reshuffled. Read a listing as a hint about what to practise, not a verdict.",
		],
		howTitle: "How the profile is worked out",

		how: [
			{
				term: "Votes",
				text: "Players vote on what makes each chart hard at kyou.net.cn/phigros. PhiBot copies the votes once a day.",
			},
			{
				term: "Pool",
				formula: "C ≥ F − 0.25",
				text: "Every chart you have played whose constant C is at most 0.25 under F, your 27th-best chart RKS, with no upper limit. Accuracy over 90% counts fully, 85% half, 80% or less not at all.",
			},
			{
				term: "Lost accuracy",
				formula: "y = −log10(1 − acc)",
				text: "Accuracy becomes how much of it you lost, to goods and bads alike, on a log scale: 90% is 1.0, 99% is 2.0, 99.9% is 3.0. Each step of 1 is ten times less lost accuracy, so 99% to 99.9% counts as much as 90% to 99%. 99.9% or more is read as at least 3.0: it only counts where the fit expects less, so an easy 100% never counts against you.",
			},
			{
				term: "Expected",
				formula: "ŷ = g(C) + Σ β × share",
				text: "One smooth curve g over constant, with a point every 0.1 and kept close to a straight line, fitted together with the tag effects β on all your pooled charts. There is no window and no minimum number of neighbours, so your hardest charts count too. A chart's own expected value comes from the fit without that chart.",
			},
			{
				term: "Gap",
				formula: "d = y − g(C)",
				text: "Measured against the curve from the fit without that chart, so 0 is your baseline at that constant and + is better. A 99.9%+ chart only counts as far as that curve expects less than 99.9%.",
			},
			{
				term: "Share",
				formula: "w = tag votes ÷ chart votes × chart weight",
				text: "A chart needs at least 3 votes, and a tag at least 5% of them.",
			},
			{
				term: "Average",
				formula: "A = Σ(w × d) ÷ (Σw + 2)",
				text: "The + 2 pulls a tag with few charts toward 0. Categories use this number, with each category's share of the votes.",
			},
			{
				term: "Net",
				formula: "β, ridge 0.5",
				text: "The tag effects from the same fit as the curve, with a ridge penalty standing in for the prior. A tag only earns what the constant and its co-tags do not already explain. β times the tag's mean share is the net: the tag's effect on a typical chart carrying it.",
			},
			{
				term: "RKS",
				formula: "acc′ = 100 − (100 − acc) × 10^(−net)",
				text: "To show a net as an RKS, every chart you have played keeps 10^(−net) of the accuracy it lost: less for a strength, more for a weakness, and an AP stays an AP. RKS is then worked out as usual, the best 27 plus the 3 best APs over 30. A net of 0 gives exactly your RKS. Averages and categories are shown the same way.",
			},
			{
				term: "Holds",
				text: "Your charts are resampled 400 times and the whole fit repeated, 99.9%+ charts included. Holds is how often the net keeps its sign.",
			},
			{
				term: "Strength",
				formula: "net ≥ +0.03 and holds ≥ 90%",
				text: "A weakness is the same with net ≤ −0.03. Tags on fewer than 4 of your charts are never listed. A net under ±0.03 that still holds is listed after the others as faint and dimmed on the card; under ±0.05 its number is dimmed. An entry that holds in under 99% of resamples still shows in full on the card, but the player profile page labels it leaning.",
			},
			{
				term: "All 99.9%+",
				text: "With fewer than 3 pooled charts under 99.9% there is no gap to measure. If PhiBot has your score history, the profile comes from the last day some charts were still under 99.9%, and the date is shown. Otherwise tags are ranked by how hard the 99.9%+ charts carrying them are, dimmed and without numbers: that shows which charts you have cleared at the top, not a skill difference.",
			},
		],
		readTitle: "How to read the numbers",
		read: [
			"15.35 next to a tag when your RKS is 15.20: if every chart played the way charts with that tag do for you, your RKS would be 15.35, so that kind of chart suits you. 14.95 would mean it costs you a quarter of a point.",
			"The steps are uneven: near 99.9% there is little accuracy left to win, so a strength adds less RKS than an equally strong weakness takes away. The higher your accuracy, the closer every tag sits to your RKS.",
			"Dimmed entries on the card are faint (the tag changes your lost accuracy by under about 7%, listed last) or slight (under about 12%, number dimmed). The player profile page also labels an entry leaning when its net holds in under 99% of resamples. Ordinary score swings alone can produce any of these, so read them as hints.",
			"The baseline is you, never other players, and only charts at or above your level count. A chart that is hard for everyone does not count against you on its own, because it is compared with what your own curve expects at its constant.",
			"Tags that always sit on the same charts cannot be told apart, so the net splits the credit between them. Where a tag also appears without its usual companions, those charts decide. Open a tag on the player profile to see which charts it comes from.",
			"An entry that holds at 99% can still be luck about one time in twenty, a leaning one about one in five. Treat a single listing as a hint, and a tag that stays listed across saves as a pattern.",
		],
		profileLink:
			"See every tag and the charts behind it on your player profile",
		guide: "Guide",
		loading: "Loading chart tags…",
		clipIntro:
			"Under each tag is a short clip from a chart players voted the tag onto, drawn by the chart preview.",
		clipFor: "Watch {tag} in {title} {level}",
		clipNote:
			"The clip loops {n} seconds of this chart where the pattern shows.",
		clipVotes: "{votes} of {total} kyou votes on this chart name this tag.",
		clipSong: "Whole chart",
		clipReplay: "Replay",
		exampleTitle: "Worked example",
		exampleLede:
			"Three IN charts and two tags, one step at a time. The accuracies are made up; the constants and kyou votes are real (votes of {date}).",
		exampleCaption:
			"Three charts with accuracy, lost accuracy y, curve g(C), gap d and tag shares",
		exampleChart: "Chart",
		exampleAcc: "Acc",
		exampleSteps: {
			pool: {
				term: "Pool",
				text: "Say F, your 27th-best chart RKS, is {floor}. All three constants are {min} or more and every accuracy is over 90%, so each chart counts fully.",
			},
			lost: {
				term: "Lost accuracy",
				text: "Each accuracy becomes the accuracy lost, on the log scale. The y column has all three.",
			},
			gap: {
				term: "Gap",
				text: "g(C) is your curve at that constant, from the fit over all your charts. {a} beats it, {b} is about level with it, {c} falls short.",
			},
			share: {
				term: "Share",
				text: "A tag's share is its votes over the chart's votes. {b} carries both tags. On {c}, {tag} has {v} of {n} votes, under 5%, so it does not count there.",
			},
			average: {
				term: "Average",
				text: "The plain average per tag. The + 2 keeps three charts from saying much. Categories use this number.",
			},
			net: {
				term: "Net",
				text: "The card uses the fit instead: how far each tag moves y off the curve, with the ridge of 0.5 pulling both toward 0. {b} has both tags and a small gap, so the loss on {c} lands on {y} and the gain on {a} on {x}.",
			},
			centre: {
				term: "Re-centred",
				text: "Both move by the same amount, so that the average chart sits at 0.",
			},
			shown: {
				term: "Shown",
				text: "β times the tag's mean share on your charts: the net, the tag's effect on a typical chart carrying it.",
			},
			read: {
				term: "Reading",
				text: "{y} {ny}: about {more}% more accuracy lost on its charts than your curve predicts. {x} {nx}: about {less}% less.",
			},
			rks: {
				term: "As RKS",
				text: "The card shows each net as an RKS. Every chart keeps 10^(−net) of the accuracy it lost: {a} at {accA} with {x}'s net would be {accA2}, RKS {ra} → {ra2}, and {c} at {accC} with {y}'s net {accC2}, RKS {rc} → {rc2}. Doing this to every chart you have played and working out RKS again (the best 27 plus the 3 best APs, over 30) gives the number next to the tag.",
			},
			listed: {
				term: "Listed?",
				text: "Not yet: a tag needs at least 4 of your charts, and its net has to keep its sign in 90% of 400 resamples. A real profile has dozens of charts.",
			},
		},
	},
	songs: {
		title: "Songs",
		lede: "Look a song up by its title, a nickname players use for it, or its composer, then open its song page for every chart, its older versions and your scores.",
		songPage: "Song page",
		songPageFor: "Song page: {song}",
		label: "Title, nickname or composer",
		placeholder: "无限光, ASA, Ad…",
		search: "Search",
		clear: "Clear search",
		cleared: "Search cleared",
		loading: "Loading the song list…",
		failed:
			"The song list didn't load. Press Search to look it up on the server instead.",
		unavailable: "Song search is unavailable right now. Try again in a moment.",
		countOne: "1 song matches “{q}”",
		count: "{n} songs match “{q}”",
		countTop: "Best {shown} of {n} matches for “{q}”",
		refine: "Type more of the title or nickname to narrow the list.",
		none: "No songs match “{q}”",
		noneHint:
			"Check the spelling, or try part of the title or the composer's name. If players call the song by a nickname that isn't listed yet, you can propose it.",
		shared:
			"“{q}” is a nickname for {n} songs. Check the composer and levels to find the one you mean.",
		viaAlias: "Nickname “{text}”",
		viaId: "Song ID",
		viaComposer: "Composer match",
		viaFuzzy: "Close to “{text}”",
		removed: "No longer in the game",
		special: "Special event chart",
		composer: "Composer:",
		levels: "Levels and chart constants",
		nicknames: "Nicknames",
		noNicknames: "No nicknames yet.",
		matched: "(matches your search)",
		card: "Open song card",
		cardFor: "Open song card: {song}",
		exampleFinds: "finds",
		examplesTitle: "Try a nickname",
		examplesBody: "Nicknames find songs just like titles do. Pick one:",
		allTitle: "All songs ({n})",
		allBody:
			"Songs no longer in the game, then special event charts, are listed last.",
		allSong: "Song",
		allComposer: "Composer",
		aboutTitle: "Where nicknames come from",
		aboutBody:
			"The list combines phi-plugin's bundled nicknames with the ones the phib19.top community has voted in.",
		proposeBody:
			"Missing one? Propose it on phib19.top. Proposals and votes need a phib19 account, so this site can't send them for you.",
		proposeLink: "Propose a nickname on phib19.top",
	},
	me: {
		title: "Your cards",
		banned: "This account is banned. Cards are not available.",
		rks: "RKS",
		lastSynced: "Last synced",
		savePhibotHint: "This save is kept on PhiBot Save",
		cachedSave: "cached save",
		timeZone: "Your time zone: {zone}",
		more: "More",
		moreLabel: "More actions",
		bannedTitle: "Cards unavailable",
		noSaveTitle: "No save yet",
		noSaveBody:
			"PhiBot has not downloaded your Phigros save yet. Refresh pulls it from TapTap, which usually takes a few seconds.",
		loading: "Loading your cards…",
	},
	bind: {
		title: "Bind Phigros",
		lede: "Sign in to TapTap with the account Phigros uses, by QR code or login link, or paste your sessionToken.",
		server: "Server",
		cn: "CN",
		gb: "Global",
		qr: "Get QR code & link",
		cancel: "Cancel",
		starting: "Getting QR…",
		waitingTap: "Waiting for TapTap…",
		scan: "Scan with the TapTap app. Can't scan? Open the login link in any browser and sign in to TapTap there.",
		scanned: "Opened in TapTap. Confirm the sign-in there.",
		openLink: "Open login link",
		copyLink: "Copy link",
		copied: "Copied",
		copyFailed: "Couldn't copy. Select the link and copy it.",
		link: "TapTap login link",
		expires: "Expires in {seconds}s",
		qrAlt: "TapTap login QR code",
		tokenLabel: "sessionToken",
		tokenPlaceholder: "25 characters",
		tokenHint: "Stays on the server. Never pasted into any chat.",
		tokenSubmit: "Bind token",
		binding: "Binding…",
		tokenNeeds: "Needs 25 letters or digits · {n}/25",
		tokenTooLong: "Too long: a sessionToken has 25 letters or digits · {n}/25",
		tokenInvalid: "Letters and digits only · {n}/25",
		tokenReady: "25/25 · ready to bind",
		qrTitle: "Sign in with TapTap",
		tokenTitle: "Paste a sessionToken",
		openPhoneHint: "Or scan this code from another device:",
		or: "or",
		failed: "Bind failed.",
		manualTitle: "No account mode",
		manualLede:
			"Skip TapTap. Type the accuracy you see in game for each chart and the same cards are drawn from that.",
		manualStart: "Enter scores by hand",
		relayTitle: "PhiBot Save",
		relayLede:
			"No TapTap account that works? Sync the game to PhiBot Save instead: get a tunnel for your phone, sign in from the game with Discord, then bind that save here.",
		relayStart: "Set up PhiBot Save",
		unbind: "Unbind",
		unbindConfirm: "Remove the Phigros bind from this login?",
		unbindQuestion: "Unbind?",
		unbindHold: "Hold to unbind",
		unbindYes: "Unbind",
		unbindNo: "Keep",
		unbindDone: "Unbound",
		unbinding: "Unbinding…",
		unbindFailed: "Could not unbind.",
	},
	tapLogin: {
		title: "Sign in with TapTap",
		lede: "Use the TapTap account Phigros uses: scan the QR code with the TapTap app, or open the login link in a browser. That signs you in and binds your save in one step, no Discord needed.",
		qrTitle: "TapTap QR code or link",
		signingIn: "Signing in…",
		failed: "Sign-in failed. Try again.",
		discordTitle: "Use Discord instead",
		discordLede:
			"Already use the Discord bot? Sign in with Discord. A TapTap login can link Discord later from Account.",
	},
	account: {
		title: "Account",
		lede: "How you sign in to PhiBot.",
		discord: "Discord",
		taptap: "TapTap",
		thisLogin: "Signed in",
		linked: "Linked",
		notLinked: "Not linked",
		linkDiscord: "Link Discord",
		linkDiscordLede:
			"Your Phigros bind, card settings, B30 history and share link move to that Discord account. After that both TapTap and Discord sign in to it, and /b30 works in the Discord bot.",
		tapLinked: "Signing in with TapTap opens this account.",
		tapHint:
			"Bind your Phigros save, here or in the Discord bot, and signing in with TapTap opens this account too.",
		discordHere: "You signed in with Discord.",
		tapHere: "You signed in with TapTap. Your save is bound to this login.",
		linkedOk:
			"Discord linked. TapTap and Discord both sign in to this account now.",
		discord_taken:
			"That Discord account has a different Phigros save bound. Unbind it there first, then link again.",
		link_expired: "The link request expired. Try again.",
		link_failed: "Could not link Discord. Try again.",
		sessionToken: "Session token",
		sessionTokenLede:
			"The Phigros sessionToken your save is bound with. Anyone who has it can read and change your save, so keep it private.",
		sessionTokenNone: "No Phigros save is bound, so there is no token yet.",
		tokenShow: "Show",
		tokenHide: "Hide",
		tokenLoading: "Loading…",
		tokenHidden: "Hidden",
		tokenFailed: "Could not load the token. Try again.",
		migrateTitle: "Move save",
		migrateLede:
			"Copy a Phigros cloud save to another TapTap account, on the CN or Global server.",
		migrateOpen: "Move save",
		save: "Phigros save",
		phibotSave: "PhiBot Save",
		savePhibotLede:
			"Your save is kept on PhiBot Save, and your cards, scores and trends here are read from it. To sync from the game, get a tunnel each time.",
		saveTaptapLede: "Your save is read from TapTap's cloud.",
		saveNone: "No Phigros save is bound yet.",
		savePhibotOffer:
			"PhiBot Save keeps a Phigros cloud save for players TapTap's cloud does not serve. Get a tunnel for your phone and the game syncs to it.",
		deviceOpen: "Tunnels and backups",
	},
	tunnels: {
		title: "Tunnels and backups",
		lede: "Every phone or tablet that syncs Phigros to PhiBot Save needs a tunnel of its own. A tunnel lasts {days} days and can be renewed during its last {renew} days, with nothing to change in WireGuard.",
		guide: "Setup guide",
		back: "Back to account",
		discordOnly:
			"PhiBot Save knows players by their Discord account. Link Discord on the account page first.",
		loading: "Loading…",
		unavailable: "PhiBot Save can't be reached right now. Try again later.",
		endingOne: "The tunnel for {device} ends {when}.",
		endingMany: "{count} of your tunnels end within a few days.",
		endingBody:
			"Renew to keep syncing with the same WireGuard setup. A renewed tunnel lasts another {days} days.",
		renew: "Renew for {days} days",
		renewAll: "Renew all for {days} days",
		renewing: "Renewing…",
		renewDone: "Renewed. It now ends on {date}.",
		renewFrom: "Renewable from {date}",
		devicesTitle: "Devices",
		count: "{count} of {max}",
		none: "No tunnels yet. Name a device below to get one.",
		stateActive: "In use",
		stateEnding: "Ends soon",
		stateNew: "Not used yet",
		stateIdle: "Ready",
		ends: "Ends",
		lastUsed: "Last used",
		never: "Never",
		made: "Created",
		renewedOn: "Renewed",
		port: "Port",
		setup: "Add to WireGuard",
		setupHow:
			"In WireGuard on the device, add a tunnel and scan this code. Setting up the device you are on now? Download the file and import it in WireGuard instead.",
		download: "Download file",
		copy: "Copy profile",
		copied: "Copied",
		copyFailed: "Couldn't copy. Use Download file instead.",
		qrAlt: "WireGuard profile for {device}",
		keepPrivate:
			"This code and the file are the key to your tunnel. Don't share them.",
		rename: "Rename",
		renameLabel: "Device name",
		save: "Save",
		cancel: "Cancel",
		invalidate: "Invalidate",
		invalidateConfirm:
			"Invalidate the tunnel for {device}? It stops working within a minute, and that device needs a new tunnel to sync again.",
		invalidateYes: "Invalidate tunnel",
		invalidating: "Invalidating…",
		addTitle: "Add a device",
		addBody:
			"Name the device and get its tunnel, then add it to WireGuard: scan the QR code from another screen, or tap Download file on the device itself.",
		nameLabel: "Device name",
		namePlaceholder: "My phone",
		create: "Get a tunnel",
		creating: "Creating…",
		limit:
			"You already have {max} tunnels, the most one account can have. Invalidate one you no longer use first.",
		full: "PhiBot Save has no room for another tunnel right now. Try again later.",
		fullUntil:
			"PhiBot Save has no room for another tunnel right now. Try again in about {minutes} min.",
		nameTaken: "Another of your tunnels already has that name.",
		notYet: "A tunnel can be renewed during its last 5 days.",
		notYetUntil: "This tunnel can be renewed from {date}.",
		gone: "That tunnel no longer exists. The list has been updated.",
		failed: "That didn't work. Try again.",
		certTitle: "Certificate",
		certBody:
			"Each device also needs PhiBot Save's certificate, installed once. It only works for TapTap's own addresses, so it can't be used to read anything else.",
		certDownload: "Download certificate",
		certHow: "How to install it",
		backupsTitle: "Save backups",
		backupsBody:
			"When the game syncs a new save, PhiBot Save keeps the one it replaces as a backup. If a sync went wrong, restore an earlier save here.",
		keepLabel: "Backups to keep",
		keepHint:
			"At most {total} saves are stored: the cloud save and its backups. Pinned backups count too, and syncing never removes them.",
		saving: "Saving…",
		current: "Cloud save now",
		backup: "Backup",
		pinned: "Pinned",
		noDetails: "No details for this backup",
		replacedAt: "replaced {date}",
		rks: "RKS {rks}",
		challenge: "Challenge {rank}",
		tallies: "Clear {cleared} · FC {fc} · φ {phi}",
		gameVer: "v{ver}",
		size: "{size} KB",
		diffLoading: "Comparing with the current cloud save…",
		diffFailed:
			"Could not inspect this backup right now. You can still restore it.",
		diffSame: "Every chart matches the current cloud save.",
		diffSummary:
			"Compared with current: {better} higher/restored · {worse} lower/removed",
		diffMore: "Showing {shown} of {total} changed charts.",
		diffGain: "Higher in backup",
		diffLoss: "Lower in backup",
		diffAdded: "Only in backup",
		diffRemoved: "Not in backup",
		noBackups: "No backups yet. The next sync from the game makes one.",
		noSave:
			"PhiBot Save has no save from this Discord account yet. Log in from the game and sync first.",
		downloadSave: "Download",
		restore: "Restore",
		restoreConfirm:
			"Make this backup the cloud save? The current cloud save becomes a backup, so nothing is lost. Then open Phigros, tap Sync now and choose to download the cloud save.",
		restoreYes: "Restore backup",
		restoring: "Restoring…",
		restored:
			"Restored. Open Phigros, tap Sync now and choose to download the cloud save.",
		restoredHere: "This site already shows the restored save.",
		pin: "Pin",
		unpin: "Unpin",
		pinLimit:
			"You can pin up to {keep} backups. Keep more backups, or unpin one first.",
		unpinFirst: "Unpin a backup before keeping fewer.",
		delete: "Delete",
		deleteConfirm: "Delete this backup? It can't be brought back.",
		deleteYes: "Delete backup",
		deleting: "Deleting…",
		noSummary:
			"This backup is from before restoring was possible, so it can't be restored. You can still download it.",
		isCurrent: "That save is the cloud save already.",
		backupGone: "That backup no longer exists.",
		revokeTitle: "Sign out game devices",
		revokeBody:
			"If someone else may have got hold of your PhiBot Save login, sign every device out. Each phone then has to log in from the game again, with its tunnel on. Your save and your tunnels stay as they are, and this site switches to the new login by itself.",
		revoke: "Sign out all devices",
		revokeConfirm:
			"Sign out every device that uses your PhiBot save? Each one has to log in from the game again.",
		revokeYes: "Sign out devices",
		revoking: "Signing out…",
		revokeDone:
			"Every device is signed out. Log in from the game again to sync.",
		revokeRebind:
			"Every device is signed out, but this site could not switch to the new login yet. Try again in a moment.",
		revokeNoAccount:
			"PhiBot Save has no account for this Discord login yet, so there is nothing to sign out.",
		revokeFailed: "Could not sign the devices out. Try again.",
		eyebrow: "PhiBot Save",
		statDevices: "Devices",
		statNext: "Next to end",
		statSync: "Last sync",
		statBackups: "Backups",
		statNone: "None",
		statBackupsValue: "{count} kept",
		statPinned: "{count} pinned",
		checklistTitle: "Setting up a device",
		checklist: [
			"Install WireGuard on the device.",
			"Add a tunnel here and import it in WireGuard.",
			"Install the certificate, once per device.",
			"Turn the tunnel on and log in from Phigros with Discord.",
		],
		checklistGuide: "Step by step, with videos",
		more: "More actions",
		addCta: "Add a device",
		lifeLeft: "{days} of {total} days left",
	},
	tunnelReminder: {
		label: "PhiBot Save tunnel reminder",
		soon: "Your PhiBot Save tunnel ends {when}. Renew it to keep syncing.",
		lastDay:
			"Your PhiBot Save tunnel ends within a day. Renew it now to keep syncing.",
		open: "Renew",
		later: "Later",
	},
	saveGuide: {
		title: "PhiBot Save: setup guide",
		lede: "PhiBot Save keeps the cloud save of Phigros (the TapTap CN build) on PhiBot's own server instead of TapTap's. Setting up a phone or tablet takes about five minutes, and you only do it once.",
		howTitle: "How it works",
		how: [
			"WireGuard, a free VPN app, sends only Phigros' sign-in and save requests to PhiBot Save. Your other apps and your browsing don't go through it.",
			"A certificate lets the game trust PhiBot Save. It only works for TapTap's own addresses.",
			"You log in from the game with Discord, using the same account as on this site.",
		],
		needTitle: "Before you start",
		need: [
			"Phigros, the TapTap CN build, on a phone or tablet",
			"The free WireGuard app on that device",
			"A Discord account, signed in on this site",
		],
		videosTitle: "Watch the whole setup",
		videoAndroid: "Android phone",
		videoIpad: "iPad (iPhone works the same way)",
		step1Title: "1. Install WireGuard",
		step1: [
			"On the device that runs Phigros, install WireGuard from Google Play or the App Store. It is free.",
		],
		step2Title: "2. Get a tunnel",
		step2: [
			"On this site, open the tunnels page. Sign in with Discord if asked.",
			'Type a name for the device, for example "My phone", and tap Get a tunnel.',
			"Add the tunnel to WireGuard. From another screen: in WireGuard tap +, choose Scan from QR code and scan the code. On the device itself: tap Download file, then in WireGuard tap +, choose Import from file and pick phibot-save.conf.",
			"Turn the tunnel on in WireGuard. The first time, the device asks whether WireGuard may add a VPN: allow it.",
		],
		step2Note:
			"A tunnel lasts 30 days. In its last 5 days this site reminds you, and one tap on Renew gives it another 30 days with nothing to change in WireGuard. One account can have up to 5 tunnels, one per device.",
		tunnelOpen: "Open the tunnels page",
		step3Title: "3. Trust the certificate (once per device)",
		step3Lede:
			"Phigros only talks to servers it trusts, so the device has to trust PhiBot Save's certificate. It only works for TapTap's own addresses and cannot be used to read anything else you do.",
		certDownload: "Download certificate",
		androidTitle: "Android",
		androidSteps: [
			"Tap Download certificate above. The file is called phibot-save-ca.crt.",
			"Open Settings and search for CA certificate. On most phones it is under Security → More security settings → Encryption & credentials → Install a certificate → CA certificate.",
			"Android warns that your data won't be private. Tap Install anyway and confirm with your PIN or fingerprint.",
			"Pick phibot-save-ca.crt from Downloads. A message says the CA certificate is installed.",
		],
		androidNote:
			"To check or remove it later: Encryption & credentials → Trusted credentials → User.",
		iosTitle: "iPhone and iPad",
		iosSteps: [
			"Open this page in Safari and tap Download certificate. When Safari asks about a configuration profile, tap Allow.",
			"Open Settings. Tap Profile Downloaded near the top (or General → VPN & Device Management), choose PhiBot Save relay and tap Install. Enter your passcode and tap Install again.",
			"Still in Settings, go to General → About → Certificate Trust Settings and turn on PhiBot Save relay. Without this step the certificate is installed but not trusted.",
		],
		iosNote:
			"To remove it later: General → VPN & Device Management → PhiBot Save relay → Remove Profile.",
		step4Title: "4. Log in from the game",
		step4: [
			"Check that the tunnel is on in WireGuard, then open Phigros.",
			"In the game's settings, open the account tab and tap log in. A PhiBot Save page opens instead of TapTap's: tap Continue with Discord. It shows a four-digit code.",
			"Your browser opens. Sign in to Discord with the same account you use on this site, check that the code matches the one in the game, and tap Continue.",
			"Back in the game, tap Sync now. Your save is now on PhiBot Save.",
		],
		step5Title: "5. See it on this site",
		step5Body:
			"Once the game has synced, sign in here with the same Discord account and your cards, scores and trends are read from that save by themselves. Cards made from it carry a small PhiBot Save badge.",
		afterTitle: "Every time after that",
		after: [
			"Turn the tunnel on, sync in Phigros, then turn the tunnel off again.",
			"You can leave the tunnel on, but while it is on, the device looks up web addresses through PhiBot Save.",
			"If a sync went wrong, restore an earlier save under Save backups on the tunnels page.",
		],
		troubleTitle: "If something goes wrong",
		trouble: [
			"TapTap's own login page appears, or the game says the token could not be verified: The tunnel is off, has expired or was invalidated. Check WireGuard, renew the tunnel or get a new one, and log in again.",
			"The TapTap app opens instead of the PhiBot Save page: With TapTap CN installed, the game hands the login to that app, so the PhiBot Save page never loads. Uninstall TapTap CN, then log in from the game again.",
			"The game cannot connect at all: A tunnel that has expired or been invalidated is still switched on. Turn it off in WireGuard.",
			"The login page stays blank or shows a security warning: The certificate is not trusted yet. On iPhone and iPad, check Certificate Trust Settings.",
			"On Android, the game still reaches TapTap with the tunnel on: With Private DNS set to a provider's hostname, the game's requests never enter the tunnel. While you sync, set Settings → Network → Private DNS to Automatic or Off.",
		],
		back: "Go to the tunnels page",
		eyebrow: "PhiBot Save",
		facts: ["About 5 minutes", "Once per device", "Tunnels last 30 days"],
		toc: "On this page",
		stepsTitle: "Step by step",
		certTabs: "Your device",
	},
	migrate: {
		title: "Move save",
		lede: "Copy a Phigros cloud save from one account to another: an official TapTap account on the CN or Global server, or PhiBot Save. The From save is only read. The To account's cloud save is replaced.",
		back: "Back to account",
		fromTitle: "1. From",
		fromLede: "The account whose save is copied.",
		toTitle: "2. To",
		toLede:
			"Sign in to the account that gets the save. If it already has a cloud save, that save is replaced.",
		useBound: "Use bound account",
		boundNote: "The account bound on PhiBot",
		otherFrom: "Or sign in to another account",
		tokenHint:
			"The 25-character token of that account on the server picked above. It is only used for this copy.",
		tokenSubmit: "Use token",
		connecting: "Reading the save…",
		failed: "Could not read that account. Try again.",
		change: "Change",
		realName:
			"A CN TapTap account has to finish real-name verification in the TapTap app before Phigros CN lets it sign in and download the save.",
		previewTitle: "3. Check both saves",
		previewLede:
			"The To account's cloud save is replaced with the From save. The From save stays as it is.",
		compare: "From save and To save",
		field: "Save",
		source: "From",
		target: "To (replaced)",
		player: "Player",
		rks: "RKS",
		challenge: "Challenge Mode",
		modified: "Last upload",
		none: "None",
		noSave: "No cloud save",
		challengeColors: ["", "Green", "Blue", "Red", "Gold", "Rainbow"],
		overwrite:
			"The To account already has a cloud save. Continuing replaces it, and the game cannot bring it back.",
		fresh: "The To account has no cloud save yet. Continuing creates one.",
		newer:
			"The From save comes from a newer game version than the To save. Update Phigros on the To side before you download it.",
		changed:
			"A save changed since you checked. Look at both again before you continue.",
		wait: "Continue ({seconds})",
		run: "Continue",
		running: "Copying save…",
		restart: "Start over",
		doneTitle: "Save copied",
		doneLede: "The To account's cloud save now holds the From save.",
		doneSteps: [
			"Open the {server} version of Phigros and sign in with the To TapTap account.",
			"Sync the cloud save and choose to download it to the device.",
			"Do not upload from that device before downloading, or its old local save replaces the copy.",
		],
		doneBound:
			"The To account is the one bound on PhiBot. Refresh on the cards page to load the new save.",
		bindTitle: "Bind the To account on PhiBot?",
		bindSwitch:
			"PhiBot follows your bound account now. Binding the To account replaces that bind, so your cards and /b30 in Discord use the copied save. Card settings and B30 history stay.",
		bindNew: "Bind it and your cards and /b30 in Discord use the copied save.",
		bindYes: "Bind To account",
		bindNo: "Not now",
		bindDone: "The To account is bound. Your cards load the copied save.",
		bindFailed: "Could not bind the To account. Try again.",
		bindTap:
			"You signed in with TapTap, so PhiBot follows that TapTap account. To use the To account here, sign in with it instead.",
		bindTapMoves:
			"TapTap sign-in opens this PhiBot account through the account you have bound now. After you bind the To account, sign in with TapTap as the To account instead.",
		doneBind:
			"PhiBot keeps following the account you have bound. To track the To account here, unbind and bind it.",
		serverCn: "TapTap CN (official)",
		serverGb: "TapTap Global (official)",
		serverPhibot: "PhiBot Save",
		whereLabel: "Save service",
		whereTap: "TapTap (official)",
		wherePhibot: "PhiBot Save",
		phibotFrom: "The save this Discord account has on PhiBot Save.",
		phibotTo:
			"The save is copied to PhiBot Save, under this Discord account. If it already has a save there, that save is replaced.",
		phibotUse: "Use PhiBot Save",
		phibotSame:
			"The From save is already your PhiBot save, and a Discord account has one PhiBot save. To copy another save into PhiBot Save, press Change next to From and sign in to the account that has it.",
		phibotBoundHint:
			"This is your PhiBot save. To copy a save into PhiBot Save instead, sign in below to the account that has it; PhiBot Save is then offered as To.",
		phibotNote:
			"To play from this save, the game has to sync with PhiBot Save: get a tunnel and sign in from the game with this Discord account. The setup guide has the steps.",
		doneStepsPhibot: [
			"Follow the setup guide: get a tunnel and install the certificate.",
			"Open Phigros and log in from its cloud save screen with Continue with Discord, using this Discord account.",
			"Sync and choose to download the cloud save. Do not upload from that device first, or its old local save replaces the copy.",
		],
		guide: "Open the setup guide",
	},
	public: {
		hint: "This is a public copy of their cards. Opening the page does not refresh their save.",
		cta: "Get your own cards",
		ctaLede:
			"Sign in with TapTap, or with Discord and bind Phigros, to draw yours.",
		metaDescription: "{player}'s Phigros {card}. RKS {rks}.",
	},
	card: {
		options: "Card options",
		optionsSaving: "Saving…",
		saveFailed: "Couldn't save this setting. Try again.",
		savedWhere:
			"Changes show here right away. Your other devices and the Discord bot can take up to a minute.",
		charts: "Charts",
		background: "Background",
		backgroundRandom: "Random",
		backgroundSearch: "Search songs",
		backgroundNone: "No matching songs",
		backgroundResults: "Matching songs: {n}",
		backgroundCurrent: "current",
		style: "Layout",
		styleNames: {
			classic: "Classic",
			table: "Table",
			portrait: "Phone",
			timeline: "Timeline",
			summary: "Summary",
		},
		styleHints: {
			classic: "Jackets in a grid, like the Discord bot",
			table: "Dense rows with every number",
			portrait: "One tall column sized for phones",
			timeline: "Changes grouped by save date",
			summary: "Totals and highlights of the latest update",
			classicHistory: "Recent updates and RKS trend, like the Discord bot",
			classicInfo: "Profile, progress per difficulty and trends",
		},
		styleFailed: "Couldn't save the layout. Try again.",
		show: "Show on card",
		peer: "Peer comparison",
		peerNames: {
			none: "Off",
			all: "Average",
			top: "Top %",
			rank: "Rank",
		},
		peerHints: {
			none: "No comparison badge on the chart rows.",
			all: "Average accuracy of players near your RKS.",
			top: "Your top percentage among players near your RKS.",
			rank: "Your estimated place among phib19.top records.",
		},
		rankScope: "Ranked among",
		rankScopeNames: {
			all: "All records",
			band: "±0.05 RKS",
			both: "Both",
		},
		rankScopeHints: {
			all: "Your place among every phib19.top record of the chart.",
			band: "Your place among players whose RKS is within about 0.05 of yours.",
			both: "Two lines per chart: all records, then players within about 0.05 RKS.",
		},
		rankBandShow: "±0.05 badge shows",
		rankBandShowNames: {
			place: "#Place / players",
			percent: "Top %",
		},
		rankBandShowHints: {
			place: "Your place among players near your RKS, e.g. #12 / 400.",
			percent:
				"Your top percentage among players near your RKS, e.g. Top 3.0%.",
		},
		peerWaitLegend: "Slow lookups",
		peerWait: "Wait for every badge",
		peerWaitHint:
			"When phib19.top is slow, wait up to about a minute instead of drawing the card after 2.5 s with some badges missing.",
		peerColor: "Badge color",
		peerColorNames: {
			blue: "Blue",
			red: "Red",
			gold: "Gold",
			green: "Green",
		},
		apiUsageLegend: "phib19.top lookups",
		apiUsage: "Look up leaderboard data on phib19.top",
		apiUsageHint:
			"Used for peer comparison badges on B30 cards and leaderboard stats on Song cards. Turn off to stop sending chart requests to phib19.top.",
		b30Filter: "Score filter",
		b30FilterNames: {
			all: "All scores",
			ap: "AP only",
			"99": "99%+",
			"98": "98%+",
		},
		b30Analysis: "B30 analysis",
		download: "Download",
		share: "Share image",
		shareFailed: "Couldn't share the image.",
		openFull: "Open full size",
		zoom: "View full screen",
		fullScreen: "Full screen",
		original: "Original",
		zoomScreen: "Fit screen",
		zoomFit: "Fit width",
		zoomActual: "100%",
		zoomHint: "Pinch or drag to look around. Double-tap to zoom in or out.",
		zoomHintMouse: "Scroll to look around. Double-click to zoom in or out.",
		zoomArea: "Card image, scroll to pan",
		close: "Close",
		size: "{w} × {h} px",
		tagProfile: "Tag profile",
		recordStats: "Clear / FC / AP counts",
		stddev: "Std dev",
		stddevExcludeP3: "Leave out P1–P3",
		stddevHint:
			"The ± figure on the B30 analysis then spreads only B1–B27 around their own average. The bars and the average still include P1–P3.",
		rendering: "Rendering card…",
		waitingPhib19: "Waiting for phib19.top…",
		missingData:
			"Some lookups didn't finish in time, so this card is missing {list}. Try again in a minute to fill them in.",
		missingParts: {
			peers: "some comparison badges",
			tags: "the chart tag analysis",
			song: "some leaderboard numbers",
		},
		missingJoin: " and ",
		staleData:
			"phib19.top didn't answer in time, so some ranks come from an earlier lookup and may be out of date. Try again in a minute to refresh them.",
		emptyData:
			"phib19.top has no figures for this peer comparison right now, so the card has no comparison badges. Pick another one in Card options, or check again later.",
		elapsed: "{seconds}s",
		slow: "Still drawing. Large cards can take up to a minute.",
		renderFailed: "Could not render this card.",
		unreachable: "Could not reach the render server.",
		retry: "Try again",
		ready: "{name} card ready.",
		failed: "{name} card failed: {error}",
		alt: "{name} card for {player}, RKS {rks}",
		titles: {
			b30: "B30",
			x30: "x30 (1-Good)",
			fc30: "fc30 (Full Combo)",
			ap30: "ap30 (All Perfect)",
			ct30: "CT30 (cross-tier)",
			hisb30: "Score history",
			info: "Player info",
			song: "Song rank",
		},
		songChart: "Chart",
		songSearch: "Search by title, nickname or composer",
		songLevel: "Level",
		songNoLevel: "No {level} chart",
		songUnknown: "Unknown chart",
		songEmptyTitle: "Pick a chart",
		songEmpty:
			"See your estimated position among phib19.top records for one chart, by accuracy.",
		songNotFoundTitle: "Chart not found",
		songNotFound:
			"The chart in this link isn't in the song list. Search for another one above.",
		songTitle: "{title}: {song}",
		diagnostics: "Render details",
		statsHit: "Hit",
		statsMiss: "Miss",
		statsCache: "Image",
		statsStoreR2: "R2",
		statsStoreBrowser: "Browser copy",
		statsRender: "Render",
		statsHeight: "Height",
		statsLookup: "Cache lookup",
		statsData: "Data",
		statsHtml: "HTML",
		statsAssets: "Assets",
		statsMeasure: "Measure",
		statsRaster: "Raster",
		statsEncode: "Encode",
		statsPaint: "Paint",
		statsServer: "Server",
		statsExternal: "phib19.top",
		statsWait: "Request",
		statsHintCache:
			"Finished image. Hit returns the stored image. Miss paints it this request. Same save and language reuse it.",
		statsHintHeight:
			"Pixel height of this layout. Hit skips measuring. Same save and language reuse it.",
		statsHintLookup: "Time spent looking up the stored image.",
		statsHintData: "Loading save data, catalog, and chart tags.",
		statsHintHtml: "Building the card HTML.",
		statsHintAssets: "Loading jackets, fonts, and other images.",
		statsHintMeasure:
			"Measuring how tall the card is. Skipped when height cache hits.",
		statsHintRaster: "Painting the card into pixels.",
		statsHintEncode: "Encoding the image.",
		statsHintPaint: "Measure, raster, and encode together.",
		statsHintServer: "Server time for this request.",
		statsHintExternal:
			"Time the card waited for phib19.top: comparison badges and ranks.",
		statsHintWait: "Your wait, including download.",
	},
	refresh: {
		save: "Refresh save",
		pending: "Refreshing…",
		waitingTap: "Waiting for TapTap…",
		wait: "Wait {time}",
		failed: "Refresh failed.",
		bypass: "Bypass cache",
		bypassFailed: "Could not bypass cache.",
		bypassHint:
			"Redraws every card from scratch. Use it if a card looks out of date.",
		bypassQuestion: "Redraw every card?",
		bypassHold: "Hold to redraw",
		bypassYes: "Redraw",
		bypassNo: "Cancel",
		bypassDone: "Redrawing",
		dismiss: "Dismiss",
		same: "Nothing new: the cloud still holds the save PhiBot already has. Sync in the game, then refresh again.",
		sumRks: "RKS {from} → {to}",
		sumCharts: "New bests: {n}",
		sumFc: "New full combos: {n}",
		sumAp: "New APs: {n}",
		sumPractice: "Practice goals reached: {n}",
		seePractice: "Practice list",
		sumNone: "A new save, but no new scores in it.",
		seeChanges: "See what changed",
	},
	share: {
		menu: "Share link",
		creating: "Creating…",
		link: "Public link",
		hint: "Anyone with this link can see your B30, history and player info.",
		open: "Open",
		copy: "Copy",
		copied: "Copied",
		copyFailed: "Couldn't copy. Select the link and copy it.",
		failed: "Couldn't create the link. Try again.",
		revoke: "Stop sharing",
		revokeFailed: "Couldn't stop sharing. Try again.",
		on: "on",
	},
	notFound: {
		title: "Not found",
		body: "This page or share link does not exist.",
		home: "Go to the home page",
	},
	error: globalErrorMessages.en.error,
	errors: {
		unauthorized: "You are not signed in.",
		unknown_card: "This card is not available.",
		not_bound: "No Phigros account is bound.",
		banned: "This account is banned.",
		no_save: "No cached save yet. Use Refresh on this site.",
		refresh_cooldown:
			"Refresh is on cooldown. Try again in a couple of minutes.",
		cache_bypass_cooldown:
			"Cache bypass is on cooldown. It can be used once every 3 hours.",
		refresh_failed: "Refresh failed.",
		rate_limit: "Too many requests. Wait a minute.",
		share_not_found: "This share link does not exist.",
		render_failed: "Could not render this card.",
		reload_needed:
			"This page is out of date. Reload the page to view this card.",
		already_bound: "An account is already bound. Unbind first.",
		invalid_token: "That is not a 25-character sessionToken.",
		qr_busy: "A QR bind is already running.",
		qr_expired: "QR expired. Scan again.",
		qr_missing: "No QR session. Scan again.",
		bind_failed: "Bind failed.",
		unbind_failed: "Could not unbind.",
		tapapi_unavailable:
			"TapTap's cloud (TapAPI) timed out. This is TapTap's problem, not PhiBot. Try again in a few minutes.",
		tapapi_rate_limited:
			"TapTap answered 429 Too Many Requests: PhiBot is being rate limited by TapTap. If it keeps happening, wait a few minutes and try again.",
		migrate_rejected:
			"The server you picked did not accept this account. Check that CN or Global matches it.",
		migrate_no_source_save:
			"The From account has no cloud save. Upload one from Phigros first.",
		migrate_same_account:
			"From and To are the same account. Sign in to a different To account.",
		migrate_expired: "The sign-in expired. Start again.",
		migrate_busy: "A save copy is already running.",
		migrate_changed: "A save changed since you checked. Look again.",
		migrate_unconfirmed: "Confirm the copy first.",
		migrate_failed: "Could not copy the save.",
		migrate_unverified:
			"The To save was written, but PhiBot could not confirm the copy. Check it in Phigros before trying again.",
		migrate_bind_expired:
			"The bind offer is closed. It stays open only a short time after the copy, and starting over closes it. If the To account is not bound yet, unbind on Account if another account is bound, then bind it on Cards.",
		bad_request: "The request was not valid.",
		too_many: "Too many scores. Remove some and save again.",
		unknown_chart: "A chart is not in the song list.",
		invalid_id: "Enter a valid Phira user ID.",
		user_not_found: "No Phira account exists with that ID.",
		phira_rate_limited:
			"Phira's API is rate limiting requests right now. Wait a moment and try again.",
		phira_unavailable:
			"Phira's API could not be reached right now. Try again shortly.",
		suonasi_not_configured:
			"Suonasi community rating integration is not configured on this server.",
		suonasi_unavailable:
			"Suonasi's API could not be reached right now. Try again shortly.",
		invalid_input: "Check your input and try again.",
	},
};
