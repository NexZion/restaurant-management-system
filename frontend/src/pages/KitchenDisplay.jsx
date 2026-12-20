import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiAlertCircle, FiCheck, FiClock, FiPrinter, FiRefreshCw } from "react-icons/fi";
import api from "../axiosClient";
import lightModeLogo from "../assets/logo-light.png";
import darkModeLogo from "../assets/logo-dark.png";
import { useTheme } from "../context/ThemeContext";
import { isAllBranchContext } from "../utils/permissions";

const kitchenStatuses = ["confirmed", "preparing"];
const money = (value) => new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", minimumFractionDigits: 2 }).format(Number(value || 0));
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#039;" })[character]);
const getItems = (order) => Array.isArray(order?.items) ? order.items : [];
const getKotBatches = (order) => Array.from(new Set(getItems(order).map((item) => Number(item.kot_batch || 1)))).sort((a, b) => a - b);
const getItemName = (item) => item.menuItem?.name || item.menu_item?.name || item.name || `Item #${item.menu_item_id}`;
const getCustomerName = (order) => [order.customer?.first_name, order.customer?.last_name].filter(Boolean).join(" ") || "Walk-in customer";
const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "—";
};

const statusStyles = {
  confirmed: "border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200",
  preparing: "border-blue-300 bg-blue-100 text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-200",
  ready: "border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200",
};

