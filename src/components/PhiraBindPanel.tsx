"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState } from "react";
import {
	ArrowSquareOut,
	MagnifyingGlass,
	UserCircle,
} from "@/components/icons";
import { SteadyButton } from "@/components/Tool";
import { useI18n } from "@/i18n/provider";
import { localePath } from "@/lib/locale-path";
import {
	type PhiraUser,
	phiraBadgeLabels,
	phiraProfileUrl,
} from "@/lib/phira-account";
import { persistCardReload } from "@/lib/save-refresh";
import { fill } from "@/phi/lib/card-i18n";

export function PhiraBindPanel({
	redirectTo = "/me/phira/b30",
}: {
	redirectTo?: string;
} = {}) {
	const { locale, m } = useI18n();
	const t = m.phiraAccount;
	const router = useRouter();
	const inputId = useId();
	const [query, setQuery] = useState("");
	const [searching, setSearching] = useState(false);
	const [searched, setSearched] = useState(false);
	const [users, setUsers] = useState<PhiraUser[]>([]);
	const [bindingId, setBindingId] = useState<number | null>(null);
	const [error, setError] = useState<string>();

	async function onSearch(e: FormEvent) {
		e.preventDefault();
		const q = query.trim();
		if (!q || searching || bindingId != null) return;
		setError(undefined);
		setSearching(true);
		setSearched(false);
		try {
			const res = await fetch(`/api/phira/users?q=${encodeURIComponent(q)}`, {
				cache: "no-store",
			});
			const body = (await res.json().catch(() => ({}))) as {
				users?: PhiraUser[];
				error?: string;
			};
			if (!res.ok) {
				setUsers([]);
				setError(body.error || t.searchFailed);
				return;
			}
			setUsers(Array.isArray(body.users) ? body.users : []);
			setSearched(true);
		} catch {
			setUsers([]);
			setError(t.searchFailed);
		} finally {
			setSearching(false);
		}
	}

	async function onBind(user: PhiraUser) {
		if (bindingId != null) return;
		setError(undefined);
		setBindingId(user.id);
		try {
			const res = await fetch("/api/phira/bind", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ id: user.id }),
			});
			const body = (await res.json().catch(() => ({}))) as {
				id?: number;
				error?: string;
			};
			if (!res.ok || !body.id) {
				setError(body.error || t.bindFailed);
				setBindingId(null);
				return;
			}
			persistCardReload();
			router.replace(localePath(redirectTo, locale));
			router.refresh();
		} catch {
			setError(t.bindFailed);
			setBindingId(null);
		}
	}

	return (
		<section className="bind-panel phira-bind-panel">
			<h1>{t.bindTitle}</h1>
			<p className="lede">{t.bindLede}</p>
			{error ? (
				<p className="bind-error" role="alert">
					{error}
				</p>
			) : null}

			<form className="phira-bind-form" onSubmit={(e) => void onSearch(e)}>
				<label className="field-label" htmlFor={inputId}>
					{t.inputLabel}
				</label>
				<div className="phira-bind-row">
					<div className="phira-bind-input-wrap">
						<MagnifyingGlass
							className="phira-bind-search-icon"
							size={18}
							aria-hidden
						/>
						<input
							id={inputId}
							className="input phira-bind-input"
							type="search"
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							placeholder={t.inputPlaceholder}
							autoComplete="off"
							spellCheck={false}
							disabled={bindingId != null}
						/>
					</div>
					<SteadyButton
						type="submit"
						className="btn-primary"
						aria-disabled={
							searching || !query.trim() || bindingId != null || undefined
						}
						aria-busy={searching || undefined}
						labels={[t.search, t.searching]}
					>
						{searching ? t.searching : t.search}
					</SteadyButton>
				</div>
			</form>

			{searched && !users.length && !error ? (
				<p className="phira-bind-empty" role="status">
					{t.noUsers}
				</p>
			) : null}

			{users.length > 0 ? (
				<ul className="phira-user-list">
					{users.map((user) => {
						const badges = phiraBadgeLabels(user);
						const busy = bindingId === user.id;
						const disabled = bindingId != null;
						return (
							<li key={user.id} className="phira-user-card">
								<div className="phira-user-avatar">
									{user.avatar ? (
										// biome-ignore lint/performance/noImgElement: remote Phira player avatar
										<img
											src={user.avatar}
											alt=""
											width={48}
											height={48}
											onError={(e) => {
												e.currentTarget.hidden = true;
											}}
										/>
									) : (
										<UserCircle size={44} weight="duotone" aria-hidden />
									)}
								</div>
								<div className="phira-user-info">
									<div className="phira-user-head">
										<p className="phira-user-name">{user.name}</p>
										<span className="phira-user-id">
											{fill(t.userId, { id: user.id })}
										</span>
									</div>
									<div className="phira-user-meta">
										<span className="phira-user-rks">
											{fill(t.rks, { rks: user.rks.toFixed(4) })}
										</span>
										{badges.slice(0, 3).map((b) => (
											<span key={b} className="phira-user-badge">
												{b}
											</span>
										))}
										<a
											className="phira-user-ext"
											href={phiraProfileUrl(user.id)}
											target="_blank"
											rel="noopener noreferrer"
										>
											{t.openProfile}
											<ArrowSquareOut size={13} aria-hidden />
										</a>
									</div>
									{user.bio ? (
										<p className="phira-user-bio">{user.bio}</p>
									) : null}
								</div>
								<div className="phira-user-action">
									<SteadyButton
										type="button"
										className="btn-primary btn-sm"
										aria-disabled={disabled || undefined}
										aria-busy={busy || undefined}
										labels={[t.bindThis, t.binding]}
										onClick={() => void onBind(user)}
									>
										{busy ? t.binding : t.bindThis}
									</SteadyButton>
								</div>
							</li>
						);
					})}
				</ul>
			) : null}
		</section>
	);
}
