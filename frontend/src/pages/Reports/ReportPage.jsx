import { Button, SelectField } from "../../components/DataFields";
import { Table } from "../../components/Tables";
import { useReportData } from "./useReportData";

const currency = (value) => new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", maximumFractionDigits: 2 }).format(Number(value || 0));
const titleCase = (value) => String(value || "—").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const dateTime = (value) => value ? new Date(value).toLocaleString() : "—";

const summaries = {
  orders: { title: "Orders Report", description: "Order level status, branch, payment, and total details for the selected period." },
  sales: { title: "Sales Report", description: "Sales totals, collections, discounts, and daily trends." },
  payments: { title: "Payment Report", description: "Recorded payments by method, date, order, and customer." },
  items: { title: "Menu Performance", description: "Menu item quantities and sales performance." },
  customers: { title: "Customer Report", description: "Customer ordering activity and sales contribution." },
  inventory: { title: "Ingredient Usage", description: "Estimated ingredient usage based on sales and saved recipes." },
  operations: { title: "Operations Report", description: "Order statuses, order types, and recorded service timings." },
  branches: { title: "Branch Performance", description: "Compare sales, order volume, and payment collection across branches." },
  staff: { title: "Staff Activity", description: "Review orders attributed to the staff member who created them." },
  suppliers: { title: "Supplier Directory", description: "Review active supplier contacts registered in the system." },
};

const StatCard = ({ label, value, hint }) => <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#27292D] dark:bg-[#121314]"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#8A8F98]">{label}</p><p className="mt-2 text-2xl font-bold tabular-nums text-slate-950 dark:text-[#F7F8F8]">{value}</p>{hint && <p className="mt-1 text-xs text-slate-500 dark:text-[#8A8F98]">{hint}</p>}</div>;