export const KitchenDisplay = () => {
  const navigate = useNavigate();
  const { isDarkMode } = useTheme();
  const allBranches = isAllBranchContext();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [savingOrderId, setSavingOrderId] = useState(null);
  const requestInFlight = useRef(false);

  const loadOrders = useCallback(async (silent = false) => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const response = await api.get("/kitchen/orders");
      let data = response.data;
      while (data && !Array.isArray(data) && typeof data === "object") data = data.data;
      const currentOrders = Array.isArray(data) ? data : [];
      setOrders(currentOrders
        .filter((order) => kitchenStatuses.includes(String(order.status || "").toLowerCase()))
        .map((order) => ({ ...order, status: String(order.status || "").toLowerCase() }))
        .sort((a, b) => new Date(a.ordered_at || a.created_at || 0) - new Date(b.ordered_at || b.created_at || 0)));
      setError("");
      setLastUpdated(new Date());
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load kitchen orders.");
    } finally {
      setLoading(false);
      setRefreshing(false);
      requestInFlight.current = false;
    }
  }, []);

  useEffect(() => {
    loadOrders();
    const intervalId = window.setInterval(() => loadOrders(true), 5000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") loadOrders(true);
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [loadOrders]);

  const counts = useMemo(() => kitchenStatuses.reduce((result, status) => {
    result[status] = orders.filter((order) => order.status === status).length;
    return result;
  }, {}), [orders]);

  const printKot = (order, kotBatch = 1) => {
    const printWindow = window.open("", "_blank", "width=420,height=700");
    if (!printWindow) {
      window.alert("Allow pop-ups to print the KOT.");
      return;
    }
    const items = getItems(order).filter((item) => Number(item.kot_batch || 1) === Number(kotBatch)).map((item) => {
      const variants = (item.variant_options || []).map((option) => option.name).filter(Boolean).join(", ");
      const notes = item.notes || item.note || item.special_instructions;
      return `<li><span class="qty">${escapeHtml(item.quantity)}×</span><span>${escapeHtml(getItemName(item))}${variants ? `<small>${escapeHtml(variants)}</small>` : ""}${notes ? `<small>Note: ${escapeHtml(notes)}</small>` : ""}</span></li>`;
    }).join("");
    const table = order.table?.table_number || order.table?.name || "—";
    printWindow.document.write(`<!doctype html><html><head><title>KOT ${escapeHtml(order.order_number || order.id)} #${escapeHtml(kotBatch)}</title><style>@page{size:80mm auto;margin:5mm}*{box-sizing:border-box}body{font:14px Arial,sans-serif;color:#000;margin:0}h1{text-align:center;font-size:23px;margin:0 0 10px}.meta{border-block:1px dashed #000;padding:8px 0;line-height:1.7}ul{list-style:none;padding:0;margin:10px 0}li{display:flex;gap:10px;padding:8px 0;border-bottom:1px dotted #999;font-size:17px;font-weight:700}.qty{min-width:38px}small{display:block;font-size:12px;font-weight:400;margin-top:4px}.note{margin-top:10px;font-weight:700}</style></head><body><h1>KITCHEN ORDER · KOT #${escapeHtml(kotBatch)}</h1><div class="meta"><b>Order:</b> ${escapeHtml(order.order_number || `#${order.id}`)}<br><b>Table:</b> ${escapeHtml(table)}<br><b>Type:</b> ${escapeHtml(String(order.order_type || "").replace(/_/g, " "))}<br><b>Time:</b> ${escapeHtml(formatDate(order.ordered_at || order.created_at))}<br><b>Status:</b> ${escapeHtml(order.status)}</div><ul>${items || "<li>No items</li>"}</ul>${order.customer_note ? `<div class="note">Order note: ${escapeHtml(order.customer_note)}</div>` : ""}<script>window.onload=()=>{window.print();window.onafterprint=()=>window.close()}</script></body></html>`);
    printWindow.document.close();
  };

  const advanceOrder = async (order, status) => {
    if (allBranches) return;
    setSavingOrderId(order.id);
    setError("");
    try {
      await api.put(`/orders/${order.id}`, {
        branch_id: order.branch_id,
        table_id: order.table_id,
        seat_count: order.seat_count,
        customer_id: order.customer_id,
        assigned_by: order.assigned_by,
        order_type: order.order_type,
        status,
        payment_status: order.payment_status || "unpaid",
        tax_total: order.tax_total ?? 0,
        service_charge_total: order.service_charge_total ?? 0,
        include_tax: Number(order.tax_total || 0) > 0,
        customer_note: order.customer_note,
        internal_note: order.internal_note,
        grand_total: order.grand_total,
        paid_total: order.paid_total ?? 0,
        balance_due: order.balance_due ?? order.grand_total ?? 0,
      });
      await loadOrders(true);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to update this kitchen order.");
    } finally {
      setSavingOrderId(null);
    }
  };

  return (
    <main className="h-dvh overflow-hidden bg-slate-50 p-4 text-slate-900 dark:bg-[#090A0B] dark:text-[#F7F8F8] sm:p-6">
      <div className="mx-auto flex h-full max-w-[1800px] flex-col gap-4">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#1F2226]">
        <div className="flex min-w-0 items-center gap-4">
          <img src={isDarkMode ? darkModeLogo : lightModeLogo} alt="Restaurant" className="h-10 w-auto max-w-40 object-contain" />
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-indigo-600 dark:text-[#B7BEFF]">Kitchen operations</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Kitchen Display</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">Confirmed and preparing orders · refreshes every 5 seconds</p>
        </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500 dark:text-[#8A8F98]">Updated {lastUpdated ? lastUpdated.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" }) : "—"}</span>
          <button type="button" onClick={() => loadOrders(true)} disabled={refreshing} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60 dark:border-[#27292D] dark:bg-[#121314] dark:hover:bg-[#1A1C20]"><FiRefreshCw className={refreshing ? "animate-spin" : ""} />Refresh</button>
          <button type="button" onClick={() => navigate("/dashboard")} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-[#27292D] dark:bg-[#121314] dark:hover:bg-[#1A1C20]">Dashboard</button>
        </div>
      </header>

      <div className="grid shrink-0 grid-cols-3 gap-3">
        {kitchenStatuses.map((status) => <div key={status} className={`flex items-center justify-between rounded-xl border px-4 py-3 ${statusStyles[status]}`}><span className="font-semibold capitalize">{status}</span><strong className="text-2xl tabular-nums">{counts[status] || 0}</strong></div>)}
      </div>

      {error && <div role="alert" className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
      {loading ? <div className="flex min-h-0 flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-[#27292D] dark:bg-[#121314]">Loading kitchen orders…</div> : orders.length ? (
        <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto overflow-y-hidden pb-2">
          {orders.map((order) => {
            const status = String(order.status || "").toLowerCase();
            const isDelivery = order.order_type === "delivery";
            const nextStatus = status === "confirmed" ? "preparing" : status === "preparing" ? (isDelivery ? "out_for_delivery" : "ready") : null;
            const kotBatches = getKotBatches(order);
            return <article key={order.id} className="flex h-full w-[min(360px,85vw)] shrink-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-[#27292D] dark:bg-[#121314]">
              <div className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 ${statusStyles[status]}`}>
                <div><p className="text-xs font-semibold uppercase tracking-wider opacity-75">Order</p><h2 className="text-xl font-extrabold">{order.order_number || `#${order.id}`}</h2></div>
                <div className="rounded-lg border border-current/20 bg-white/70 px-3 py-1.5 text-center dark:bg-black/10"><p className="text-[10px] font-bold uppercase tracking-wider opacity-70">Status</p><p className="text-base font-extrabold uppercase tracking-wide">{status.replace(/_/g, " ")}</p></div>
              </div>
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-4">
                <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#8A8F98]"><span className="truncate font-medium text-slate-700 dark:text-[#D0D6E0]">{getCustomerName(order)}</span><span className="inline-flex shrink-0 items-center gap-1"><FiClock />{formatDate(order.ordered_at || order.created_at)}</span></div>
                {kotBatches.some((batch) => batch > 1) && <div className="mb-3 flex items-center gap-2 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-sm font-bold text-orange-900 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-200"><FiAlertCircle />Additional items added. Review the new KOT batch.</div>}
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1">
                  {kotBatches.map((batch) => <section key={`${order.id}-kot-${batch}`} className="overflow-hidden rounded-lg border border-slate-200 dark:border-[#27292D]">
                    <div className={`flex items-center justify-between gap-2 px-3.5 py-2.5 ${batch > 1 ? "bg-orange-50 dark:bg-orange-500/10" : "bg-slate-50 dark:bg-[#161719]"}`}><h3 className={`font-extrabold ${batch > 1 ? "text-orange-900 dark:text-orange-200" : "text-slate-800 dark:text-[#F7F8F8]"}`}>KOT #{batch}{batch > 1 ? " · Additional items" : ""}</h3>{batch > 1 && <span className="rounded-full bg-orange-200 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-orange-950 dark:bg-orange-500/20 dark:text-orange-100">New</span>}</div>
                    <div className="divide-y divide-slate-100 dark:divide-[#27292D]">
                      {getItems(order).filter((item) => Number(item.kot_batch || 1) === batch).map((item, index) => <div key={item.id ?? `${order.id}-${batch}-${index}`} className="flex items-start gap-3 px-3.5 py-3.5"><span className="grid min-h-11 min-w-11 place-items-center rounded-lg bg-slate-100 text-lg font-extrabold text-slate-950 dark:bg-[#1A1C20] dark:text-white">×{item.quantity}</span><div className="min-w-0 flex-1"><p className="text-base font-bold leading-snug text-slate-950 dark:text-[#F7F8F8]">{getItemName(item)}</p>{item.variant_options?.length > 0 && <p className="mt-1 text-sm font-medium text-indigo-700 dark:text-[#B7BEFF]">{item.variant_options.map((option) => option.name).filter(Boolean).join(", ")}</p>}{(item.notes || item.note || item.special_instructions) && <p className="mt-1.5 rounded-md bg-amber-50 px-2 py-1 text-sm font-medium text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">Note: {item.notes || item.note || item.special_instructions}</p>}</div></div>)}
                    </div>
                  </section>)}
                  {!getItems(order).length && <p className="rounded-lg border border-slate-200 px-4 py-5 text-sm text-slate-500 dark:border-[#27292D]">No order items found.</p>}
                </div>
                {order.customer_note && <div className="mt-3 shrink-0 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200"><strong>Order note:</strong> {order.customer_note}</div>}
                <div className="mt-3 flex shrink-0 flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#8A8F98]"><span className="capitalize">{String(order.order_type || "").replace(/_/g, " ")}{order.table?.table_number ? ` · Table ${order.table.table_number}` : ""}{order.seat_count ? ` · ${order.seat_count} seats` : ""}</span><span>{money(order.grand_total)}</span></div>
                <div className="mt-4 grid shrink-0 grid-cols-1 gap-2">
                  {kotBatches.map((batch) => <button key={`print-${order.id}-${batch}`} type="button" onClick={() => printKot(order, batch)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 transition hover:bg-slate-50 dark:border-[#3A3D42] dark:bg-[#161719] dark:text-[#F7F8F8] dark:hover:bg-[#1A1C20]"><FiPrinter />Print KOT #{batch}</button>)}
                  {nextStatus && <button type="button" disabled={allBranches || savingOrderId === order.id} title={allBranches ? "Select a branch to update kitchen orders" : undefined} onClick={() => advanceOrder(order, nextStatus)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#5E6AD2] dark:hover:bg-[#7178FF]"><FiCheck />{savingOrderId === order.id ? "Updating…" : status === "confirmed" ? "Mark as preparing" : isDelivery ? "Out for delivery" : "Mark as ready"}</button>}
                </div>
              </div>
            </article>;
          })}
        </div>
      ) : <div className="flex min-h-0 flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-center dark:border-[#3A3D42] dark:bg-[#121314]"><span className="text-4xl">✓</span><h2 className="mt-3 text-lg font-bold">Kitchen queue is clear</h2><p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">New confirmed orders will appear here automatically.</p></div>}
      </div>
    </main>
  );
};

export default KitchenDisplay;
