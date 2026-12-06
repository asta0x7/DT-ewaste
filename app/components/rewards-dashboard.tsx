"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

type VerifiedPickup = { id: string; created_at: string };
type Redemption = { id: string; reward_code: string; points_spent: number; status: string; created_at: string };

const rewardCatalog = [
  { code: "reusable_bottle", title: "Reusable bottle", cost: 250, icon: "◉", description: "A daily reminder to choose reusable." },
  { code: "eco_kit", title: "Eco starter kit", cost: 500, icon: "✳", description: "Small sustainable essentials for your home." },
  { code: "tree_planting", title: "Plant a tree", cost: 1_000, icon: "♧", description: "Request a tree planting in your name." },
];

export default function RewardsDashboard() {
  const [userId, setUserId] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [claiming, setClaiming] = useState("");
  const [verifiedPickups, setVerifiedPickups] = useState<VerifiedPickup[]>([]);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadRewards = useCallback(async (id: string) => {
    if (!supabase) return;
    setLoading(true);
    setError("");
    try {
      const [pickupResult, redemptionResult] = await Promise.all([
        supabase.from("pickup_requests").select("id,created_at").eq("user_id", id).eq("status", "recycling_verified").order("created_at", { ascending: false }),
        supabase.from("reward_redemptions").select("id,reward_code,points_spent,status,created_at").eq("user_id", id).order("created_at", { ascending: false }),
      ]);
      if (pickupResult.error) throw pickupResult.error;
      if (redemptionResult.error) {
        setError("Rewards need a one-time Supabase setup. Run supabase/rewards.sql in your Supabase SQL Editor, then refresh this page.");
        setVerifiedPickups(pickupResult.data ?? []);
        setRedemptions([]);
        return;
      }
      setVerifiedPickups(pickupResult.data ?? []);
      setRedemptions(redemptionResult.data ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load your rewards. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      if (!supabase) {
        setError("Supabase is not configured. Add the Supabase URL and publishable key to your environment.");
        setChecking(false);
        return;
      }
      const { data, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) setError(authError.message);
      if (data.user) {
        setUserId(data.user.id);
        void loadRewards(data.user.id);
      }
      setChecking(false);
    }
    void initialize();
    return () => { active = false; };
  }, [loadRewards]);

  const earned = verifiedPickups.length * 100;
  const spent = useMemo(() => redemptions.filter(redemption => redemption.status !== "rejected").reduce((total, redemption) => total + redemption.points_spent, 0), [redemptions]);
  const balance = Math.max(0, earned - spent);

  async function redeem(rewardCode: string) {
    if (!supabase || !userId) return;
    setClaiming(rewardCode);
    setMessage("");
    setError("");
    const { error: redeemError } = await supabase.rpc("redeem_reward", { p_reward_code: rewardCode });
    if (redeemError) {
      setError(redeemError.message.includes("function") || redeemError.message.includes("schema cache")
        ? "The reward setup is not installed yet. Run supabase/rewards.sql in your Supabase SQL Editor."
        : redeemError.message);
    } else {
      const reward = rewardCatalog.find(item => item.code === rewardCode);
      setMessage(`${reward?.title ?? "Reward"} requested. You can track its status below.`);
      await loadRewards(userId);
    }
    setClaiming("");
  }

  return <main className="min-h-screen bg-[#f7faf8] text-slate-900">
    <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 md:px-8"><Link href="/" className="text-xl font-bold tracking-tight text-green-800">♻ NEXUS</Link><nav className="flex items-center gap-4 text-xs"><Link href="/pickup" className="text-slate-600 hover:text-green-700">Book a pickup</Link><Link href="/" className="font-semibold text-green-700">Home</Link></nav></div></header>
    <div className="mx-auto max-w-6xl px-5 py-9 md:px-8 md:py-12">
      <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-green-700">NEXUS · IMPACT REWARDS</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-bold tracking-tight text-green-950 md:text-4xl">Good recycling earns good things.</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Earn 100 points when a pickup is marked recycling verified. Use your points to request a community reward.</p></div><button onClick={() => userId && void loadRewards(userId)} disabled={loading || !userId} className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 disabled:opacity-50">{loading ? "Updating…" : "↻ Refresh points"}</button></div>

      {error && <div role="alert" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">{error}</div>}
      {message && <div role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-900">{message}</div>}

      {checking ? <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Checking your account…</div> : !userId ? <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-7"><h2 className="text-lg font-semibold text-green-950">Sign in to see your points</h2><p className="mt-2 text-sm text-slate-500">Your verified pickups and reward requests are private to your account.</p><Link href="/login?next=/rewards" className="mt-5 inline-flex rounded-lg bg-green-700 px-5 py-3 text-xs font-semibold text-white">Sign in to rewards →</Link></section> : <>
        <section className="mt-8 grid gap-4 md:grid-cols-3">
          <article className="rounded-2xl bg-green-950 p-6 text-white md:col-span-1"><p className="text-xs text-emerald-100/70">Available points</p><p className="mt-3 text-5xl font-bold tracking-tight">{loading ? "—" : balance.toLocaleString()}</p><p className="mt-2 text-xs text-emerald-100/70">Ready to use for rewards</p><div className="mt-5 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-emerald-300 transition-all" style={{ width: `${Math.min(100, (balance % 1_000) / 10)}%` }}/></div><p className="mt-2 text-[10px] text-emerald-100/60">{Math.max(0, 1_000 - (balance % 1_000)).toLocaleString()} points to the next 1,000 point reward</p></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-6"><p className="text-xs text-slate-500">Verified pickups</p><p className="mt-3 text-4xl font-semibold text-green-950">{loading ? "—" : verifiedPickups.length}</p><p className="mt-2 text-xs text-slate-400">Each verified pickup earns 100 points</p><Link href="/tracking" className="mt-5 inline-flex text-xs font-semibold text-green-700">Track a pickup →</Link></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-6"><p className="text-xs text-slate-500">Lifetime points earned</p><p className="mt-3 text-4xl font-semibold text-green-950">{loading ? "—" : earned.toLocaleString()}</p><p className="mt-2 text-xs text-slate-400">{spent.toLocaleString()} points in active reward requests</p><Link href="/pickup" className="mt-5 inline-flex text-xs font-semibold text-green-700">Schedule another pickup →</Link></article>
        </section>

        <section className="mt-10"><div className="mb-4"><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-green-700">REWARD CATALOG</p><h2 className="mt-1 text-xl font-semibold text-green-950">Choose how to use your points</h2></div><div className="grid gap-4 md:grid-cols-3">{rewardCatalog.map(reward => {
          const affordable = balance >= reward.cost;
          return <article key={reward.code} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="grid size-12 place-items-center rounded-2xl bg-emerald-50 text-2xl text-green-700">{reward.icon}</div><h3 className="mt-4 text-base font-semibold text-green-950">{reward.title}</h3><p className="mt-1 min-h-10 text-xs leading-5 text-slate-500">{reward.description}</p><p className="mt-4 text-sm font-semibold text-green-800">{reward.cost.toLocaleString()} points</p><button onClick={() => void redeem(reward.code)} disabled={!affordable || Boolean(claiming) || loading} className="mt-4 rounded-lg bg-green-700 px-4 py-3 text-xs font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500">{claiming === reward.code ? "Requesting…" : affordable ? "Request this reward" : `Need ${(reward.cost - balance).toLocaleString()} more points`}</button></article>;
        })}</div><p className="mt-3 text-[10px] leading-5 text-slate-400">Reward requests are recorded for NEXUS team fulfillment. Points are reserved until a request is rejected.</p></section>

        <section className="mt-10 overflow-hidden rounded-2xl border border-slate-200 bg-white"><div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-green-950">Your reward requests</h2><p className="mt-1 text-[11px] text-slate-500">Rejected requests return their points to your available balance.</p></div>{redemptions.length === 0 ? <p className="p-7 text-center text-xs text-slate-500">No reward requests yet. Complete and verify a pickup to start earning.</p> : <div className="divide-y divide-slate-100">{redemptions.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="text-xs font-semibold text-slate-800">{rewardCatalog.find(reward => reward.code === item.reward_code)?.title ?? item.reward_code.replaceAll("_", " ")}</p><p className="mt-1 text-[10px] text-slate-400">{new Date(item.created_at).toLocaleDateString()} · {item.points_spent.toLocaleString()} points</p></div><span className={`rounded-full px-3 py-1 text-[10px] font-semibold capitalize ${item.status === "fulfilled" ? "bg-emerald-50 text-emerald-800" : item.status === "rejected" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-800"}`}>{item.status}</span></div>)}</div>}</section>
      </>}
    </div>
  </main>;
}
