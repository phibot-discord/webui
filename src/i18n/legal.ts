import type { Locale } from "@/i18n/config";

type LegalSection = {
	id: string;
	title: string;
	tldr: string;
	body: (string | string[])[];
};
export type LegalDoc = {
	title: string;
	lede: string;
	sections: LegalSection[];
};

export const LEGAL_UPDATED = "2026-12-03";

const GITHUB = "https://github.com/phibot-discord/webui";

export const terms: Record<Locale, LegalDoc> = {
	en: {
		title: "Terms of use",
		lede: "The rules for using PhiBot, the website and the Discord bot. Short on purpose.",
		sections: [
			{
				id: "about",
				title: "What PhiBot is",
				tldr: "A free, unofficial fan tool that draws Phigros score cards.",
				body: [
					"PhiBot draws Phigros score cards (B30, history, player info and more) from your Phigros cloud save, on this website and in Discord. It is a free fan project run by MiyukiYue.",
					"PhiBot is not made, endorsed or supported by Pigeon Games (the developer of Phigros), TapTap or Discord.",
				],
			},
			{
				id: "agree",
				title: "Agreeing to these terms",
				tldr: "Using PhiBot means you accept these terms and the privacy policy.",
				body: [
					"By signing in, binding a save or adding the bot to a Discord server, you agree to these terms and to the [privacy policy](/privacy). If you do not agree, do not use PhiBot.",
					"Some pages, such as nicknames and tags, work without signing in. These terms apply to them too.",
				],
			},
			{
				id: "account",
				title: "Your account and your save",
				tldr: "Bind only your own save; PhiBot writes to a save only when you move it, and you can unbind any time.",
				body: [
					[
						"You sign in with Discord or TapTap. Keep that account secure: what happens under it is your responsibility.",
						"Bind only a Phigros save that is yours. Binding stores a session token that lets PhiBot read the save; the privacy policy explains what is kept.",
						"PhiBot reads your save to draw cards and does not change it. Only Move save writes a save, to the To account, and only when you start it.",
						"PhiBot Save is optional and experimental. If you sync the game to it, your save is kept on PhiBot's own server, where it can be lost or stop working. Keep a copy elsewhere if the save matters to you.",
						"You can unbind at any time. Unbinding deletes the stored token.",
						"Scores you type in by hand are drawn as you typed them. You can clear them at any time.",
					],
				],
			},
			{
				id: "fair-use",
				title: "Fair use",
				tldr: "Don't misuse other people's saves, flood the service or probe its security.",
				body: [
					"Please do not:",
					[
						"read, bind or publish a save that is not yours;",
						"flood PhiBot with requests, scrape it, or get around its rate limits;",
						"look for or use security holes, or try to reach other people's data;",
						"use PhiBot for anything unlawful, or to harass other players.",
					],
					"The site's data endpoints (the addresses under /api/) serve PhiBot's own pages. They are internal and not offered for use by other software, and they can change, be limited or stop without notice. The **RKS badge** is the exception: it is meant to be embedded on other sites.",
					"Access can be limited, suspended or ended for anyone who breaks these rules or puts the service at risk.",
				],
			},
			{
				id: "sharing",
				title: "Share links",
				tldr: "Share links, comparing and the badge show your scores to others, and only when you turn them on.",
				body: [
					"A share link lets anyone who has it see your B30, History and Info cards. Share only what you are happy to show.",
					"**Allow compare** is a separate switch in the Share link menu, off until you turn it on. With it on, anyone with your link can compare every score in your save with theirs, chart by chart.",
					"The **RKS badge** is an image of your player name, RKS and Challenge level that works through your share link. Anyone who sees the image sees those.",
					"You can turn sharing off at any time. The link, the badge and comparing all stop working at once.",
				],
			},
			{
				id: "content",
				title: "Game content and your cards",
				tldr: "Game art belongs to its owners; the cards PhiBot draws for you are yours to share.",
				body: [
					"Song titles, jacket art, illustrations and other Phigros material belong to Pigeon Games and the artists. PhiBot shows them only to draw your cards and to help players, free of charge. If you own some of this material and want it removed, say so on [GitHub](" +
						GITHUB +
						").",
					"The cards PhiBot draws for you are yours to save and share.",
					"PhiBot's source code is open under the GNU GPL v3.0. These terms cover the hosted service, not your rights under that licence.",
				],
			},
			{
				id: "guess",
				title: "Guess the song",
				tldr: "The leaderboard is for fun: no bots, no scripts, no shared answers.",
				body: [
					"The daily leaderboard ranks players who solved the puzzle by tries, then by time. Play it yourself: do not automate guesses, script requests, or pass answers around to climb it.",
					"Entries that look automated or abusive may be removed. Times and ranks can be wrong, and there is nothing to win.",
				],
			},
			{
				id: "no-guarantees",
				title: "No guarantees",
				tldr: "Free and as is: it can break, be wrong or shut down.",
				body: [
					"PhiBot is provided as is, for free. It may be slow or down, lose data, or show wrong numbers. RKS, rankings and estimates are worked out by PhiBot or come from third parties such as phib19.top and kyou.net.cn, and can differ from the game.",
					"Binding uses the same cloud login as the game. Nobody can promise how Pigeon Games or TapTap treat third-party tools, PhiBot Save included, which stands in for TapTap's own cloud.",
					"Features can change or stop at any time, the whole service included.",
				],
			},
			{
				id: "liability",
				title: "Liability",
				tldr: "As far as the law allows, the operator isn't liable for losses from using PhiBot.",
				body: [
					"As far as the law allows, the operator is not liable for any loss or damage from using PhiBot or from not being able to use it, including lost scores, lost accounts or decisions made from a card. Nothing here takes away rights that the law says cannot be taken away.",
				],
			},
			{
				id: "changes",
				title: "Changes to these terms",
				tldr: "These terms can change; the date at the top says when they last did.",
				body: [
					"These terms may change. The date at the top shows the latest version. If you keep using PhiBot after a change, you accept the new terms.",
				],
			},
			{
				id: "contact",
				title: "Contact",
				tldr: "Reach MiyukiYue on GitHub or by email.",
				body: [
					"Questions, removal requests or reports: open an issue or message MiyukiYue on [GitHub](" +
						GITHUB +
						") or me@miyuki-yue.dev",
				],
			},
		],
	},
	zh: {
		title: "使用条款",
		lede: "使用 PhiBot 网站和 Discord 机器人的规则。尽量写得简短。",
		sections: [
			{
				id: "about",
				title: "PhiBot 是什么",
				tldr: "一个免费的非官方 Phigros 成绩图同人工具。",
				body: [
					"PhiBot 根据你的 Phigros 云存档生成成绩图（B30、成绩历史、玩家信息等），可以在本网站和 Discord 中使用。它是由 MiyukiYue 运营的免费同人项目。",
					"PhiBot 并非由 Pigeon Games（Phigros 开发商）、TapTap 或 Discord 制作、认可或支持。",
				],
			},
			{
				id: "agree",
				title: "同意本条款",
				tldr: "使用 PhiBot 即表示接受本条款和隐私政策。",
				body: [
					"登录、绑定存档或把机器人加入 Discord 服务器，即表示你同意本条款和[隐私政策](/privacy)。如果不同意，请不要使用 PhiBot。",
					"部分页面（例如曲目别名和标签）无需登录即可使用，本条款同样适用。",
				],
			},
			{
				id: "account",
				title: "你的账号和存档",
				tldr: "只绑定自己的存档；只有在你迁移存档时 PhiBot 才会写入存档，你可以随时解绑。",
				body: [
					[
						"你通过 Discord 或 TapTap 登录。请保管好账号，账号下发生的操作由你负责。",
						"只绑定属于你自己的 Phigros 存档。绑定会保存一个会话令牌，PhiBot 用它读取存档；具体保存哪些内容见隐私政策。",
						"PhiBot 读取存档来生成成绩图，不会修改它。只有「迁移存档」会写入存档，而且只在你开始迁移时写入「目标」账号。",
						"PhiBot Save 是可选的实验性功能。如果你把游戏同步到它，你的存档会保存在 PhiBot 自己的服务器上，可能丢失或无法使用。如果这份存档对你很重要，请在别处另留一份。",
						"你可以随时解绑。解绑会删除保存的令牌。",
						"手动录入的成绩按你填写的内容出图，你可以随时清除。",
					],
				],
			},
			{
				id: "fair-use",
				title: "合理使用",
				tldr: "不要滥用他人存档、刷爆服务或试探安全漏洞。",
				body: [
					"请不要：",
					[
						"读取、绑定或公开不属于你的存档；",
						"大量发送请求、抓取数据或绕过频率限制；",
						"寻找或利用安全漏洞，或试图获取他人的数据；",
						"将 PhiBot 用于违法用途或骚扰其他玩家。",
					],
					"网站的数据接口（/api/ 下的地址）只为 PhiBot 自己的页面服务。它们是内部接口，不对其他软件开放，可能随时更改、限流或停用，恕不另行通知。**RKS 徽章**例外：它本来就是用来嵌入其他网站的。",
					"违反这些规则或危及服务的用户，可能会被限制、暂停或终止使用。",
				],
			},
			{
				id: "sharing",
				title: "分享链接",
				tldr: "分享链接、对比和徽章会向他人展示你的成绩，且只在你打开时生效。",
				body: [
					"任何拿到分享链接的人都能看到你的 B30、历史和信息成绩图。请只分享你愿意公开的内容。",
					"**允许对比**是「分享链接」菜单中的独立开关，默认关闭。打开后，任何拿到你链接的人都能把你存档中的每一项成绩与他们的逐谱对比。",
					"**RKS 徽章**是一张显示你的玩家名、RKS 和课题等级的图片，通过分享链接生效。看到这张图的人都能看到这些信息。",
					"你可以随时关闭分享。关闭后链接、徽章和对比会同时失效。",
				],
			},
			{
				id: "content",
				title: "游戏内容和你的成绩图",
				tldr: "游戏素材归原作者所有；PhiBot 为你生成的成绩图可以自由分享。",
				body: [
					"曲名、曲绘、插画等 Phigros 素材归 Pigeon Games 和各位作者所有。PhiBot 仅为生成成绩图、方便玩家而免费展示这些素材。如果你是相关素材的权利人并希望移除，请在 [GitHub](" +
						GITHUB +
						") 上联系。",
					"PhiBot 为你生成的成绩图，你可以自由保存和分享。",
					"PhiBot 的源代码以 GNU GPL v3.0 开源。本条款只涉及在线服务，不影响你在该许可证下的权利。",
				],
			},
			{
				id: "guess",
				title: "猜曲绘",
				tldr: "排行榜仅供娱乐：不要用脚本、自动化或互相透露答案。",
				body: [
					"每日排行榜按尝试次数、再按用时为猜中的玩家排名。请亲自游玩：不要自动提交答案、用脚本发送请求，或互相透露答案来提升名次。",
					"看起来是自动化或恶意的记录可能会被移除。用时和名次可能有误，也没有任何奖励。",
				],
			},
			{
				id: "no-guarantees",
				title: "不作保证",
				tldr: "免费、按现状提供：可能出错、宕机或停止服务。",
				body: [
					"PhiBot 免费提供，按现状提供。它可能变慢、宕机、丢失数据或显示错误的数字。RKS、排名和估算由 PhiBot 计算或来自 phib19.top、kyou.net.cn 等第三方，可能与游戏内不同。",
					"绑定使用与游戏相同的云端登录。无法保证 Pigeon Games 或 TapTap 如何看待第三方工具，包括代替 TapTap 云端的 PhiBot Save。",
					"功能可能随时变更或停止，包括整个服务。",
				],
			},
			{
				id: "liability",
				title: "责任",
				tldr: "在法律允许范围内，运营者不对使用 PhiBot 造成的损失负责。",
				body: [
					"在法律允许的范围内，运营者不对使用或无法使用 PhiBot 造成的任何损失负责，包括成绩丢失、账号问题或根据成绩图做出的决定。法律规定不可排除的权利不受本条款影响。",
				],
			},
			{
				id: "changes",
				title: "条款变更",
				tldr: "条款可能更新，以页面顶部日期为准。",
				body: [
					"本条款可能会更新，页面顶部的日期是最新版本。变更后继续使用 PhiBot，即表示你接受新条款。",
				],
			},
			{
				id: "contact",
				title: "联系方式",
				tldr: "可通过 GitHub 或邮件联系 MiyukiYue。",
				body: [
					"问题、移除请求或举报：请在 [GitHub](" +
						GITHUB +
						") 上提交 issue 或联系我 (me@miyuki-yue.dev)",
				],
			},
		],
	},
	ja: {
		title: "利用規約",
		lede: "本ページは英語版の翻訳です。内容に相違がある場合は英語版が優先されます。PhiBot、そのウェブサイトと Discord ボットを利用する際のルールです。あえて短くしています。",
		sections: [
			{
				id: "about",
				title: "PhiBot について",
				tldr: "Phigros のスコアカードを描く、無料の非公式ファンツールです。",
				body: [
					"PhiBot は、あなたの Phigros クラウドセーブデータから、このウェブサイトと Discord 上で Phigros のスコアカード（B30、履歴、プレイヤー情報など）を描きます。MiyukiYue が運営する無料のファンプロジェクトです。",
					"PhiBot は、Pigeon Games（Phigros の開発元）、TapTap、Discord が制作、承認、サポートするものではありません。",
				],
			},
			{
				id: "agree",
				title: "本規約への同意",
				tldr: "PhiBot を利用すると、本規約とプライバシーポリシーに同意したものとみなされます。",
				body: [
					"サインイン、セーブデータの連携、または Discord サーバーへのボットの追加をもって、本規約と[プライバシーポリシー](/privacy)に同意したものとみなします。同意できない場合は PhiBot を利用しないでください。",
					"ニックネームやタグなど、サインインなしで使えるページにも本規約が適用されます。",
				],
			},
			{
				id: "account",
				title: "あなたのアカウントとセーブデータ",
				tldr: "連携できるのはご自身のセーブデータだけです。PhiBot がセーブデータに書き込むのはセーブデータの移行のときだけで、連携はいつでも解除できます。",
				body: [
					[
						"Discord または TapTap でサインインします。そのアカウントは安全に管理してください。アカウントで行われた操作の責任はあなたにあります。",
						"連携できるのは、あなた自身の Phigros セーブデータのみです。連携すると、PhiBot がセーブデータを読み取るためのセッショントークンが保存されます。保存される内容はプライバシーポリシーに記載しています。",
						"PhiBot はカードを描くためにセーブデータを読み取りますが、変更はしません。セーブデータに書き込むのは「セーブデータを移行」だけで、あなたが開始したときに移行先のアカウントへ書き込みます。",
						"PhiBot Save は任意で使える試験的な機能です。ゲームを同期すると、セーブデータは PhiBot 自身のサーバーに保存され、失われたり使えなくなったりすることがあります。大切なセーブデータは、別の場所にも残しておいてください。",
						"連携はいつでも解除できます。解除すると、保存されたトークンは削除されます。",
						"手入力したスコアは入力したとおりに描かれます。いつでも消去できます。",
					],
				],
			},
			{
				id: "fair-use",
				title: "適正な利用",
				tldr: "他人のセーブデータの悪用、サービスへの過負荷、セキュリティの探りはやめてください。",
				body: [
					"次のことはしないでください。",
					[
						"自分のものではないセーブデータを読み取る、連携する、または公開すること。",
						"PhiBot に大量のリクエストを送る、スクレイピングする、またはレート制限を回避すること。",
						"セキュリティ上の欠陥を探す、悪用する、または他人のデータにアクセスしようとすること。",
						"違法な目的、または他のプレイヤーへの嫌がらせに PhiBot を使うこと。",
					],
					"サイトのデータ用エンドポイント（/api/ 以下のアドレス）は PhiBot 自身のページのためのものです。内部用であり、他のソフトウェアからの利用には提供しておらず、予告なく変更、制限、または停止することがあります。**RKS バッジ**は例外で、他のサイトに埋め込むためのものです。",
					"これらのルールに違反した方、またはサービスを危険にさらした方は、アクセスを制限、停止、または終了することがあります。",
				],
			},
			{
				id: "sharing",
				title: "共有リンク",
				tldr: "共有リンク、比較、バッジはスコアを他の人に見せるもので、オンにしたときだけ有効になります。",
				body: [
					"共有リンクを知っている人は誰でも、あなたの B30、履歴、プレイヤー情報のカードを見られます。見せてよいものだけを共有してください。",
					"**比較を許可**は「共有リンク」メニューにある独立したスイッチで、オンにするまでオフです。オンにすると、リンクを知っている人は、あなたのセーブデータにあるすべてのスコアを、譜面ごとに自分のスコアと比較できます。",
					"**RKS バッジ**は、あなたのプレイヤー名、RKS、チャレンジレベルの画像で、共有リンクを通して表示されます。画像を見た人は誰でもそれらを見られます。",
					"共有はいつでもオフにできます。リンク、バッジ、比較はすべて同時に使えなくなります。",
				],
			},
			{
				id: "content",
				title: "ゲームのコンテンツとあなたのカード",
				tldr: "ゲームの素材は権利者のものです。PhiBot があなたのために描いたカードは自由に共有できます。",
				body: [
					"曲名、ジャケット、イラストなどの Phigros の素材は、Pigeon Games と各アーティストに帰属します。PhiBot はこれらを、あなたのカードを描くため、またプレイヤーの手助けのために、無料で表示しているだけです。これらの素材の権利をお持ちで、削除を希望される場合は、[GitHub](" +
						GITHUB +
						") でお知らせください。",
					"PhiBot があなたのために描いたカードは、自由に保存して共有できます。",
					"PhiBot のソースコードは GNU GPL v3.0 のもとで公開されています。本規約はホスティングされたサービスについてのもので、同ライセンスに基づくあなたの権利には影響しません。",
				],
			},
			{
				id: "guess",
				title: "曲当てクイズ",
				tldr: "ランキングはお楽しみのためのものです。ボット、スクリプト、答えの共有はやめてください。",
				body: [
					"毎日のランキングでは、正解したプレイヤーを試行回数、次に所要時間の順に並べます。自分でプレイしてください。順位を上げるために、推測の自動化、スクリプトによるリクエスト、答えの共有をしてはいけません。",
					"自動化や不正と思われる記録は削除されることがあります。所要時間や順位が正しくない場合もあり、賞品もありません。",
				],
			},
			{
				id: "no-guarantees",
				title: "無保証",
				tldr: "無料かつ現状有姿での提供です。不具合、誤り、サービス終了が起こることがあります。",
				body: [
					"PhiBot は現状有姿で、無料で提供されます。動作が遅い、停止する、データが失われる、数値が誤っているといったことが起こりえます。RKS、ランキング、推定値は PhiBot が計算するか、phib19.top や kyou.net.cn などの第三者から取得したもので、ゲーム内の値と異なる場合があります。",
					"連携にはゲームと同じクラウドログインを使います。Pigeon Games や TapTap がサードパーティ製ツールをどう扱うかは、誰にも保証できません。TapTap のクラウドの代わりになる PhiBot Save も同様です。",
					"機能は、サービス全体を含め、いつでも変更または終了されることがあります。",
				],
			},
			{
				id: "liability",
				title: "責任",
				tldr: "法律で認められる範囲で、運営者は PhiBot の利用による損失について責任を負いません。",
				body: [
					"法律で認められる範囲で、運営者は、PhiBot を利用したこと、または利用できなかったことによる一切の損失や損害（スコアの消失、アカウントの喪失、カードに基づく判断を含む）について責任を負いません。法律上奪うことのできない権利は、本規約によって損なわれません。",
				],
			},
			{
				id: "changes",
				title: "本規約の変更",
				tldr: "本規約は変更されることがあります。最終更新日はページ上部に表示されます。",
				body: [
					"本規約は変更されることがあります。ページ上部の日付が最新版です。変更後も PhiBot を使い続けた場合、新しい規約に同意したものとみなします。",
				],
			},
			{
				id: "contact",
				title: "お問い合わせ",
				tldr: "MiyukiYue へは GitHub またはメールでご連絡ください。",
				body: [
					"ご質問、削除のご依頼、ご報告は、[GitHub](" +
						GITHUB +
						") で issue を作成するか MiyukiYue にメッセージを送るか、me@miyuki-yue.dev までご連絡ください",
				],
			},
		],
	},
};

