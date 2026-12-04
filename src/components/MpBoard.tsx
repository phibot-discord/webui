"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
	ArrowsClockwise,
	CheckCircle,
	Crown,
	LockSimple,
	Question,
	XCircle,
} from "@/components/icons";
import Link from "@/components/LocaleLink";
import { SteadyButton } from "@/components/Tool";
import { localeTag } from "@/i18n/config";
import { useI18n } from "@/i18n/provider";
import type { MpData, MpRoom } from "@/lib/phira-mp";
import { PHIRA_MP_SERVER } from "@/lib/site";
import { fill } from "@/phi/lib/card-i18n";

function Room({ room }: { room: MpRoom }) {
	const { m } = useI18n();
	const t = m.mp;
	const [copied, setCopied] = useState(false);
	const timer = useRef<number | undefined>(undefined);

	useEffect(() => () => window.clearTimeout(timer.current), []);

	async function copyRoom() {
		window.clearTimeout(timer.current);
		try {
			await navigator.clipboard.writeText(room.id);
			setCopied(true);
			timer.current = window.setTimeout(() => setCopied(false), 2000);
		} catch {
			setCopied(false);
		}
	}

	return (
		<li className="mp-room">
			<div className="mp-room-head">
				<div className="mp-room-id">
					<h3>{room.id}</h3>
					<SteadyButton
						type="button"
						className="btn-ghost btn-sm"
						labels={[t.copyRoom, t.copiedRoom]}
						onClick={() => void copyRoom()}
					>
						{copied ? t.copiedRoom : t.copyRoom}
					</SteadyButton>
				</div>
				<span className="mp-state" data-state={room.state}>
					{t.states[room.state]}
				</span>
			</div>
			{room.locked || room.cycle ? (
				<ul className="mp-tags">
					{room.locked ? (
						<li>
							<LockSimple size={14} weight="bold" aria-hidden />
							{t.locked}
						</li>
					) : null}
					{room.cycle ? (
						<li>
							<ArrowsClockwise size={14} weight="bold" aria-hidden />
							{t.cycle}
						</li>
					) : null}
				</ul>
			) : null}
			<p className="mp-chart">
				<span>{t.chart}</span>
				{room.chart ? (
					<span className="mp-chart-name">
						{room.chart}
						{room.chartId ? (
							<code className="mp-chart-id">
								{fill(t.chartId, { id: room.chartId })}
							</code>
						) : null}
					</span>
				) : (
					<em>{t.noChart}</em>
				)}
			</p>
			<div className="mp-members">
				<h4>{t.members.replace("{n}", String(room.players.length))}</h4>
				{room.players.length ? (
					<ul className="mp-players">
						{room.players.map((p) => (
							<li key={p.name} data-host={p.host || undefined}>
								{p.host ? (
									<>
										<Crown size={14} weight="fill" aria-hidden />
										<span className="sr-only">{`${t.host}: `}</span>
									</>
								) : null}
								{p.name}
							</li>
						))}
					</ul>
				) : (
					<p className="mp-nobody">{t.noPlayers}</p>
				)}
			</div>
		</li>
	);
}

