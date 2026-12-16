import { Link } from "react-router-dom";
import { ReportFilters, StatCard, currency, titleCase } from "./ReportPage";
import { useReportData } from "./useReportData";

const reportLinks = [
  ["Orders Report", "Order level details, status, payment, and totals.", "/reports/orders"],
  ["Sales Report", "Daily sales, discounts, collections, and order type totals.", "/reports/sales"],
  ["Payment Report", "Payment methods, transactions, and outstanding balances.", "/reports/payments"],
  ["Menu Performance", "Best selling menu items and item sales totals.", "/reports/menu-performance"],
  ["Customer Report", "Customer order counts and sales contribution.", "/reports/customers"],
  ["Ingredient Usage", "Recipe-based estimated ingredient consumption.", "/reports/inventory"],
  ["Operations Report", "Order status distribution and service timing.", "/reports/operations"],
  ["Branch Performance", "Compare sales and collections between branches.", "/reports/branches"],
  ["Staff Activity", "Orders and sales attributed to order creators.", "/reports/staff"],
  ["Supplier Directory", "Supplier contacts and active status summary.", "/reports/suppliers"],
];

export const ReportsHome = () => {
  const report = useReportData();
  const data = report.data;
  const summary = data?.summary || {};
  const max = Math.max(1, ...(data?.daily_sales || []).map((row) => Number(row.sales || 0)));
  return <div className="space-y-5">
    <header><p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-600 dark:text-[#B7BEFF]">Insights</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 dark:text-[#F7F8F8]">Reports</h1><p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">Review sales, payments, menu performance, customers, kitchen operations, and ingredient usage.</p></header>
    <ReportFilters report={report} />
    {report.error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{report.error}</div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Sales" value={currency(summary.sales)} hint={`${summary.orders || 0} orders`} />
      <StatCard label="Collected" value={currency(summary.collected)} hint={`${summary.payments_count || 0} payments in range`} />
      <StatCard label="Outstanding" value={currency(summary.outstanding)} />
      <StatCard label="Average Order" value={currency(summary.average_order)} hint={`${summary.cancelled_orders || 0} cancelled`} />
    </div>
    <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#27292D] dark:bg-[#121314]"><div className="mb-4 flex items-center justify-between"><h2 className="font-semibold text-slate-950 dark:text-[#F7F8F8]">Recent Daily Sales</h2><Link to="/reports/sales" className="text-sm font-semibold text-indigo-700 hover:underline dark:text-[#B7BEFF]">Open sales report</Link></div><div className="space-y-2.5">{(data?.daily_sales || []).slice(-10).map((row) => <div key={row.date} className="grid grid-cols-[76px_minmax(0,1fr)_120px] items-center gap-3 text-xs"><span className="text-slate-500 dark:text-[#8A8F98]">{new Date(`${row.date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span><div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A1C20]"><div className="h-full rounded-full bg-indigo-500 dark:bg-[#7178FF]" style={{ width: `${Math.max(2, Number(row.sales || 0) / max * 100)}%` }} /></div><strong className="text-right tabular-nums text-slate-800 dark:text-[#D0D6E0]">{currency(row.sales)}</strong></div>)}{!report.loading && !(data?.daily_sales || []).length && <p className="text-sm text-slate-500">No sales in this date range.</p>}</div></section>
    <section><h2 className="mb-3 font-semibold text-slate-950 dark:text-[#F7F8F8]">Report Pages</h2><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{reportLinks.map(([name, description, path]) => <Link key={path} to={path} className="group rounded-xl border border-slate-200 bg-white p-4 transition hover:border-indigo-300 hover:shadow-sm dark:border-[#27292D] dark:bg-[#121314] dark:hover:border-[#5E6AD2]"><div className="flex items-center justify-between"><h3 className="font-semibold text-slate-950 dark:text-[#F7F8F8]">{name}</h3><span className="text-lg text-indigo-600 transition-transform group-hover:translate-x-1 dark:text-[#B7BEFF]">→</span></div><p className="mt-2 text-sm text-slate-500 dark:text-[#8A8F98]">{description}</p></Link>)}</div></section>
    {data?.order_statuses?.length > 0 && <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#27292D] dark:bg-[#121314]"><h2 className="mb-3 font-semibold">Order Status Snapshot</h2><div className="flex flex-wrap gap-2">{data.order_statuses.map((row) => <span key={row.status} className="rounded-lg bg-slate-100 px-3 py-2 text-sm dark:bg-[#1A1C20]">{titleCase(row.status)} <strong className="ml-1">{row.count}</strong></span>)}</div></section>}
  </div>;
};

export default ReportsHome;