export const privacy: Record<Locale, LegalDoc> = {
	en: {
		title: "Privacy policy",
		lede: "What PhiBot keeps about you, why, who else sees it, and how to have it removed.",
		sections: [
			{
				id: "summary",
				title: "In short",
				tldr: "PhiBot keeps only what it needs, sells nothing, and deletes it when you ask.",
				body: [
					[
						"PhiBot keeps what it needs to draw your cards: who you are signed in as, a session token for your Phigros save, and your card settings.",
						"Some card features send scores to phib19.top to work out ranks and comparisons. Your name and account are not sent. The tag profile is worked out by PhiBot itself and sends nothing.",
						"Extras you switch on yourself (comparing, the RKS badge, the Guess the song leaderboard) show more to other people, and each can be switched off.",
						"If you sync the game to PhiBot Save, your Phigros save itself is kept on PhiBot's own server; the PhiBot Save section below says what that adds.",
						"Nothing is sold, and there are no ads or tracking cookies.",
						"You can unbind your save at any time, and ask for everything else to be deleted.",
					],
				],
			},
			{
				id: "kept",
				title: "What PhiBot keeps",
				tldr: "Your sign-in, save token and cached save, score history, settings, and data for extras you turn on.",
				body: [
					[
						"**Account.** Your Discord user ID, name and avatar, or your TapTap name, avatar and Phigros cloud account ID, depending on how you sign in.",
						"**Save access.** The session token for your Phigros cloud save, and a cached copy of the save so cards load quickly.",
						"**Unlocks**, kept with the cached save: what your save lists as unlocked, meaning Collection items (how many entries are unlocked and how many you have read), avatars, songs and illustrations. Only you see them, on the Collection and Avatars pages, and they go when the cached save does.",
						"**Score history.** Snapshots of your scores and RKS over time, for the History and Info cards.",
						"**Settings.** Your card options, such as layout, background and which extras to show.",
						"**Manual scores**, if you type them in.",
						"**Practice list**, if you use it: the charts you put on it and the goal for each.",
						"**Share link**, if you make one, and whether you turned on **Allow compare** for it.",
						"**Guess the song.** When you play a daily puzzle signed in, by illustration or by ear (each is kept on its own): when you pressed Start, your guesses and skips, and the result. If you solve it with “Show me on the leaderboard” ticked, your display name, number of tries and time go on that puzzle's leaderboard for the day.",
						"**Card images.** Drawn cards are cached so the same card is not drawn twice.",
						"**Logs.** Server logs record requests and errors with your user ID, to find and fix problems.",
					],
					"Cookies keep you signed in and remember your language and theme; short-lived ones carry a sign-in from one step to the next. Your browser also remembers small choices, such as a dismissed notice, and your Guess the song progress when you play practice puzzles or play signed out.",
					"**Score downloads** (CSV or JSON from the More menu) are made when you ask and are not kept. Song pages, chart versions, targets, progress and the RKS trend are worked out from the data above and keep nothing new. The practice list on the Targets page is the one exception and is listed above.",
				],
			},
			{
				id: "phibot-save",
				title: "PhiBot Save",
				tldr: "If you sync the game to PhiBot Save, your save and the game's sign-in for it are kept on PhiBot's own server.",
				body: [
					"PhiBot Save is an optional, experimental save server that PhiBot runs at save.phibot.dev for the TapTap CN build of Phigros. Nothing below is kept unless you use it.",
					[
						"**Account.** Your Discord user ID and display name, plus IDs and a session token made up for you there. If the game sets a nickname, that too.",
						"**Your save.** The save records the game writes and the save files themselves: the current file and, as backups, the one or two before it (you choose how many on the tunnel page), plus any backup you pin until you unpin or delete it. Older files are deleted when a newer save replaces them. With each backup, the summary the game wrote for it (RKS and Challenge level) and when it was replaced.",
						"**Game sign-ins.** A sign-in in progress (10 minutes), a one-time code (5 minutes), and the login the game keeps on each device (the 10 newest).",
						"**Tunnels.** The device name you type, the tunnel's keys and port, when it ends and when it was last renewed, and when it was last used, which the relay reports at most once an hour. A tunnel is deleted a day after it ends, and at once when you invalidate it.",
						"**Diagnostics.** The newest few hundred game requests the server refused or could not answer: their path, query, status and app name, without bodies, file keys or tokens. Rate limits count requests per IP address for a minute and keep nothing.",
						"**The relay.** While a tunnel is on, the game's sign-in and save requests to TapTap's addresses go through PhiBot's relay, which unwraps them and passes them to the save server. Other apps' name lookups pass through it too and are answered as usual. Apart from error messages and the last-used time above, the relay keeps no record of either. Its certificate is only valid for TapTap's own addresses.",
					],
					"**Cloudflare** hosts the save server, its database and its logs, which are kept for a few days. Discord is used for sign-in. Unbinding on this site only removes the link to your PhiBot save: the save stays on PhiBot Save until you ask for it to be deleted. Signing your devices out on the tunnel page ends every game login at once.",
				],
			},
			{
				id: "use",
				title: "How it is used",
				tldr: "Only to run PhiBot, never for ads or profiling.",
				body: [
					"Only to run PhiBot: to sign you in, read your save, draw your cards, remember your settings, keep the service fast and fix problems. Nothing is used for advertising or profiling.",
				],
			},
			{
				id: "shared",
				title: "Who else sees it",
				tldr: "Game and hosting services see what they need; other people see only what you choose to show.",
				body: [
					[
						"**Phigros cloud (Pigeon Games, TapTap).** PhiBot uses your session token to download your save, the same way the game does.",
						"**Discord**, for sign-in and for the bot's replies.",
						"**phib19.top**, a community Phigros database. For peer comparisons and song rank, PhiBot sends it the scores those features need: song, difficulty and accuracy, without your name or account. Card options let you turn comparisons off.",
						"**kyou.net.cn**, where players vote on chart tags. PhiBot copies the public vote counts once a day and works out your tag profile itself. Nothing about you is sent there.",
						"**Vercel** hosts the site and its logs. Its Speed Insights records how fast each page loads: the page address, load timings, browser, device type, operating system, network speed and country, not tied to you or your IP address. **Cloudflare** stores your data (KV) and cached card images (R2).",
						"**Anyone with your share link** can see the cards it shows. If you turn on Allow compare, they can also see every score in your save next to theirs. The RKS badge shows your player name, RKS and Challenge level to anyone who sees it.",
						"**Anyone you send a dare link to** sees your player name and the one score that link carries. The link works for 30 days. PhiBot keeps no record of it, so it cannot be withdrawn sooner, not even by unbinding or asking for your data to be deleted.",
						"**Everyone** can see the Guess the song leaderboard: the display name, tries and time of players who chose to be listed.",
						"**Authorities**, only when the law requires it.",
					],
				],
			},
			{
				id: "retention",
				title: "How long it is kept",
				tldr: "Kept while you use PhiBot; unbinding deletes your token and save at once; Guess the song data goes after 60 days.",
				body: [
					"Your data stays while you use PhiBot. Unbinding deletes the session token and the cached save straight away. Unbinding on the site also deletes your practice list. Score history, settings, manual scores and your share link stay until you clear them or ask for deletion. Turning sharing off also removes the compare setting, and unbinding turns comparing off. Guess the song runs and leaderboard entries are deleted after 60 days. Cached card images and logs are removed over time. A dare link stops working 30 days after you made it. Your PhiBot Save account and save stay until you ask for them to be deleted.",
				],
			},
			{
				id: "choices",
				title: "Your choices",
				tldr: "Unbind, switch off sharing, comparing or the leaderboard, download your scores, or ask for deletion.",
				body: [
					[
						"Unbind your save from your cards page, or with the bot.",
						"Clear manual scores and turn your share link off from your cards page.",
						"Turn Allow compare off from the Share link menu.",
						"Untick “Show me on the leaderboard” on the Guess the song page to take your entry off.",
						"Download your scores from More, then Download scores.",
						"Sign every game device out of PhiBot Save, invalidate a tunnel, or restore, download and delete save backups on the tunnel page.",
						"Ask for a copy of your data, a correction, or deletion of everything tied to your account on [GitHub](" +
							GITHUB +
							"). Depending on where you live (under the GDPR, for example), these are also legal rights.",
					],
				],
			},
			{
				id: "security",
				title: "Security",
				tldr: "Access-controlled storage and HTTPS; you will be told if a breach affects you.",
				body: [
					"Tokens and data sit on access-controlled services and travel over HTTPS. No system is perfectly safe; if a breach affects you, the site will say so.",
				],
			},
			{
				id: "children",
				title: "Children",
				tldr: "Not for anyone too young for a Discord or TapTap account.",
				body: [
					"PhiBot is not meant for children under the minimum age for a Discord or TapTap account where you live.",
				],
			},
			{
				id: "changes",
				title: "Changes",
				tldr: "This policy can change; the date at the top says when it last did.",
				body: [
					"This policy may change. The date at the top shows the latest version. Read it together with the [terms of use](/tos).",
				],
			},
			{
				id: "contact",
				title: "Contact",
				tldr: "Ask on GitHub.",
				body: [`Privacy questions and requests: [GitHub](${GITHUB}).`],
			},
		],
	},
	zh: {
		title: "隐私政策",
		lede: "PhiBot 保存了你的哪些数据、为什么、还有谁能看到，以及如何删除。",
		sections: [
			{
				id: "summary",
				title: "概要",
				tldr: "PhiBot 只保存必要数据，不出售，你要求时即删除。",
				body: [
					[
						"PhiBot 只保存生成成绩图所需的数据：你的登录身份、Phigros 存档的会话令牌，以及你的成绩图设置。",
						"部分成绩图功能会把成绩发送到 phib19.top，用于计算排名和对比，不会发送你的名字或账号。标签画像由 PhiBot 自行计算，不会发送任何数据。",
						"你自己打开的附加功能（对比、RKS 徽章、猜曲绘排行榜）会向他人展示更多信息，每一项都可以关闭。",
						"如果你把游戏同步到 PhiBot Save，你的 Phigros 存档本身会保存在 PhiBot 自己的服务器上；下面的「PhiBot Save」一节说明了因此多保存的内容。",
						"不出售数据，没有广告，也没有追踪 Cookie。",
						"你可以随时解绑存档，也可以要求删除其余所有数据。",
					],
				],
			},
			{
				id: "kept",
				title: "保存哪些数据",
				tldr: "登录身份、存档令牌与缓存、成绩历史、设置，以及你自己打开的附加功能所需的数据。",
				body: [
					[
						"**账号**：根据登录方式，保存你的 Discord 用户 ID、名字和头像，或你的 TapTap 名字、头像和 Phigros 云端账号 ID。",
						"**存档访问**：Phigros 云存档的会话令牌，以及一份存档缓存，让成绩图加载更快。",
						"**解锁情况**：随存档缓存一起保存，是你的存档中记录的解锁内容，包括收藏品（每件解锁了几条、读过几条）、头像、曲目和曲绘。只有你自己能在收藏品和头像页面看到，存档缓存删除时一并删除。",
						"**成绩历史**：成绩和 RKS 的历史快照，用于历史和信息成绩图。",
						"**设置**：成绩图选项，例如版式、背景和显示哪些附加内容。",
						"**手动成绩**：如果你手动录入了成绩。",
						"**练习清单**：如果你使用了它，会保存你放进去的谱面和每张谱面的目标。",
						"**分享链接**：如果你创建了分享链接，以及你是否为它打开了**允许对比**。",
						"**猜曲绘与听歌识曲**：登录后玩任一每日题时，分别保存你点击「开始」的时间、你的答案（包括跳过）和结果。如果你勾选了「在排行榜上显示我」并猜中，你的显示名称、尝试次数和用时会出现在该题当天的排行榜上。",
						"**成绩图图片**：生成的成绩图会被缓存，避免重复生成。",
						"**日志**：服务器日志会记录请求和错误以及你的用户 ID，用于排查问题。",
					],
					"Cookie 用于保持登录、记住你的语言和主题；登录过程中还会用到短期 Cookie。浏览器也会记住一些小选择，例如已关闭的通知，以及你玩练习题或未登录时的猜曲绘进度。",
					"**成绩下载**（在「更多」菜单中导出 CSV 或 JSON）在你请求时生成，不会保存。曲目页、谱面版本、推分目标、完成度和 RKS 走势都由上述数据计算得出，不会额外保存任何内容。推分目标页面上的练习清单是唯一的例外，已在上面列出。",
				],
			},
			{
				id: "phibot-save",
				title: "PhiBot Save",
				tldr: "如果你把游戏同步到 PhiBot Save，你的存档以及游戏为此保存的登录会存放在 PhiBot 自己的服务器上。",
				body: [
					"PhiBot Save 是 PhiBot 在 save.phibot.dev 运营的可选、实验性存档服务器，面向 TapTap 国服版 Phigros。不使用它，下面的内容都不会保存。",
					[
						"**账号**：你的 Discord 用户 ID 和显示名称，以及在那里为你生成的 ID 和会话令牌。如果游戏设置了昵称，也会保存。",
						"**你的存档**：游戏写入的存档记录和存档文件本身：当前文件，以及作为备份的之前一到两个文件（数量在隧道页面选择），另外还有你置顶的备份，直到你取消置顶或删除它。新的存档替换它们后，更早的文件会被删除。每份备份还会保存游戏为它写入的摘要（RKS 和课题等级）以及它被替换的时间。",
						"**游戏登录**：进行中的登录（10 分钟）、一次性登录码（5 分钟），以及游戏在每台设备上保存的登录（保留最新 10 个）。",
						"**隧道**：你填写的设备名称、隧道密钥和端口、到期时间和最近一次续期的时间，以及最后使用时间（由中转服务器每小时最多上报一次）。隧道结束一天后删除，你作废隧道时立即删除。",
						"**诊断记录**：服务器拒绝或无法处理的最近几百条游戏请求：路径、查询参数、状态和应用名称，不含请求内容、文件密钥或令牌。频率限制按 IP 地址统计一分钟内的请求数，不保存任何内容。",
						"**中转服务器**：隧道开启时，游戏发往 TapTap 地址的登录和存档请求会经过 PhiBot 的中转服务器，由它解开后转交给存档服务器。其他应用的域名解析也会经过它，并照常应答。除错误信息和上面的最后使用时间外，中转服务器不记录这两类内容。它的证书只对 TapTap 自己的地址有效。",
					],
					"**Cloudflare** 托管存档服务器、它的数据库和日志，日志保留数天。登录使用 Discord。在本站解绑只会解除与 PhiBot 存档的关联：存档会一直留在 PhiBot Save 上，直到你要求删除。在隧道页面让设备退出登录，会一次结束所有游戏登录。",
				],
			},
			{
				id: "use",
				title: "数据的用途",
				tldr: "只用于运行 PhiBot，不用于广告或用户画像。",
				body: [
					"只用于运行 PhiBot：登录、读取存档、生成成绩图、记住设置、保持服务流畅和排查问题。不用于广告或用户画像。",
				],
			},
			{
				id: "shared",
				title: "还有谁能看到",
				tldr: "游戏和托管服务只看到必要的数据；其他人只能看到你选择公开的内容。",
				body: [
					[
						"**Phigros 云端（Pigeon Games、TapTap）**：PhiBot 用你的会话令牌下载存档，方式与游戏相同。",
						"**Discord**：用于登录和机器人回复。",
						"**phib19.top**：社区 Phigros 数据库。生成同分段对比和单曲排名时，PhiBot 会发送这些功能所需的成绩（曲目、难度和准确率），不包含你的名字或账号。你可以在成绩图选项中关闭对比。",
						"**kyou.net.cn**：玩家为谱面标签投票的网站。PhiBot 每天同步一次公开的投票数，并自行计算你的标签画像，不会向它发送任何关于你的信息。",
						"**Vercel** 托管网站和日志。它的 Speed Insights 会记录每个页面的加载速度：页面地址、加载耗时、浏览器、设备类型、操作系统、网络速度和国家/地区，不与你本人或你的 IP 地址关联。**Cloudflare** 存储你的数据（KV）和成绩图缓存（R2）。",
						"**拿到你分享链接的人**可以看到链接里的成绩图。如果你打开了允许对比，他们还能把你存档中的每一项成绩与自己的并排查看。RKS 徽章会向看到它的人展示你的玩家名、RKS 和课题等级。",
						"**收到你挑战链接的人**可以看到你的玩家名和链接里的那一个成绩。链接 30 天内有效。PhiBot 不保存这条链接，因此无法提前撤回，解绑或要求删除数据也不能让它提前失效。",
						"**所有人**都能看到猜曲绘排行榜：选择上榜的玩家的显示名称、尝试次数和用时。",
						"**有关部门**：仅在法律要求时。",
					],
				],
			},
			{
				id: "retention",
				title: "保存多久",
				tldr: "使用期间保留；解绑立即删除令牌和存档缓存；猜曲绘数据 60 天后删除。",
				body: [
					"你使用 PhiBot 期间数据会一直保留。解绑会立即删除会话令牌和存档缓存。在网站上解绑还会删除你的练习清单。成绩历史、设置、手动成绩和分享链接会保留到你清除或要求删除为止。关闭分享会同时删除对比设置，解绑会关闭对比。猜曲绘记录和排行榜条目会在 60 天后删除。成绩图缓存和日志会随时间清理。挑战链接在创建 30 天后失效。PhiBot Save 上的账号和存档会保留到你要求删除为止。",
				],
			},
			{
				id: "choices",
				title: "你可以做什么",
				tldr: "你可以解绑，关闭分享、对比或排行榜，下载成绩，或要求删除。",
				body: [
					[
						"在成绩图页面或通过机器人解绑存档。",
						"在成绩图页面清除手动成绩、关闭分享链接。",
						"在「分享链接」菜单中关闭允许对比。",
						"在猜曲绘页面取消勾选「在排行榜上显示我」即可移除你的条目。",
						"在「更多」菜单中选择「下载成绩」导出你的成绩。",
						"在 PhiBot Save 的隧道页面让所有游戏设备退出登录、作废隧道，或恢复、下载和删除存档备份。",
						"在 [GitHub](" +
							GITHUB +
							") 上要求导出、更正或删除与你账号相关的全部数据。根据你所在地区的法律（例如 GDPR），这些也是你的法定权利。",
					],
				],
			},
			{
				id: "security",
				title: "安全",
				tldr: "数据存放在有访问控制的服务上并通过 HTTPS 传输；如有影响你的泄露会告知你。",
				body: [
					"令牌和数据存放在有访问控制的服务上，并通过 HTTPS 传输。没有绝对安全的系统；如果发生影响你的数据泄露，会在网站上说明。",
				],
			},
			{
				id: "children",
				title: "儿童",
				tldr: "不面向未达到 Discord 或 TapTap 注册年龄的人。",
				body: [
					"PhiBot 不面向低于你所在地区 Discord、TapTap 账号最低年龄的用户。",
				],
			},
			{
				id: "changes",
				title: "政策变更",
				tldr: "政策可能更新，以页面顶部日期为准。",
				body: [
					"本政策可能会更新，页面顶部的日期是最新版本。请与[使用条款](/tos)一起阅读。",
				],
			},
			{
				id: "contact",
				title: "联系方式",
				tldr: "请在 GitHub 上联系。",
				body: [`隐私相关的问题和请求：[GitHub](${GITHUB})。`],
			},
		],
	},
	ja: {
		title: "プライバシーポリシー",
		lede: "本ページは英語版の翻訳です。内容に相違がある場合は英語版が優先されます。PhiBot があなたについて何を保存するのか、その理由、他に誰が見られるのか、そして削除の方法をご説明します。",
		sections: [
			{
				id: "summary",
				title: "要点",
				tldr: "PhiBot は必要なものだけを保存し、何も販売せず、ご依頼があれば削除します。",
				body: [
					[
						"PhiBot は、カードを描くのに必要なものだけを保存します。サインインしているアカウント、Phigros セーブデータのセッショントークン、カードの設定です。",
						"一部のカード機能は、ランクや比較を計算するために phib19.top へスコアを送ります。あなたの名前やアカウントは送られません。タグプロフィールは PhiBot 自身が計算し、何も送信しません。",
						"ご自身でオンにする追加機能（比較、RKS バッジ、曲当てクイズのランキング）は、他の人により多くの情報を見せます。いずれもオフにできます。",
						"ゲームを PhiBot Save に同期すると、Phigros のセーブデータそのものが PhiBot 自身のサーバーに保存されます。それによって増えるものは、下の「PhiBot Save」の節にあります。",
						"何も販売せず、広告や追跡用 Cookie もありません。",
						"セーブデータの連携はいつでも解除でき、それ以外のすべてについても削除を依頼できます。",
					],
				],
			},
			{
				id: "kept",
				title: "PhiBot が保存するもの",
				tldr: "サインイン情報、セーブデータのトークンとキャッシュ、スコア履歴、設定、オンにした追加機能のデータです。",
				body: [
					[
						"**アカウント。** サインイン方法に応じて、Discord のユーザー ID、名前、アバター、または TapTap の名前、アバター、Phigros クラウドのアカウント ID。",
						"**セーブデータへのアクセス。** Phigros クラウドセーブデータのセッショントークンと、カードをすばやく表示するためのセーブデータのキャッシュ。",
						"**解放状況。** キャッシュされたセーブデータと一緒に保存される、セーブデータ上の解放状況です。コレクション（各項目で解放した数と読んだ数）、アバター、楽曲、イラストが含まれます。コレクションとアバターのページで、あなたにだけ表示され、キャッシュされたセーブデータと一緒に削除されます。",
						"**スコア履歴。** 履歴カードとプレイヤー情報カード用の、スコアと RKS の時系列スナップショット。",
						"**設定。** レイアウト、背景、表示する追加機能など、カードのオプション。",
						"**手入力のスコア。** 入力した場合のみ。",
						"**練習リスト。** 使った場合のみ。リストに入れた譜面と、それぞれの目標です。",
						"**共有リンク。** 作成した場合のみ。また、そのリンクで**比較を許可**をオンにしたかどうか。",
						"**曲当てクイズ。** サインインしてデイリー問題（イラストで当てる・耳で当てる、それぞれ別々）をプレイしたときの、スタートを押した時刻、推測とスキップ、結果。「ランキングに表示する」にチェックを入れて正解した場合は、表示名、試行回数、所要時間がその問題のその日のランキングに載ります。",
						"**カード画像。** 同じカードを二度描かないよう、描いたカードはキャッシュされます。",
						"**ログ。** 問題を見つけて修正するため、サーバーログにリクエストとエラーがユーザー ID とともに記録されます。",
					],
					"Cookie は、サインイン状態の維持と、言語やテーマの記憶に使います。サインインの途中経過を次のステップへ引き継ぐ短期間の Cookie もあります。ブラウザには、閉じた通知などの小さな選択や、練習問題をプレイしたとき、またはサインインせずにプレイしたときの曲当てクイズの進行状況も保存されます。",
					"**スコアのダウンロード**（「その他」メニューの CSV または JSON）は、ご依頼のときに作成され、保存されません。曲ページ、譜面バージョン、目標、進捗、RKS の推移は、上記のデータから計算されるもので、新たに保存されるものはありません。目標ページの練習リストだけは例外で、上の一覧に含まれています。",
				],
			},
			{
				id: "phibot-save",
				title: "PhiBot Save",
				tldr: "ゲームを PhiBot Save に同期すると、セーブデータと、そのためのゲームのログインが PhiBot 自身のサーバーに保存されます。",
				body: [
					"PhiBot Save は、PhiBot が save.phibot.dev で運営する、任意で使える試験的なセーブサーバーで、TapTap 中国版の Phigros 向けです。使わない限り、以下のものは何も保存されません。",
					[
						"**アカウント。** Discord のユーザー ID と表示名、そこであなた用に作られた ID とセッショントークン。ゲームがニックネームを設定した場合はそれも保存されます。",
						"**セーブデータ。** ゲームが書き込むセーブの記録とセーブファイルそのもの。現在のファイルと、バックアップとしてその前の 1〜2 件（件数はトンネルのページで選べます）、さらにピン留めしたバックアップを、ピン留めを外すか削除するまで保存します。新しいセーブに置き換わると、それより古いファイルは削除されます。各バックアップには、ゲームが書き込んだ概要（RKS と課題のレベル）と置き換えられた日時も保存します。",
						"**ゲームのログイン。** 進行中のサインイン（10 分）、使い捨てのコード（5 分）、各端末にゲームが保持するログイン（新しい 10 件）。",
						"**トンネル。** 入力した端末名、トンネルの鍵とポート、終了時刻と最後に延長した日時、そして最終使用日時（中継サーバーが 1 時間に 1 回まで報告します）。トンネルは終了の 1 日後に削除され、無効にした場合はすぐに削除されます。",
						"**診断記録。** サーバーが拒否した、または応答できなかったゲームのリクエストの直近数百件：パス、クエリ、ステータス、アプリ名。本文、ファイルの鍵、トークンは含みません。レート制限は IP アドレスごとに 1 分間のリクエスト数を数えるだけで、何も保存しません。",
						"**中継サーバー。** トンネルがオンの間、TapTap のアドレスへ向かうゲームのサインインとセーブの通信は PhiBot の中継サーバーを通り、そこで復号されてセーブサーバーへ渡されます。ほかのアプリの名前解決も中継サーバーを通り、通常どおり応答されます。エラーメッセージと上記の最終使用日時を除き、中継サーバーはどちらも記録しません。証明書は TapTap 自身のアドレスにだけ有効です。",
					],
					"**Cloudflare** がセーブサーバー、そのデータベース、ログ（数日間保存）をホストしています。サインインには Discord を使います。このサイトで連携を解除しても、PhiBot のセーブデータとのつながりが外れるだけで、セーブデータは削除を依頼するまで PhiBot Save に残ります。トンネルのページで端末をサインアウトさせると、ゲームのログインがすべて一度に終わります。",
				],
			},
			{
				id: "use",
				title: "利用目的",
				tldr: "PhiBot の運営のためだけに使い、広告やプロファイリングには使いません。",
				body: [
					"PhiBot の運営のためだけに使います。サインイン、セーブデータの読み取り、カードの描画、設定の記憶、サービスの高速化、不具合の修正です。広告やプロファイリングには一切使いません。",
				],
			},
			{
				id: "shared",
				title: "他に誰が見られるか",
				tldr: "ゲームやホスティングのサービスは必要なものだけを見ます。他の人は、あなたが見せると決めたものだけを見ます。",
				body: [
					[
						"**Phigros クラウド（Pigeon Games、TapTap）。** PhiBot はゲームと同じ方法で、セッショントークンを使ってセーブデータをダウンロードします。",
						"**Discord。** サインインとボットの返信に使います。",
						"**phib19.top。** コミュニティによる Phigros データベースです。同レベル帯との比較や曲のランクのために、PhiBot はそれらの機能に必要なスコア（曲、難易度、精度）を、名前やアカウントを含めずに送ります。カードのオプションで比較をオフにできます。",
						"**kyou.net.cn。** プレイヤーが譜面タグに投票するサイトです。PhiBot は公開されている投票数を一日一回コピーし、タグプロフィールは自分で計算します。あなたに関する情報は送られません。",
						"**Vercel** はサイトとそのログをホストします。Vercel の Speed Insights は各ページの読み込み速度（ページのアドレス、読み込み時間、ブラウザ、端末の種類、OS、回線速度、国）を記録しますが、あなた個人や IP アドレスとは結び付けません。**Cloudflare** はあなたのデータ（KV）とキャッシュされたカード画像（R2）を保存します。",
						"**共有リンクを知っている人**は、そのリンクが示すカードを見られます。「比較を許可」をオンにした場合は、あなたのセーブデータにあるすべてのスコアを自分のスコアと並べて見ることもできます。RKS バッジは、見た人にあなたのプレイヤー名、RKS、チャレンジレベルを表示します。",
						"**挑戦リンクを受け取った人**には、あなたのプレイヤー名とリンクに含まれる 1 件のスコアが見えます。リンクは 30 日間有効です。PhiBot はこのリンクを保存しないため、それより早く取り消すことはできず、連携の解除やデータ削除の依頼でも無効にはなりません。",
						"**誰でも**曲当てクイズのランキングを見られます。掲載を選んだプレイヤーの表示名、試行回数、所要時間が表示されます。",
						"**公的機関。** 法律で求められた場合に限ります。",
					],
				],
			},
			{
				id: "retention",
				title: "保存期間",
				tldr: "PhiBot をお使いの間は保存されます。連携を解除するとトークンとセーブデータはすぐに削除され、曲当てクイズのデータは 60 日後に削除されます。",
				body: [
					"データは、PhiBot をお使いの間は保存されます。連携を解除すると、セッショントークンとキャッシュされたセーブデータはすぐに削除されます。サイトで連携を解除すると、練習リストも削除されます。スコア履歴、設定、手入力のスコア、共有リンクは、あなたが消去するか削除を依頼するまで残ります。共有をオフにすると比較の設定も削除され、連携を解除すると比較はオフになります。曲当てクイズのプレイ記録とランキングの記録は 60 日後に削除されます。キャッシュされたカード画像とログは、時間をかけて削除されます。挑戦リンクは作成から 30 日で無効になります。PhiBot Save のアカウントとセーブデータは、削除を依頼されるまで残ります。",
				],
			},
			{
				id: "choices",
				title: "あなたの選択",
				tldr: "連携の解除、共有・比較・ランキングのオフ、スコアのダウンロード、削除の依頼ができます。",
				body: [
					[
						"セーブデータの連携は、カードのページまたはボットから解除できます。",
						"手入力のスコアの消去と共有リンクのオフは、カードのページから行えます。",
						"「比較を許可」のオフは、「共有リンク」メニューから行えます。",
						"曲当てクイズのページで「ランキングに表示する」のチェックを外すと、自分の記録をランキングから外せます。",
						"スコアは「その他」の「スコアをダウンロード」からダウンロードできます。",
						"PhiBot Save のトンネルのページで、すべてのゲーム端末のサインアウト、トンネルの無効化、セーブデータのバックアップの復元・ダウンロード・削除ができます。",
						"データのコピー、訂正、またはアカウントに紐づくすべてのデータの削除は、[GitHub](" +
							GITHUB +
							") で依頼できます。お住まいの地域によっては（たとえば GDPR のもとで）、これらは法的な権利でもあります。",
					],
				],
			},
			{
				id: "security",
				title: "セキュリティ",
				tldr: "アクセス制御されたストレージと HTTPS を使用します。漏えいがあなたに影響する場合はお知らせします。",
				body: [
					"トークンとデータは、アクセス制御されたサービスに置かれ、HTTPS で送受信されます。完全に安全なシステムはありません。漏えいがあなたに影響する場合は、サイト上でお知らせします。",
				],
			},
			{
				id: "children",
				title: "お子様",
				tldr: "Discord や TapTap のアカウントを作れる年齢に満たない方は対象外です。",
				body: [
					"PhiBot は、お住まいの地域で Discord や TapTap のアカウントを作成できる最低年齢に満たないお子様を対象としていません。",
				],
			},
			{
				id: "changes",
				title: "変更",
				tldr: "本ポリシーは変更されることがあります。最終更新日はページ上部に表示されます。",
				body: [
					"本ポリシーは変更されることがあります。ページ上部の日付が最新版です。[利用規約](/tos)とあわせてお読みください。",
				],
			},
			{
				id: "contact",
				title: "お問い合わせ",
				tldr: "GitHub でお問い合わせください。",
				body: [
					`プライバシーに関するご質問やご依頼は [GitHub](${GITHUB}) まで。`,
				],
			},
		],
	},
};
