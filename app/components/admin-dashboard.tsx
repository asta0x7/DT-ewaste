"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

type Pickup = {
  id: string;
  user_id: string;
  status: string;
  contact_name: string;
  contact_email: string | null;
  contact_phone: string;
  pickup_address: string;
  city: string;
  postal_code?: string | null;
  scheduled_at: string;
  created_at: string;
  items_summary?: string;
};

type PickupItem = { pickup_request_id: string; category: string; item_name: string; quantity: number };

type RewardClaim = {
  id: string;
  user_id: string;
  reward_code: string;
  points_spent: number;
  status: string;
  created_at: string;
};

type DirectoryUser = {
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  account_type: "Registered" | "Guest";
  created_at: string;
};

const statuses = ["requested", "approved", "collector_assigned", "in_progress", "collected", "recycling_verified", "cancelled"];
const claimStatuses = ["requested", "approved", "fulfilled", "rejected"];
const rewardNames: Record<string, string> = {
  reusable_bottle: "Reusable bottle",
  eco_kit: "Eco starter kit",
  tree_planting: "Plant a tree",
};

function StatCard({ label, value, note }: { label: string; value: number | string; note: string }) {
  return <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.02]">
    <p className="text-xs font-medium text-slate-500">{label}</p>
    <p className="mt-3 text-3xl font-semibold tracking-tight text-green-950">{value}</p>
    <p className="mt-2 text-[11px] text-slate-400">{note}</p>
  </article>;
}