const ReportFilters = ({ report }) => (
  <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-[#27292D] dark:bg-[#121314]">
    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-[#D0D6E0]">From<input type="date" value={report.from} max={report.to} onChange={(event) => report.setFrom(event.target.value)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-[#27292D] dark:bg-[#161719] dark:text-[#F7F8F8]" /></label>
    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-[#D0D6E0]">To<input type="date" value={report.to} min={report.from} onChange={(event) => report.setTo(event.target.value)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-[#27292D] dark:bg-[#161719] dark:text-[#F7F8F8]" /></label>
    <div className="min-w-52"><SelectField label="Branch" value={report.branchId} disabled={report.branchLocked} options={[{ value: "", label: "All available branches" }, ...(report.data?.branches || []).map((branch) => ({ value: String(branch.id), label: branch.name }))]} onChange={(event) => report.setBranchId(event.target.value)} /></div>
    <Button variant="secondary" onClick={report.refresh} loading={report.loading}>Refresh</Button>
  </div>
);

const ReportTable = ({ title, columns, rows, loading, emptyMessage }) => {
  const exportCsv = () => {
    if (!rows?.length) return;
    const quote = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const csv = [columns.map((column) => quote(column.label)).join(","), ...rows.map((row) => columns.map((column) => quote(row[column.key])).join(","))].join("\r\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  return <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#27292D] dark:bg-[#121314]">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold text-slate-950 dark:text-[#F7F8F8]">{title}</h2><Button variant="secondary" size="small" disabled={!rows?.length} onClick={exportCsv}>Export CSV</Button></div>
    <Table columns={columns} data={rows || []} loading={loading} searchable pagination emptyMessage={emptyMessage || "No records for this period."} />
  </section>;
};

const DailyBars = ({ rows }) => {
  const max = Math.max(1, ...(rows || []).map((row) => Number(row.sales || 0)));
  return <div className="space-y-2.5">{(rows || []).slice(-14).map((row) => <div key={row.date} className="grid grid-cols-[76px_minmax(0,1fr)_120px] items-center gap-3 text-xs"><span className="text-slate-500 dark:text-[#8A8F98]">{new Date(`${row.date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span><div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A1C20]"><div className="h-full rounded-full bg-indigo-500 dark:bg-[#7178FF]" style={{ width: `${Math.max(2, Number(row.sales || 0) / max * 100)}%` }} /></div><strong className="text-right tabular-nums text-slate-800 dark:text-[#D0D6E0]">{currency(row.sales)}</strong></div>)}</div>;
};

const reportContent = (kind, data, loading) => {
  const summary = data?.summary || {};
  const moneyStats = [
    { label: "Sales", value: currency(summary.sales), hint: `${summary.orders || 0} orders` },
    { label: "Collected", value: currency(summary.collected), hint: "Payments applied to orders" },
    { label: "Outstanding", value: currency(summary.outstanding), hint: "Remaining order balances" },
    { label: "Average order", value: currency(summary.average_order), hint: `Discounts ${currency(summary.discounts)}` },
  ];
  if (kind === "orders") return <>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><StatCard label="Orders in range" value={(data?.order_statuses || []).reduce((total, row) => total + Number(row.count || 0), 0)} /><StatCard label="Sales orders" value={summary.orders || 0} hint="Drafts and cancelled orders excluded" /><StatCard label="Sales" value={currency(summary.sales)} /><StatCard label="Cancelled" value={summary.cancelled_orders || 0} /></div>
    <ReportTable title="Order Details" columns={[{ key: "date_label", label: "Date" }, { key: "order_number", label: "Order" }, { key: "customer", label: "Customer" }, { key: "branch", label: "Branch" }, { key: "type_label", label: "Type" }, { key: "status_label", label: "Status" }, { key: "payment_status_label", label: "Payment" }, { key: "total_label", label: "Total" }, { key: "paid_label", label: "Paid" }, { key: "balance_label", label: "Balance" }]} rows={(data?.orders || []).map((row) => ({ ...row, date_label: dateTime(row.date), type_label: titleCase(row.type), status_label: titleCase(row.status), payment_status_label: titleCase(row.payment_status), total_label: currency(row.total), paid_label: currency(row.paid), balance_label: currency(row.balance) }))} loading={loading} emptyMessage="No orders in this period." />
    <p className="text-xs text-slate-500 dark:text-[#8A8F98]">The latest 500 orders in the selected date range are listed.</p>
  </>;
  if (kind === "sales") return <>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[...moneyStats, { label: "Tax", value: currency(summary.tax) }, { label: "Service charge", value: currency(summary.service_charge) }].map((stat) => <StatCard key={stat.label} {...stat} />)}</div>
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#27292D] dark:bg-[#121314]"><h2 className="font-semibold">Daily Sales Trend</h2><DailyBars rows={data?.daily_sales} /></section>
    <ReportTable title="Daily Sales Details" columns={[{ key: "date", label: "Date" }, { key: "orders", label: "Orders" }, { key: "sales_label", label: "Sales" }, { key: "collected_label", label: "Collected" }]} rows={(data?.daily_sales || []).map((row) => ({ ...row, sales_label: currency(row.sales), collected_label: currency(row.collected) }))} loading={loading} />
    <ReportTable title="Sales by Order Type" columns={[{ key: "type_label", label: "Order Type" }, { key: "orders", label: "Orders" }, { key: "sales_label", label: "Sales" }]} rows={(data?.order_types || []).map((row) => ({ ...row, type_label: titleCase(row.type), sales_label: currency(row.sales) }))} loading={loading} />
  </>;
  if (kind === "payments") return <>
    <div className="grid gap-3 sm:grid-cols-3"><StatCard label="Payments recorded" value={summary.payments_count || 0} /><StatCard label="Collected in selected dates" value={currency((data?.payment_methods || []).reduce((total, row) => total + Number(row.amount || 0), 0))} /><StatCard label="Outstanding order balances" value={currency(summary.outstanding)} /></div>
    <ReportTable title="Payment Methods" columns={[{ key: "method_label", label: "Method" }, { key: "count", label: "Payments" }, { key: "amount_label", label: "Amount" }]} rows={(data?.payment_methods || []).map((row) => ({ ...row, method_label: titleCase(row.method), amount_label: currency(row.amount) }))} loading={loading} />
    <ReportTable title="Payment Transactions" columns={[{ key: "date_label", label: "Date" }, { key: "order_number", label: "Order" }, { key: "customer", label: "Customer" }, { key: "method_label", label: "Method" }, { key: "amount_label", label: "Amount" }, { key: "reference", label: "Reference" }]} rows={(data?.payments || []).map((row) => ({ ...row, date_label: dateTime(row.date), method_label: titleCase(row.method), amount_label: currency(row.amount) }))} loading={loading} emptyMessage="No payment transactions in this period." />
  </>;
  if (kind === "items") return <>
    <div className="grid gap-3 sm:grid-cols-3"><StatCard label="Sales" value={currency(summary.sales)} /><StatCard label="Orders" value={summary.orders || 0} /><StatCard label="Menu items sold" value={(data?.top_items || []).reduce((total, row) => total + Number(row.quantity || 0), 0)} hint="Quantity across listed items" /></div>
    <ReportTable title="Top Selling Menu Items" columns={[{ key: "name", label: "Menu Item" }, { key: "sku", label: "SKU" }, { key: "quantity", label: "Quantity Sold" }, { key: "orders", label: "Order Lines" }, { key: "sales_label", label: "Sales" }]} rows={(data?.top_items || []).map((row) => ({ ...row, sales_label: currency(row.sales) }))} loading={loading} emptyMessage="No menu item sales in this period." />
  </>;
  if (kind === "customers") return <>
    <div className="grid gap-3 sm:grid-cols-3"><StatCard label="Sales" value={currency(summary.sales)} /><StatCard label="Orders" value={summary.orders || 0} /><StatCard label="Customers with orders" value={(data?.customers || []).length} hint="Top 100 shown" /></div>
    <ReportTable title="Customer Activity" columns={[{ key: "customer_code", label: "Customer Code" }, { key: "name", label: "Customer" }, { key: "orders", label: "Orders" }, { key: "sales_label", label: "Sales" }]} rows={(data?.customers || []).map((row) => ({ ...row, sales_label: currency(row.sales) }))} loading={loading} emptyMessage="No identified customer orders in this period." />
  </>;
  if (kind === "inventory") return <>
    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">Ingredient usage is estimated from sold menu item quantities and saved recipes. Live stock balances and supplier receipts are available in Inventory and GRN.</div>
    <ReportTable title="Estimated Ingredient Usage" columns={[{ key: "name", label: "Raw Material" }, { key: "sku", label: "SKU" }, { key: "estimated_quantity", label: "Estimated Quantity" }, { key: "unit", label: "Recipe Unit" }, { key: "menu_items", label: "Used In Menu Items" }]} rows={data?.inventory_usage || []} loading={loading} emptyMessage="No recipe-based ingredient usage for this period." />
  </>;
  if (kind === "branches") return <>
    <div className="grid gap-3 sm:grid-cols-3"><StatCard label="Branches reporting sales" value={(data?.branch_performance || []).length} /><StatCard label="Sales" value={currency(summary.sales)} /><StatCard label="Orders" value={summary.orders || 0} /></div>
    <ReportTable title="Branch Sales Performance" columns={[{ key: "branch", label: "Branch" }, { key: "orders", label: "Orders" }, { key: "sales_label", label: "Sales" }, { key: "collected_label", label: "Collected" }]} rows={(data?.branch_performance || []).map((row) => ({ ...row, sales_label: currency(row.sales), collected_label: currency(row.collected) }))} loading={loading} emptyMessage="No branch sales in this period." />
  </>;
  if (kind === "staff") return <>
    <div className="grid gap-3 sm:grid-cols-3"><StatCard label="Staff with orders" value={(data?.staff_activity || []).length} /><StatCard label="Sales" value={currency(summary.sales)} /><StatCard label="Orders" value={summary.orders || 0} /></div>
    <ReportTable title="Staff Order Activity" columns={[{ key: "staff", label: "Staff Member" }, { key: "orders", label: "Orders Created" }, { key: "cancelled", label: "Cancelled" }, { key: "sales_label", label: "Sales on Orders" }]} rows={(data?.staff_activity || []).map((row) => ({ ...row, sales_label: currency(row.sales) }))} loading={loading} emptyMessage="No staff-created orders in this period." />
  </>;
  if (kind === "suppliers") return <>
    <div className="grid gap-3 sm:grid-cols-3"><StatCard label="Suppliers" value={data?.supplier_summary?.total || 0} /><StatCard label="Active" value={data?.supplier_summary?.active || 0} /><StatCard label="Inactive" value={data?.supplier_summary?.inactive || 0} /></div>
    <ReportTable title="Supplier Contacts" columns={[{ key: "supplier_code", label: "Supplier Code" }, { key: "company_name", label: "Company" }, { key: "contact_person", label: "Contact" }, { key: "phone", label: "Phone" }, { key: "email", label: "Email" }, { key: "location", label: "Location" }, { key: "status_label", label: "Status" }]} rows={(data?.suppliers || []).map((row) => ({ ...row, contact_person: row.contact_person || "—", phone: row.phone || "—", email: row.email || "—", location: [row.city, row.district].filter(Boolean).join(", ") || "—", status_label: titleCase(row.status) }))} loading={loading} emptyMessage="No suppliers are registered." />
  </>;
  return <>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><StatCard label="Orders placed" value={(data?.order_statuses || []).reduce((total, row) => total + Number(row.count || 0), 0)} /><StatCard label="Cancelled" value={summary.cancelled_orders || 0} /><StatCard label="Confirmation to ready" value={data?.operations?.confirmation_to_ready_minutes == null ? "—" : `${data.operations.confirmation_to_ready_minutes} min`} /><StatCard label="Ready to served" value={data?.operations?.ready_to_served_minutes == null ? "—" : `${data.operations.ready_to_served_minutes} min`} /></div>
    <div className="grid gap-4 xl:grid-cols-2"><ReportTable title="Orders by Status" columns={[{ key: "status_label", label: "Status" }, { key: "count", label: "Orders" }, { key: "sales_label", label: "Sales" }]} rows={(data?.order_statuses || []).map((row) => ({ ...row, status_label: titleCase(row.status), sales_label: currency(row.sales) }))} loading={loading} /><ReportTable title="Orders by Type" columns={[{ key: "type_label", label: "Order Type" }, { key: "orders", label: "Orders" }, { key: "sales_label", label: "Sales" }]} rows={(data?.order_types || []).map((row) => ({ ...row, type_label: titleCase(row.type), sales_label: currency(row.sales) }))} loading={loading} /><ReportTable title="Dine-in Table Activity" columns={[{ key: "table", label: "Table" }, { key: "orders", label: "Orders" }, { key: "sales_label", label: "Sales" }]} rows={(data?.table_usage || []).map((row) => ({ ...row, sales_label: currency(row.sales) }))} loading={loading} emptyMessage="No dine-in table orders in this period." /></div>
    <div className="grid gap-3 sm:grid-cols-2"><StatCard label="Delivery time" value={data?.operations?.delivery_minutes == null ? "—" : `${data.operations.delivery_minutes} min`} hint="Average out-for-delivery to delivered" /><StatCard label="Cancelled orders" value={summary.cancelled_orders || 0} hint="Included in status counts; excluded from sales" /></div>
  </>;
};

export const ReportPage = ({ kind }) => {
  const report = useReportData();
  const heading = summaries[kind];
  return <div className="space-y-4">
    <header><p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-600 dark:text-[#B7BEFF]">Reports</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 dark:text-[#F7F8F8]">{heading.title}</h1><p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">{heading.description}</p></header>
    <ReportFilters report={report} />
    {report.error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{report.error}</div>}
    {reportContent(kind, report.data, report.loading)}
  </div>;
};

export { ReportFilters, StatCard, currency, titleCase };
