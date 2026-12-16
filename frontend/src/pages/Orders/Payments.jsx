import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, NumberField, SelectField, TextField } from "../../components/DataFields";
import { Dialog } from "../../components/Popups";
import { Table } from "../../components/Tables";
import api from "../../axiosClient";

const money = (value) => {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount.toFixed(2) : "0.00";
};

const formatDateTime = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

export const Payments = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [payingOrder, setPayingOrder] = useState(null);
  const [paymentLines, setPaymentLines] = useState([]);
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get("/orders");
      const payload = response.data?.data;
      setOrders(Array.isArray(payload) ? payload : []);
    } catch (error) {
      console.error("Failed to load payment history:", error);
      setFormError(error.response?.data?.message || "Unable to load payments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const paymentRows = useMemo(() => orders.flatMap((order) =>
    (order.payments || []).map((payment) => ({
      id: payment.id,
      order_number: order.order_number || `#${order.id}`,
      customer: [order.customer?.first_name, order.customer?.last_name].filter(Boolean).join(" ") || "Walk-in Customer",
      payment_method: String(payment.payment_method || "").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
      amount: money(payment.amount),
      transaction_reference: payment.transaction_reference || "—",
      date: formatDateTime(payment.created_at),
      rawDate: payment.created_at || "",
    })),
  ).sort((a, b) => new Date(b.rawDate || 0) - new Date(a.rawDate || 0)), [orders]);

  const payableOrders = useMemo(() => orders.filter((order) =>
    !["draft", "cancelled"].includes(String(order.status || "").toLowerCase()) &&
    Number(order.balance_due ?? Number(order.grand_total || 0) - Number(order.paid_total || 0)) > 0,
  ), [orders]);

  const chooseOrder = async (orderId) => {
    setSelectedOrderId(orderId);
    setPayingOrder(null);
    setPaymentLines([]);
    setFormError("");
    if (!orderId) return;
    try {
      const response = await api.get(`/orders/${orderId}`);
      const order = response.data.data;
      const balanceDue = Math.max(0, Number(order.balance_due ?? Number(order.grand_total || 0) - Number(order.paid_total || 0)));
      setPayingOrder({ ...order, balance_due: balanceDue });
      setPaymentLines([{ payment_method: "cash", amount: balanceDue.toFixed(2), transaction_reference: "" }]);
    } catch (error) {
      setFormError(error.response?.data?.message || "Unable to load this order for payment.");
    }
  };

  const closeDialog = () => {
    if (isSaving) return;
    setShowCreateDialog(false);
    setSelectedOrderId("");
    setPayingOrder(null);
    setPaymentLines([]);
    setFormError("");
  };

  const submitPayment = async () => {
    if (!payingOrder || isSaving) return;
    const total = paymentLines.reduce((sum, line) => sum + Number(line.amount || 0), 0);
    if (paymentLines.some((line) => !Number(line.amount) || Number(line.amount) <= 0)) {
      setFormError("Enter an amount greater than zero for every payment method.");
      return;
    }
    if (total > Number(payingOrder.balance_due || 0) + 0.001) {
      setFormError("Payment total cannot exceed the remaining balance.");
      return;
    }

    setIsSaving(true);
    setFormError("");
    try {
      await api.post(`/orders/${payingOrder.id}/payments`, {
        payments: paymentLines.map((line) => ({
          payment_method: line.payment_method,
          amount: Number(line.amount),
          transaction_reference: line.transaction_reference.trim() || null,
        })),
      });
      setShowCreateDialog(false);
      setSelectedOrderId("");
      setPayingOrder(null);
      setPaymentLines([]);
      await fetchOrders();
    } catch (error) {
      setFormError(error.response?.data?.message || Object.values(error.response?.data?.errors || {}).flat().join(" ") || "Unable to record this payment.");
    } finally {
      setIsSaving(false);
    }
  };

  const columns = [
    { key: "order_number", label: "Order", sortable: true },
    { key: "customer", label: "Customer", sortable: true },
    { key: "payment_method", label: "Method", sortable: true },
    { key: "amount", label: "Amount", sortable: true },
    { key: "transaction_reference", label: "Reference" },
    { key: "date", label: "Paid at", sortable: true },
  ];

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-950 dark:text-[#F7F8F8]">Payments</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">View recorded payments and collect payment for an order.</p>
        </div>
        <Button variant="primary" onClick={() => { setFormError(""); setShowCreateDialog(true); }}>Create Payment</Button>
      </div>

      <Table
        columns={columns}
        data={paymentRows}
        loading={loading}
        searchable
        pagination
        emptyMessage="No payments have been recorded"
      />

      <Dialog
        isOpen={showCreateDialog}
        onClose={closeDialog}
        title="Create Payment"
        size="medium"
        primaryButtonText={isSaving ? "Recording..." : "Record Payment"}
        primaryButtonDisabled={isSaving || !payingOrder || paymentLines.length === 0}
        secondaryButtonDisabled={isSaving}
        onPrimaryButtonClick={submitPayment}
        onSecondaryButtonClick={closeDialog}
      >
        <div className="space-y-4">
          <SelectField
            label="Order"
            required
            value={selectedOrderId}
            options={[
              { value: "", label: "Select an order" },
              ...payableOrders.map((order) => ({
                value: String(order.id),
                label: `${order.order_number || `#${order.id}`} · Balance ${money(order.balance_due ?? Number(order.grand_total || 0) - Number(order.paid_total || 0))}`,
              })),
            ]}
            onChange={(event) => chooseOrder(event.target.value)}
          />

          {payingOrder && (
            <>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-3 text-sm dark:bg-[#161719]">
                <span className="text-slate-600 dark:text-[#D0D6E0]">Remaining balance</span>
                <strong className="text-lg tabular-nums text-slate-950 dark:text-[#F7F8F8]">{money(payingOrder.balance_due)}</strong>
              </div>

              {paymentLines.map((line, index) => (
                <div key={index} className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-[#27292D]">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">Payment {index + 1}</span>
                    {paymentLines.length > 1 && <button type="button" className="text-xs text-red-600" onClick={() => setPaymentLines((current) => current.filter((_, i) => i !== index))}>Remove</button>}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <SelectField
                      label="Payment method"
                      required
                      value={line.payment_method}
                      options={[{ value: "cash", label: "Cash" }, { value: "card", label: "Card" }, { value: "online", label: "Online" }]}
                      onChange={(event) => setPaymentLines((current) => current.map((entry, i) => i === index ? { ...entry, payment_method: event.target.value } : entry))}
                    />
                    <NumberField
                      label="Amount"
                      required
                      min={0.01}
                      decimals={2}
                      value={line.amount}
                      onChange={(event) => setPaymentLines((current) => current.map((entry, i) => i === index ? { ...entry, amount: event.target.value } : entry))}
                    />
                  </div>
                  {(line.payment_method === "card" || line.payment_method === "online") && (
                    <TextField
                      label="Transaction reference (optional)"
                      value={line.transaction_reference}
                      onChange={(event) => setPaymentLines((current) => current.map((entry, i) => i === index ? { ...entry, transaction_reference: event.target.value } : entry))}
                    />
                  )}
                </div>
              ))}
              <Button variant="secondary" onClick={() => setPaymentLines((current) => [...current, { payment_method: "card", amount: "", transaction_reference: "" }])}>Add another payment method</Button>
              <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-sm dark:border-[#27292D]">
                <span>Amount being recorded</span>
                <strong>{money(paymentLines.reduce((sum, line) => sum + Number(line.amount || 0), 0))}</strong>
              </div>
            </>
          )}
          {formError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">{formError}</p>}
        </div>
      </Dialog>
    </div>
  );
};

export default Payments;