function downloadCsv(rows: Pickup[]) {
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const csv = [
    ["Customer", "Email", "Phone", "Address", "City", "Scheduled", "Status"],
    ...rows.map(row => [row.contact_name, row.contact_email ?? "", row.contact_phone, row.pickup_address, row.city, row.scheduled_at, row.status]),
  ].map(row => row.map(quote).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "nexus-pickup-requests.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

function pickupEmail(pickup: Pickup, users: DirectoryUser[]) {
  return pickup.contact_email?.trim() || users.find(user => user.user_id === pickup.user_id)?.email || "";
}

function emailDraftHref(pickup: Pickup, email: string) {
  const subject = `NEXUS pickup update: ${pickup.status.replaceAll("_", " ")} · ${pickup.id}`;
  const body = [
    `Hello ${pickup.contact_name || "there"},`,
    "",
    "Here is the latest update for your NEXUS pickup request:",
    `Booking ID: ${pickup.id}`,
    `Status: ${pickup.status.replaceAll("_", " ")}`,
    `Scheduled: ${pickup.scheduled_at ? new Date(pickup.scheduled_at).toLocaleString() : "Not scheduled"}`,
    `Contact phone: ${pickup.contact_phone}`,
    `Pickup address: ${pickup.pickup_address}, ${pickup.city}${pickup.postal_code ? ` ${pickup.postal_code}` : ""}`,
    `Items: ${pickup.items_summary || "Item details unavailable"}`,
    "",
    "Thank you,",
    "NEXUS team",
  ].join("\n");
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export default function AdminDashboard() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rewardNotice, setRewardNotice] = useState("");
  const [userDirectoryNotice, setUserDirectoryNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [pickups, setPickups] = useState<Pickup[]>([]);
  const [claims, setClaims] = useState<RewardClaim[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>([]);
  const [search, setSearch] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [stats, setStats] = useState({ users: 0, centers: 0, pickups: 0, openPickups: 0, pendingClaims: 0 });

  const loadDashboard = useCallback(async () => {
    if (!supabase) {
      setError("Supabase is not configured. Check your .env.local values and restart the dev server.");
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [pickupResult, usersResult, directoryResult, centersResult, openResult, claimsResult, pendingClaimsResult] = await Promise.all([
        supabase.from("pickup_requests").select("id,user_id,status,contact_name,contact_email,contact_phone,pickup_address,city,postal_code,scheduled_at,created_at", { count: "exact" }).order("created_at", { ascending: false }).limit(100),
        supabase.from("profiles").select("id", { count: "exact", head: true }),
        supabase.rpc("admin_list_users"),
        supabase.from("recycling_centers").select("id", { count: "exact", head: true }),
        supabase.from("pickup_requests").select("id", { count: "exact", head: true }).in("status", ["requested", "approved", "collector_assigned", "in_progress"]),
        supabase.from("reward_redemptions").select("id,user_id,reward_code,points_spent,status,created_at").order("created_at", { ascending: false }).limit(50),
        supabase.from("reward_redemptions").select("id", { count: "exact", head: true }).eq("status", "requested"),
      ]);
      const firstError = pickupResult.error ?? usersResult.error ?? centersResult.error ?? openResult.error;
      if (firstError) setError(`${firstError.message} If this is an RLS error, run the admin policies in supabase/admin-policies.sql.`);
      else setError("");
      const pickupRows = pickupResult.data ?? [];
      let itemsByPickup = new Map<string, string[]>();
      if (pickupRows.length) {
        const { data: itemRows } = await supabase.from("pickup_items").select("pickup_request_id,category,item_name,quantity").in("pickup_request_id", pickupRows.map(pickup => pickup.id));
        for (const item of (itemRows ?? []) as PickupItem[]) {
          const lines = itemsByPickup.get(item.pickup_request_id) ?? [];
          lines.push(`${item.item_name || item.category} × ${item.quantity}`);
          itemsByPickup.set(item.pickup_request_id, lines);
        }
      }
      setUserDirectoryNotice(directoryResult.error ? "Run supabase/admin-user-directory.sql in the Supabase SQL Editor to enable this secure user directory." : "");
      setRewardNotice(claimsResult.error || pendingClaimsResult.error ? "Reward management needs the setup in supabase/rewards.sql. Run that script in the Supabase SQL Editor." : "");
      setPickups(pickupRows.map(pickup => ({ ...pickup, items_summary: (itemsByPickup.get(pickup.id) ?? []).join(", ") })));
      setClaims(claimsResult.data ?? []);
      setDirectoryUsers(directoryResult.data ?? []);
      setStats({
        users: directoryResult.error ? usersResult.count ?? 0 : (directoryResult.data ?? []).filter((user: DirectoryUser) => user.account_type === "Registered").length,
        centers: centersResult.count ?? 0,
        pickups: pickupResult.count ?? 0,
        openPickups: openResult.count ?? 0,
        pendingClaims: pendingClaimsResult.count ?? 0,
      });
    } catch (requestError) {
      setError(requestError instanceof Error ? `Could not load Supabase data: ${requestError.message}` : "Could not load Supabase data. Check the network and RLS policies.");
      setPickups([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function verifyAdmin() {
      if (!supabase) {
        if (active) { setChecking(false); setError("Supabase is not configured. Check your .env.local values and restart the dev server."); }
        return;
      }
      try {
        const result = await Promise.race([
          supabase.auth.getUser(),
          new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("Supabase authentication did not respond within 15 seconds.")), 15_000)),
        ]);
        const { data: { user }, error: authError } = result;
        if (!active) return;
        if (authError || !user) {
          router.replace("/admin-login");
          setChecking(false);
          return;
        }
        if (user.app_metadata?.role !== "admin") {
          setError("This account does not have the admin role. Ask a project owner to assign app_metadata.role = admin.");
          setChecking(false);
          return;
        }
        setAllowed(true);
        setChecking(false);
        void loadDashboard();
      } catch (authRequestError) {
        if (active) {
          setError(authRequestError instanceof Error ? authRequestError.message : "Could not reach Supabase Auth.");
          setChecking(false);
        }
      }
    }
    void verifyAdmin();
    return () => { active = false; };
  }, [loadDashboard, router]);

  const visiblePickups = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return pickups.filter(pickup => {
      const matchesStatus = statusFilter === "all" || pickup.status === statusFilter;
      const matchesSearch = !term || [pickup.contact_name, pickup.contact_email ?? "", pickup.contact_phone, pickup.pickup_address, pickup.city].some(value => value?.toLocaleLowerCase().includes(term));
      return matchesStatus && matchesSearch;
    });
  }, [pickups, search, statusFilter]);

  const visibleUsers = useMemo(() => {
    const term = userSearch.trim().toLocaleLowerCase();
    return directoryUsers.filter(user => !term || [user.full_name, user.email, user.phone, user.account_type].some(value => value?.toLocaleLowerCase().includes(term)));
  }, [directoryUsers, userSearch]);

  async function updateStatus(id: string, status: string) {
    if (!supabase) return;
    setBusyId(id);
    try {
      const { error: updateError } = await supabase.from("pickup_requests").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
      if (updateError) setError(`${updateError.message} Check the admin update policy on pickup_requests.`);
      else {
        setError("");
        setPickups(current => current.map(pickup => pickup.id === id ? { ...pickup, status } : pickup));
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? `Could not update the pickup: ${requestError.message}` : "Could not update the pickup. Check the network and RLS policies.");
    } finally {
      setBusyId("");
    }
  }

  async function updateClaimStatus(id: string, status: string) {
    if (!supabase) return;
    setBusyId(id);
    try {
      const { error: updateError } = await supabase.from("reward_redemptions").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
      if (updateError) setError(`${updateError.message} Check the admin reward policy in supabase/rewards.sql.`);
      else {
        setError("");
        await loadDashboard();
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? `Could not update the reward request: ${requestError.message}` : "Could not update the reward request.");
    } finally {
      setBusyId("");
    }
  }

  async function signOut() {
    await supabase?.auth.signOut();
    router.replace("/admin-login");
  }

  if (checking) return <main className="grid min-h-screen place-items-center bg-slate-50 text-sm text-slate-500">Checking admin access…</main>;
  if (!allowed) return <main className="grid min-h-screen place-items-center bg-slate-50 px-5"><section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"><p className="text-xs font-semibold uppercase tracking-widest text-green-700">NEXUS · Admin</p><h1 className="mt-3 text-2xl font-semibold text-green-950">Admin access required</h1><p className="mt-3 text-sm leading-6 text-slate-600">{error || "Please sign in with an administrator account."}</p><div className="mt-6 flex gap-3"><Link href="/admin-login" className="rounded-lg bg-green-700 px-4 py-2.5 text-xs font-semibold text-white">Admin sign in</Link><Link href="/" className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700">Back to site</Link></div></section></main>;

  return <main className="min-h-screen bg-[#f7faf8] text-slate-900">
    <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-slate-200 bg-white p-5 lg:block">
      <Link href="/" className="text-xl font-bold tracking-tight text-green-800">♻ NEXUS</Link>
      <p className="mt-1 text-[10px] font-medium uppercase tracking-[.18em] text-slate-400">Admin workspace</p>
      <nav className="mt-10 space-y-1 text-sm">
        <a href="#overview" className="block rounded-lg bg-green-50 px-3 py-2.5 font-semibold text-green-800">▦ &nbsp; Overview</a>
        <a href="#users" className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50">♙ &nbsp; User directory</a>
        <a href="#pickups" className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50">⌂ &nbsp; Pickup requests</a>
        <a href="#rewards" className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50">★ &nbsp; Reward claims</a>
        <Link href="/rewards" className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50">♻ &nbsp; Member rewards</Link>
        <Link href="/centers" className="block rounded-lg px-3 py-2.5 text-slate-600 hover:bg-slate-50">⌖ &nbsp; Centers</Link>
      </nav>
      <div className="absolute inset-x-5 bottom-5 border-t border-slate-100 pt-4"><button onClick={signOut} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50">Sign out ↗</button></div>
    </aside>
    <section className="lg:pl-64">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white/90 px-5 py-4 backdrop-blur md:px-9">
        <div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-green-700">Operations</p><h1 className="mt-1 text-lg font-semibold text-green-950">Dashboard overview</h1></div>
        <div className="flex items-center gap-2"><button onClick={() => void loadDashboard()} disabled={loading} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">{loading ? "Refreshing…" : "↻ Refresh"}</button><button onClick={signOut} className="rounded-lg bg-green-700 px-3 py-2 text-xs font-semibold text-white lg:hidden">Sign out</button></div>
      </header>
      <div id="overview" className="mx-auto max-w-[1440px] p-5 md:p-9">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-2xl font-semibold tracking-tight text-green-950">Good to see you, Admin.</h2><p className="mt-1 text-sm text-slate-500">Monitor recycling activity and manage incoming pickups and rewards.</p></div><span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[10px] font-medium text-emerald-800">● Live Supabase data</span></div>
        {error && <div role="alert" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">{error}</div>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><StatCard label="Registered users" value={loading ? "—" : stats.users} note="Permanent accounts"/><StatCard label="Recycling centers" value={loading ? "—" : stats.centers} note="Centers available in NEXUS"/><StatCard label="Pickup requests" value={loading ? "—" : stats.pickups} note="All requests recorded"/><StatCard label="Needs attention" value={loading ? "—" : stats.openPickups} note="Open pickups"/><StatCard label="Reward requests" value={loading ? "—" : stats.pendingClaims} note="Awaiting review"/></div>
        <section id="users" className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.02]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="text-sm font-semibold text-green-950">Registered users and guest bookers</h2><p className="mt-1 text-[11px] text-slate-500">Names, email addresses and phone numbers from Supabase Auth and profiles.</p></div><span className="text-[10px] text-slate-400">{directoryUsers.length} accounts</span></div>
          {userDirectoryNotice && <p role="status" className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">{userDirectoryNotice}</p>}
          {!userDirectoryNotice && <><div className="border-b border-slate-100 p-4"><input value={userSearch} onChange={event => setUserSearch(event.target.value)} placeholder="Search name, email or phone" aria-label="Search registered users" className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-xs outline-none focus:border-green-500 sm:max-w-md"/></div>{visibleUsers.length === 0 ? <p className="p-8 text-center text-xs text-slate-500">No users match this search.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-xs"><thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-400"><tr><th className="px-5 py-3">Name</th><th className="px-5 py-3">Email</th><th className="px-5 py-3">Phone</th><th className="px-5 py-3">Account</th><th className="px-5 py-3">Joined</th></tr></thead><tbody className="divide-y divide-slate-100">{visibleUsers.map(user => <tr key={user.user_id} className="hover:bg-slate-50/70"><td className="px-5 py-4 font-semibold text-slate-800">{user.full_name || "Name not provided"}</td><td className="px-5 py-4 text-slate-600">{user.email || "—"}</td><td className="px-5 py-4 text-slate-600">{user.phone || "—"}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${user.account_type === "Guest" ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-800"}`}>{user.account_type}</span></td><td className="px-5 py-4 text-slate-500">{new Date(user.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div>}</>}
        </section>
        <section id="pickups" className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.02]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="text-sm font-semibold text-green-950">Pickup requests</h2><p className="mt-1 text-[11px] text-slate-500">Search, filter, export and update the latest 100 requests.</p></div><button onClick={() => downloadCsv(visiblePickups)} disabled={!visiblePickups.length} className="rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">↓ Export visible as CSV</button></div>
          <div className="grid gap-2 border-b border-slate-100 p-4 sm:grid-cols-[1fr_220px]"><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search name, phone, address or city" aria-label="Search pickup requests" className="rounded-lg border border-slate-200 px-3 py-2.5 text-xs outline-none focus:border-green-500"/><select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} aria-label="Filter pickup requests by status" className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs"><option value="all">All statuses</option>{statuses.map(status => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}</select></div>
          {loading ? <p className="p-8 text-center text-xs text-slate-400">Loading requests…</p> : visiblePickups.length === 0 ? <p className="p-8 text-center text-xs text-slate-500">No requests match these filters.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[1120px] text-left text-xs"><thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-400"><tr><th className="px-5 py-3">Customer name</th><th className="px-5 py-3">Email / phone</th><th className="px-5 py-3">Pickup location</th><th className="px-5 py-3">Scheduled</th><th className="px-5 py-3">Request status</th><th className="px-5 py-3">Update</th><th className="px-5 py-3">Manual email</th></tr></thead><tbody className="divide-y divide-slate-100">{visiblePickups.map(pickup => { const email = pickupEmail(pickup, directoryUsers); return <tr key={pickup.id} className="hover:bg-slate-50/70"><td className="px-5 py-4 font-semibold text-slate-800">{pickup.contact_name || "Name not provided"}</td><td className="px-5 py-4 text-slate-600"><p>{pickupEmail(pickup, directoryUsers) || "—"}</p><p className="mt-1 text-[10px] text-slate-400">{pickup.contact_phone}</p></td><td className="max-w-[260px] px-5 py-4 text-slate-600">{pickup.pickup_address}, {pickup.city}</td><td className="px-5 py-4 text-slate-600">{pickup.scheduled_at ? new Date(pickup.scheduled_at).toLocaleString() : "Not scheduled"}</td><td className="px-5 py-4"><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-medium capitalize text-emerald-800">{pickup.status.replaceAll("_", " ")}</span></td><td className="px-5 py-4"><select aria-label={`Update status for ${pickup.contact_name}`} disabled={busyId === pickup.id} value={pickup.status} onChange={event => void updateStatus(pickup.id, event.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[10px] disabled:opacity-50">{statuses.map(status => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}</select></td><td className="px-5 py-4"><button type="button" disabled={!email} onClick={() => { window.location.href = emailDraftHref(pickup, email); }} title={email ? "Open a prefilled draft in your email app" : "No customer email is available"} className="rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-semibold text-green-800 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-40">✉ Compose</button></td></tr>; })}</tbody></table><p className="border-t border-slate-100 px-5 py-3 text-[10px] text-slate-400">Showing {visiblePickups.length} of the latest {pickups.length} requests</p></div>}
        </section>
        <section id="rewards" className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.02]">
          <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-green-950">Reward redemption requests</h2><p className="mt-1 text-[11px] text-slate-500">Review member requests and update fulfillment status.</p></div>
          {rewardNotice && <p role="status" className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">{rewardNotice}</p>}
          {!rewardNotice && (claims.length === 0 ? <p className="p-8 text-center text-xs text-slate-500">No reward requests to review.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-400"><tr><th className="px-5 py-3">Member</th><th className="px-5 py-3">Reward</th><th className="px-5 py-3">Points</th><th className="px-5 py-3">Requested</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Update</th></tr></thead><tbody className="divide-y divide-slate-100">{claims.map(claim => <tr key={claim.id}><td className="px-5 py-4 font-mono text-[10px] text-slate-500">{claim.user_id.slice(0, 8)}…</td><td className="px-5 py-4 font-medium">{rewardNames[claim.reward_code] ?? claim.reward_code.replaceAll("_", " ")}</td><td className="px-5 py-4">{claim.points_spent.toLocaleString()}</td><td className="px-5 py-4 text-slate-500">{new Date(claim.created_at).toLocaleDateString()}</td><td className="px-5 py-4 capitalize">{claim.status}</td><td className="px-5 py-4"><select aria-label={`Update ${rewardNames[claim.reward_code] ?? "reward"} request`} disabled={busyId === claim.id} value={claim.status} onChange={event => void updateClaimStatus(claim.id, event.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[10px] disabled:opacity-50">{claimStatuses.map(status => <option key={status} value={status}>{status}</option>)}</select></td></tr>)}</tbody></table></div>)}
        </section>
        <p className="mt-5 text-[10px] leading-5 text-slate-400">Admin actions are protected by Supabase Auth role checks and Row Level Security. Assign administrator roles through a trusted Supabase admin workflow.</p>
      </div>
    </section>
  </main>;
}
