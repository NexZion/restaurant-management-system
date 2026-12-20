import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, CheckboxField, NumberField, SelectField, TextField, ToggleSwitch } from "../components/DataFields";
import { Dialog } from "../components/Popups";
import { useTheme } from "../context/ThemeContext";
import api from "../axiosClient";
import lightModeLogo from "../assets/logo-light.png";
import darkModeLogo from "../assets/logo-dark.png";

const money = (value) => new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  minimumFractionDigits: 2,
}).format(Number(value || 0));

const customerName = (customer) => [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") || "Walk-in customer";
const cashAmountSuggestions = (amount) => {
  let previous = 0;
  return [100, 500, 1000, 5000].map((step) => {
    let suggested = Math.ceil((amount - 0.000001) / step) * step;
    if (suggested <= previous) suggested = (Math.floor(previous / step) + 1) * step;
    previous = suggested;
    return suggested;
  });
};

export const CashierBilling = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const requestedOrderId = new URLSearchParams(location.search).get("order_id");
  const { isDarkMode, toggleTheme } = useTheme();
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState(() => requestedOrderId || "");
  const [paymentLines, setPaymentLines] = useState([]);
  const [discountType, setDiscountType] = useState("none");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [includeTax, setIncludeTax] = useState(false);
  const [serviceCharge, setServiceCharge] = useState("0");
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingBill, setSavingBill] = useState(false);
  const [error, setError] = useState("");

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get("/orders");
      const data = response.data?.data;
      setOrders(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load orders for billing.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  useEffect(() => {
    if (requestedOrderId) setSelectedOrderId(requestedOrderId);
  }, [requestedOrderId]);

  const billingOrders = useMemo(() => orders.filter((order) =>
    order.order_type !== "bulk" &&
    !["draft", "cancelled", "completed"].includes(String(order.status || "").toLowerCase()),
  ), [orders]);
  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();
    return billingOrders.filter((order) => {
      const tableSearchValues = [order.table, ...(order.tables || [])].flatMap(
        (table) => [table?.table_number, table?.name],
      );
      return (
        !term ||
        [order.order_number, customerName(order.customer), order.order_type, ...tableSearchValues].some(
          (value) => String(value || "").toLowerCase().includes(term),
        )
      );
    });
  }, [billingOrders, search]);
  const selectedOrder = billingOrders.find((order) => String(order.id) === String(selectedOrderId)) || filteredOrders[0] || null;
  const selectOrder = (orderId) => {
    setSelectedOrderId(String(orderId));
    if (requestedOrderId) navigate("/pos/billing", { replace: true });
  };
  const subtotal = Number(selectedOrder?.subtotal ?? selectedOrder?.sub_total ?? (selectedOrder?.items || []).reduce((sum, item) => sum + Number(item.unit_price || 0) * Number(item.quantity || 0), 0));
  const itemDiscountTotal = (selectedOrder?.items || []).reduce((sum, item) => sum + Number(item.discount || 0) * Number(item.quantity || 0), 0);
  const discountInput = Math.max(0, Number(discountAmount) || 0);
  const orderDiscount = discountType === "percent"
    ? Math.min(Math.max(0, subtotal - itemDiscountTotal), (Math.max(0, subtotal - itemDiscountTotal) * Math.min(100, discountInput)) / 100)
    : discountType === "fixed"
      ? Math.min(Math.max(0, subtotal - itemDiscountTotal), discountInput)
      : 0;
  const totalDiscount = itemDiscountTotal + orderDiscount;
  const taxableAmount = Math.max(0, subtotal - totalDiscount);
  const taxAmount = includeTax ? Math.round(taxableAmount * 0.18 * 100) / 100 : 0;
  const serviceChargeAmount = Math.max(0, Number(serviceCharge) || 0);
  const billTotal = taxableAmount + taxAmount + serviceChargeAmount;
  const paidTotal = Number(selectedOrder?.paid_total || 0);
  const due = Math.max(0, Math.round((billTotal - paidTotal) * 100) / 100);
  const billLocked = Boolean(selectedOrder && (
    String(selectedOrder.payment_status || "").toLowerCase() === "paid"
    || (billTotal > 0 && paidTotal >= billTotal)
  ));
  const orderStatus = String(selectedOrder?.status || "").replace(/_/g, " ");
  const isBulkOrder = selectedOrder?.order_type === "bulk";
  const requiresFullPayment = Boolean(selectedOrder && !isBulkOrder);
  const nonCashPaymentTotal = paymentLines.filter((line) => line.payment_method !== "cash").reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
  const cashTenderTotal = paymentLines.filter((line) => line.payment_method === "cash").reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
  const cashAppliedTotal = Math.min(cashTenderTotal, Math.max(0, due - nonCashPaymentTotal));
  const paymentTotal = nonCashPaymentTotal + cashAppliedTotal;
  const changeDue = Math.max(0, cashTenderTotal - cashAppliedTotal);
  const cashPaymentDetails = (selectedOrder?.payments || []).filter(
    (payment) => payment.payment_method === "cash",
  );
  const recordedCashReceived = !isBulkOrder ? cashPaymentDetails.reduce((sum, payment) => {
    try {
      const details = JSON.parse(payment.notes || "{}");
      return sum + Number(details.cash_received ?? payment.amount ?? 0);
    } catch {
      return sum + Number(payment.amount || 0);
    }
  }, 0) : 0;
  const recordedChange = cashPaymentDetails.reduce((sum, payment) => {
    try {
      return sum + Number(JSON.parse(payment.notes || "{}").change_given || 0);
    } catch {
      return sum;
    }
  }, 0);
  const changeGivenToShow = due <= 0.001 && recordedChange > 0
    ? recordedChange
    : 0;

  useEffect(() => {
    if (selectedOrder) {
      setSelectedOrderId(String(selectedOrder.id));
      const existingItemDiscount = (selectedOrder.items || []).reduce((sum, item) => sum + Number(item.discount || 0) * Number(item.quantity || 0), 0);
      const existingOrderDiscount = Math.max(0, Number(selectedOrder.discount_total || 0) - existingItemDiscount);
      setDiscountType(existingOrderDiscount > 0 ? "fixed" : "none");
      setDiscountAmount(existingOrderDiscount > 0 ? existingOrderDiscount.toFixed(2) : "0");
      setIncludeTax(Number(selectedOrder.tax_total || 0) > 0);
      setServiceCharge(String(selectedOrder.service_charge_total ?? 0));
    } else {
      if (loading || requestedOrderId) return;
      setSelectedOrderId("");
      setDiscountType("none");
      setDiscountAmount("0");
      setIncludeTax(false);
      setServiceCharge("0");
    }
  }, [selectedOrder?.id, loading, requestedOrderId]);

  const printBill = async () => {
    if (!selectedOrder) return;
    const popup = window.open("", "_blank", "width=420,height=700");
    if (!popup) {
      window.alert("Allow pop-ups to print the bill.");
      return;
    }
    if (String(selectedOrder.status || "").toLowerCase() === "served" && billLocked) {
      popup.document.write("<p style='font:14px Arial,sans-serif;padding:20px'>Preparing bill…</p>");
      try {
        await persistBill("completed");
        await fetchOrders();
      } catch (requestError) {
        popup.close();
        setError(requestError.response?.data?.message || Object.values(requestError.response?.data?.errors || {}).flat().join(" ") || "Unable to complete this order before printing.");
        return;
      }
    }
    const escape = (value) => String(value ?? "").replace(/[&<>\"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[character]));
    const itemRows = (selectedOrder.items || []).map((item) => {
      const name = item.menuItem?.name || item.menu_item?.name || `Item #${item.menu_item_id}`;
      const quantity = Number(item.quantity || 0);
      const lineTotal = Number(item.total_price ?? Number(item.unit_price || 0) * quantity);
      const lineDiscount = Number(item.discount || 0) * quantity;
      return `<tr><td>${escape(name)}<small>${quantity} × ${money(item.unit_price)}${lineDiscount > 0 ? ` · Discount ${money(lineDiscount)}` : ""}</small></td><td class="amount">${money(lineTotal)}</td></tr>`;
    }).join("");
    const logoUrl = isDarkMode ? darkModeLogo : lightModeLogo;
    const totalRow = (label, amount, strong = false) => `<div class="total${strong ? " strong" : ""}"><span>${label}</span><span>${money(amount)}</span></div>`;
    const remainingRow = due > 0.001 ? totalRow(requiresFullPayment ? "Remaining to pay" : "Balance due", due, true) : "";
    popup.document.write(`<!doctype html><html><head><title>Bill ${escape(selectedOrder.order_number)}</title><style>
      @page{size:80mm auto;margin:5mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#000;margin:0}h1{text-align:center;font-size:20px;margin:0 0 4px}.logo{display:block;max-width:42mm;max-height:18mm;margin:0 auto 5px;object-fit:contain}.center{text-align:center}.meta{border-top:1px dashed #000;border-bottom:1px dashed #000;padding:8px 0;line-height:1.6}table{width:100%;border-collapse:collapse;margin:10px 0}th{text-align:left;border-bottom:1px solid #000;padding:4px 0}td{padding:6px 0;vertical-align:top;border-bottom:1px dotted #aaa}td.amount,th.amount{text-align:right;white-space:nowrap}small{display:block;font-size:10px;margin-top:3px}.totals{border-top:1px dashed #000;padding-top:6px}.total{display:flex;justify-content:space-between;padding:3px 0}.strong{font-size:14px;font-weight:bold;border-top:1px solid #000;margin-top:4px;padding-top:7px}.footer{text-align:center;border-top:1px dashed #000;margin-top:12px;padding-top:9px}
      </style></head><body><img class="logo" src="${escape(logoUrl)}" alt="Restaurant"><h1>${escape(selectedOrder.branch?.name || "RECEIPT")}</h1><div class="center">CUSTOMER BILL</div><div class="meta"><b>Order:</b> ${escape(selectedOrder.order_number || `#${selectedOrder.id}`)}<br>${selectedOrder.table ? `<b>Table:</b> ${escape(selectedOrder.table.table_number || selectedOrder.table.name)}<br>` : ""}<b>Type:</b> ${escape(String(selectedOrder.order_type || "").replace(/_/g, " "))}<br><b>Date:</b> ${escape(new Date(selectedOrder.served_at || selectedOrder.ordered_at || selectedOrder.created_at || Date.now()).toLocaleString())}<br><b>Customer:</b> ${escape(customerName(selectedOrder.customer))}</div><table><thead><tr><th>Item</th><th class="amount">Amount</th></tr></thead><tbody>${itemRows || "<tr><td colspan=\"2\">No items</td></tr>"}</tbody></table><div class="totals">${totalRow("Subtotal", subtotal)}${totalDiscount > 0 ? totalRow("Discount", -totalDiscount) : ""}${taxAmount > 0 ? totalRow("Tax", taxAmount) : ""}${serviceChargeAmount > 0 ? totalRow(selectedOrder.order_type === "delivery" ? "Delivery charges" : "Service charge", serviceChargeAmount) : ""}${totalRow("Total", billTotal, true)}${!requiresFullPayment ? totalRow("Paid", paidTotal) : ""}${recordedCashReceived > 0 ? totalRow("Cash received", recordedCashReceived) : ""}${changeGivenToShow > 0 ? totalRow("Change given", changeGivenToShow) : ""}${remainingRow}</div><div class="footer">Thank you!</div><script>window.onload=()=>{window.print();window.onafterprint=()=>window.close()}</script></body></html>`);
    popup.document.close();
  };

  const persistBill = async (status = selectedOrder?.status) => {
    if (!selectedOrder) return;
    const nextPaymentStatus = due <= 0 ? "paid" : paidTotal > 0 ? "partial" : "unpaid";
    await api.put(`/orders/${selectedOrder.id}`, {
      branch_id: selectedOrder.branch_id,
      table_id: selectedOrder.table_id,
      seat_count: selectedOrder.seat_count,
      customer_id: selectedOrder.customer_id,
      order_type: selectedOrder.order_type,
      status,
      payment_status: nextPaymentStatus,
      customer_note: selectedOrder.customer_note,
      internal_note: selectedOrder.internal_note,
      discount_total: totalDiscount,
      include_tax: includeTax,
      tax_total: taxAmount,
      service_charge_total: serviceChargeAmount,
      grand_total: billTotal,
      paid_total: paidTotal,
      balance_due: due,
    });
  };

  const saveBill = async () => {
    if (!selectedOrder || savingBill || billLocked) return;
    setSavingBill(true);
    setError("");
    try {
      await persistBill();
      await fetchOrders();
    } catch (requestError) {
      setError(requestError.response?.data?.message || Object.values(requestError.response?.data?.errors || {}).flat().join(" ") || "Unable to update the bill.");
    } finally {
      setSavingBill(false);
    }
  };

  const recordPayment = async () => {
    if (!selectedOrder || saving || due <= 0) return;
    if (paymentLines.length === 0 || paymentLines.some((line) => !Number(line.amount) || Number(line.amount) <= 0)) {
      setError("Enter an amount greater than zero for every payment method.");
      return;
    }
    if (nonCashPaymentTotal > due + 0.001) {
      setError("Card and online payments cannot exceed the remaining balance.");
      return;
    }
    if (cashTenderTotal > 0 && cashAppliedTotal <= 0) {
      setError("Each payment method must contribute an amount to the bill.");
      return;
    }
    if (requiresFullPayment && paymentTotal + 0.001 < due) {
      setError("Only bulk orders can be paid partially.");
      return;
    }
    const payments = paymentLines.filter((line) => line.payment_method !== "cash").map((line) => ({
      payment_method: line.payment_method,
      amount: Number(line.amount),
      transaction_reference: line.transaction_reference.trim() || null,
      notes: null,
    }));
    if (cashAppliedTotal > 0) {
      payments.push({
        payment_method: "cash",
        amount: cashTenderTotal,
        transaction_reference: null,
        notes: null,
      });
    }
    setSaving(true);
    setError("");
    try {
      await persistBill();
      await api.post(`/orders/${selectedOrder.id}/payments`, {
        payments,
      });
      setShowPaymentDialog(false);
      setPaymentLines([]);
      await fetchOrders();
    } catch (requestError) {
      setError(requestError.response?.data?.message || Object.values(requestError.response?.data?.errors || {}).flat().join(" ") || "Unable to record payment.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="h-dvh w-full overflow-hidden bg-slate-50 text-slate-950 dark:bg-[#090A0B] dark:text-[#F7F8F8]">
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-white dark:bg-[#121314]">
        <header className="pointer-events-none absolute inset-x-0 top-3 z-40 flex items-center justify-between px-3.5">
          <img src={isDarkMode ? darkModeLogo : lightModeLogo} alt="Restaurant" className="pointer-events-auto hidden h-9 w-auto max-w-36 object-contain sm:block" />
          <nav aria-label="POS sections" className="pointer-events-auto absolute left-1/2 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-full border border-slate-200/80 bg-white/80 px-2 py-1 shadow-lg shadow-slate-900/10 backdrop-blur-xl dark:border-[#1F2226]/90 dark:bg-[#121314]/80 dark:shadow-black/30 sm:max-w-[calc(100vw-18rem)]">
            <Button variant="ghost" size="small" width="auto" height={40} onClick={() => navigate("/dashboard")} aria-label="Go to dashboard" title="Dashboard" className="gap-2 whitespace-nowrap px-3">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1z" /></svg>
              <span>Dashboard</span>
            </Button>
            <Button variant="ghost" size="small" width="auto" height={40} onClick={() => navigate("/pos/new-order")} aria-label="Go to new order" title="New order" className="gap-2 whitespace-nowrap px-3">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14m-7-7h14" /></svg>
              <span>New Order</span>
            </Button>
          </nav>
          <div className="pointer-events-auto flex items-center gap-3">
            <span className="text-sm text-slate-600 dark:text-[#D0D6E0]">Orders: {billingOrders.length}</span>

            <ToggleSwitch
              checked={isDarkMode}
              onChange={toggleTheme}
              size="small"
              leftIcon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></svg>}
              rightIcon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" /></svg>}
            />
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-4 overflow-hidden px-3.5 pb-3.5 pt-20 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:grid-rows-1">
          <section className="min-h-0 overflow-y-auto rounded-xl border border-slate-200 p-4 dark:border-[#1F2226]">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div><h1 className="text-xl font-bold">Orders for Billing</h1><p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">Select an order to review, print, and record any remaining payment.</p></div>
              <div className="w-full sm:w-72"><TextField placeholder="Search order, customer, or table" value={search} onChange={(event) => setSearch(event.target.value)} fullWidth /></div>
            </div>
            {loading ? <div className="py-16 text-center text-sm text-slate-500">Loading orders…</div> : filteredOrders.length ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {filteredOrders.map((order) => {
                  const selected = String(selectedOrder?.id) === String(order.id);
                  const balance = Number(order.balance_due ?? Number(order.grand_total || 0) - Number(order.paid_total || 0));
                  return <button key={order.id} type="button" onClick={() => selectOrder(order.id)} className={`rounded-xl border p-4 text-left transition hover:border-indigo-400 hover:shadow-md ${selected ? "border-indigo-500 ring-2 ring-indigo-500/15" : "border-slate-200 dark:border-[#27292D]"}`}>
                    <div className="flex items-start justify-between gap-2"><div><p className="text-xs uppercase tracking-wide text-slate-500">Order</p><h2 className="mt-1 break-all font-bold">{order.order_number || `#${order.id}`}</h2></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold capitalize text-emerald-700">{String(order.status || "").replace(/_/g, " ")}</span></div>
                    <p className="mt-3 truncate text-sm">{customerName(order.customer)}</p>
                    <div className="mt-4 flex items-end justify-between gap-2"><span className="text-xs capitalize text-slate-500">{String(order.order_type || "").replace(/_/g, " ")}{order.table?.table_number ? ` · Table ${order.table.table_number}` : ""}</span><strong className="text-lg">{money(balance)}</strong></div>
                  </button>;
                })}
              </div>
            ) : <div className="flex min-h-64 flex-col items-center justify-center text-center"><p className="font-semibold">{search ? "No matching orders" : "No orders for billing"}</p><p className="mt-1 text-sm text-slate-500">Draft and cancelled orders are hidden from this list.</p></div>}
          </section>

          <aside className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 p-4 dark:border-[#1F2226]">
            <div className="flex shrink-0 items-start justify-between"><div><h2 className="text-xl font-bold">Billing Details</h2><p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">Review the order, adjust charges, then record payment.</p></div>{selectedOrder && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold capitalize text-emerald-700">{orderStatus}</span>}</div>
            {selectedOrder ? <div className="mt-3 flex min-h-0 flex-1 flex-col">
              <div className="grid shrink-0 grid-cols-2 gap-x-4 gap-y-1 border-y border-dashed border-slate-300 py-2 text-sm">
                <div className="flex justify-between gap-2"><span className="text-slate-500">Order</span><strong>{selectedOrder.order_number || `#${selectedOrder.id}`}</strong></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500">Customer</span><strong className="truncate">{customerName(selectedOrder.customer)}</strong></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500">Type</span><strong className="capitalize">{String(selectedOrder.order_type || "").replace(/_/g, " ")}</strong></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500">{selectedOrder.served_at ? "Served" : "Placed"}</span><strong>{new Date(selectedOrder.served_at || selectedOrder.ordered_at || selectedOrder.created_at || Date.now()).toLocaleString()}</strong></div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto py-2">
                <h3 className="mb-1 text-sm font-semibold">Items</h3>
                {(selectedOrder.items || []).map((item) => <div key={item.id} className="flex justify-between gap-3 border-b border-dotted border-slate-200 py-1.5 text-sm dark:border-[#27292D]"><div className="min-w-0"><p className="truncate font-medium">{item.menuItem?.name || item.menu_item?.name || `Item #${item.menu_item_id}`}</p><p className="text-xs text-slate-500">{item.quantity} × {money(item.unit_price)}</p></div><strong className="shrink-0">{money(item.total_price ?? Number(item.quantity) * Number(item.unit_price))}</strong></div>)}
              </div>

              <section className="shrink-0 border-t border-slate-200 pt-2 dark:border-[#27292D]">
                <div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Adjustments</h3>{billLocked && <span className="text-xs font-medium text-slate-500">Paid · locked</span>}</div>
                <div className="grid grid-cols-2 items-end gap-2">
                  <SelectField label="Discount type" value={discountType} disabled={billLocked} options={[{ value: "none", label: "No discount" }, { value: "percent", label: "Percentage" }, { value: "fixed", label: "Fixed amount" }]} onChange={(event) => setDiscountType(event.target.value)} fullWidth />
                  <NumberField label={discountType === "percent" ? "Discount rate (%)" : "Discount amount"} value={discountAmount} min={0} max={discountType === "percent" ? 100 : undefined} decimals={2} disabled={billLocked || discountType === "none"} onChange={(event) => setDiscountAmount(event.target.value)} fullWidth />
                  <NumberField label={selectedOrder?.order_type === "delivery" ? "Delivery charges" : "Service charge"} value={serviceCharge} min={0} decimals={2} disabled={billLocked} onChange={(event) => setServiceCharge(event.target.value)} fullWidth />
                  <div className="flex min-h-12 items-center"><CheckboxField label="Include tax (18%)" checked={includeTax} disabled={billLocked} onChange={(event) => setIncludeTax(event.target.checked)} /></div>
                </div>
              </section>

              <section className="mt-2 shrink-0 rounded-xl border border-slate-200 p-2.5 text-sm dark:border-[#27292D]">
                <h3 className="mb-1 font-semibold">Bill totals</h3>
                <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{money(subtotal)}</span></div>
                {itemDiscountTotal > 0 && <div className="flex justify-between"><span className="text-slate-500">Item discounts</span><span>-{money(itemDiscountTotal)}</span></div>}
                <div className="flex justify-between"><span className="text-slate-500">Order discount</span><span>-{money(orderDiscount)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Tax</span><span>{money(taxAmount)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">{selectedOrder?.order_type === "delivery" ? "Delivery charges" : "Service charge"}</span><span>{money(serviceChargeAmount)}</span></div>
                <div className="mt-1 flex justify-between border-t border-slate-200 pt-1 font-bold dark:border-[#27292D]"><span>Bill total</span><span>{money(billTotal)}</span></div>
                {!requiresFullPayment && <div className="flex justify-between text-slate-500"><span>Paid</span><span>{money(paidTotal)}</span></div>}
                {recordedCashReceived > 0 && <div className="flex justify-between text-slate-500"><span>Cash received</span><span>{money(recordedCashReceived)}</span></div>}
                {changeGivenToShow > 0 && <div className="flex justify-between text-emerald-700"><span>Change given</span><span>{money(changeGivenToShow)}</span></div>}
                {due > 0.001 && <div className="flex justify-between text-base font-bold"><span>{requiresFullPayment ? "Remaining to pay" : "Balance due"}</span><span>{money(due)}</span></div>}
              </section>

              <div className="mt-2 grid shrink-0 grid-cols-2 gap-2">
                <Button variant="outlined" disabled={savingBill || saving || billLocked} onClick={saveBill}>{savingBill ? "Saving..." : "Save Bill"}</Button>
                <Button variant="outlined" disabled={savingBill || saving} onClick={printBill}>Print Bill</Button>
                {due > 0
                  ? <Button className="col-span-2" variant="primary" disabled={savingBill || saving} onClick={() => { setError(""); setPaymentLines([{ payment_method: "cash", amount: due.toFixed(2), transaction_reference: "" }]); setShowPaymentDialog(true); }}>Record Payment</Button>
                  : <p className="col-span-2 rounded-lg bg-emerald-50 px-3 py-2 text-center text-sm font-semibold text-emerald-700">Fully paid</p>}
              </div>
            </div> : <div className="flex min-h-64 flex-1 flex-col items-center justify-center text-center text-slate-500"><p className="font-medium">Select an order</p><p className="mt-1 text-sm">The bill and payment options will appear here.</p></div>}
          </aside>
        </div>
        {error && <p role="alert" className="mx-4 mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </div>

      <Dialog isOpen={showPaymentDialog} onClose={() => !saving && setShowPaymentDialog(false)} title="Record Payment" size="medium" primaryButtonText={saving ? "Recording…" : "Record Payment"} primaryButtonDisabled={saving || paymentLines.length === 0 || paymentLines.some((line) => !Number(line.amount) || Number(line.amount) <= 0) || nonCashPaymentTotal > due + 0.001 || (cashTenderTotal > 0 && cashAppliedTotal <= 0) || (requiresFullPayment && paymentTotal + 0.001 < due)} secondaryButtonDisabled={saving} onPrimaryButtonClick={recordPayment} onSecondaryButtonClick={() => setShowPaymentDialog(false)}>
        {selectedOrder && <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-[#161719]"><span>{requiresFullPayment ? "Amount to pay in full" : "Balance due"}</span><strong>{money(due)}</strong></div>
          {paymentLines.map((line, index) => <div key={index} className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-[#27292D]">
            <div className="flex items-center justify-between"><strong>Payment {index + 1}</strong>{paymentLines.length > 1 && <button type="button" className="text-xs text-red-600" onClick={() => setPaymentLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}>Remove</button>}</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <SelectField label="Payment method" value={line.payment_method} options={[{ value: "cash", label: "Cash" }, { value: "card", label: "Card" }, { value: "online", label: "Online" }]} onChange={(event) => setPaymentLines((current) => current.map((entry, lineIndex) => lineIndex === index ? { ...entry, payment_method: event.target.value } : entry))} fullWidth />
              <NumberField label={line.payment_method === "cash" ? "Cash received" : "Amount"} value={line.amount} min={0.01} decimals={2} onChange={(event) => setPaymentLines((current) => current.map((entry, lineIndex) => lineIndex === index ? { ...entry, amount: event.target.value } : entry))} fullWidth />
            </div>
            {line.payment_method === "cash" && <div className="space-y-1"><p className="text-xs text-slate-500">Suggested cash amounts</p><div className="flex flex-wrap gap-2">{cashAmountSuggestions(Math.max(0, due - nonCashPaymentTotal - (cashTenderTotal - (Number(line.amount) || 0)))).map((amount) => <button key={amount} type="button" onClick={() => setPaymentLines((current) => current.map((entry, lineIndex) => lineIndex === index ? { ...entry, amount: amount.toFixed(2) } : entry))} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium hover:border-indigo-500 hover:bg-indigo-50 dark:border-[#383B40] dark:hover:bg-[#25283B]">{money(amount)}</button>)}</div></div>}
            {(line.payment_method === "card" || line.payment_method === "online") && <TextField label="Transaction reference (optional)" value={line.transaction_reference} onChange={(event) => setPaymentLines((current) => current.map((entry, lineIndex) => lineIndex === index ? { ...entry, transaction_reference: event.target.value } : entry))} fullWidth />}
          </div>)}
          <Button variant="outlined" onClick={() => setPaymentLines((current) => [...current, { payment_method: "card", amount: "", transaction_reference: "" }])}>Add another payment method</Button>
          <div className="flex items-center justify-between border-t border-slate-200 pt-2 dark:border-[#27292D]"><span>Amount being recorded</span><strong>{money(paymentTotal)}</strong></div>
          {changeDue > 0 && <div className="flex items-center justify-between text-emerald-700"><span>Change</span><strong>{money(changeDue)}</strong></div>}
          {requiresFullPayment && paymentTotal + 0.001 < due && <p role="alert" className="text-amber-700">This order must be paid in full. Only bulk orders may be paid partially.</p>}
          {nonCashPaymentTotal > due && <p role="alert" className="text-red-600">Card and online payments cannot exceed the remaining balance.</p>}
          {cashTenderTotal > 0 && cashAppliedTotal <= 0 && <p role="alert" className="text-red-600">Cash must contribute to the bill; card and online payments already cover the balance.</p>}
          {error && <p role="alert" className="text-red-600">{error}</p>}
        </div>}
      </Dialog>
    </main>
  );
};