export function MpBoard({ data }: { data: MpData }) {
	const { locale, m } = useI18n();
	const t = m.mp;
	const router = useRouter();
	const ids = useId();
	const addressRef = useRef<HTMLElement>(null);
	const copyTimer = useRef<number | undefined>(undefined);
	const [copiedAddr, setCopiedAddr] = useState(false);
	const [query, setQuery] = useState("");
	const [openOnly, setOpenOnly] = useState(false);
	const tag = localeTag(locale);
	const count = new Intl.NumberFormat(tag);
	const time = new Intl.DateTimeFormat(tag, {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hourCycle: "h23",
		timeZone: "UTC",
	});

	useEffect(() => () => window.clearTimeout(copyTimer.current), []);

	async function copyAddress() {
		window.clearTimeout(copyTimer.current);
		try {
			await navigator.clipboard.writeText(PHIRA_MP_SERVER);
			setCopiedAddr(true);
			copyTimer.current = window.setTimeout(() => setCopiedAddr(false), 2000);
		} catch {
			const node = addressRef.current;
			if (node) window.getSelection()?.selectAllChildren(node);
		}
	}

	useEffect(() => {
		const id = window.setInterval(() => {
			if (!document.hidden) router.refresh();
		}, 15_000);
		const onVisible = () => {
			if (!document.hidden) router.refresh();
		};
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			window.clearInterval(id);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [router]);

	const rooms = data.rooms;
	const filteredRooms = useMemo(() => {
		if (!rooms) return null;
		const needle = query.trim().toLowerCase();
		return rooms.filter((r) => {
			if (openOnly && (r.locked || r.state === "playing")) return false;
			if (!needle) return true;
			return (
				r.id.toLowerCase().includes(needle) ||
				(r.chart?.toLowerCase().includes(needle) ?? false) ||
				(r.chartId?.toLowerCase().includes(needle) ?? false) ||
				r.players.some((p) => p.name.toLowerCase().includes(needle))
			);
		});
	}, [rooms, query, openOnly]);
	const playing = rooms?.filter((r) => r.state === "playing").length;
	const Icon = data.up === null ? Question : data.up ? CheckCircle : XCircle;

	return (
		<>
			<header className="status-head">
				<h1>{t.title}</h1>
				<p className="lede">{t.lede}</p>
				<div className="mp-address">
					<span>{t.address}</span>
					<code ref={addressRef}>{PHIRA_MP_SERVER}</code>
					<SteadyButton
						type="button"
						className="btn-ghost btn-sm"
						labels={[m.phira.mpCopy, m.phira.mpCopied]}
						onClick={() => void copyAddress()}
					>
						{copiedAddr ? m.phira.mpCopied : m.phira.mpCopy}
					</SteadyButton>
				</div>
			</header>
			<div
				className={
					data.up === null
						? "status-banner"
						: `status-banner ${data.up ? "is-up" : "is-down"}`
				}
			>
				<Icon size={22} weight="fill" aria-hidden="true" />
				<p>{data.up === null ? t.unknown : data.up ? t.online : t.offline}</p>
				<span className="status-updated">
					{t.updated} {time.format(data.checkedAt)} UTC
				</span>
			</div>
			<dl className="status-stats mp-stats">
				<div>
					<dt>{t.players}</dt>
					<dd>{data.players == null ? "–" : count.format(data.players)}</dd>
				</div>
				<div>
					<dt>{t.rooms}</dt>
					<dd>
						{rooms ? count.format(rooms.length) : "–"}
						{playing != null ? (
							<span className="status-sub">
								{t.playing.replace("{n}", count.format(playing))}
							</span>
						) : null}
					</dd>
				</div>
			</dl>
			<section className="mp-list" aria-labelledby="mp-rooms">
				<h2 id="mp-rooms">{t.roomList}</h2>
				{rooms?.length ? (
					<div className="mp-filters">
						<input
							id={`${ids}-q`}
							type="search"
							className="input mp-search"
							aria-label={t.searchLabel}
							placeholder={t.searchPlaceholder}
							value={query}
							onChange={(e) => setQuery(e.target.value)}
						/>
						<label className="opt-check">
							<input
								type="checkbox"
								checked={openOnly}
								onChange={(e) => setOpenOnly(e.target.checked)}
							/>
							{t.openOnly}
						</label>
					</div>
				) : null}
				{rooms == null ? (
					<p className="status-empty">{t.roomsFailed}</p>
				) : !rooms.length ? (
					<p className="status-empty">{t.noRooms}</p>
				) : filteredRooms?.length ? (
					<ul className="mp-rooms">
						{filteredRooms.map((room) => (
							<Room key={room.id} room={room} />
						))}
					</ul>
				) : (
					<p className="status-empty">{t.noMatch}</p>
				)}
			</section>
			<p className="status-note">
				<Link href="/status" prefetch={false}>
					{t.statusLink}
				</Link>
			</p>
		</>
	);
}
