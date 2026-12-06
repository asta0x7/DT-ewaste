"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../lib/supabase";

type Pickup = {
  id: string;
  status: string;
  contact_name: string;
  contact_phone: string;
  pickup_address: string;
  city: string;
  scheduled_at: string;
  created_at: string;
  updated_at: string | null;
};

type PickupItem = { category: string; item_name: string; quantity: number };

const steps = [
  { status: "requested", title: "Request submitted", detail: "Your pickup request was received." },
  { status: "approved", title: "Request approved", detail: "The team approved your pickup." },
  { status: "collector_assigned", title: "Collector assigned", detail: "A collector has been assigned to your pickup." },
  { status: "in_progress", title: "Pickup in progress", detail: "Your collector is on the way or collecting your items." },
  { status: "collected", title: "E-waste collected", detail: "Your items have been collected." },
  { status: "recycling_verified", title: "Recycling verified", detail: "The recycling outcome has been verified." },
];

export default function PickupTracking() {
  const [requestId, setRequestId] = useState("");
  const [idInput, setIdInput] = useState("");
  const [pickup, setPickup] = useState<Pickup | null>(null);
  const [items, setItems] = useState<PickupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastChecked, setLastChecked] = useState<Date | null>(null);

  useEffect(() => {
    const queryId = new URLSearchParams(window.location.search).get("id");
    const savedId = queryId || window.sessionStorage.getItem("nexus-pickup-request-id") || "";
    setRequestId(savedId);
    setIdInput(savedId);
    if (!savedId) setLoading(false);
  }, []);

  const loadTracking = useCallback(async () => {
    if (!requestId) return;
    if (!supabase) {
      setError("Supabase is not configured. Check your environment variables.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!session) throw new Error("This booking is private to the browser session that created it. Open it in that same browser session.");

      const { data: request, error: requestError } = await supabase
        .from("pickup_requests")
        .select("id,status,contact_name,contact_phone,pickup_address,city,scheduled_at,created_at,updated_at")
        .eq("id", requestId)
        .maybeSingle();
      if (requestError) throw requestError;
      if (!request) throw new Error("We couldn’t find this booking for the current account. Check the booking ID or open it in the browser session that created it.");

      const { data: requestItems, error: itemsError } = await supabase
        .from("pickup_items")
        .select("category,item_name,quantity")
        .eq("pickup_request_id", requestId);
      if (itemsError) throw itemsError;

      setPickup(request as Pickup);
      setItems((requestItems ?? []) as PickupItem[]);
      setLastChecked(new Date());
    } catch (trackingError) {
      setError(trackingError instanceof Error ? trackingError.message : "Could not load this booking. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    if (!requestId) return;
    void loadTracking();
    const timer = window.setInterval(() => void loadTracking(), 20_000);
    return () => window.clearInterval(timer);
  }, [loadTracking, requestId]);

  function findBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextId = idInput.trim();
    if (!nextId) return;
    window.sessionStorage.setItem("nexus-pickup-request-id", nextId);
    const url = new URL(window.location.href);
    url.searchParams.set("id", nextId);
    window.history.replaceState({}, "", url);
    setPickup(null);
    setRequestId(nextId);
  }

  const stage = pickup ? steps.findIndex(step => step.status === pickup.status) : -1;
  const cancelled = pickup?.status === "cancelled";

  return <main className="min-h-screen bg-[#f7faf8] text-slate-900">
    <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 md:px-8"><Link href="/" className="text-xl font-bold tracking-tight text-green-800">♻ NEXUS</Link><nav className="flex items-center gap-4 text-xs"><Link href="/pickup" className="text-slate-600 hover:text-green-700">Book a pickup</Link><Link href="/rewards" className="text-slate-600 hover:text-green-700">Rewards</Link><Link href="/" className="font-semibold text-green-700">Home</Link></nav></div></header>
    <div className="mx-auto max-w-6xl px-5 py-9 md:px-8 md:py-12">
      <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-green-700">NEXUS · PICKUP TRACKING</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-bold tracking-tight text-green-950 md:text-4xl">Track your pickup.</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">See the current status and booking details. Updates refresh automatically every 20 seconds.</p></div>{pickup&&<button onClick={() => void loadTracking()} disabled={loading} className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 disabled:opacity-50">{loading ? "Refreshing…" : "↻ Refresh now"}</button>}</div>

      <form onSubmit={findBooking} className="mt-6 flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row"><label className="sr-only" htmlFor="booking-id">Pickup booking ID</label><input id="booking-id" value={idInput} onChange={event => setIdInput(event.target.value)} required placeholder="Enter your pickup booking ID" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-3 text-xs outline-none focus:border-green-500"/><button className="rounded-lg bg-green-700 px-5 py-3 text-xs font-semibold text-white hover:bg-green-800">Find booking</button></form>

      {error && <p role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">{error}</p>}
      {!requestId && !error && <p className="mt-5 rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-500">Your latest pickup will appear here after you submit a request. You can also enter its booking ID above.</p>}
      {loading && !pickup && <p className="mt-5 rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-500">Loading booking…</p>}

      {pickup && <>
        {cancelled ? <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4"><p className="text-sm font-semibold text-red-900">This pickup was cancelled.</p><p className="mt-1 text-xs text-red-800">Contact the NEXUS team if you think this was a mistake.</p></div> : <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 md:p-7"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-wide text-green-700">CURRENT STATUS</p><h2 className="mt-2 text-xl font-semibold capitalize text-green-950">{pickup.status.replaceAll("_", " ")}</h2><p className="mt-1 text-xs text-slate-500">Last updated {new Date(pickup.updated_at || pickup.created_at).toLocaleString()}</p></div><span className="rounded-full bg-emerald-50 px-3 py-1.5 text-[10px] font-semibold text-emerald-800">● Live booking</span></div><div className="mt-7">{steps.map((step, index) => {
          const complete = stage >= index;
          const current = stage === index;
          return <div key={step.status} className="flex gap-4 pb-6 last:pb-0"><div className="flex flex-col items-center"><span className={`grid size-8 place-items-center rounded-full text-xs ${complete ? "bg-green-700 text-white" : "border border-slate-200 bg-white text-slate-400"}`}>{complete ? "✓" : index + 1}</span>{index < steps.length - 1 && <span className={`mt-1 w-px flex-1 ${stage > index ? "bg-green-300" : "bg-slate-200"}`}/>}</div><div className="pb-2"><h3 className={`text-xs font-semibold ${current ? "text-green-800" : "text-slate-800"}`}>{step.title}{current && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-1 text-[9px] font-medium text-emerald-700">Current</span>}</h3><p className="mt-1 text-[10px] text-slate-500">{step.detail}</p></div></div>;
        })}</div></section>}

        <div className="mt-5 grid gap-4 lg:grid-cols-2"><section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-sm font-semibold text-green-950">Booking details</h2><dl className="mt-4 space-y-3 text-xs"><div className="flex justify-between gap-4"><dt className="text-slate-500">Booking ID</dt><dd className="max-w-[70%] break-all text-right font-mono text-[10px] font-semibold">{pickup.id}</dd></div><div className="flex justify-between gap-4"><dt className="text-slate-500">Customer</dt><dd className="text-right font-semibold">{pickup.contact_name}</dd></div><div className="flex justify-between gap-4"><dt className="text-slate-500">Phone</dt><dd className="text-right">{pickup.contact_phone}</dd></div><div className="flex justify-between gap-4"><dt className="text-slate-500">Pickup address</dt><dd className="max-w-[65%] text-right">{pickup.pickup_address}, {pickup.city}</dd></div><div className="flex justify-between gap-4"><dt className="text-slate-500">Scheduled</dt><dd className="text-right">{pickup.scheduled_at ? new Date(pickup.scheduled_at).toLocaleString() : "Not scheduled"}</dd></div><div className="flex justify-between gap-4"><dt className="text-slate-500">Submitted</dt><dd className="text-right">{new Date(pickup.created_at).toLocaleString()}</dd></div></dl></section><section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-sm font-semibold text-green-950">Items for collection</h2>{items.length ? <ul className="mt-4 divide-y divide-slate-100">{items.map((item, index) => <li key={`${item.category}-${index}`} className="flex justify-between gap-3 py-3 text-xs"><span>{item.item_name || item.category}</span><span className="font-semibold">× {item.quantity}</span></li>)}</ul> : <p className="mt-4 text-xs text-slate-500">No item details were saved for this booking.</p>}</section></div>
        {lastChecked && <p className="mt-3 text-right text-[10px] text-slate-400">Checked {lastChecked.toLocaleTimeString()}</p>}
      </>}
    </div>
  </main>;
}
