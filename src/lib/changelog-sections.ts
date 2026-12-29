import type { ChangeRelease } from "./changelog";

export const CHANGELOG_RELEASES: ChangeRelease[] = [
	{
		date: "2026-12-29",
		sections: [
			{
				heading: { en: "Your scores", zh: "你的成绩", ja: "あなたのスコア" },
				items: [
					{
						en: "A new card, AP30, lists your 30 best All Perfect charts by RKS, as FC30 does for Full Combos. It comes in every layout, can be shared on your public link, and works for Phira and Phira Community too.",
						zh: "新增「AP30」成绩图：按 RKS 从高到低列出你最好的 30 张 All Perfect 谱面，与 FC30 对应。支持全部版式和公开分享链接，Phira 与 Phira 社区定数也可以使用。",
						ja: "新しいカード「AP30」を追加しました。FC30 のオールパーフェクト版で、RKS の高い順に上位 30 譜面を並べます。すべてのレイアウトと公開共有リンクに対応し、Phira と Phira コミュニティ定数でも使えます。",
						href: "/me/ap30",
					},
				],
			},
			{
				heading: { en: "Status", zh: "运行状态", ja: "ステータス" },
				items: [
					{
						en: "Status now checks PhiBot Save too, including the relay your phone connects through. If the game stops syncing, look there first.",
						zh: "「运行状态」现在也会检查 PhiBot Save，包括手机连接的中继。游戏无法同步时，可以先到这里查看。",
						ja: "ステータスで PhiBot Save も確認できるようになりました。端末が接続する中継サーバーも対象です。ゲームから同期できないときは、まずここをご覧ください。",
						href: "/status",
					},
				],
			},
			{
				heading: { en: "PhiBot Save", zh: "PhiBot Save", ja: "PhiBot Save" },
				items: [
					{
						en: "The setup guide now covers what to do when the TapTap app opens instead of the PhiBot Save login page, and says more clearly why the game may not connect at all.",
						zh: "设置指南新增了一条说明：点登录后打开的是 TapTap 应用而不是 PhiBot Save 登录页时该怎么办。游戏完全无法联网的原因也写得更清楚了。",
						ja: "設定ガイドに、PhiBot Save のログインページではなく TapTap アプリが開くときの対処を追加しました。ゲームがまったく接続できないときの原因も、よりわかりやすくしました。",
						href: "/save-guide",
					},
				],
			},
			{
				heading: { en: "Fixes", zh: "修复", ja: "修正" },
				items: [
					{
						en: "The Tags page has all its example clips again. After a site update, it and the Charts, Songs, Tiers and Versions pages could be built from an old song list, so newer songs were missing and Versions listed the wrong changes for 4.2.0.",
						zh: "「标签」页的示例片段已全部恢复。此前网站更新后，该页以及谱面一览、歌曲、梯度表和版本变化页可能会用旧的曲目表生成，导致缺少较新的曲目，版本变化页列出的 4.2.0 改动也不正确。",
						ja: "「タグ」ページの例のクリップがすべて表示されるようになりました。これまではサイトの更新後に、このページと「譜面ブラウザー」「曲」「ティア表」「バージョン間の変更」の各ページが古い曲リストから作られることがあり、新しい曲が抜けたり、「バージョン間の変更」に 4.2.0 の誤った内容が表示されたりしていました。",
						href: "/tags",
					},
				],
			},
		],
	},
	{
		date: "2026-12-22",
		sections: [
			{
				heading: {
					en: "Phira Community",
					zh: "Phira 社区定数",
					ja: "Phira コミュニティ定数",
				},
				items: [
					{
						en: "Community cards and the offline chart list now keep working when Suonasi, the outside service they come from, stops responding. They use the last copy PhiBot saved, and the page tells you when that was.",
						zh: "社区定数卡片和离线谱列表的数据来自外部服务 Suonasi。现在它没有响应时也能继续使用：页面会改用 PhiBot 上次保存的数据，并注明保存时间。",
						ja: "コミュニティ定数カードとオフライン譜面の一覧は、外部サービスの Suonasi のデータを使っています。Suonasi が応答しないときも、PhiBot が最後に保存したデータで表示し、その日時を示すようになりました。",
						href: "/me/phira-community/b30",
					},
					{
						en: "When Suonasi is slow to answer, these pages wait about 5 seconds and then show the saved copy. Before, they could take 20 seconds and end in an error.",
						zh: "Suonasi 响应缓慢时，页面等待约 5 秒后就会显示已保存的数据。以前可能要等 20 秒，最后还会报错。",
						ja: "Suonasi の応答が遅いときは、5 秒ほど待ってから保存済みのデータを表示します。これまでは 20 秒かかったうえにエラーになることがありました。",
					},
					{
						en: "Unbinding Phira now tells you first that your Phira score history and the community scores you entered by hand are deleted too.",
						zh: "解绑 Phira 前，现在会先说明你的 Phira 成绩历史和手动录入的社区成绩也会一并删除。",
						ja: "Phira の連携を解除する前に、Phira のスコア履歴と手動入力したコミュニティスコアも削除されることを表示するようになりました。",
						href: "/account",
					},
				],
			},
		],
	},
	{
		date: "2026-12-21",
		sections: [
			{
				heading: {
					en: "Spacing",
					zh: "间距",
					ja: "余白",
				},
				items: [
					{
						en: "Page titles and their introductions now stand clear of the content below them, by the same distance on every page, so each page reads as title, then controls, then content.",
						zh: "页面标题和简介与下方内容之间留出了更明确的距离，每个页面都保持一致，读起来依次是标题、操作区、内容。",
						ja: "ページのタイトルと説明文を、下の内容からはっきり離しました。間隔はどのページでも同じで、タイトル、操作、内容の順に読めます。",
					},
					{
						en: "Items in a list or a set of cards now always sit closer to each other than to the heading, note or filter above them. This covers the tool pages, the PhiBot Save guide, Status and this window.",
						zh: "列表或卡片组里的各项，彼此之间总是比它们与上方标题、说明或筛选栏的距离更近。工具页面、PhiBot Save 设置指南、状态页和这个窗口都已调整。",
						ja: "リストやカードのまとまりの中では、項目どうしの間隔が、上にある見出し・説明・絞り込みとの間隔より必ず狭くなるようにしました。ツールの各ページ、PhiBot Save のガイド、ステータス、このウィンドウに反映されています。",
					},
					{
						en: "On phones, the cards on Edit scores and Song simulation have even space on all four sides, and Score control no longer leaves an empty line between Target score and Mode.",
						zh: "在手机上，「编辑成绩」和「曲目模拟」的卡片四边留白一致；「控分」中「目标分数」和「模式」之间不再多出一行空白。",
						ja: "スマートフォンでは、「スコアを編集」と「曲シミュレーション」のカードの余白が四辺でそろい、「スコア調整」の「目標スコア」と「モード」の間に空行が入らなくなりました。",
						href: "/score",
					},
				],
			},
		],
	},
	{
		date: "2026-12-16",
		sections: [
			{
				heading: {
					en: "Transitions and spacing",
					zh: "转场与间距",
					ja: "画面の切り替えと余白",
				},
				items: [
					{
						en: "Opening a song or a card now grows the row or tile you pressed into the page, with its position, size and corners moving together. Going back shrinks it into the same place, with the browser's Back button too.",
						zh: "打开歌曲或卡片时，你点击的那一行或方块会直接展开成页面，位置、大小和圆角同步变化。返回时会沿原路缩回原处，用浏览器的后退按钮也一样。",
						ja: "曲やカードを開くと、押した行やタイルがそのままページへ広がり、位置・大きさ・角の丸みが一緒に変わるようになりました。戻るときは同じ道筋で元の場所に縮みます。ブラウザの「戻る」でも同じです。",
						href: "/songs",
					},
					{
						en: "Spacing now follows one scale on every page: things that belong together sit closer, and separate sections stand further apart.",
						zh: "所有页面的间距改用同一套尺度：相关的内容靠得更近，不同的部分隔得更开。",
						ja: "すべてのページの余白を 1 つの基準にそろえました。関連するものは近くに、別のまとまりは離して配置しています。",
					},
					{
						en: "Every card uses the same scale, Classic included, on the site and in the Discord bot.",
						zh: "所有卡片也采用同一套间距，包括经典样式，网站和 Discord 机器人同步更新。",
						ja: "クラシックを含むすべてのカードも同じ基準の余白になりました。サイトと Discord ボットの両方に反映されます。",
						href: "/me/b30",
					},
					{
						en: "In the chart browser, your accuracy no longer runs into the FC badge or the chart tags.",
						zh: "谱面一览中，你的准确度不再与 FC 标记或谱面标签挤在一起。",
						ja: "譜面ブラウザーで、自分の精度が FC バッジや譜面タグと重ならなくなりました。",
						href: "/charts",
					},
				],
			},
		],
	},
	{
		date: "2026-12-15",
		sections: [
			{
				heading: {
					en: "A new look",
					zh: "全新外观",
					ja: "新しいデザイン",
				},
				items: [
					{
						en: "The site has a new dark theme on a soft charcoal background, with a black and white accent. Color is now kept for game data: difficulties, ranks and gains. Light mode follows the same design.",
						zh: "网站换上了新的深色主题，以柔和的炭灰为底色，强调色改为黑白。颜色只留给游戏数据：难度、评级和涨幅。浅色模式也采用同样的设计。",
						ja: "サイトに新しいダークテーマを導入しました。落ち着いたチャコールを背景に、アクセントは白黒になりました。色は難易度・ランク・上昇幅などのゲームデータだけに使います。ライトモードも同じデザインです。",
					},
					{
						en: "The top bar now floats over the page and blurs what scrolls under it, fading out with no hard edge.",
						zh: "顶部导航栏现在悬浮在页面上方，滚动经过的内容会在其下方变得模糊，并逐渐淡出，没有生硬的分界线。",
						ja: "上部のバーがページの上に浮かび、下をスクロールする内容をぼかすようになりました。ぼかしは境目なく徐々に消えます。",
					},
					{
						en: "Full screen on Cards and on collection art now grows out of the image you opened, and shrinks back into it when you close it.",
						zh: "卡片页和收藏插画的全屏查看现在会从你点开的图片放大展开，关闭时再缩回原处。",
						ja: "カードとコレクションのイラストの全画面表示が、開いた画像から広がり、閉じると元の位置に縮んで戻るようになりました。",
						href: "/me/b30",
					},
					{
						en: "The Table and Phone cards for Best 30 and your profile have a new layout: your RKS leads in large type, and each chart sits on its own ruled line with a bar showing where it ranks on the card. Timeline, Summary and song cards are redrawn in the same style. This applies on the site and in the Discord bot. Classic cards are unchanged.",
						zh: "Best 30 和个人资料的表格、手机竖版卡片换了新布局：RKS 以大字号置顶，每张谱面单独占一行，并用横条显示它在卡片中的排位。时间线、摘要和单曲卡片也按同样的风格重新绘制。网站和 Discord 机器人同步更新。经典样式保持不变。",
						ja: "Best 30 とプロフィールのテーブル・スマホカードを新しいレイアウトにしました。RKS を大きく先頭に置き、譜面を 1 行ずつ罫線で区切って、カード内での順位をバーで示します。タイムライン、サマリー、楽曲カードも同じスタイルで描き直しました。サイトと Discord ボットの両方に反映されます。クラシックは変わりません。",
					},
					{
						en: "Bypass cache under More now asks you to hold Redraw to confirm, the same way unbinding does, so it can't go off by accident.",
						zh: "「更多」中的「绕过缓存」现在需要按住「重绘」来确认，和解绑一样，避免误触。",
						ja: "「その他」の「キャッシュを無視」は、連携の解除と同じく「描き直す」を長押しして確定するようになりました。誤って押しても実行されません。",
						href: "/me/b30",
					},
				],
			},
		],
	},
	{
		date: "2026-12-14",
		sections: [
			{
				heading: {
					en: "Manual scores",
					zh: "手动成绩",
					ja: "手動スコア",
				},
				items: [
					{
						en: "You can now edit a synced Phigros save. Press Edit scores on Cards to raise a chart's accuracy or score, or to add a chart the sync can't see. Each edit can be reverted on its own, and it drops off once a sync brings an equal or better score.",
						zh: "现在可以编辑已同步的 Phigros 存档。在卡片页点击「编辑成绩」，即可提高某张谱面的准确度或分数，或补充同步拿不到的谱面。每条编辑都可以单独还原；同步带来相同或更好的成绩后，对应编辑会自动移除。",
						ja: "同期済みの Phigros セーブを編集できるようになりました。カードの「スコアを編集」から譜面の精度やスコアを上げたり、同期で取得できない譜面を追加したりできます。編集は 1 件ずつ元に戻せ、同期で同等以上のスコアが届くと自動で外れます。",
						href: "/me/manual",
					},
					{
						en: "Manual input on Phira Community now covers every chart in the Suonasi table, online charts included. A synced Phira or Suonasi score stays unless yours is higher.",
						zh: "Phira 社区定数的手动录入现已覆盖 Suonasi 定数表中的所有谱面，包括在线谱面。除非你填写的成绩更高，否则以 Phira 或 Suonasi 同步的成绩为准。",
						ja: "Phira コミュニティ定数の手動入力が、オンライン譜面を含む Suonasi 定数表のすべての譜面に対応しました。入力したスコアが高い場合を除き、Phira または Suonasi の同期スコアが使われます。",
						href: "/me/phira-community/b30",
					},
					{
						en: "Cards drawn from hand-entered scores now carry a Manually edited badge. This covers edited saves, no-account cards, and community cards that use entered scores.",
						zh: "使用手动录入成绩生成的卡片现在会带有「手动编辑」标记，包括编辑过的存档、无账号模式的卡片，以及使用了录入成绩的社区定数卡片。",
						ja: "手動入力のスコアから描いたカードに「手動編集」のバッジが付くようになりました。編集済みのセーブ、アカウントなしモードのカード、入力スコアを使ったコミュニティ定数カードが対象です。",
					},
				],
			},
		],
	},
	{
		date: "2026-12-11",
		sections: [
			{
				heading: {
					en: "Chart preview",
					zh: "谱面预览",
					ja: "譜面プレビュー",
				},
				items: [
					{
						en: "The chart preview now shows a combo counter at the top of the player, counting each note as it is hit, and it is included in exported videos. You can turn it off with Combo counter in the player settings.",
						zh: "谱面预览现在会在播放器顶部显示连击数，每个音符被击打时计入，导出的视频中也会显示。可在播放器设置中关闭「连击数」。",
						ja: "譜面プレビューのプレイヤー上部にコンボ数が表示されるようになりました。ノーツを処理するたびに加算され、書き出した動画にも表示されます。プレイヤー設定の「コンボ数」でオフにできます。",
						href: "/songs/DistortedFate-Sakuzyo#song-preview",
					},
					{
						en: "Notes passing under a noise field no longer change color (a blue note could turn yellow or purple); the field now only dims them.",
						zh: "音符从噪域下方经过时不再变色（蓝色音符可能会变成黄色或紫色），噪域现在只会让音符变暗。",
						ja: "ノイズ領域の下を通過するノーツの色が変わらなくなりました（青いノーツが黄色や紫に見えることがありました）。領域はノーツを暗く見せるだけになります。",
					},
				],
			},
		],
	},
	{
		date: "2026-12-10",
		sections: [
			{
				heading: {
					en: "Chart preview",
					zh: "谱面预览",
					ja: "譜面プレビュー",
				},
				items: [
					{
						en: "The chart preview can now show first-play visuals: the special effects some charts have the first time you play them in the game, such as Distorted Fate, Rrharil and the Chapter 8 and 9 story songs. Turn on First-play visuals in the player's control bar and it stays on for next time. They can include flashing lights.",
						zh: "谱面预览现可显示「首次游玩特效」：部分谱面在游戏中首次游玩时才会出现的特殊演出，例如 Distorted Fate、Rrharil 以及第八、九章的剧情曲目。在播放器控制栏中打开「首次游玩特效」即可，下次访问时仍会保持开启。特效可能包含闪烁画面。",
						ja: "譜面プレビューで「初回プレイ演出」を表示できるようになりました。Distorted Fate や Rrharil、第 8 章・第 9 章のストーリー曲など、ゲームで初めてプレイしたときにだけ見られる特別な演出です。プレイヤーの操作バーで「初回プレイ演出」をオンにすると、次回以降もオンのままになります。点滅する光を含むことがあります。",
						href: "/songs/DistortedFate-Sakuzyo#song-preview",
					},
				],
			},
		],
	},
	{
		date: "2026-12-05",
		sections: [
			{
				heading: {
					en: "Phira Community",
					zh: "Phira 社区定数",
					ja: "Phira コミュニティ定数",
				},
				items: [
					{
						en: "Added a Phira Community tab powered by the live Suonasi community rating table: reuse your bound Phira account to draw Best 30 (P3 + B27 / 30 RKS), FC30 and X30 cards with live first-visit scan progress.",
						zh: "新增基于 Suonasi 社区定数表的「Phira 社区定数」成绩图页签：复用已绑定的 Phira 账号即可生成 B30（P3 + B27 / 30 RKS）、FC30 与 X30 成绩图，并在首次访问时实时显示扫描进度。",
						ja: "Suonasi コミュニティ定数表に対応した「Phira コミュニティ定数」タブを追加しました。連携済みの Phira アカウントで B30（P3＋B27／30 RKS）、FC30、X30 カードを生成でき、初回スキャンの進捗もリアルタイムで確認できます。",
						href: "/me/phira-community/b30",
					},
					{
						en: "Unlisted offline charts from the Suonasi table can now be entered manually in the collapsible Offline charts panel (with cover previews and existing Suonasi entries pre-filled) and downloaded straight from the Phira page via cached chart packs.",
						zh: "未上架 Phira 的 Suonasi 离线谱现可在折叠的「离线谱面」面板中查看曲绘并手动填写成绩（自动带入 Suonasi 已有手动记录），也可在 Phira 页面直接下载缓存好的社区离线谱面包。",
						ja: "Phira 未公開の Suonasi オフライン譜面は、折りたたみ式の「オフライン譜面」パネルでジャケット付きのまま手動入力でき（既存の Suonasi 手動記録も読み込み）、Phira ページからキャッシュ済みの譜面パックを直接ダウンロードできます。",
						href: "/phira",
					},
				],
			},
			{
				heading: { en: "Speed", zh: "速度", ja: "速度" },
				items: [
					{
						en: "Score card rendering is faster across Phigros, Phira and Phira Community — especially when several cards render at once — while producing smaller WebP files with the same visual quality.",
						zh: "全面加速了 Phigros、Phira 与 Phira 社区定数成绩图的绘制速度（多图并发时提升尤为明显），并在保持画质不变的前提下进一步减小了 WebP 图片体积。",
						ja: "Phigros・Phira・Phira コミュニティ定数のカード描画をさらに高速化しました（複数カードの同時生成で特に効果が大きくなります）。画質を落とさずに WebP ファイルサイズも小さくなっています。",
						href: "/me/b30",
					},
					{
						en: "Phira and Phira Community covers now reuse an in-memory cache instead of re-encoding into large HTML payloads; custom card background blurring, Guess the song puzzles and chart preview video exports also run faster.",
						zh: "Phira 与社区成绩图曲绘改用内存缓存复用，省去大体积 Base64 编解码；自定义背景模糊、猜曲绘拼图与谱面预览视频导出也一并提速。",
						ja: "Phira・コミュニティカードのジャケットをメモリキャッシュから再利用して重い Base64 変換を省きました。カスタム背景のぼかし、曲あてクイズの生成、譜面プレビューの動画書き出しも高速化しています。",
						href: "/me/phira/b30",
					},
				],
			},
			{
				heading: {
					en: "Reliability and safety",
					zh: "稳定与安全",
					ja: "安定性と安全性",
				},
				items: [
					{
						en: "Improved Phira and Phira Community card caching and initial sync reliability so newly synced scores appear immediately and Phigros, Phira and Community card caches no longer clear each other.",
						zh: "优化了 Phira 与 Phira 社区定数成绩图的缓存与首次同步稳定性：同步完成后最新成绩立即生效，Phigros、Phira 与社区定数缓存互不干扰。",
						ja: "Phira および Phira コミュニティ定数カードのキャッシュと初回同期の安定性を改善しました。同期直後に最新スコアが反映され、Phigros・Phira・コミュニティの各キャッシュが互いに消去されなくなりました。",
						href: "/me/phira/b30",
					},
					{
						en: "Hardened account sign-in, TapTap-to-Discord linking, save migration, PhiBot Save auto-claim and Practice list updates against race conditions, carrying Phira bindings across linked accounts.",
						zh: "加固了账号登录、TapTap 关联 Discord、存档迁移、PhiBot Save 自动认领与练习列表写入的并发一致性，并在关联账号时一并保留已绑定的 Phira 账号。",
						ja: "サインイン、TapTap と Discord の連携、セーブデータ移行、PhiBot Save の自動紐づけ、練習リスト更新の競合対策を強化し、アカウント連携時に Phira 連携も引き継がれるようになりました。",
						href: "/account",
					},
					{
						en: "Tightened session, cross-site request and outbound network protections across API routes, save downloads, offline chart mirrors and card rendering, and kept save history compact over long runs.",
						zh: "全面强化了会话校验、跨站请求防护、存档与离线谱面包下载以及成绩图渲染链路的安全与限流保护，并优化了长期存档历史记录的存储体积。",
						ja: "セッション検証・クロスサイトリクエスト対策・セーブデータやオフライン譜面パックの取得・カード描画パイプラインの保護とレート制限を強化し、長期の履歴データもコンパクトに保たれるようになりました。",
					},
				],
			},
		],
	},
	{
		date: "2026-12-04",
		sections: [
			{
				heading: {
					en: "Phira cards",
					zh: "Phira 成绩图",
					ja: "Phira カード",
				},
				items: [
					{
						en: "Bind your Phira account by user ID, profile URL or username — no password needed — and switch between Phigros and Phira right from the card desk or Account.",
						zh: "现可通过用户 ID、主页链接或用户名绑定 Phira 账号（无需密码），并可在成绩图页面顶部或「账号」中随时在 Phigros 与 Phira 之间切换。",
						ja: "ユーザー ID・プロフィール URL・ユーザー名から Phira アカウントを連携できるようになりました（パスワード不要）。カード画面の上部や「アカウント」から、Phigros と Phira をいつでも切り替えられます。",
						href: "/me/phira",
					},
					{
						en: "Draw the full set of cards for Phira — Best 30 (Best 20 + Recent 10), Updates, Player info, x30, FC30, CT30 and Song score — with Phira avatars, chart illustrations, SP difficulty badges, accuracy filters, top-15 chart standings and every layout style.",
						zh: "支持为 Phira 玩家生成全套成绩图——B30（Best 20 + Recent 10）、最近更新、玩家资料、性30、FC30、越30 与单曲成绩——完整展示 Phira 头像、曲绘、SP 难度标、准确率筛选、单曲前 15 排名与全部版式。",
						ja: "Phira でも B30（Best 20＋Recent 10）、更新履歴、プレイヤー情報、x30、FC30、CT30、単曲スコアの全カードを生成できます。Phira のアバター・曲イラスト・SP 難易度バッジ・精度フィルター・上位 15 位の順位・各種レイアウトに対応しています。",
						href: "/me/phira/b30",
					},
				],
			},
			{
				heading: {
					en: "Cards and sharing",
					zh: "成绩图与分享",
					ja: "カードと共有",
				},
				items: [
					{
						en: "Filter Best 30 cards by All, AP only, 99%+ or 98%+, share X30, FC30 and CT30 cards on your public link, and toggle B30 analysis, peer comparison colour and phib19.top lookups right from Card options.",
						zh: "B30 成绩图现可按「全部 / 仅 AP / 99%+ / 98%+」筛选；公开分享链接新增 X30、FC30 与 CT30；并在「图片选项」中补全了 B30 分析、同分段对比色与 phib19.top 排名查询开关。",
						ja: "B30 カードを「すべて／AP のみ／99% 以上／98% 以上」で絞り込めるようになり、公開共有リンクでも X30・FC30・CT30 を共有できます。カード設定から B30 分析、同帯比較カラー、phib19.top 照会のオン／オフも切り替えられます。",
						href: "/me/b30",
					},
					{
						en: "Manual scores now lets you set an optional Challenge Mode badge, avatar and self-intro for your cards, plus filter your entered charts by title or difficulty.",
						zh: "「手动录入成绩」现支持可选的课题模式段位、头像与个人简介，并可在列表内按曲名或难度快速筛选已填谱面。",
						ja: "「手動スコア」でカード用のチャレンジ段位・アバター・自己紹介を任意設定できるようになり、入力済みの譜面を曲名や難易度で絞り込めるようになりました。",
						href: "/me/manual",
					},
				],
			},
			{
				heading: {
					en: "Practice and targets",
					zh: "推分与练习",
					ja: "練習と目標",
				},
				items: [
					{
						en: "Pin charts to your Practice list directly from Near misses, Below your usual form, Target suggestions and any song page. Your Practice list now shows projected RKS, links two-way with the RKS Simulator, and announces reached goals when you refresh your save.",
						zh: "现可从「差一点」「低于平时水平」「推荐目标」和任意曲目页一键加入「练习列表」；练习列表会显示达成后的预计 RKS、支持与「RKS 模拟器」双向导入保存，刷新存档时还会提醒新达成的练习目标。",
						ja: "「あと少し」「普段の調子を下回っている譜面」「おすすめ目標」や各曲ページから「練習リスト」へ直接追加できるようになりました。練習リストには達成時の予想 RKS を表示し、RKS シミュレーターと双方向に連携でき、セーブデータ更新時には達成した目標をお知らせします。",
						href: "/targets",
					},
					{
						en: "Score control now has an Accuracy budget mode: enter a target accuracy to see the maximum Goods for an FC, maximum breaks and Perfect/Good/Bad-Miss trade-offs, with direct links from Targets and Challenge picks.",
						zh: "「分数计算器」新增「准确率容错」模式：输入目标准确率即可查看 FC 最大 Good 数、最大断连数以及各断连下的 Perfect/Good 分配，并可从「推分目标」和「课题推荐」一键带入。",
						ja: "「スコア調整」に「精度の許容数」モードを追加しました。目標精度を入力すると、FC 時の最大 Good 数、最大ミス数、Perfect／Good／Bad・Miss の内訳がわかり、「目標」や「チャレンジおすすめ」から直接開けます。",
						href: "/score",
					},
				],
			},
			{
				heading: {
					en: "Profile, tags and tiers",
					zh: "画像、标签与梯度表",
					ja: "プロフィール・タグ・ティア表",
				},
				items: [
					{
						en: "Chart tags is now open without signing in and links every tag straight to matching charts. Player profiles add a B30 RKS distribution chart, a category radar and tag drill links; clicking a bar on a chart's density strip jumps the preview player to that moment.",
						zh: "「谱面标签」现已无需登录即可访问，每个标签都可直接跳到对应的「谱面一览」筛选；玩家画像新增 B30 RKS 分布图、分类雷达图与弱项标签练习链接；点击谱面版本页密度条上的柱子可直接跳转预览播放器到对应时间。",
						ja: "「譜面タグ」がサインインなしで閲覧できるようになり、各タグから該当譜面の一覧へ直接進めます。プロフィールには B30 RKS 分布グラフ、カテゴリレーダー、弱点タグの練習リンクを追加し、譜面バージョンの密度バーをクリックするとプレビュー再生がその時点へジャンプします。",
						href: "/profile",
					},
					{
						en: "Open your What suits you rows directly in Tier lists, see your accuracy right on each tile, and filter the unsorted tray to played charts only.",
						zh: "「个人差表」现可一键带入「梯度表」继续编辑；梯度表中的每张谱面卡片会直接显示你的准确率，并新增「仅显示已玩」筛选。",
						ja: "「得意・苦手の表」をそのまま「ティア表」で開いて編集できるようになりました。ティア表の各タイルには自分の精度が表示され、未配置トレイをプレイ済み譜面だけに絞り込めます。",
						href: "/tiers",
					},
				],
			},
			{
				heading: {
					en: "Compare, browse and games",
					zh: "对比、浏览与小游戏",
					ja: "比較・検索・ミニゲーム",
				},
				items: [
					{
						en: "Compare players now includes difficulty filters, sorting (biggest gap, closest, constant), expandable lists of charts only one player has played, Best 30 chart links, one-click Dare links and a downloadable comparison card image.",
						zh: "「玩家对比」新增难度筛选、按差距/最接近/定数排序、可展开的独有谱面列表、Best 30 曲目直达链接、一键复制挑战链接以及对比图下载。",
						ja: "「プレイヤー比較」に難易度フィルター、並び替え（差が大きい順・僅差順・定数順）、片方のみプレイ済みの譜面リスト、Best 30 からの曲リンク、ワンクリックの挑戦リンク、比較画像のダウンロードを追加しました。",
						href: "/compare",
					},
					{
						en: "Guess the song adds a date navigator (previous/next day and date picker) for playing past illustration and by-ear dailies.",
						zh: "「猜曲绘」与「听歌识曲」的每日题新增往日导航（前一天 / 后一天与日期选择），可随时补玩过去的每日一题。",
						ja: "「曲あてクイズ」のイラスト・耳で当てるデイリーに日付ナビゲーター（前日・翌日とカレンダー選択）を追加し、過去の問題をさかのぼって遊べるようになりました。",
						href: "/guess",
					},
					{
						en: "Chart browser can now sort by Tap, Drag, Hold or Flick share with full note-type tooltips; Files now shows your Single Collection and song illustration unlocks from cloud saves; and the Phira multiplayer page adds room search, an open-to-join filter, chart IDs and copy buttons.",
						zh: "「谱面一览」现可按 Tap/Drag/Hold/Flick 占比排序并悬停查看完整音符构成；「资源」页新增云存档的单曲精选集与曲绘解锁状态；Phira 多人联机页新增房间搜索、仅看可加入房间、谱面 ID 显示与一键复制。",
						ja: "「譜面ブラウザー」で Tap／Drag／Hold／Flick の割合による並び替えと全ノーツ内訳のツールチップに対応しました。「ファイル」ではクラウドセーブのシングルコレクション・曲イラストの解放状況を確認でき、Phira マルチプレイページにはルーム検索、参加可能フィルター、譜面 ID 表示、コピーボタンを追加しました。",
						href: "/charts",
					},
				],
			},
			{
				heading: { en: "PhiBot Save", zh: "PhiBot Save", ja: "PhiBot Save" },
				items: [
					{
						en: "Save backups now display Clear, FC and φ counts along with game version, and show a chart-by-chart diff before restoring. Switching tokens through PhiBot Save or Move save now keeps your save history intact.",
						zh: "存档备份现会显示通关、FC、φ 数量与游戏版本，恢复前还可查看逐谱面变化对比；通过 PhiBot Save 或「迁移存档」切换令牌时会自动保留你的历史存档记录。",
						ja: "セーブデータのバックアップにクリア・FC・φ 数とゲームバージョンが表示され、復元前に譜面ごとの差分を確認できるようになりました。PhiBot Save や「セーブデータを移行」でトークンを切り替えてもセーブ履歴が引き継がれます。",
						href: "/account/tunnels",
					},
				],
			},
			{
				heading: { en: "Speed", zh: "速度", ja: "速度" },
				items: [
					{
						en: "Ready cards now load straight from our dedicated image server (img.phibot.dev) and stay cached in your browser so repeat visits do not re-download unchanged cards. Freshly drawn cards still appear right away without an extra wait.",
						zh: "已生成的成绩图现在直接从独立图片服务器（img.phibot.dev）加载，并缓存在浏览器中，未变化时再次查看不必重新下载；新绘制的成绩图依然立即显示，无需多等一次请求。",
						ja: "生成済みのカードは専用の画像サーバー（img.phibot.dev）から直接配信され、ブラウザーにキャッシュされるため、変化がなければ再ダウンロードせずに表示されます。新しく描き直したカードも余計な待ち時間なくすぐ表示されます。",
						href: "/me/b30",
					},
					{
						en: "Cards draw noticeably faster on both the site and the Discord bot, with quicker layout, radar charts, image encoding and data lookups behind the scenes.",
						zh: "网站和 Discord 机器人绘制成绩图的速度都明显加快，底层的排版、雷达图绘制、图片编码和数据读取都做了加速。",
						ja: "サイトと Discord ボットの両方でカードの描画がさらに速くなりました。レイアウト、レーダーチャート、画像の書き出し、データ取得をまとめて高速化しています。",
					},
					{
						en: "Songs, the Chart browser, Version changes, Files, Phira, Tier lists, Guess the song, Timing test and Score control now load ready-made or cached pages. Phira packs and the Files list download straight from storage, the search box loads only when you open it, and pages fetch only the styles they use.",
						zh: "「曲目查询」、「谱面一览」、「版本变化」、「资源」、Phira、「梯度表」、「猜曲绘」、「手速与稳定度测试」和「分数计算器」现在优先返回预生成或缓存页面。Phira 谱面包与资源列表直接从存储加载，搜索框只在打开时加载，每个页面也只加载自己需要的样式。",
						ja: "「曲検索」、「譜面ブラウザー」、「バージョン変更」、「ファイル」、Phira、「ティア表」、「曲あてクイズ」、「タイミングテスト」、「スコア調整」が事前生成またはキャッシュされたページを返すようになりました。Phira パックとファイル一覧はストレージから直接読み込み、検索ボックスは開いたときだけ読み込み、各ページは必要なスタイルだけを取得します。",
						href: "/songs",
					},
				],
			},
			{
				heading: {
					en: "Discord bot",
					zh: "Discord 机器人",
					ja: "Discord ボット",
				},
				items: [
					{
						en: "The Discord bot now shares the site's faster card rendering and tighter safety checks, starts up faster and avoids unnecessary background writes.",
						zh: "Discord 机器人现已同步网站更快的成绩图绘制与更严格的安全检查，启动更快，也减少了不必要的后台写入。",
						ja: "Discord ボットにもサイトと同じ高速なカード描画と安全性の強化を反映し、起動を速くして不要なバックグラウンド書き込みを省きました。",
					},
					{
						en: "/phi account update no longer switches global accounts back to TapTap CN when the global option is left blank, /phi account myset theme now checks for valid theme names, and the bot no longer asks for Discord message-reading permissions it does not use.",
						zh: "/phi account update 在不填 global 选项时不再把国际服账号误判为国服，/phi account myset theme 现在会校验主题名称是否有效，机器人也不再申请用不到的 Discord 消息读取权限。",
						ja: "/phi account update で global を指定しないときに国際版アカウントが中国版として扱われてしまう問題を修正しました。また、/phi account myset theme で有効なテーマ名をチェックするようになり、使っていない Discord のメッセージ読み取り権限の要求も外しました。",
					},
				],
			},
			{
				heading: {
					en: "Reliability and safety",
					zh: "稳定与安全",
					ja: "安定性と安全性",
				},
				items: [
					{
						en: "Hardened security across the site, Discord bot, PhiBot Save and resource services: session tokens and file paths are validated more strictly, remote images and avatars enforce stricter source, size and timeout limits, PhiBot Save backups always download as plain files, and Status checks run faster with stricter request checks.",
						zh: "全面加强了网站、Discord 机器人、PhiBot Save 和资源服务的安全性：会话令牌与文件路径校验更严格，远程图片与头像限制了来源、大小和超时，PhiBot Save 备份始终作为纯文件下载，「运行状态」监控查询也更快且会拦截异常请求。",
						ja: "サイト、Discord ボット、PhiBot Save、リソース配信の安全性を強化しました。セッショントークンとファイルパスの検証を厳格にし、外部の画像とアバターには取得元・サイズ・タイムアウトの制限を設け、PhiBot Save のバックアップは常に通常のファイルとしてダウンロードされるようにしました。「ステータス」の監視も高速化し、不正なリクエストを防ぎます。",
					},
					{
						en: "Added cookie-free Vercel Web Analytics to see which pages are visited most, without tying visits to your account.",
						zh: "新增无 Cookie 的 Vercel Web Analytics，用于了解各页面的访问情况，不与你的账号关联。",
						ja: "どのページがよく使われているかを把握するため、Cookie を使わずアカウントとも結び付けない Vercel Web Analytics を導入しました。",
					},
				],
			},
			{
				heading: { en: "Fixes", zh: "修复", ja: "修正" },
				items: [
					{
						en: "Copying a past daily result in Guess the song now links to that day's puzzle instead of today's, and chart links across the site open directly on the selected difficulty.",
						zh: "修复了在「猜曲绘」和「听歌识曲」中复制往日每日题结果时链接指向今日题目的问题，并让站内各处的谱面链接直接定位到对应难度。",
						ja: "「曲あてクイズ」で過去のデイリー結果をコピーしたときに本日の問題へリンクしていた不具合を修正し、サイト内の譜面リンクが選んだ難易度で直接開くようにしました。",
					},
					{
						en: "Error pages now link to the right contact section and follow your light or dark setting on older browsers too. Also fixed a bug where reading top scores could alter cached save entries in place, along with edge cases in locale links and chunked sign-in cookies.",
						zh: "错误页面现在指向正确的联系方式链接，并在较旧的浏览器上也能正常跟随浅色或深色外观；同时修复了读取最高成绩时可能就地修改缓存存档条目的问题，以及语言路径和分片登录 Cookie 的边界情况。",
						ja: "エラーページの連絡先リンクを正しい場所へ直し、古いブラウザーでもライト／ダーク表示に正しく従うようにしました。あわせて、上位スコアの読み取り時にキャッシュ済みレコードを書き換えてしまう不具合や、言語付きパスと分割サインイン Cookie の細かい問題も修正しています。",
					},
				],
			},
		],
	},
	{
		date: "2026-12-03",
		sections: [
			{
				heading: { en: "Fixes", zh: "修复", ja: "修正" },
				items: [
					{
						en: "Progress, Achievements, Targets, Tier lists, the Chart browser and your PGTI player type no longer count Anomaly and Destination, two songs the game no longer has, so your chart totals now match the game. No account mode, Simulation and Similar charts no longer offer them either.",
						zh: "「完成度」、成就、「推分目标」、「梯度表」、「谱面一览」和 PGTI 玩家类型不再计入游戏里已经没有的 Anomaly 和 Destination，谱面总数现在与游戏一致。「无账号模式」、「模拟」和「相似谱面」也不再列出这两首。",
						ja: "「進捗」、実績、「目標」、「ティア表」、「譜面ブラウザー」、PGTI プレイヤータイプで、ゲームから削除された Anomaly と Destination を数えなくなり、譜面の総数がゲームと一致するようになりました。「アカウントなしモード」、「シミュレーション」、「似た譜面」にも表示されなくなりました。",
						href: "/progress",
					},
					{
						en: "Pages no longer jump while they load. Your card keeps its space until the picture appears, the last synced time no longer pushes the card down on narrow phones, and the footer now starts just below the first screen instead of sitting at the bottom of short pages.",
						zh: "页面加载时不再跳动：成绩图出现前会先留好位置，窄屏手机上的「上次同步」时间不再把成绩图往下推，页脚也改为从第一屏下方开始，不再贴在短页面的底部。",
						ja: "読み込み中にページがずれなくなりました。カードは画像が表示されるまで場所を確保し、幅の狭いスマートフォンで「最終同期」の時刻がカードを押し下げることもなくなりました。フッターは短いページでも画面の下端に置かず、最初の画面のすぐ下から始まります。",
					},
				],
			},
		],
	},
	{
		date: "2026-12-02",
		sections: [
			{
				heading: { en: "PhiBot Save", zh: "PhiBot Save", ja: "PhiBot Save" },
				items: [
					{
						en: "New and experimental: PhiBot Save. If TapTap's cloud does not work for you, the TapTap CN build of Phigros can sync its cloud save to PhiBot's own server instead. Get a tunnel for your phone, log in from the game with Discord, and your cards are read from that save.",
						zh: "新增实验性功能 PhiBot Save：如果 TapTap 云端用不了，TapTap 国服版 Phigros 可以改为把云存档同步到 PhiBot 自己的服务器。为手机获取一条隧道，在游戏里用 Discord 登录，你的成绩图就会从这份存档读取。",
						ja: "試験的な新機能 PhiBot Save：TapTap のクラウドが使えないときは、TapTap 中国版の Phigros のクラウドセーブを PhiBot 自身のサーバーに同期できます。スマートフォン用のトンネルを取得し、ゲームから Discord でログインすると、そのセーブデータからカードが描かれます。",
						href: "/save-guide",
					},
					{
						en: "Move save can now copy a save into PhiBot Save, or out of it.",
						zh: "「迁移存档」现在可以把存档复制到 PhiBot Save，或从中复制出来。",
						ja: "「セーブデータを移行」で、PhiBot Save へのコピーや PhiBot Save からのコピーができるようになりました。",
						href: "/account/migrate",
					},
					{
						en: "Lost a phone? Sign every game device out of PhiBot Save from its tunnel page.",
						zh: "手机丢了？可以在 PhiBot Save 的隧道页面让所有游戏设备退出登录。",
						ja: "端末をなくしたときは、PhiBot Save のトンネルのページですべてのゲーム端末をサインアウトできます。",
						href: "/account/tunnels",
					},
					{
						en: "Tunnels now last 30 days instead of a few hours. In the last 5 days the site reminds you, and Renew adds another 30 days with nothing to change in WireGuard.",
						zh: "隧道现在可用 30 天，不再只有几个小时。最后 5 天里网站会提醒你，点“续期”即可再用 30 天，WireGuard 里不需要任何改动。",
						ja: "トンネルが数時間ではなく 30 日間使えるようになりました。残り 5 日になるとサイトがお知らせし、「延長」でさらに 30 日使えます。WireGuard 側の変更は不要です。",
						href: "/account/tunnels",
					},
					{
						en: "A new tunnels page lists your devices with when each tunnel ends and when it was last used, and lets you rename, renew or invalidate them.",
						zh: "全新的隧道页面会列出你的设备，显示每条隧道的到期时间和最后使用时间，并可以重命名、续期或作废。",
						ja: "新しいトンネルのページでは、端末ごとに期限と最終使用日時を確認でき、名前の変更・延長・無効化ができます。",
						href: "/account/tunnels",
					},
					{
						en: "Save backups: PhiBot Save keeps the save each sync replaces. Restore, download, pin or delete backups, and choose whether to keep one or two.",
						zh: "存档备份：PhiBot Save 会保留每次同步替换掉的存档。可以恢复、下载、置顶或删除备份，并选择保留一份还是两份。",
						ja: "セーブデータのバックアップ：PhiBot Save は同期で置き換えられたセーブデータを残します。復元・ダウンロード・ピン留め・削除ができ、残す数を 1 件か 2 件から選べます。",
						href: "/account/tunnels",
					},
					{
						en: "The setup guide is rewritten in plainer words, with videos of the whole setup on Android and iPad.",
						zh: "设置指南用更易懂的话重写了，并附上了 Android 和 iPad 上完整设置过程的视频。",
						ja: "設定ガイドをわかりやすく書き直し、Android と iPad での設定手順の動画を追加しました。",
						href: "/save-guide",
					},
					{
						en: "Cards made from a PhiBot Save save carry a small PhiBot Save badge.",
						zh: "来自 PhiBot Save 存档的成绩图会带一个小小的 PhiBot Save 标记。",
						ja: "PhiBot Save のセーブデータから作ったカードには、小さな PhiBot Save のバッジが付きます。",
					},
					{
						en: "The terms of use and the privacy policy now cover PhiBot Save.",
						zh: "使用条款和隐私政策已加入 PhiBot Save 的相关内容。",
						ja: "利用規約とプライバシーポリシーに PhiBot Save についての内容を追加しました。",
						href: "/privacy",
					},
				],
			},
			{
				heading: { en: "Fixes", zh: "修复", ja: "修正" },
				items: [
					{
						en: "Menus, Play preview and other buttons now work on iPads and iPhones still running iPadOS 16 or iOS 16.",
						zh: "在仍运行 iPadOS 16 或 iOS 16 的 iPad 和 iPhone 上，菜单、「播放预览」和其他按钮现在可以正常使用了。",
						ja: "iPadOS 16 または iOS 16 の iPad と iPhone で、メニューや「プレビューを再生」などのボタンが反応しなかった問題を修正しました。",
					},
				],
			},
		],
	},
	{
		date: "2026-12-01",
		sections: [
			{
				heading: { en: "Cards", zh: "成绩图", ja: "カード" },
				items: [
					{
						en: "Bypass cache can now be used once every 3 hours.",
						zh: "「绕过缓存」现在每 3 小时只能使用一次。",
						ja: "「キャッシュを無視」は 3 時間に 1 回まで使えるようになりました。",
					},
					{
						en: "Cards now load as smaller WebP images, so they appear sooner on slow connections. Download saves that same image.",
						zh: "成绩图现在以更小的 WebP 图片加载，网络较慢时也能更快显示。「下载」保存的就是这张图片。",
						ja: "カードがより小さな WebP 画像で読み込まれるようになり、回線が遅いときも早く表示されます。「ダウンロード」ではその画像がそのまま保存されます。",
					},
					{
						en: "The Quality option is gone from Card options: every card now uses the same setting.",
						zh: "「成绩图选项」里的「画质」已移除，所有成绩图现在都使用同一设置。",
						ja: "「カードの設定」から「画質」がなくなり、すべてのカードが同じ設定を使うようになりました。",
					},
				],
			},
		],
	},
	{
		date: "2026-11-30",
		sections: [
			{
				heading: {
					en: "2026 Recap",
					zh: "2026 年度回顾",
					ja: "2026 年の振り返り",
				},
				items: [
					{
						en: "Your 2026 Recap opens on 1 December at 00:00 (UTC+8). If you are signed in, a note tells you it is coming, and once your recap is ready a reminder returns each day until you open it.",
						zh: "「2026 年度回顾」将于北京时间 12 月 1 日 0 点开放。登录后，开放前会有预告提示；回顾就绪后，在你打开它之前，提醒每天会再出现一次。",
						ja: "「2026 年の振り返り」は 12 月 1 日 0:00（中国時間、UTC+8）に公開されます。ログインしていると、公開前にお知らせが表示されます。振り返りの準備ができたあとは、開くまで 1 日 1 回お知らせが表示されます。",
						href: "/2026-recap",
					},
				],
			},
			{
				heading: { en: "Search", zh: "搜索", ja: "検索" },
				items: [
					{
						en: 'Search (⌘ K, or Ctrl K) now also finds features and the sections inside pages, not only page names. Try "manual", "near misses" or "status".',
						zh: "搜索（⌘ K 或 Ctrl K）现在不只能找页面，还能找到各项功能和页面里的板块。试试输入「手动」「只差一点」或「成就」。",
						ja: "検索（⌘ K または Ctrl K）で、ページ名だけでなく、機能やページ内の項目も見つかるようになりました。「手動」「あと一歩」「ステータス」などで試せます。",
					},
				],
			},
			{
				heading: { en: "Your scores", zh: "你的成绩", ja: "あなたのスコア" },
				items: [
					{
						en: "Manual scores are now listed by chart constant, highest first, and Order switches it to lowest first.",
						zh: "「手动录入成绩」现在按谱面定数从高到低排列，也可以在「排序」里改成从低到高。",
						ja: "「手動スコア」の譜面が、定数の高い順に並ぶようになりました。「並び順」で低い順に切り替えられます。",
						href: "/me/manual",
					},
					{
						en: "A change in Card options now redraws the card right away, and the choice stays after a reload. Your other devices and the Discord bot can take up to a minute to follow.",
						zh: "在「成绩图选项」里更改设置后，成绩图会立即按新设置重绘，刷新页面后选择也会保留。你的其他设备和 Discord 机器人最多需要一分钟才会跟上。",
						ja: "「カードの設定」を変えると、カードがすぐにその設定で描き直され、ページを読み込み直しても選択が残ります。ほかの端末や Discord ボットへの反映には、最大で 1 分ほどかかることがあります。",
						href: "/me/b30",
					},
					{
						en: "Peer comparison is offered on the B30 card only, the one card that draws those badges. If API lookups were turned off in the Discord bot it shows Off, and picking a comparison turns them back on.",
						zh: "「与其他玩家对比」只在 B30 成绩图上提供，因为只有这张图会画对比标记。如果你在 Discord 机器人里关闭了 API 功能，这里会显示「关闭」；选择一种对比方式就会重新开启。",
						ja: "「他プレイヤーとの比較」は B30 カードだけに表示されます。比較バッジを描くのがこのカードだけだからです。Discord ボットで API 照会をオフにしていた場合は「オフ」と表示され、比較を選ぶと再びオンになります。",
					},
				],
			},
			{
				heading: { en: "Account", zh: "账号", ja: "アカウント" },
				items: [
					{
						en: "Unbinding now takes effect at once, and the Unbind button stays busy until it has.",
						zh: "解绑现在会立即生效，生效之前「解绑」按钮会一直显示处理中。",
						ja: "連携解除がすぐに反映されるようになりました。反映されるまで「連携解除」ボタンは処理中のままです。",
						href: "/account",
					},
					{
						en: "After you bind, refresh your save or save manual scores, your cards show the result straight away instead of up to a minute later.",
						zh: "绑定账号、刷新存档或保存手动录入的成绩之后，成绩图会立即显示结果，不必再等上最多一分钟。",
						ja: "アカウントの連携、セーブデータの更新、手動スコアの保存のあとに、カードへ結果がすぐ反映されるようになりました。以前は最大 1 分ほどかかっていました。",
					},
					{
						en: "A new share link works as soon as you create it.",
						zh: "新建的分享链接创建后立即可用。",
						ja: "新しい共有リンクは、作成してすぐに使えるようになりました。",
					},
				],
			},
			{
				heading: { en: "Fixes", zh: "修复", ja: "修正" },
				items: [
					{
						en: "In the Classic layout, the target-accuracy capsule has even padding, and the data line under your avatar is centred and leaves out its KiB part when the full text would not fit. The comparison badge above a chart no longer covers the corner of its # label.",
						zh: "经典版式中，目标准确率胶囊的内边距现在左右均匀；头像下方的数据行改为居中，完整文字放不下时会省略 KiB 部分。谱面上方的对比标记也不再遮住 # 序号标签的一角。",
						ja: "「クラシック」レイアウトで、目標精度のカプセルの余白が均等になりました。アバターの下のデータ行は中央揃えになり、全文が収まらないときは KiB の部分を省きます。譜面の上にある比較バッジが、# の番号ラベルの角に重ならなくなりました。",
					},
					{
						en: "Your Light or Dark choice no longer resets after a week on iPhone and Safari.",
						zh: "在 iPhone 和 Safari 上，你选择的浅色或深色不再在一周后被重置。",
						ja: "iPhone と Safari で、選んだライトまたはダークが 1 週間後にリセットされてしまう問題を修正しました。",
					},
				],
			},
		],
	},
	{
		date: "2026-11-26",
		sections: [
			{
				heading: { en: "Your scores", zh: "你的成绩", ja: "あなたのスコア" },
				items: [
					{
						en: "A new card, CT30 (cross-tier), lists the charts you have played whose constant is above your RKS but that are not in your B30, hardest first. Each row shows how far the constant is above your RKS and the accuracy that would raise your RKS. Plays under 70% or over 99.8% are left out, and Charts sets how many rows it shows.",
						zh: "新增「越30」成绩图：列出你打过、定数高于 RKS 却没进 B30 的谱面，按定数从高到低排列。每行显示定数比你的 RKS 高多少，以及推分需要的 ACC。ACC 低于 70% 或高于 99.8% 的成绩不列入，显示多少行由「谱面数」决定。",
						ja: "新しいカード「CT30（格上）」を追加しました。プレイ済みで、定数があなたの RKS より高いのに B30 に入っていない譜面を、定数の高い順に並べます。各行には定数が RKS をどれだけ上回っているかと、RKS を上げるのに必要な精度が表示されます。精度 70% 未満と 99.8% 超えのプレイは含まれず、表示する行数は「譜面数」で選べます。",
						href: "/me/ct30",
					},
				],
			},
			{
				heading: { en: "Speed", zh: "速度", ja: "速度" },
				items: [
					{
						en: "Pages load faster, most of all on phones and slow connections.",
						zh: "页面打开更快了，在手机上和网络较慢时尤其明显。",
						ja: "ページの読み込みが速くなりました。スマートフォンや回線が遅いときほど効果があります。",
					},
					{
						en: "Pages no longer jump while their content is loading.",
						zh: "页面在内容加载时不会再跳动了。",
						ja: "内容の読み込み中にページがずれて動かなくなりました。",
					},
				],
			},
			{
				heading: { en: "Fixes", zh: "修复", ja: "修正" },
				items: [
					{
						en: "The chart preview was leaving out the notes on some hidden judge lines and showing only their hit effects. They now fall as they do in the game. This affected What do you want more than a Happy ending? (IN), 心の記憶 (HD) and the start of Bloom (HD).",
						zh: "谱面预览之前会漏掉部分隐藏判定线上的音符，只显示打击特效。现在这些音符会和游戏里一样正常落下。受影响的谱面有 What do you want more than a Happy ending?（IN）、心の記憶（HD）和 Bloom（HD）的开头。",
						ja: "譜面プレビューで、一部の見えない判定線にあるノーツが表示されず、ヒットエフェクトだけが出ていた問題を修正しました。ゲームと同じようにノーツが流れてきます。対象は What do you want more than a Happy ending?（IN）、心の記憶（HD）、Bloom（HD）の冒頭です。",
						href: "/songs/WhatdoyouwantmorethanaHappyending-Apo11oHALOprogramft%E5%AE%89%E6%9C%88%E5%90%8D%E8%8E%89%E5%AD%90%E5%A4%A7%E7%80%AC%E8%89%AF%E3%81%82%E3%81%84?lv=IN&t=73.5#song-preview",
					},
				],
			},
		],
	},
	{
		date: "2026-11-21",
		sections: [
			{
				heading: { en: "Your scores", zh: "你的成绩", ja: "あなたのスコア" },
				items: [
					{
						en: "Targets has Near misses: your full combos that are only a few Goods away from an All Perfect, with the number of Goods and what the AP would add to your RKS, and the charts whose best play had exactly one Bad or Miss. Both are worked out from your best score and best accuracy, and a chart is left out when the two do not come from one play.",
						zh: "「推分目标」新增「只差一点」：列出离 All Perfect 只差几个 Good 的 Full Combo 谱面（Good 的数量，以及 AP 后能增加多少 RKS），还有最佳成绩里恰好只有一个 Bad 或 Miss 的谱面。两者都由最高分和最高准确率推算；如果这两个数字不是出自同一次游玩，该谱面不会列出。",
						ja: "「目標」に「あと一歩」を追加しました。All Perfect まで Good 数個のフルコンボ譜面（Good の数と、AP で増える RKS）と、ベストプレイの Bad / Miss がちょうど 1 つだった譜面を一覧にします。どちらもベストスコアとベスト精度から求めていて、2 つが同じプレイのものでない譜面は表示しません。",
						href: "/targets",
					},
					{
						en: "The practice list has a Play these button. It opens the jukebox on the charts whose goal you have not reached yet, so you can watch the hardest part of each one in turn.",
						zh: "练习清单新增「连续播放」按钮：点唱机会依次播放你尚未达成目标的谱面，方便逐一观看每张谱面最难的部分。",
						ja: "練習リストに「連続再生」ボタンを追加しました。まだ目標に届いていない譜面をジュークボックスで順番に再生し、それぞれの最も難しい部分を続けて見られます。",
					},
					{
						en: "Three more pictures to save or post: your PGTI player type and the What suits you table of the level you picked, both on Profile, and your Achievements on Progress. Each has Open as image and Download image under it.",
						zh: "新增三张可以保存或分享的图片：「画像」里的 PGTI 玩家类型和所选等级的个人差表，以及「完成度」里的成就。它们下方都有「以图片打开」和「下载图片」。",
						ja: "保存や投稿に使える画像が 3 つ増えました。「プロフィール」の PGTI プレイヤータイプと、選んだレベルの「得意・苦手の表」、そして「進捗」の実績です。それぞれの下に「画像として開く」と「画像をダウンロード」があります。",
						href: "/profile",
					},
				],
			},
			{
				heading: { en: "Song pages", zh: "曲目页面", ja: "曲ページ" },
				items: [
					{
						en: "The chart preview has a Copy link button. The link opens the song on the same level at the moment you were at, or with the section you were repeating set to repeat, so you can send someone straight to one part of a chart.",
						zh: "谱面预览新增「复制链接」按钮。打开链接会回到同一难度、你当时所在的位置；如果当时正在循环某一段，这段循环也会一起带上。这样就能把别人直接带到谱面的某一部分。",
						ja: "譜面プレビューに「リンクをコピー」ボタンを追加しました。リンクを開くと、同じ難易度で、コピーしたときの位置から始まります。ループ中だった場合はその区間のループも引き継がれるので、譜面の一部分をそのまま誰かに送れます。",
						href: "/songs",
					},
				],
			},
			{
				heading: { en: "Guess the song", zh: "猜曲绘", ja: "曲あてクイズ" },
				items: [
					{
						en: "By ear now has a daily puzzle: one song a day for everyone, heard from its first 1, 2, 4, 7, 11 and 16 seconds, with a timer and a leaderboard of its own, ranked by tries and then by time. A skip counts as a try. As with the illustration puzzle, today's song needs a sign-in, while past days and practice are open to everyone.",
						zh: "「听歌识曲」现在也有每日题：所有人每天同一首歌，依次听开头的 1、2、4、7、11、16 秒，带计时和独立的排行榜，先比尝试次数，再比用时。跳过也算一次尝试。和猜曲绘一样，当天的题目需要登录；往日的题目和练习题对所有人开放。",
						ja: "「耳で当てる」にデイリー問題を追加しました。毎日全員に同じ 1 曲が出題され、曲の最初の 1、2、4、7、11、16 秒を順に聞いて当てます。タイマーと専用のランキングがあり、試行回数、次にタイムで順位が決まります。スキップも 1 回に数えます。イラストの問題と同じく、当日の問題にはサインインが必要で、過去の問題と練習は誰でも遊べます。",
						href: "/guess?ear=daily",
					},
					{
						en: "The page now has two rows of tabs: By illustration or By ear, then Daily or Practice.",
						zh: "页面上的标签现在分成两行：先选「猜曲绘」或「听歌识曲」，再选「每日」或「练习」。",
						ja: "ページのタブが 2 段になりました。「イラストで当てる」か「耳で当てる」を選び、次に「デイリー」か「練習」を選びます。",
					},
				],
			},
			{
				heading: { en: "Search", zh: "搜索", ja: "検索" },
				items: [
					{
						en: "Search (the magnifier in the header, or Ctrl/Cmd+K) now also finds the game's writing: Collection entries, story texts, loading tips, and the events and terms of the story timeline. Each result shows a line of the text around your words, and opening it takes you to that spot.",
						zh: "搜索（页眉的放大镜，或 Ctrl/Cmd+K）现在还能搜到游戏里的文字：收藏品、剧情文本、加载提示，以及剧情时间线里的事件和设定词条。每条结果会显示匹配处前后的一行文字，打开后直接跳到对应位置。",
						ja: "検索（ヘッダーの虫めがね、または Ctrl/Cmd+K）で、ゲーム内の文章も探せるようになりました。コレクション、ストーリーのテキスト、ローディングのヒント、ストーリー年表の出来事と用語が対象です。結果には一致した部分の前後が 1 行表示され、開くとその場所に移動します。",
					},
				],
			},
			{
				heading: { en: "Collection", zh: "收藏品", ja: "コレクション" },
				items: [
					{
						en: "Signed in, Collection shows what you have unlocked in the game: each item says how many of its entries are unlocked and how many you have not read yet, every chapter shows its count, and a switch narrows the page to what is still locked. Avatars under Other resources marks the ones you have in the same way. Refresh your save once to fill this in. Only you can see it.",
						zh: "登录后，「收藏品」会显示你在游戏里的解锁情况：每件收藏品解锁了几条、还有几条没读，每个章节解锁了多少件，还可以只看尚未解锁的内容。「其他资源」里的头像也会同样标出你已拥有的。需要先刷新一次存档才会显示；这些内容只有你自己能看到。",
						ja: "サインインすると、「コレクション」にゲーム内での解放状況が表示されます。各項目で解放した数とまだ読んでいない数、チャプターごとの数がわかり、未解放のものだけに絞り込むこともできます。「その他のリソース」のアバターにも、持っているものに同じように印が付きます。表示するには、一度セーブデータを更新してください。この内容はあなたにだけ表示されます。",
						href: "/files?view=collection",
					},
				],
			},
		],
	},
	{
		date: "2026-11-13",
		sections: [
			{
				heading: { en: "New tools", zh: "新工具", ja: "新しいツール" },
				items: [
					{
						en: "Timing test is a new page under Tools with two quick tests of your hands alone. Steadiness plays 32 clicks at a tempo you pick and tells you in milliseconds how evenly you tapped and whether you run early or late. Speed counts your taps for ten seconds and sets the result against the note density of the game's charts.",
						zh: "「工具」菜单新增「手速与稳定度测试」页面，包含两个只考验双手的小测试。稳定度测试会按你选的速度播放 32 下节拍，告诉你点击的均匀程度（以毫秒计），以及你整体偏早还是偏晚。手速测试统计你 10 秒内的点击次数，并与游戏内谱面的物量密度作比较。",
						ja: "「ツール」メニューに「タイミングテスト」のページを追加しました。手だけを試す 2 つの短いテストです。安定度では、選んだテンポで 32 回鳴るクリック音に合わせてタップし、タップのばらつきをミリ秒で、早めか遅めかの傾向とあわせて表示します。速さでは 10 秒間のタップ数を数え、ゲームの譜面のノーツ密度と比べます。",
						href: "/timing",
					},
					{
						en: "Tier lists is a new page under Tools: sort the charts of one level into rows from S to D, give the list a title, then share it as a link or download it as a picture. The list lives in the link, so nothing is saved on PhiBot. Signed in, you can fill it from your own scores.",
						zh: "「工具」菜单新增「梯度表」页面：把同一等级的谱面分到 S 到 D 五行，起个标题，然后用链接分享或下载成图片。内容都在链接里，PhiBot 不保存任何东西。登录后还可以按自己的成绩自动填入。",
						ja: "「ツール」メニューに「ティア表」のページを追加しました。ひとつのレベルの譜面を S から D の段に分け、タイトルを付けて、リンクで共有したり画像としてダウンロードしたりできます。内容はリンクの中にあり、PhiBot には何も保存されません。サインインしていれば、自分のスコアから自動で入れることもできます。",
						href: "/tiers",
					},
					{
						en: "Guess the song has a new By ear mode: hear the first second of a song and name it. Every wrong guess or skip gives a longer clue, up to 16 seconds. These are practice puzzles, so there is no daily puzzle or leaderboard for them.",
						zh: "「猜曲绘」新增「听歌识曲」模式：听一首歌开头的 1 秒，说出它是哪首。每猜错或跳过一次，线索就会变长，最长 16 秒。这些都是练习题，没有每日题，也没有排行榜。",
						ja: "「曲あてクイズ」に「耳で当てる」モードを追加しました。曲の最初の 1 秒を聞いて、曲名を当てます。間違えるかスキップするたびに手がかりが長くなり、最長で 16 秒になります。練習問題のみで、毎日の問題やランキングはありません。",
						href: "/guess?ear=new",
					},
				],
			},
			{
				heading: { en: "Chart browser", zh: "谱面一览", ja: "譜面ブラウザー" },
				items: [
					{
						en: "Pick one for me draws a random chart from whatever your filters match, and avoids repeating its recent picks.",
						zh: "「帮我选一张」会从当前筛选结果中随机选出一张谱面，并尽量不重复最近选过的。",
						ja: "「おまかせで選ぶ」は、今の絞り込みに合う譜面からランダムに 1 つ選びます。最近選んだ譜面はなるべく繰り返しません。",
						href: "/charts",
					},
					{
						en: "Play these opens a jukebox that plays the matching charts one after another in a random order, either as 30-second highlights around each chart's hardest section or as whole charts.",
						zh: "「连续播放」会打开点唱机，把符合筛选条件的谱面按随机顺序逐张播放：可以只播放每张谱面最难部分前后的 30 秒精彩片段，也可以播放整张谱面。",
						ja: "「連続再生」を押すとジュークボックスが開き、条件に合う譜面をランダムな順番で次々に再生します。各譜面の最も難しい部分を中心にした 30 秒のハイライトか、譜面全体かを選べます。",
					},
				],
			},
			{
				heading: { en: "Your scores", zh: "你的成绩", ja: "あなたのスコア" },
				items: [
					{
						en: "Refresh save now tells you what it found: that the cloud still holds the save PhiBot already has, so you need to sync in the game first, or a one-line summary of what changed, such as your RKS and the number of new bests, full combos and APs.",
						zh: "「刷新存档」现在会告诉你结果：云端还是 PhiBot 已有的那份存档（需要先在游戏内同步），或者用一句话概括变化，例如 RKS 以及新纪录、新增 FC 和 AP 的数量。",
						ja: "「セーブデータを更新」が結果を知らせるようになりました。クラウドにあるのが PhiBot の持っているセーブデータと同じ場合（先にゲーム内で同期が必要です）はそのことを、変化があった場合は RKS や自己ベスト更新、新しい FC・AP の数を一行でまとめて表示します。",
					},
					{
						en: "Targets has a practice list: add a chart from the targets table and it stays on the list with its goal, your accuracy now and how far you have come since adding it, and is marked as reached once a refreshed save shows it. The list holds 30 charts and is deleted when you unbind.",
						zh: "「推分目标」新增练习清单：从目标表中把谱面加入清单后，它会连同目标、当前准确率和加入以来的进步一起保留；刷新存档后达成目标的谱面会被标记为已达成。清单最多保存 30 张谱面，解绑时会被删除。",
						ja: "「目標」に練習リストを追加しました。目標の表から譜面を追加すると、目標、現在の精度、追加してからの伸びとともにリストに残り、更新したセーブデータで目標に届いていれば達成済みと表示されます。リストには 30 譜面まで入れられ、連携を解除すると削除されます。",
						href: "/targets",
					},
					{
						en: "Targets also has Challenge mode picks: for each level total, the three charts where your accuracy is highest and the rank colour those accuracies would add up to. It is an upper estimate, since challenge mode judges more strictly.",
						zh: "「推分目标」还新增了课题模式选曲：针对每个等级总和，列出你准确率最高的三张谱面，以及这些准确率加起来能达到的段位颜色。课题模式判定更严格，所以这是一个偏高的估计。",
						ja: "「目標」には「チャレンジモードの選曲」も追加しました。レベル合計ごとに、あなたの精度が最も高い 3 譜面と、その精度を合計すると届くランクの色を表示します。チャレンジモードは判定が厳しいため、高めの見積もりです。",
					},
					{
						en: "Progress has Achievements: sixteen ladders worked out from your save, such as All Perfects, full combos, your highest AP and cleared chapters, each with where you are, the next step and a bar.",
						zh: "「完成度」新增成就：根据存档算出的 16 个阶梯，例如 AP 数、FC 数、AP 的最高定数和全部通关的章节，每个都显示当前进度、下一步和进度条。",
						ja: "「進捗」に実績を追加しました。AP 数、FC 数、AP した最高定数、すべてクリアしたチャプターなど、セーブデータから求めた 16 の段階があり、それぞれ現在の値、次の段階、バーを表示します。",
						href: "/progress",
					},
					{
						en: "Profile has a What suits you table: the charts behind your profile as illustration tiles, one level at a time, in five rows from the charts that suit you best to the ones that are hardest for you. It compares you with your own usual accuracy, never with other players.",
						zh: "「画像」新增个人差表：按等级把画像所用的谱面以曲绘卡片的形式分成五行，从最适合你的到对你最难的。它只和你自己平时的准确率比较，不和其他玩家比较。",
						ja: "「プロフィール」に「得意・苦手の表」を追加しました。プロフィールのもとになった譜面を、レベルごとにイラストのタイルで、最も得意な譜面から最も苦手な譜面まで 5 段に並べます。比べる相手は自分のふだんの精度だけで、ほかのプレイヤーとは比べません。",
						href: "/profile",
					},
					{
						en: "Your PGTI player type is on Profile all year, worked out over the last twelve months, with a button to copy it as text.",
						zh: "你的 PGTI 玩家类型现在全年显示在「画像」页面上，按最近十二个月计算，并可一键复制为文字。",
						ja: "プレイヤータイプ「PGTI」が一年を通して「プロフィール」に表示されるようになりました。直近 12 か月から求め、テキストとしてコピーするボタンもあります。",
					},
					{
						en: "Trend has a Play calendar, a year of days coloured by how many scores improved on each, and On this day, which shows your RKS a year ago today with a link to compare with that day.",
						zh: "「走势」新增游玩日历：用颜色深浅表示过去一年每天有多少成绩进步；还有「往年今日」，显示一年前今天的 RKS，并附上与那一天对比的链接。",
						ja: "「推移」に「プレイカレンダー」を追加しました。過去 1 年の各日を、その日に伸びたスコアの数に応じた色で表示します。「過去の今日」では、1 年前の今日の RKS と、その日と比較するリンクを表示します。",
						href: "/trend",
					},
				],
			},
			{
				heading: { en: "Song pages", zh: "曲目页面", ja: "曲ページ" },
				items: [
					{
						en: "The chart preview can repeat a section. Loop starts with the hardest 10 seconds; A and B, or the [ and ] keys, set a start and an end of your own, and L switches the loop on and off.",
						zh: "谱面预览可以循环播放一段。「循环」默认从最难的 10 秒开始；用 A 和 B 按钮或 [ 和 ] 键可以自己设定起点和终点，L 键可以开关循环。",
						ja: "譜面プレビューで一部分を繰り返し再生できるようになりました。「ループ」は最初、最も難しい 10 秒を繰り返します。A と B のボタン、または [ と ] のキーで開始と終了を自分で決められ、L キーでループを切り替えます。",
						href: "/songs",
					},
					{
						en: "Your scores on a song page have a Copy dare link button. The link carries that one score and your player name; whoever opens it sees it above the song and, once signed in, how their own best compares. The link works for 30 days, and PhiBot keeps no record of it.",
						zh: "曲目页面「你的成绩」中新增「复制挑战链接」按钮。链接里只带有这一个成绩和你的玩家名；打开链接的人会在曲目上方看到它，登录后还能看到自己的最好成绩与之相差多少。链接 30 天内有效，PhiBot 不保存这条链接。",
						ja: "曲ページの「あなたのスコア」に「挑戦リンクをコピー」ボタンを追加しました。リンクにはそのスコア 1 件とプレイヤー名だけが入ります。開いた人には曲の上にそのスコアが表示され、サインインすると自分のベストとの差もわかります。リンクは 30 日間有効で、PhiBot はこのリンクを保存しません。",
					},
				],
			},
		],
	},
	{
		date: "2026-11-12",
		sections: [
			{
				heading: { en: "Song pages", zh: "曲目页面", ja: "曲ページ" },
				items: [
					{
						en: "Every song page has a new Chart tags section: for each level it lists the tags players voted onto that chart, with each tag's share of the chart's votes, which is the weight the chart profile gives it. Pick a tag to open the Chart browser on that tag.",
						zh: "每首曲目的页面新增「谱面标签」：按难度列出玩家为该谱面投出的标签，以及每个标签在该谱面全部投票中所占的比例，也就是谱面标签画像计入它时所用的权重。点击标签即可在「谱面一览」中查看带有该标签的谱面。",
						ja: "各曲のページに「譜面タグ」を追加しました。レベルごとに、プレイヤーがその譜面に投票したタグと、各タグがその譜面の投票全体に占める割合（譜面プロフィールがそのタグを数えるときの比重）を表示します。タグを選ぶと、そのタグで絞り込んだ「譜面ブラウザー」が開きます。",
						href: "/songs",
					},
					{
						en: "Songs the game no longer has, such as テリトリーバトル, and special event charts, such as Christmas, now show up in Songs search and in the search box, each with its own song page: illustration, the charts with their constant, notes and charter as of the last version that had them, chart preview, Phira packs and downloads. The page notes which version the charts come from. Scores, chart tags and similar charts are left out, since these charts cannot be scored. With nothing typed, Songs now lists every song, with removed songs and special charts last.",
						zh: "游戏里已经没有的曲目（例如 テリトリーバトル）和活动特殊谱面（例如 Christmas）现在会出现在「曲目查询」和搜索框中，并各有自己的曲目页面：曲绘，最后收录它们的版本中的谱面定数、物量与谱师，谱面预览，Phira 谱面包与下载。页面会注明谱面来自哪个版本。由于这些谱面无法计入成绩，页面不显示成绩、谱面标签和相似谱面。未输入内容时，「曲目查询」会列出全部曲目，已移除的曲目和特殊谱面排在最后。",
						ja: "ゲームから削除された曲（テリトリーバトルなど）とイベントの特殊譜面（Christmas など）が「曲検索」と検索ボックスに表示されるようになり、それぞれに曲ページができました。イラスト、最後に収録されていたバージョンでの譜面の定数・ノーツ数・譜面制作者、譜面プレビュー、Phira パック、ダウンロードを確認できます。ページには譜面がどのバージョンのものかも表示されます。これらの譜面はスコアの対象にならないため、スコア、譜面タグ、似ている譜面は表示しません。何も入力していないときは、「曲検索」にすべての曲が一覧表示され、削除された曲と特殊譜面は最後に並びます。",
						href: "/songs",
					},
				],
			},
			{
				heading: {
					en: "2026 Recap",
					zh: "2026 年度回顾",
					ja: "2026 年の振り返り",
				},
				items: [
					{
						en: "Your 2026 Recap opens on 1 December in the Scores menu. It looks back at your year from PhiBot's record of your save: how your RKS moved, the charts you improved or played for the first time, your APs and FCs, your biggest jump and more, as a page and as an image you can download. Until it opens, its address counts down to the opening on a flip clock. Once it opens, players who have a recap get a note that it is ready.",
						zh: "「2026 年度回顾」将于 12 月 1 日在「成绩」菜单中开放。它根据 PhiBot 对你存档的记录回顾这一年：RKS 的变化、有进步和首次游玩的谱面、AP 与 FC、单日最大进步等，既有页面，也有可下载的图片。开放之前，打开该地址会看到翻页时钟样式的开放倒计时。开放后，有年度回顾可看的玩家会收到回顾已就绪的提示。",
						ja: "「2026 年の振り返り」が 12 月 1 日に「スコア」メニューで公開されます。PhiBot が記録したセーブデータから 1 年を振り返り、RKS の変化、伸びた譜面や初めてプレイした譜面、AP と FC、最大の伸びなどを、ページとダウンロードできる画像で確認できます。公開までは、そのアドレスにフリップ時計のカウントダウンが表示されます。公開後、振り返りがあるプレイヤーには、準備ができたことをお知らせします。",
						href: "/2026-recap",
					},
					{
						en: "The page deals your year as a deck of cards you can tap, swipe or throw. Going through it one card at a time builds a combo, and reaching the last card without breaking it earns a FULL COMBO, or an ALL PERFECT if you threw every card. On a phone, switch on Tilt to flick: the cards follow the way you hold the phone, and a quick turn throws the top card.",
						zh: "页面会把你的一年发成一叠卡牌，可以点击、滑动或甩出去。一张一张往下翻会累积连击，连击不断地翻到最后一张就能拿到 FULL COMBO，每一张都是甩出去的则是 ALL PERFECT。在手机上打开「晃动手机翻牌」后，卡牌会随手机的倾斜移动，快速转动手机就能甩出最上面的一张。",
						ja: "ページでは 1 年をカードの束として配り、タップ、スワイプ、または投げてめくれます。1 枚ずつ進めるとコンボがつながり、コンボを切らさずに最後のカードまで進むと FULL COMBO、すべてのカードを投げてめくると ALL PERFECT になります。スマートフォンで「傾けてめくる」をオンにすると、端末の傾きに合わせてカードが動き、端末をすばやく傾けるといちばん上のカードが飛びます。",
					},
					{
						en: "The deck ends with your PGTI, a player type with a family and a style. It is also on the image you can download.",
						zh: "卡牌的最后一张是你的 PGTI：一个带有家族和风格的玩家类型。可下载的图片上也会显示它。",
						ja: "最後のカードは、ファミリーとスタイル付きのプレイヤータイプ「PGTI」です。ダウンロードできる画像にも表示されます。",
					},
				],
			},
			{
				heading: { en: "Manual scores", zh: "手动录入成绩", ja: "手動スコア" },
				items: [
					{
						en: "Manual scores can import a records file: the CSV or JSON file from PhiBot's records download. A score replaces yours only when its accuracy is higher, and nothing is removed.",
						zh: "「手动录入成绩」可以导入成绩文件：使用 PhiBot 成绩下载得到的 CSV 或 JSON 文件。只有准确率更高时才会替换你现有的成绩，不会删除任何内容。",
						ja: "「手動スコア」で記録ファイルを読み込めるようになりました。PhiBot の記録ダウンロードで得た CSV または JSON ファイルを使います。精度が高いときだけ今のスコアを置き換え、何も削除しません。",
						href: "/me/manual",
					},
					{
						en: "Binding your Phigros account after using manual scores now keeps the B30 history recorded up to then.",
						zh: "使用手动成绩之后再绑定 Phigros 账号，此前记录的 B30 历史现在会保留。",
						ja: "手動スコアを使ったあとで Phigros アカウントを連携しても、それまでに記録された B30 の履歴が残るようになりました。",
					},
				],
			},
			{
				heading: { en: "Cards", zh: "成绩图", ja: "カード" },
				items: [
					{
						en: "The accuracy a card says you need for more RKS now follows the same rule as Targets and is rounded up, so reaching the number shown is always enough.",
						zh: "成绩图上显示的推分所需准确率现在与「推分目标」使用同一规则，并向上取整，达到所示数值就一定足够。",
						ja: "カードに表示される、RKS を上げるのに必要な精度が「目標」と同じルールで計算され、切り上げて表示されるようになりました。表示された値に届けば必ず足ります。",
					},
					{
						en: "A card drawn while one of its images was missing, such as the illustration of a brand-new song, is no longer kept. It is drawn again once the image is there, and until then its share preview shows a general image.",
						zh: "如果生成成绩图时有图片缺失（例如新曲的曲绘尚未就绪），这张成绩图不再被保留：图片就绪后会重新生成，在此之前分享预览显示通用图片。",
						ja: "画像が欠けた状態で描画されたカード（新曲のイラストがまだない場合など）は保存されなくなりました。画像がそろうと描き直され、それまで共有プレビューには汎用の画像が表示されます。",
					},
					{
						en: "Dates on cards use China time, Japanese share images use Japanese glyphs, and the three all-perfect charts of a B30 are chosen the same way every time, even when several are tied.",
						zh: "成绩图上的日期统一使用中国时间，日语分享图片使用日语字形，B30 中的三张 AP 谱面即使并列也每次按相同方式选出。",
						ja: "カードの日付は中国時間で表示され、日本語の共有画像は日本語の字形を使い、B30 の AP 3 譜面は同点でも毎回同じ方法で選ばれます。",
					},
				],
			},
			{
				heading: { en: "Chart browser", zh: "谱面一览", ja: "譜面ブラウザー" },
				items: [
					{
						en: "The Chart browser keeps its filters and sorting in the address, so a filtered list can be bookmarked or sent to someone.",
						zh: "「谱面一览」的筛选和排序现在保存在地址中，筛选后的列表可以收藏，也可以发给别人。",
						ja: "「譜面ブラウザー」の絞り込みと並べ替えがアドレスに残るようになり、絞り込んだ一覧をブックマークしたり、ほかの人に送ったりできます。",
						href: "/charts",
					},
				],
			},
			{
				heading: { en: "Signing in", zh: "登录", ja: "サインイン" },
				items: [
					{
						en: "When a page needs a sign-in and sends you to the home page, a small note there now tells you to sign in first.",
						zh: "打开需要登录的页面而被带回首页时，首页现在会弹出一条小提示，告诉你需要先登录。",
						ja: "サインインが必要なページを開いてホームに戻されたとき、先にサインインするよう小さなお知らせが表示されるようになりました。",
					},
				],
			},
			{
				heading: { en: "Speed", zh: "加载速度", ja: "表示速度" },
				items: [
					{
						en: "Pages load faster: the home, status, terms and privacy pages are served ready-made, the top bar no longer waits for your sign-in state, only the texts of your language are downloaded, and the Chinese web font arrives in small pieces.",
						zh: "页面加载更快：首页、运行状态、使用条款和隐私政策改为预先生成后直接提供，顶栏不再等待你的登录信息，只下载所用语言的文本，中文网页字体也改为分片加载。",
						ja: "ページの表示が速くなりました。ホーム、ステータス、利用規約、プライバシーポリシーは生成済みのページを配信し、上部バーはサインインの確認を待たず、使用中の言語のテキストだけを読み込み、中国語のウェブフォントは小さく分割して読み込みます。",
					},
				],
			},
			{
				heading: {
					en: "Reliability and safety",
					zh: "稳定与安全",
					ja: "安定性と安全性",
				},
				items: [
					{
						en: "If PhiBot cannot fully read a save, the refresh now stops with a clear message instead of showing partial scores.",
						zh: "如果 PhiBot 无法完整读取存档，刷新会停止并给出明确提示，而不是显示不完整的成绩。",
						ja: "セーブデータを完全に読み取れない場合、更新は一部だけのスコアを表示せず、分かりやすいメッセージとともに中止されます。",
					},
					{
						en: "The Status page keeps its last good data when its source cannot be reached, and says so once that data is five minutes old.",
						zh: "「运行状态」在数据源无法访问时保留最近一次的有效数据，数据超过五分钟后会提示暂时无法获取。",
						ja: "「ステータス」ページは、データ元に接続できないときも最後に取得できたデータを表示し続け、データが 5 分以上古くなるとその旨を表示します。",
						href: "/status",
					},
					{
						en: "Sign-in and sharing are stricter: a TapTap sign-in ends when its save is no longer the one bound to you, a share link works only while it is your current link, and repeated requests are rate limited.",
						zh: "登录与分享更严格：通过 TapTap 登录的会话，在其存档不再是你绑定的存档时会结束；分享链接只在它是你当前的链接时有效；重复请求会被限流。",
						ja: "サインインと共有を厳格にしました。TapTap でのサインインは、そのセーブデータが連携中のものでなくなると終了し、共有リンクは現在のリンクである間だけ有効で、繰り返しのリクエストにはレート制限がかかります。",
					},
					{
						en: "Guess the song, the chart preview and card loading now recover from a failed request instead of getting stuck, and pages left in a background tab stop refreshing until you return.",
						zh: "「猜曲绘」、谱面预览和成绩图加载在请求失败后可以恢复，不再卡住；放在后台标签页里的页面会暂停自动刷新，回到页面后再继续。",
						ja: "「曲あてクイズ」、譜面プレビュー、カードの読み込みは、リクエストが失敗しても止まったままにならず復帰します。バックグラウンドのタブにあるページは、戻ってくるまで自動更新を止めます。",
					},
				],
			},
			{
				heading: {
					en: "Terms and privacy",
					zh: "条款与隐私",
					ja: "利用規約とプライバシー",
				},
				items: [
					{
						en: "The terms now say that the site's data endpoints (the addresses under /api/) are internal: they serve PhiBot's own pages, are not offered to other software, and can change or be limited without notice. The RKS badge is the exception.",
						zh: "使用条款新增说明：网站的数据接口（/api/ 下的地址）是内部接口，只为 PhiBot 自己的页面服务，不对其他软件开放，可能随时更改或限流。RKS 徽章例外。",
						ja: "利用規約に、サイトのデータ用エンドポイント（/api/ 以下のアドレス）は内部用であることを明記しました。PhiBot 自身のページのためのもので、他のソフトウェアには提供しておらず、予告なく変更または制限されることがあります。RKS バッジは例外です。",
						href: "/tos",
					},
				],
			},
			{
				heading: {
					en: "Discord bot",
					zh: "Discord 机器人",
					ja: "Discord ボット",
				},
				items: [
					{
						en: "When a command fails, its error message is now visible only to the person who ran it.",
						zh: "命令执行失败时，错误信息现在只有执行命令的人能看到。",
						ja: "コマンドが失敗したとき、エラーメッセージはコマンドを実行した本人にだけ表示されるようになりました。",
					},
					{
						en: "Binding your account through the bot now also takes the site out of manual scores, so both show your real save.",
						zh: "通过机器人绑定账号后，网站也会退出手动成绩模式，两边都显示你的真实存档。",
						ja: "ボットでアカウントを連携すると、サイト側も手動スコアのモードを終了し、どちらも実際のセーブデータを表示するようになりました。",
					},
				],
			},
		],
	},
	{
		date: "2026-11-08",
		sections: [
			{
				heading: {
					en: "Chart profile",
					zh: "谱面标签画像",
					ja: "譜面プロフィール",
				},
				items: [
					{
						en: "Chart profile numbers are now RKS: each tag shows the RKS you would have if every chart played like the charts with that tag, next to your own RKS. The card, the player profile and its over-time table all use it.",
						zh: "谱面标签画像的数字现在都是 RKS：每个标签显示假如每张谱面都打得像带该标签的谱面那样时你会有的 RKS，并与你自己的 RKS 并列。成绩图、玩家画像以及「随时间变化」表都使用它。",
						ja: "譜面プロフィールの数値が RKS になりました。各タグには、すべての譜面をそのタグが付いた譜面と同じ調子でプレイできたとしたときの RKS が、あなた自身の RKS と並んで表示されます。カード、プレイヤープロフィール、推移の表のすべてで使われます。",
						href: "/profile",
					},
					{
						en: "The Chart tags page opens with a plain-words explanation and walks through turning a tag's effect into an RKS. Every tag's clip now lines up with its neighbours, whether or not the tag has a description.",
						zh: "谱面标签页开头新增简单说明，并逐步演示如何把标签的影响换算成 RKS。每个标签的短片现在都与相邻标签对齐，无论该标签有没有说明。",
						ja: "「譜面タグ」ページの冒頭にかんたんな説明を追加し、タグの効果を RKS に換算する手順を計算例で示すようにしました。各タグのクリップは、説明の有無にかかわらず隣のタグとそろって並びます。",
						href: "/tags",
					},
				],
			},
		],
	},
	{
		date: "2026-11-05",
		sections: [
			{
				heading: { en: "Japanese", zh: "日语", ja: "日本語" },
				items: [
					{
						en: "PhiBot is now available in Japanese: the whole site, the terms and privacy policy, and the cards. Pick 日本語 in the language switch, or open any page under /ja.",
						zh: "PhiBot 现已支持日语：整个网站、使用条款与隐私政策以及成绩图。在语言切换中选择「日本語」，或打开 /ja 下的任意页面即可。",
						ja: "PhiBot が日本語に対応しました。サイト全体、利用規約とプライバシーポリシー、そしてカードが対象です。言語切り替えで「日本語」を選ぶか、/ja 以下の任意のページを開いてください。",
					},
				],
			},
			{
				heading: { en: "Chart browser", zh: "谱面一览", ja: "譜面ブラウザー" },
				items: [
					{
						en: "A new Chart browser lists every scored chart in one table. Filter by level, constant range, chart tag or chapter, sort by notes, notes per second, BPM or length, and, signed in, by your own scores: not played, not FC'd or not AP'd yet.",
						zh: "新增「谱面一览」，在一张表中列出所有计分谱面。可按难度、定数范围、谱面标签或章节筛选，按物量、每秒物量、BPM 或时长排序；登录后还能按自己的成绩筛选：未游玩、尚未 FC 或尚未 AP。",
						ja: "新しい「譜面ブラウザー」では、スコア対象の全譜面を 1 つの表で確認できます。レベル、譜面定数の範囲、譜面タグ、章で絞り込み、ノーツ数、1 秒あたりのノーツ数、BPM、長さで並べ替えられます。サインインすると、自分のスコアで絞り込むこともできます（未プレイ、FC 未達成、AP 未達成）。",
						href: "/charts",
					},
				],
			},
			{
				heading: { en: "Chart preview", zh: "谱面预览", ja: "譜面プレビュー" },
				items: [
					{
						en: "A strip above the seek bar shows how hard each part of the chart is, with noise fields shaded behind it. Hardest 10 s jumps to the toughest stretch, weighing notes by type, chords and falling speed, with extra weight where noise fields are active.",
						zh: "进度条上方新增难度条，显示谱面各部分的难度，噪域出现的区间以底色标出。「最难 10 秒」会跳到最难的一段：按音符种类、多押和下落速度加权计算物量，噪域生效的区间额外加权。",
						ja: "シークバーの上に、譜面の各部分の難しさを示すバーが表示され、背景にノイズ領域が色付きで示されます。「最難の 10 秒」は最も難しい区間へジャンプします。ノーツの種類、同時押し、落下速度で重み付けし、ノイズ領域が有効な区間はさらに重くしています。",
						href: "/songs",
					},
				],
			},
			{
				heading: { en: "Scores", zh: "成绩", ja: "スコア" },
				items: [
					{
						en: "Targets has a new list of charts below your usual form: played charts where your accuracy is under what the rest of your charts predict for them, with the RKS that reaching it would add and the profile weaknesses each chart carries.",
						zh: "推分目标新增「低于你平时水平的谱面」：你玩过、准确率低于其余谱面对它的预期的谱面，并列出达到该水平可增加的 RKS，以及谱面带有的画像弱项。",
						ja: "「目標」に「普段の調子を下回っている譜面」の一覧を追加しました。プレイ済みの譜面のうち、ほかの譜面から予想される精度を下回っているものを対象に、その精度に届いたときに増える RKS と、各譜面が持つプロフィール上の弱点を表示します。",
						href: "/targets",
					},
					{
						en: "The Trend tab lists your milestones since PhiBot started keeping your save history: RKS steps every 0.25, your first AP and FC at each new level, AP and FC counts, and your best day.",
						zh: "走势页新增里程碑：自 PhiBot 开始保存你的存档历史以来，RKS 每提升 0.25、每个新难度的首个 AP 与 FC、AP 和 FC 数量，以及单日最大进步。",
						ja: "「推移」タブに、PhiBot がセーブデータの履歴を保存し始めてからのマイルストーンを追加しました。0.25 ごとの RKS の節目、新しいレベルごとの初 AP と初 FC、AP と FC の数、自己ベストの日が分かります。",
						href: "/trend",
					},
					{
						en: "The Profile tab shows your chart profile over time, worked out from your scores on earlier days, so you can see which weaknesses closed and which strengths grew.",
						zh: "玩家画像新增「随时间变化」，用你在之前日期的成绩重新计算画像，可以看到哪些弱项已经补上、哪些强项在增长。",
						ja: "「プロフィール」タブで、譜面プロフィールの時間変化を確認できます。過去の日のスコアから算出するので、どの弱点が克服され、どの強みが伸びたかが分かります。",
						href: "/profile",
					},
					{
						en: "Version changes now shows, for your save, which charts enter or leave your B30 between two versions, your played charts with a new constant, and your RKS under every version's constants.",
						zh: "版本变化页现在会针对你的存档显示：两个版本之间哪些谱面进入或移出你的 B30、你玩过且定数有调整的谱面，以及你在每个版本定数下的 RKS。",
						ja: "「バージョン間の変更」では、あなたのセーブデータについて、2 つのバージョン間で B30 に入った譜面と外れた譜面、譜面定数が変わったプレイ済みの譜面、各バージョンの譜面定数で計算した RKS を表示するようになりました。",
						href: "/versions",
					},
				],
			},
			{
				heading: {
					en: "Chart profile",
					zh: "谱面标签画像",
					ja: "譜面プロフィール",
				},
				items: [
					{
						en: "Each chart is now predicted from all your other charts at once: one curve over constant plus the effects of its tags. Your hardest charts count even with nothing else near their constant, a chart's own score never shapes its own prediction, and a 100% on an easy chart no longer reads as a weakness.",
						zh: "现在每张谱面的预期由你的其余谱面一次性算出：一条随定数变化的曲线，加上它所带标签的影响。最难的谱面即使附近没有同定数谱面也会计入，谱面自己的成绩不会影响它自己的预期，简单谱面上的 100% 也不再被当作弱项。",
						ja: "各譜面の予想を、ほかのすべての譜面からまとめて求めるようになりました。定数に沿った 1 本の曲線に、その譜面のタグの効果を加えたものです。いちばん難しい譜面も、近い定数の譜面がなくても数えられ、譜面自身のスコアが自分の予想に影響することはなく、易しい譜面での 100% が苦手として扱われることもなくなりました。",
						href: "/tags",
					},
					{
						en: "Tags with a small but steady net are listed after the others, dimmed. When every chart in the profile is 99.9%+, it uses your scores from the last day some were still under 99.9%; without score history it ranks tags by how hard those charts are, dimmed and without numbers.",
						zh: "净值很小但稳定的标签会排在其他标签之后，以变暗方式列出。当画像中的谱面全部在 99.9% 以上时，改用最后一次仍有谱面低于 99.9% 那天的成绩；没有成绩历史时，按这些谱面的难度为标签排序，变暗且不显示数值。",
						ja: "正味は小さいものの安定しているタグを、ほかのタグの後に薄く表示するようにしました。プロフィールの譜面がすべて 99.9% 以上のときは、まだ 99.9% 未満の譜面があった最後の日のスコアを使います。スコア履歴がない場合は、それらの譜面の難しさでタグを並べ、薄く表示して数値は出しません。",
						href: "/profile",
					},
					{
						en: "The chart tags page works one example through by hand: three real charts and two tags, from lost accuracy to the number on the card.",
						zh: "谱面标签页面新增计算示例：用三张真实谱面和两个标签，从准确率损失一步步算到成绩图上的数字。",
						ja: "譜面タグのページに計算例を追加しました。実在の 3 譜面とタグ 2 つで、失った精度からカードに出る数値までを 1 段階ずつ計算します。",
						href: "/tags",
					},
					{
						en: "Every tag on that page has a short clip from a chart players voted it onto, played by the chart preview. Each clip shows a part of that chart where the pattern appears: stairs, fixed lanes, jacks, holds, noise fields and so on.",
						zh: "该页面的每个标签都附有一段短片，取自玩家投给该标签的谱面，由谱面预览播放。每段短片都选自谱面中出现该配置的部分：楼梯、定轨、纵连、长条、噪域等。",
						ja: "そのページの各タグに、プレイヤーがそのタグに投票した譜面の短いクリップを付け、譜面プレビューで再生します。各クリップは、階段、固定レーン、縦連、ホールド、ノイズ領域など、その配置が現れる部分を流します。",
						href: "/tags",
					},
				],
			},
			{
				heading: { en: "Song pages", zh: "曲目页面", ja: "曲ページ" },
				items: [
					{
						en: "Similar charts stay within 1.0 of the chart's constant and weigh constant far more than before, and where players have voted tags on both charts, charts with the same tags come first.",
						zh: "「相似谱面」现在只列出定数相差 1.0 以内的谱面，定数的权重也比以前高得多；两张谱面都有玩家投票的标签时，标签相同的谱面排在前面。",
						ja: "「似た譜面」は譜面定数の差が 1.0 以内のものに限り、定数を以前よりずっと重く見るようにしました。両方の譜面にプレイヤーのタグ投票がある場合は、同じタグを持つ譜面が先に並びます。",
						href: "/songs",
					},
				],
			},
			{
				heading: {
					en: "Discord bot",
					zh: "Discord 机器人",
					ja: "Discord ボット",
				},
				items: [
					{
						en: "Add PhiBot to your own Discord account with Add to my apps on the home page: its commands then work in any server or DM, even where the bot is not a member.",
						zh: "在首页点击「添加到我的应用」，即可把 PhiBot 添加到你自己的 Discord 账号：之后在任何服务器或私信中都能使用它的命令，即使机器人不在该服务器中。",
						ja: "ホームページの「自分のアプリに追加」から、PhiBot を自分の Discord アカウントに追加できます。ボットが参加していないサーバーや DM でも、そのコマンドを使えます。",
						href: "/",
					},
					{
						en: "Every image the bot sends now matches the site: the same cards, plus the Progress and Targets images for the range, chapter and suggestion commands.",
						zh: "机器人发送的所有图片现在都与网站一致：相同的成绩图，以及用于范围、章节和推荐命令的完成度与推分目标图片。",
						ja: "ボットが送信するすべての画像がサイトと同じになりました。同じカードに加え、範囲、章、おすすめのコマンド用の進捗画像と目標画像も届きます。",
					},
				],
			},
		],
	},
	{
		date: "2026-11-04",
		sections: [
			{
				heading: {
					en: "Chart profile",
					zh: "谱面标签画像",
					ja: "譜面プロフィール",
				},
				items: [
					{
						en: "PhiBot now works out the chart profile on your B30 card itself. It uses the chart-tag votes on kyou.net.cn, copied once a day, so your scores are no longer sent to phib19.top for it.",
						zh: "B30 成绩图上的谱面标签画像现在由 PhiBot 自己计算，使用每天同步一次的 kyou.net.cn 谱面标签投票，计算时不再把你的成绩发送到 phib19.top。",
						ja: "譜面プロフィールを B30 カード上で PhiBot 自身が計算するようになりました。kyou.net.cn の譜面タグ投票を 1 日 1 回コピーして使うため、そのためにスコアが phib19.top へ送信されることはなくなりました。",
						href: "/tags",
					},
					{
						en: "Each number compares the accuracy you lose on charts with that tag, to goods and bads alike, with your other charts of the same constant, counting charts from 0.25 under your B27 floor upward: +0.30 is about half as much lost, −0.30 about twice. Tags are credited jointly, so one that only rides along with another gets no credit of its own, and a listing needs its sign to hold in 90% of resamples; the profile page marks those under 98% as leaning. Nets under ±0.05 are dimmed as slight, and the card lists your top 3 each way.",
						zh: "每个数值把带该标签的谱面上你损失的准确率（Good 与 Bad 都算）与自己同定数的谱面相比，样本从 B27 下限减 0.25 起、没有上限：+0.30 约为损失减半，−0.30 约为两倍。标签同时归因，只跟着别的标签出现的标签不会单独得分；列出需要在重抽中 90% 保持同号，玩家画像会把不足 98% 的标为「倾向」。净值小于 ±0.05 的标记为「略」并变暗，成绩图各列出前 3 个。",
						ja: "各数値は、そのタグを持つ譜面で失う精度（goods と bads をまとめたもの）を、同じ譜面定数の他の譜面と比べたものです。B27 の下限から 0.25 下の譜面以上を対象に数えます。+0.30 は失う精度が約半分、−0.30 は約 2 倍を意味します。タグは共同でクレジットされるため、他のタグに付随して現れるだけのタグには単独のクレジットはなく、一覧に載るには再標本化の 90% で符号が保たれる必要があります。98% 未満のものはプロフィールページで「傾向あり」と表示されます。差が ±0.05 未満のものは「わずか」として薄く表示され、カードには上位 3 件ずつが載ります。",
						href: "/tags",
					},
					{
						en: "The chart tags page now shows the formula and how to read the numbers, above the tag glossary.",
						zh: "谱面标签页面在标签说明上方新增了计算公式和数值解读。",
						ja: "譜面タグのページに、タグ用語集の上に計算式と数値の読み方を表示するようにしました。",
						href: "/tags",
					},
				],
			},
			{
				heading: {
					en: "Player profile",
					zh: "玩家画像",
					ja: "プレイヤープロフィール",
				},
				items: [
					{
						en: "A new Profile tab under your cards: your B30 card as text, with every chart tag, its average, its net and how stably it holds, and the charts counted for it with their acc, expected acc and gap.",
						zh: "成绩图下新增「画像」标签页：文字版 B30 成绩图，列出全部谱面标签的平均、净值与稳定度，以及计入每个标签的谱面和它们的准确率、预期准确率与差值。",
						ja: "カードの下に新しい「プロフィール」タブを追加しました。B30 カードをテキストで表示し、すべての譜面タグについて、その平均、差分、安定度、集計対象の譜面と各譜面の精度、期待精度、差を確認できます。",
						href: "/profile",
					},
				],
			},
		],
	},
	{
		date: "2026-11-03",
		sections: [
			{
				heading: { en: "Chart preview", zh: "谱面预览", ja: "譜面プレビュー" },
				items: [
					{
						en: "Every song page can play its charts: notes, judge lines, hit effects and noise fields, drawn in your browser from the game's own chart file and kept in time with the music.",
						zh: "每首曲目的页面现在都能播放谱面：音符、判定线、打击特效和噪域都由浏览器根据游戏自己的谱面文件实时绘制，并与音乐保持同步。",
						ja: "すべての曲ページで譜面を再生できます。ノーツ、判定線、ヒットエフェクト、ノイズ領域を、ゲーム本来の譜面ファイルからブラウザ上で描画し、音楽に合わせて動かします。",
						href: "/songs",
					},
					{
						en: "Pick any version PhiBot keeps: the current chart, older charts from earlier Phigros versions, removed charts such as Destination, and April Fools specials.",
						zh: "可以选择 PhiBot 保存的任意版本：当前谱面、旧版 Phigros 中的谱面、Destination 等已移除的谱面，以及愚人节特别谱面。",
						ja: "PhiBot が保管している任意のバージョンを選べます。現行の譜面、過去の Phigros バージョンの旧譜面、Destination のような削除済みの譜面、エイプリルフールの特別譜面です。",
						href: "/songs",
					},
					{
						en: "Set the playback speed from 0.5× to 1.5×, and open Settings to set the hit sound volume for taps, drags and flicks separately, pick a note size, turn noise fields on or off, and switch on Color chords to give each close or larger chord its own glow color.",
						zh: "可以把播放速度设为 0.5× 至 1.5×；在「设置」里分别调节 Tap、Drag、Flick 的打击音音量、选择音符大小、开关噪域，并开启「多押分色」，让相邻或三押以上的多押各用不同颜色的光晕。",
						ja: "再生速度を 0.5× から 1.5× まで変更できます。「設定」では、タップ、ドラッグ、フリックのヒット音量を個別に調整し、ノーツのサイズを選び、ノイズ領域のオン・オフを切り替えられます。「同時押しの色分け」をオンにすると、近い同時押しや大きな同時押しごとに異なる色で光ります。",
						href: "/songs",
					},
					{
						en: "The corner of the stage names the song, the difficulty and its chart constant, in the preview and in any video you download.",
						zh: "画面角落会显示曲名、难度和定数，预览和下载的视频里都有。",
						ja: "ステージの隅に曲名、難易度、譜面定数を表示します。プレビューでも、ダウンロードした動画でも同じです。",
						href: "/songs",
					},
					{
						en: "The preview stays light on phones and older machines: it draws only the notes that can be on screen, lowers its resolution when frames run late, and stops drawing while it is scrolled out of view.",
						zh: "预览在手机和较旧的设备上也很轻量：只绘制可能出现在屏幕上的音符，掉帧时自动降低分辨率，滚出视野时暂停绘制。",
						ja: "スマートフォンや古い端末でも軽快に動きます。画面に入りうるノーツだけを描画し、フレームが遅れると解像度を下げ、画面外にスクロールすると描画を止めます。",
						href: "/songs",
					},
					{
						en: "Download video saves the chart as a 1080p 60 fps MP4 with its music and hit sounds, marked Rendered by PhiBot.",
						zh: "「下载视频」会把谱面保存为带音乐和打击音的 1080p 60 帧 MP4，角落带有 Rendered by PhiBot 字样。",
						ja: "「動画をダウンロード」で、譜面を音楽とヒット音付きの 1080p 60 fps の MP4 として保存できます。「Rendered by PhiBot」の表記が入ります。",
						href: "/songs",
					},
				],
			},
			{
				heading: { en: "Search", zh: "搜索", ja: "検索" },
				items: [
					{
						en: "Search from any page: press Ctrl K (⌘K on a Mac) or the Search button in the top bar to find a song by title, nickname or composer, or jump to any page.",
						zh: "在任何页面都能搜索：按 Ctrl K（Mac 上为 ⌘K）或点击顶栏的「搜索」，即可按曲名、别名或曲师查找曲目，或跳转到任意页面。",
						ja: "どのページからでも検索できます。Ctrl K（Mac では ⌘K）か上部バーの検索ボタンで、曲名、別名、作曲者から曲を探したり、任意のページへ移動したりできます。",
					},
				],
			},
			{
				heading: { en: "Song pages", zh: "曲目页面", ja: "曲ページ" },
				items: [
					{
						en: "Your scores now show each chart's accuracy over time, drawn from your save history.",
						zh: "「你的成绩」现在会显示每张谱面准确率随时间的变化，数据来自你的存档记录。",
						ja: "スコアに、セーブデータの履歴から描いた各譜面の精度の推移を表示するようにしました。",
						href: "/songs",
					},
					{
						en: "Accuracy and rank draws where each accuracy places on a chart, and how many places your next 0.25%, 0.5% or 1% would gain.",
						zh: "「准确率与排名」显示各准确率在谱面上的排名，以及再提升 0.25%、0.5% 或 1% 能前进多少名。",
						ja: "「精度と順位」では、各精度が譜面上で何位にあたるか、次の 0.25%、0.5%、1% で何位上がるかを分布で示します。",
						href: "/songs",
					},
					{
						en: "Similar charts lists charts close in constant, note density, note mix and BPM.",
						zh: "「相似谱面」列出定数、物量密度、音符构成和 BPM 相近的谱面。",
						ja: "「似た譜面」では、譜面定数、ノーツ密度、ノーツ構成、BPM が近い譜面を一覧にします。",
						href: "/songs",
					},
					{
						en: "In Files links a song to its chapter in the Collection and to its PVs.",
						zh: "「相关资源」把曲目链接到收藏品中的章节和相关 PV。",
						ja: "「ファイル」から、曲を「コレクション」の該当章と PV にリンクします。",
						href: "/songs",
					},
					{
						en: "In Files also plays the song's music and lets you download its illustration in full, small and blurred sizes, any per-level art, and the chart JSON and Phira pack of every version.",
						zh: "「相关资源」还可以试听曲目音乐，并下载原图、小图和模糊图曲绘、各难度的专属曲绘，以及每个版本的谱面 JSON 与 Phira 谱面包。",
						ja: "「ファイル」では、曲の音楽の再生や、イラストのフルサイズ・小サイズ・ぼかし版、各レベルのイラスト、全バージョンの譜面 JSON と Phira パックのダウンロードもできます。",
						href: "/songs",
					},
				],
			},
			{
				heading: { en: "Scores", zh: "成绩", ja: "スコア" },
				items: [
					{
						en: "Compare players can put you against your past self: pick a day from your save history.",
						zh: "「玩家对比」可以与过去的自己对比：从存档记录中选一天即可。",
						ja: "「プレイヤー比較」で、過去の自分と比べられるようになりました。セーブデータの履歴から日付を選びます。",
						href: "/compare",
					},
					{
						en: "Progress and Targets can be saved as images to share.",
						zh: "「完成度」和「推分目标」可以保存为图片分享。",
						ja: "「進捗」と「目標」を画像として保存し、共有できます。",
						href: "/progress",
					},
					{
						en: "Targets suggests charts you have not played that look like the hardest ones you have AP'd.",
						zh: "「推分目标」会推荐你还没玩过、与你 AP 过的最难谱面相似的谱面。",
						ja: "「目標」では、あなたが AP した最難関の譜面に似た、未プレイの譜面を提案します。",
						href: "/targets",
					},
				],
			},
			{
				heading: {
					en: "Version changes",
					zh: "版本变化",
					ja: "バージョン変更",
				},
				items: [
					{
						en: "A new page under Files compares two Phigros versions: songs added and removed, constant changes and release notes. Signed in, it shows your RKS under each version's constants.",
						zh: "「资源」下新增页面，可对比两个 Phigros 版本：新增和移除的曲目、定数调整以及更新说明。登录后还会显示你在两个版本定数下的 RKS。",
						ja: "「ファイル」の下に、2 つの Phigros バージョンを比較する新しいページを追加しました。追加・削除された曲、譜面定数の変更、リリースノートを確認できます。サインインすると、各バージョンの譜面定数での RKS も表示されます。",
						href: "/versions",
					},
				],
			},
		],
	},
	{
		date: "2026-10-31",
		sections: [
			{
				heading: { en: "Navigation", zh: "导航", ja: "ナビゲーション" },
				items: [
					{
						en: "The top bar now has three menus: Tools, Scores and Files. Hover over one, or click it, to see its pages. Your avatar opens your Account.",
						zh: "顶栏改为三个菜单：工具、成绩和资源。将鼠标移到菜单上或点击即可看到其中的页面。点击头像即可打开账号页面。",
						ja: "上部バーが「ツール」「スコア」「ファイル」の 3 つのメニューになりました。ホバーかクリックでページが表示されます。アバターから「アカウント」を開けます。",
					},
					{
						en: "Simulation, Targets and Tags moved from the Cards tabs to Tools, next to Score control, Nicknames, Phira and Guess the song.",
						zh: "曲目模拟、推分目标和谱面标签从成绩图标签移到了「工具」，与分数计算器、曲目别名、Phira 和猜曲绘放在一起。",
						ja: "シミュレーション、目標、タグを、カードのタブから「ツール」へ移しました。スコア調整、別名、Phira、曲あてクイズと並んでいます。",
						href: "/simulate",
					},
				],
			},
			{
				heading: { en: "Song pages", zh: "曲目页面", ja: "曲ページ" },
				items: [
					{
						en: "Every song has its own page: illustration, composer, illustrator, chapter, BPM, and each chart's constant, note count, note types and charter. Signed in, you also see your score and rank on each chart.",
						zh: "每首曲目都有了自己的页面：曲绘、曲师、画师、章节、BPM，以及每张谱面的定数、物量、音符类型和谱师。登录后还能看到你在每张谱面上的成绩与排名。",
						ja: "すべての曲に専用ページができました。イラスト、作曲者、イラストレーター、章、BPM、各譜面の譜面定数、ノーツ数、ノーツの種類、譜面制作者を掲載します。サインインすると、各譜面での自分のスコアと順位も表示されます。",
						href: "/songs",
					},
					{
						en: "Chart versions lists how each chart changed across older Phigros versions. Pick two versions to compare note counts, note types, judge lines and notes per second, second by second.",
						zh: "「谱面版本」列出每张谱面在旧版 Phigros 中的变化。选择两个版本，即可对比物量、音符类型、判定线数量，以及逐秒的音符密度。",
						ja: "「譜面バージョン」では、過去の Phigros バージョンで各譜面がどう変わったかを一覧にします。2 つのバージョンを選ぶと、ノーツ数、ノーツの種類、判定線、1 秒あたりのノーツ数を 1 秒ごとに比較できます。",
					},
					{
						en: "Search results on Nicknames link to the song page, and the song page opens Phira with that song already picked.",
						zh: "曲目别名的搜索结果会链接到曲目页面，曲目页面可直接打开已选好该曲目的 Phira 页面。",
						ja: "「別名」の検索結果から曲ページへ移動でき、曲ページからはその曲を選択済みの状態で Phira を開けます。",
						href: "/songs",
					},
				],
			},
			{
				heading: {
					en: "New Cards tabs",
					zh: "成绩图新标签",
					ja: "新しいカードタブ",
				},
				items: [
					{
						en: "Targets lists the accuracy each chart needs to push your RKS up to the next step, with filters by level. Each song links to its song page.",
						zh: "「推分目标」列出每张谱面把 RKS 推到下一档所需的准确率，可按难度筛选，点击曲名即可打开曲目页面。",
						ja: "「目標」は、RKS を次の段階に上げるために各譜面で必要な精度を一覧にします。レベルで絞り込みでき、各曲は曲ページにリンクしています。",
						href: "/targets",
					},
					{
						en: "Progress shows how many charts you have cleared, full combo'd and All Perfect'd, by difficulty and constant. Pick a cell to list its charts.",
						zh: "「完成度」按难度和定数显示通关、Full Combo 和 All Perfect 的谱面数量，点击格子即可列出其中的谱面。",
						ja: "「進捗」は、クリア、フルコンボ、All Perfect した譜面の数を、難易度と譜面定数ごとに示します。マスを選ぶと、その譜面を一覧できます。",
						href: "/progress",
					},
					{
						en: "Trend draws your RKS over time and lists the scores that went up, newest first.",
						zh: "「走势」绘制 RKS 随时间的变化，并按时间倒序列出提升过的成绩。",
						ja: "「推移」は RKS の時間変化を描き、上がったスコアを新しい順に一覧にします。",
						href: "/trend",
					},
					{
						en: "More now has Download scores: every chart you have played, as CSV or JSON.",
						zh: "「更多」菜单新增「下载成绩」：以 CSV 或 JSON 导出你玩过的所有谱面。",
						ja: "「その他」に「スコアをダウンロード」を追加しました。プレイ済みの全譜面を CSV または JSON で保存できます。",
						href: "/me",
					},
				],
			},
			{
				heading: { en: "Sharing", zh: "分享", ja: "共有" },
				items: [
					{
						en: "Compare players puts two players side by side: RKS, clears by difficulty, best 30 and every chart both have played. A player can be compared only after turning on Allow compare in their Share link menu; it is off by default.",
						zh: "「玩家对比」可并排查看两位玩家：RKS、各难度通关、Best 30，以及两人都玩过的每张谱面。玩家需在「分享链接」菜单中打开「允许对比」才能被对比，默认关闭。",
						ja: "「プレイヤー比較」では、2 人のプレイヤーを並べて、RKS、難易度別のクリア数、ベスト 30、2 人が共にプレイした全譜面を比べられます。比較できるのは、相手が共有リンクのメニューで「比較を許可」をオンにしている場合のみで、初期設定ではオフです。",
						href: "/compare",
					},
					{
						en: "The Share link menu has an RKS badge for GitHub profiles and forum signatures, in six styles, with Markdown and HTML to copy.",
						zh: "「分享链接」菜单新增 RKS 徽章，可用于 GitHub 主页和论坛签名，提供六种样式，可复制 Markdown 或 HTML。",
						ja: "共有リンクのメニューに、GitHub プロフィールやフォーラムの署名向けの RKS バッジを追加しました。6 種類のスタイルがあり、Markdown と HTML をコピーできます。",
						href: "/me",
					},
				],
			},
			{
				heading: { en: "Guess the song", zh: "猜曲绘", ja: "曲あてクイズ" },
				items: [
					{
						en: "A daily puzzle: name the song from a close-up of its illustration, blurred, recoloured and inverted. Each wrong guess zooms out and clears it up. Practice puzzles never run out.",
						zh: "每日一题：从经过模糊、变色和反色处理的曲绘特写中猜出曲目。每猜错一次，画面就会拉远并变得更清晰。练习题可以无限游玩。",
						ja: "毎日出題されるパズルです。ぼかし、色替え、反転したイラストのアップから曲名を当てます。不正解のたびにズームアウトして、見やすくなります。練習問題は無限に遊べます。",
						href: "/guess",
					},
					{
						en: "A timer runs from Start, and signed-in players can join the daily leaderboard, ranked by fewest tries, then fastest time.",
						zh: "按下「开始」后开始计时；登录后可加入每日排行榜，先比尝试次数，再比用时。",
						ja: "「スタート」からタイマーが動き、サインイン済みのプレイヤーは日替わりランキングに参加できます。順位は、挑戦回数が少ない順、次にタイムが速い順です。",
						href: "/guess",
					},
				],
			},
			{
				heading: {
					en: "Terms and privacy",
					zh: "条款与隐私",
					ja: "利用規約とプライバシー",
				},
				items: [
					{
						en: "Every section of the terms and the privacy policy now starts with a one-line TL;DR. Both pages cover comparing, the badge, score downloads and the Guess the song leaderboard.",
						zh: "使用条款和隐私政策的每一节开头都新增了一句话总结。两份文件都已加入对比、徽章、成绩下载和猜曲绘排行榜的说明。",
						ja: "利用規約とプライバシーポリシーのすべての節が、1 行の TL;DR から始まるようになりました。どちらのページも、比較、バッジ、スコアのダウンロード、曲あてクイズのランキングについて説明しています。",
						href: "/privacy",
					},
				],
			},
		],
	},
	{
		date: "2026-10-28",
		sections: [
			{
				heading: {
					en: "Multiplayer server",
					zh: "多人游戏服务器",
					ja: "マルチプレイサーバー",
				},
				items: [
					{
						en: "The new Multiplayer server page shows whether PhiBot's Phira server is online, how many players and rooms there are, and who is in each room. It updates every 15 seconds; open it from the Phira page.",
						zh: "新的「多人游戏服务器」页面会显示 PhiBot 的 Phira 服务器是否在线、在线玩家与房间数量，以及每个房间里的玩家，每 15 秒更新一次。可从 Phira 页面进入。",
						ja: "新しい「マルチプレイサーバー」ページでは、PhiBot の Phira サーバーがオンラインか、プレイヤー数とルーム数、各ルームの参加者を確認できます。15 秒ごとに更新されます。Phira ページから開けます。",
						href: "/phira-mp",
					},
					{
						en: "Status now tracks the multiplayer server too: uptime, latency, players, rooms, CPU and memory.",
						zh: "运行状态页新增多人游戏服务器：可用率、延迟、玩家、房间、CPU 和内存。",
						ja: "「ステータス」でもマルチプレイサーバーを監視するようになりました。稼働時間、レイテンシ、プレイヤー数、ルーム数、CPU、メモリを確認できます。",
						href: "/status",
					},
				],
			},
		],
	},
	{
		date: "2026-10-27",
		sections: [
			{
				heading: { en: "New look", zh: "新外观", ja: "新デザイン" },
				items: [
					{
						en: "Checkout PhiBot's New homepage!",
						zh: "PhiBot 首页焕然一新！",
						ja: "PhiBot の新しいホームページをご覧ください。",
						href: "/",
					},
				],
			},
			{
				heading: { en: "Move save", zh: "迁移存档", ja: "セーブデータの移行" },
				items: [
					{
						en: "After a copy, Move save offers to bind the To account, so your cards and /b30 in Discord use the copied save.",
						zh: "复制完成后，「迁移存档」会询问是否绑定目标账号，之后成绩图和 Discord 里的 /b30 都会使用复制过去的存档。",
						ja: "コピーのあと、「セーブデータの移行」で To のアカウントを連携するか尋ねるようになりました。これで、カードや Discord の /b30 がコピーしたセーブデータを使います。",
						href: "/account/migrate",
					},
					{
						en: "If you sign in to PhiBot with TapTap, the offer tells you which TapTap account to sign in with afterwards.",
						zh: "如果你用 TapTap 登录 PhiBot，绑定提示会说明之后应使用哪个 TapTap 账号登录。",
						ja: "PhiBot に TapTap でサインインしている場合は、そのあとどの TapTap アカウントでサインインするかを案内します。",
					},
				],
			},
			{
				heading: { en: "Fixes", zh: "修复", ja: "修正" },
				items: [
					{
						en: "If TapTap fails while you switch to another account, the account you had stays bound, with its save.",
						zh: "切换到其他账号时若 TapTap 出错，原来绑定的账号及其存档都会保留。",
						ja: "別のアカウントへの切り替え中に TapTap が失敗しても、それまでのアカウントがセーブデータごと連携されたままになります。",
					},
					{
						en: "Switching the language changes the whole page at once, instead of the buttons first and the rest a moment later.",
						zh: "切换语言时整个页面会同时切换，不再先切换按钮、稍后才切换其余内容。",
						ja: "言語を切り替えると、ボタンが先に変わって残りが少し遅れる、ということがなく、ページ全体が一度に切り替わります。",
					},
					{
						en: "A failed TapTap request shows a message in your language instead of a raw code such as bind_failed.",
						zh: "TapTap 请求失败时会显示对应语言的提示，不再显示 bind_failed 之类的原始代码。",
						ja: "TapTap のリクエストが失敗したとき、bind_failed のような生のコードではなく、お使いの言語のメッセージを表示します。",
					},
				],
			},
		],
	},
	{
		date: "2026-10-25",
		sections: [
			{
				heading: {
					en: "Story timeline",
					zh: "剧情时间线",
					ja: "ストーリー年表",
				},
				items: [
					{
						en: "Files has a new Timeline tab: Phigros' story laid out by in-game date on a track you scroll sideways, with artwork for each era and a story map that shows every thread at once.",
						zh: "资源页新增「剧情」标签：按游戏内日期横向排列 Phigros 的剧情，每个纪元都有专属插图，剧情地图可一次纵览所有剧情线。",
						ja: "「ファイル」に新しい「年表」タブを追加しました。Phigros のストーリーをゲーム内の日付順に、横にスクロールするトラック上へ並べています。各時代のアートワークと、すべての筋を一度に見渡せるストーリーマップがあります。",
						href: "/files?view=timeline",
					},
					{
						en: "Zoom the cards from brief titles to full notes, zoom the story map up to 16×, and jump straight to any era.",
						zh: "事件卡片可在简要标题与完整注释之间缩放，剧情地图最多可放大 16 倍，也可以直接跳到任意纪元。",
						ja: "カードの表示を短い見出しから詳しいメモまで切り替えたり、ストーリーマップを最大 16× まで拡大したり、任意の時代へ直接ジャンプしたりできます。",
						href: "/files?view=timeline",
					},
					{
						en: "Events come from the Collection and from every page of the Limbo Wiki, each linked to the wiki pages behind it. Notes mark where the wiki adds to, backs up or contradicts an event, including deathMark's Q&A answers.",
						zh: "事件取自收藏品与林泊百科的全部页面，并链接到对应的百科页面。注释会标出百科对事件的补充、佐证或矛盾之处，也收录了 deathMark 的答疑。",
						ja: "出来事は「コレクション」と Limbo Wiki の全ページから集めており、それぞれ元になった Wiki のページにリンクしています。Wiki が出来事を補足、裏付け、または矛盾する箇所には、deathMark の Q&A の回答を含めてメモを付けています。",
						href: "/files?view=timeline",
					},
					{
						en: "The Eras, Threads and Chapters tabs list the story by period, by story thread and by chapter.",
						zh: "「纪元」「剧情线」「章节」标签分别按时期、剧情线与章节整理剧情。",
						ja: "「時代」「筋」「章」タブでは、時期別、ストーリーの筋別、章別にストーリーを一覧できます。",
						href: "/files?view=timeline&tab=eras",
					},
					{
						en: "Setting is a glossary of the Tower's places, peoples, groups, whims and ideas, each with the events that mention it: 190 official entries, plus over 3,000 from the community.",
						zh: "「设定」是像素塔的地点、族群、组织、异想与概念词典，每个条目都列出提到它的事件：190 条官方条目，另有 3,000 多条社区设定。",
						ja: "「世界観」は、塔の場所、民族、集団、気まぐれ、概念の用語集で、それぞれに言及する出来事を併記しています。公式の 190 項目に加えて、コミュニティの 3,000 項目以上を収録しています。",
						href: "/files?view=timeline&tab=setting",
					},
					{
						en: "Fan-written lore stays hidden until you choose Show community lore.",
						zh: "社区创作的设定默认隐藏，点击「显示社区设定」即可查看。",
						ja: "ファンが書いた設定は、「コミュニティ設定を表示」を選ぶまで表示されません。",
						href: "/files?view=timeline&community=1",
					},
				],
			},
			{
				heading: { en: "Account", zh: "账号", ja: "アカウント" },
				items: [
					{
						en: "Unbind now sits on the Account page, next to your sessionToken.",
						zh: "「解绑」按钮移至账号页面，位于 sessionToken 旁边。",
						ja: "「連携解除」を「アカウント」ページの sessionToken の隣に移しました。",
						href: "/account",
					},
					{
						en: "When TapTap rate limits PhiBot, sign-in and save errors now say so and suggest waiting a few minutes.",
						zh: "TapTap 对 PhiBot 限流时，登录与存档相关的报错会明确说明，并建议等几分钟再试。",
						ja: "TapTap が PhiBot をレート制限したとき、サインインやセーブデータのエラーでそのことを伝え、数分待つよう案内するようになりました。",
					},
				],
			},
			{
				heading: { en: "Fixes", zh: "修复", ja: "修正" },
				items: [
					{
						en: "Long pages have a Back to top button in the corner.",
						zh: "较长的页面右下角会出现「回到顶部」按钮。",
						ja: "長いページの隅に「トップへ戻る」ボタンを追加しました。",
					},
					{
						en: "Files and PV show a loading placeholder as soon as you click, instead of waiting on the old page.",
						zh: "点击资源或 PV 后会立即显示加载占位，不再停留在原页面等待。",
						ja: "「ファイル」と PV は、クリックするとすぐに読み込み中の表示が出て、古いページを待たずに済みます。",
						href: "/files",
					},
					{
						en: "The Phira page shows a spinner while it is still looking for a song's Legacy, SP and older charts.",
						zh: "Phira 页面在查找曲目的 Legacy、SP 谱面与旧版本时会显示加载提示。",
						ja: "Phira ページは、曲の Legacy、SP、旧バージョンの譜面を探している間、スピナーを表示します。",
						href: "/phira",
					},
				],
			},
		],
	},
	{
		date: "2026-10-22",
		sections: [
			{
				heading: { en: "Move save", zh: "迁移存档", ja: "セーブデータの移行" },
				items: [
					{
						en: "Move save, on the Account page, copies a Phigros cloud save from one TapTap account to another, on the CN or Global server. Sign in to each account by QR code, login link or sessionToken, then check both saves side by side before the copy. The From save is only read.",
						zh: "账号页面新增「迁移存档」：把一个 TapTap 账号的 Phigros 云存档复制到另一个账号，国服或国际服都可以。两个账号都可以用二维码、登录链接或 sessionToken 登录，复制前会并排核对两边的存档。来源存档只会被读取。",
						ja: "「アカウント」ページの「セーブデータの移行」は、Phigros のクラウドセーブデータを、CN サーバーまたは Global サーバー上のある TapTap アカウントから別の TapTap アカウントへコピーします。それぞれのアカウントに QR コード、ログインリンク、sessionToken のいずれかでサインインし、コピー前に 2 つのセーブデータを並べて確認します。From 側のセーブデータは読み取るだけです。",
						href: "/account/migrate",
					},
					{
						en: "When you sign in to TapTap by QR code, Copy link copies the login link so you can open it on another device, and Open login link opens it in a new tab.",
						zh: "用 TapTap 二维码登录时，可以点击「复制链接」复制登录链接，在其他设备上打开；「打开登录链接」会在新标签页中打开。",
						ja: "TapTap に QR コードでサインインするとき、「リンクをコピー」でログインリンクをコピーして別の端末で開け、「ログインリンクを開く」で新しいタブに開けます。",
					},
				],
			},
		],
	},
	{
		date: "2026-10-17",
		sections: [
			{
				heading: {
					en: "From older versions",
					zh: "旧版本内容",
					ja: "旧バージョンから",
				},
				items: [
					{
						en: "Pick a game version on the Phira page to download a song's charts as they were then: 289 older charts of 89 songs, from 1.2.0 on, each with the music of its version. Legacy charts stay listed whichever version you pick.",
						zh: "在 Phira 页面选择游戏版本，即可下载曲目当时的谱面：共 89 首曲目的 289 张旧版谱面，最早来自 1.2.0，每张都附带对应版本的音乐。无论选择哪个版本，Legacy 谱面都会显示。",
						ja: "Phira ページでゲームのバージョンを選ぶと、当時の譜面をダウンロードできます。1.2.0 以降の 89 曲、289 の旧譜面が対象で、それぞれ当時のバージョンの音楽が付いています。Legacy 譜面は、どのバージョンを選んでも一覧に残ります。",
						href: "/phira",
					},
					{
						en: "Files has an Old versions tab with every older chart and its pack.",
						zh: "资源页新增「旧版本」标签，收录所有旧版谱面及谱面包。",
						ja: "「ファイル」に「旧バージョン」タブを追加しました。すべての旧譜面とそのパックを収録しています。",
						href: "/files",
					},
					{
						en: "Christmas (from 1.2.4) and HAZARD's April Fools chart join the 4/1 charts.",
						zh: "4/1 特别谱面新增 Christmas（来自 1.2.4）与 HAZARD 的愚人节谱面。",
						ja: "クリスマス（1.2.4 から）と HAZARD のエイプリルフール譜面が 4/1 譜面に加わりました。",
						href: "/phira",
					},
					{
						en: "Winter ↑cube↓ BND now comes with the joke music it was charted to.",
						zh: "Winter ↑cube↓ 的 BND 谱面现在附带其原本的恶搞音乐。",
						ja: "Winter ↑cube↓ BND に、譜面制作時に使われたネタ音源が付くようになりました。",
						href: "/phira",
					},
					{
						en: "Destination, Anomaly and テリトリーバトル, songs the game has since removed: a Phira pack for every difficulty, plus the music, illustration and charts, from the last version that had them.",
						zh: "收录游戏已移除的曲目 Destination、Anomaly 与 テリトリーバトル：每个难度的 Phira 谱面包，以及音乐、曲绘与谱面，取自最后收录它们的版本。",
						ja: "その後ゲームから削除された曲、Destination、Anomaly、テリトリーバトルを、最後に収録していたバージョンの音楽、イラスト、譜面とともに追加しました。全難易度分の Phira パックがあります。",
						href: "/phira",
					},
					{
						en: "The 24 Legacy charts removed in 2.4.1, and hidden charts from early versions: Dead Soul, Rubbish Sorting, もぺもぺ and Wavetapper SP, 混乱-Confusion AT and Winter ↑cube↓ BND. Each pack carries the music it was charted to.",
						zh: "收录 2.4.1 移除的 24 张 Legacy 谱面，以及早期版本的隐藏谱面：Dead Soul、Rubbish Sorting、もぺもぺ 与 Wavetapper 的 SP，混乱-Confusion 的 AT，以及 Winter ↑cube↓ 的 BND。每个谱面包都附带写谱时所用的音乐。",
						ja: "2.4.1 で削除された 24 の Legacy 譜面と、初期バージョンの隠し譜面：Dead Soul、Rubbish Sorting、もぺもぺ、Wavetapper SP、混乱-Confusion AT、Winter ↑cube↓ BND。各パックには、譜面制作時の音楽が含まれます。",
						href: "/phira",
					},
					{
						en: "The Phira page marks each one with the version it comes from, and Files has a new Removed tab.",
						zh: "Phira 页面会注明每张谱面来自哪个版本，资源页也新增了「已移除」标签。",
						ja: "Phira ページでは、それぞれに収録元のバージョンを表示し、「ファイル」には新しい「削除済み」タブがあります。",
						href: "/files",
					},
				],
			},
			{
				heading: { en: "Sharing", zh: "分享", ja: "共有" },
				items: [
					{
						en: "A link to any PhiBot page now shows a preview image for that page, and a shared card's link previews that player's card.",
						zh: "分享任意 PhiBot 页面链接时都会显示该页面的预览图，分享的成绩图链接会预览该玩家的成绩图。",
						ja: "PhiBot の任意のページへのリンクにそのページのプレビュー画像が表示され、共有されたカードのリンクにはそのプレイヤーのカードがプレビューされます。",
					},
				],
			},
			{
				heading: { en: "Files", zh: "资源", ja: "ファイル" },
				items: [
					{
						en: "Files, PV and Collection now switch with tabs at the top, so each page uses the full width.",
						zh: "资源、PV、收藏品改为页面顶部的标签切换，每个页面都能使用完整宽度。",
						ja: "「ファイル」「PV」「コレクション」が上部のタブで切り替わるようになり、各ページが全幅を使えます。",
						href: "/files",
					},
					{
						en: "Every chart can be downloaded as the game's own JSON: choose Chart JSON in Files.",
						zh: "所有谱面都可以下载游戏原始 JSON：在资源中选择「谱面 JSON」。",
						ja: "すべての譜面を、ゲーム本来の JSON としてダウンロードできます。「ファイル」で「譜面 JSON」を選んでください。",
						href: "/files",
					},
					{
						en: "Song cards and Files name the illustrator next to each illustration.",
						zh: "曲目卡片与资源页会在曲绘旁注明画师。",
						ja: "曲カードと「ファイル」で、各イラストの隣にイラストレーターの名前を表示します。",
						href: "/files",
					},
					{
						en: "The Files page no longer jumps while its list loads.",
						zh: "资源页在列表加载时不再跳动。",
						ja: "一覧の読み込み中に「ファイル」ページがガタつかなくなりました。",
					},
				],
			},
			{
				heading: { en: "PV", zh: "PV", ja: "PV" },
				items: [
					{
						en: "Watch or download the game's chapter and event videos, including the unlock PVs from earlier versions.",
						zh: "可以在线观看或下载游戏内的章节与活动视频，包括历史版本的解锁 PV。",
						ja: "ゲームの章やイベントの動画を視聴・ダウンロードできます。過去のバージョンのアンロック PV も含みます。",
						href: "/files?view=pv",
					},
					{
						en: "Turn on the in-game overlay to see a PV with its song card, at the difficulty you pick.",
						zh: "开启「游戏内界面」即可查看带曲目卡片的 PV，并可选择卡片上显示的难度。",
						ja: "ゲーム内オーバーレイをオンにすると、選んだ難易度で曲カード付きの PV を見られます。",
						href: "/files?view=pv",
					},
					{
						en: "The QD and After Deduction captions come in all five of the game's languages, and both PVs link to their transcripts.",
						zh: "QD 与 After Deduction 的字幕支持游戏的全部五种语言，两段 PV 均可跳转到字幕文本。",
						ja: "QD と After Deduction の字幕は、ゲームの 5 言語すべてに対応し、どちらの PV からもトランスクリプトにリンクしています。",
						href: "/files?view=pv&v=qd",
					},
					{
						en: "On wide screens the video list sits beside the player. On phones, picking a video keeps your place, and a Back to player button takes you up.",
						zh: "宽屏下视频列表位于播放器旁边；手机上选择视频不再跳回顶部，可用「回到播放器」按钮返回。",
						ja: "ワイド画面では、動画リストがプレーヤーの横に並びます。スマートフォンでは、動画を選んでも位置が保たれ、「プレーヤーへ戻る」ボタンで上に戻れます。",
						href: "/files?view=pv",
					},
					{
						en: "Deduction, the scene before After Deduction, is now a PV in all five of the game's languages, and you can also play it interactively, tap by tap, as in the game.",
						zh: "After Deduction 之前的「推演」场景现已加入 PV，支持游戏的全部五种语言；也可以像游戏中一样点击推进，互动重播。",
						ja: "After Deduction の前のシーンである Deduction が、ゲームの 5 言語すべての PV になりました。ゲームと同じように、タップしながら操作して再生することもできます。",
						href: "/files?view=pv&v=deduction",
					},
				],
			},
			{
				heading: { en: "Collection", zh: "收藏品", ja: "コレクション" },
				items: [
					{
						en: "Search the whole Collection: every chapter's titles and text, in the language you pick, with the matches highlighted.",
						zh: "可以搜索全部收藏品：在所选语言下搜索各章节的标题与正文，并高亮匹配内容。",
						ja: "コレクション全体を検索できます。選んだ言語で、すべての章のタイトルと本文から探し、一致箇所をハイライトします。",
						href: "/files?view=collection",
					},
					{
						en: "Collection and Game text pages use the full width, with the On this page list at the right edge.",
						zh: "收藏品与游戏文本页面使用完整宽度，「本页内容」列表位于最右侧。",
						ja: "「コレクション」と「ゲームテキスト」のページが全幅を使い、右端に「このページの内容」リストを表示します。",
						href: "/files?view=collection",
					},
					{
						en: "Read every Collection entry, filed by chapter as in the game, with each clue and how it unlocks.",
						zh: "按游戏中的章节浏览全部收藏品，包括每条线索及其解锁条件。",
						ja: "ゲームと同じ章ごとの分類で、コレクションのすべての項目を読めます。各手がかりとそのアンロック方法も載っています。",
						href: "/files?view=collection",
					},
					{
						en: "Chapter IX shows the OS map's illustrations beside or above the text, as the game does, with a full-size view.",
						zh: "第九章收藏品按游戏中的样式显示 OS 地图插图，并可查看原图。",
						ja: "第 IX 章では、ゲームと同じように、OS マップのイラストをテキストの横または上に表示し、原寸表示もできます。",
						href: "/files?view=collection&chapter=c9",
					},
					{
						en: "Three Chapter IX entries also show the text the map shows before the story unlocks them.",
						zh: "三条第九章收藏品同时显示剧情解锁前地图上的文字。",
						ja: "第 IX 章の 3 つの項目では、ストーリーがアンロックされる前にマップが表示するテキストも見られます。",
						href: "/files?view=collection&chapter=c9",
					},
					{
						en: "Read the Collection in any of the game's five languages, whatever language the site is in.",
						zh: "收藏品可切换为游戏的五种语言之一，与网站语言无关。",
						ja: "サイトの言語に関係なく、ゲームの 5 言語のどれでもコレクションを読めます。",
						href: "/files?view=collection",
					},
					{
						en: "Entries show the details the game lists with them, such as a recording's length or a file number.",
						zh: "收藏品会显示游戏列出的附加信息，例如录音时长或档案编号。",
						ja: "録音の長さやファイル番号など、ゲームが項目に添えている詳細も表示します。",
						href: "/files?view=collection",
					},
					{
						en: "Chapter IX entries show the tiles the OS map draws for them.",
						zh: "第九章收藏品显示 OS 地图上对应的图块。",
						ja: "第 IX 章の項目に、OS マップが描くタイルを表示します。",
						href: "/files?view=collection&chapter=c9",
					},
				],
			},
			{
				heading: { en: "Cards", zh: "成绩图", ja: "カード" },
				items: [
					{
						en: "Chart tags and Simulation are now tabs of the Cards page, next to B30 and the other cards; the top menu is shorter.",
						zh: "谱面标签与曲目模拟现在是成绩图页面的标签页，与 B30 等成绩图并列；顶部菜单更简洁。",
						ja: "譜面タグとシミュレーションが、B30 などのカードと並ぶ「カード」ページのタブになりました。上部メニューは短くなっています。",
						href: "/me/b30",
					},
				],
			},
			{
				heading: {
					en: "Other resources",
					zh: "其他资源",
					ja: "その他のリソース",
				},
				items: [
					{
						en: "Game text is now Other resources: the loading tips in all five of the game's languages, every avatar with its name, and the About us staff roll.",
						zh: "「游戏文本」更名为「其他资源」：收录五种语言的加载提示、全部头像及其名称，以及「关于我们」中的制作人员名单。",
						ja: "「ゲームテキスト」が「その他のリソース」になりました。ゲームの 5 言語すべてのローディングのヒント、名前付きのすべてのアバター、スタッフロール「About us」を収録しています。",
						href: "/files?view=texts",
					},
					{
						en: "Story lines that only live in the game's code now sit with their chapter in the Collection: Chapter IX has the Baseline Challenge monologue, its unlock popups, the After Deduction captions and the ending staff roll; Chapter VIII has the QD captions.",
						zh: "只存在于游戏代码中的剧情文本移至收藏品的对应章节：第九章收录 Baseline Challenge 独白、解锁提示、After Deduction 字幕与片尾制作人员名单；第八章收录 QD 字幕。",
						ja: "ゲームのコードの中にしかなかったストーリーの文章を、コレクションの該当章に収めました。第 IX 章には Baseline Challenge のモノローグ、アンロックのポップアップ、After Deduction の字幕、エンディングのスタッフロールが、第 VIII 章には QD の字幕があります。",
						href: "/files?view=collection&chapter=c9",
					},
				],
			},
			{
				heading: {
					en: "Chapter IX hidden song",
					zh: "第九章隐藏曲",
					ja: "第 IX 章の隠し曲",
				},
				items: [
					{
						en: "True home, True world, the song behind the Chapter IX passcode: its stats, music, Phira pack (SP Lv.?), chart and background.",
						zh: "True home, True world：第九章密码背后的隐藏曲，提供物量、音乐、Phira 谱面包（SP Lv.?）、谱面与背景。",
						ja: "第 IX 章のパスコードの先にある曲、True home, True world：ステータス、音楽、Phira パック（SP Lv.?）、譜面、背景を掲載しています。",
						href: "/files?view=c9s6",
					},
					{
						en: "Replay the cutscene the game plays before it, in any of its five languages.",
						zh: "可以重播游戏在这首歌之前播放的过场剧情，支持游戏的五种语言。",
						ja: "その前にゲームが流すカットシーンを、ゲームの 5 言語のどれでも再生できます。",
						href: "/files?view=c9s6",
					},
					{
						en: "The Answer in Chapter IX shows its map tile and links to the song.",
						zh: "第九章收藏品「答案」显示其地图图块，并链接到这首歌。",
						ja: "第 IX 章の「The Answer」に、そのマップタイルを表示し、曲へリンクします。",
						href: "/files?view=collection&chapter=c9",
					},
				],
			},
			{
				heading: {
					en: "Charts and Phira packs",
					zh: "谱面与 Phira 谱面包",
					ja: "譜面と Phira パック",
				},
				items: [
					{
						en: "Phira packs for charts the song list does not offer: Message SP (only in Chapter IX's Baseline Challenge) and 望影の方舟Six EZ, HD and IN Error (only during the Igallta unlock).",
						zh: "新增歌曲列表之外的谱面包：Message SP（仅在第九章 Baseline Challenge 中出现）与 望影の方舟Six EZ、HD、IN Error（仅在 Igallta 解锁过程中出现）。",
						ja: "曲リストにない譜面の Phira パックを追加しました。Message SP（第 IX 章の Baseline Challenge でのみ登場）と、望影の方舟Six の EZ、HD、IN Error（Igallta のアンロック中のみ登場）です。",
						href: "/phira",
					},
					{
						en: "Phira packs for the four Legacy charts, with their own difficulty and charter.",
						zh: "新增四首歌曲 Legacy 谱面的 Phira 谱面包，含其定数与谱师。",
						ja: "4 つの Legacy 譜面の Phira パックを、それぞれの難易度と譜面制作者とともに追加しました。",
						href: "/phira",
					},
					{
						en: "Pick these levels on the Phira page, or find them under Chart in Files.",
						zh: "可以在 Phira 页面选择这些难度，也可以在资源的「谱面」中找到。",
						ja: "これらのレベルは、Phira ページで選ぶか、「ファイル」の「譜面」から見つけられます。",
						href: "/phira",
					},
				],
			},
			{
				heading: { en: "Fixes", zh: "修复", ja: "修正" },
				items: [
					{
						en: "Illustrations, music, videos and packs load faster: your browser and our CDN now keep them, and a link changes as soon as its file does. If something still looks out of date, use Refresh files at the bottom of any page.",
						zh: "曲绘、音乐、视频与谱面包加载更快：浏览器与 CDN 会缓存这些文件，文件一更新链接就会随之改变。如仍看到旧内容，可点击页面底部的「刷新文件缓存」。",
						ja: "イラスト、音楽、動画、パックの読み込みが速くなりました。ブラウザと CDN が保持するようになり、ファイルが変わるとリンクもすぐに変わります。それでも古く見える場合は、どのページでも下部の「ファイルを更新」を使ってください。",
					},
					{
						en: "Files have tidier names: chart JSON sits in chart/<song>/ without the .0, and the 4/1, removed and old-version files are named after the game's own track ids. Links saved to the old names no longer work.",
						zh: "资源文件命名更统一：谱面 JSON 位于 chart/<曲目>/（不再带 .0），4/1、已移除与旧版本文件均以游戏的曲目 ID 命名。旧文件名的链接已失效。",
						ja: "ファイル名を整理しました。譜面 JSON は .0 なしで chart/<song>/ に置かれ、4/1、削除済み、旧バージョンのファイルはゲーム本来のトラック ID で名付けられます。古い名前で保存したリンクは使えなくなります。",
						href: "/files",
					},
					{
						en: "Language pickers fit on one line on phones.",
						zh: "语言选择栏在手机上改为单行显示。",
						ja: "言語ピッカーがスマートフォンで 1 行に収まります。",
					},
					{
						en: "Fix slightly wrong transparency at the avatar edges.",
						zh: "修复头像边缘透明度的细微错误。",
						ja: "アバターの縁の透明度がわずかにずれていた問題を修正しました。",
					},
					{
						en: "The Video category in Files now lists only videos; the PV manifests moved to Other.",
						zh: "资源页的「视频」分类现在只列出视频文件，PV 清单文件移至「其他」。",
						ja: "「ファイル」の「動画」カテゴリには動画のみが表示されるようになり、PV マニフェストは「その他」へ移動しました。",
					},
				],
			},
		],
	},
];
