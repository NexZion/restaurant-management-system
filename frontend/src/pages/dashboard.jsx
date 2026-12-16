import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FiActivity,
  FiAlertTriangle,
  FiArrowUpRight,
  FiCalendar,
  FiCheckCircle,
  FiClock,
  FiCoffee,
  FiDollarSign,
  FiGrid,
  FiShoppingBag,
  FiTruck,
  FiUsers,
} from "react-icons/fi";
import api from "../axiosClient";

const unwrapList = (response) => {
  let value = response?.data;
  for (let depth = 0; depth < 4; depth += 1) {
    if (Array.isArray(value)) return value;
    if (!value || typeof value !== "object") return [];
    value = value.data;
  }
  return [];
};

const money = (value) => new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  minimumFractionDigits: 2,
}).format(Number(value || 0));

const formatStatus = (value) => String(value || "unknown").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const dateFrom = (...values) => {
  const value = values.find(Boolean);
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const isToday = (value) => {
  const date = dateFrom(value);
  const today = new Date();
  return Boolean(date && date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate());
};
const customerName = (customer) => [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") || "Walk-in customer";

const toneClasses = {
  blue: "bg-blue-50 text-blue-600 ring-blue-100 dark:bg-[#121314] dark:text-[#D0D6E0] dark:ring-white/5",
  emerald: "bg-emerald-50 text-emerald-600 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20",
  amber: "bg-amber-50 text-amber-600 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20",
  violet: "bg-violet-50 text-violet-600 ring-violet-100 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/20",
};

const statusClass = (status) => {
  const normalized = String(status || "").toLowerCase();
  if (["ready", "served", "delivered", "completed", "paid", "available"].includes(normalized)) return "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300";
  if (["confirmed", "preparing", "out_for_delivery", "occupied"].includes(normalized)) return "bg-blue-50 text-blue-700 dark:bg-[#121314] dark:text-[#D0D6E0]";
  if (["cancelled", "inactive"].includes(normalized)) return "bg-slate-100 text-slate-600 dark:bg-[#161719] dark:text-[#8A8F98]";
  return "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300";
};

const Panel = ({ children, className = "" }) => (
  <section className={`rounded-lg border border-slate-200/80 bg-white/90 shadow-[0_18px_45px_-35px_rgba(15,23,42,0.55)] backdrop-blur-sm dark:border-white/5 dark:bg-[#121314] ${className}`}>
    {children}
  </section>
);

const SectionHeader = ({ icon: Icon, title }) => (
  <div className="flex items-center gap-2.5 border-b border-slate-200/80 px-4.5 py-3.5 dark:border-white/5">
    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700 ring-1 ring-slate-200 dark:bg-[#161719] dark:text-[#D0D6E0] dark:ring-white/5"><Icon className="size-4" /></span>
    <h2 className="truncate text-base font-semibold text-slate-950 dark:text-[#F7F8F8]">{title}</h2>
  </div>
);

const StatusPill = ({ status }) => (
  <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusClass(status)}`}>{formatStatus(status)}</span>
);

export const Dashboard = () => {
  const [orders, setOrders] = useState([]);
  const [tables, setTables] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshError, setRefreshError] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setRefreshError("");
    const endpoints = ["/orders", "/restaurant-tables", "/menu-items", "/customers", "/raw-materials"];
    const results = await Promise.allSettled(endpoints.map((endpoint) => api.get(endpoint)));
    const setters = [setOrders, setTables, setMenuItems, setCustomers, setRawMaterials];
    results.forEach((result, index) => {
      if (result.status === "fulfilled") setters[index](unwrapList(result.value));
      else setters[index]([]);
    });
    if (results.every((result) => result.status === "rejected")) setRefreshError("Dashboard data could not be loaded. Check your connection and access permissions.");
    else if (results.some((result) => result.status === "rejected")) setRefreshError("Some dashboard sections could not be loaded for this account.");
    setLoading(false);
  }, []);

  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  const dashboardData = useMemo(() => {
    const todayOrders = orders.filter((order) => isToday(order.ordered_at || order.created_at));
    const currentOrders = orders.filter((order) => !["draft", "cancelled", "completed"].includes(String(order.status || "").toLowerCase()));
    const kitchenOrders = currentOrders.filter((order) => ["confirmed", "preparing", "ready"].includes(String(order.status || "").toLowerCase()));
    const paymentRows = orders.flatMap((order) => (order.payments || []).map((payment) => ({ ...payment, order })));
    const todayPayments = paymentRows.filter((payment) => isToday(payment.created_at));
    const todayRevenue = paymentRows.length
      ? todayPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0)
      : todayOrders.reduce((sum, order) => sum + Number(order.paid_total || 0), 0);
    const now = new Date();
    const salesTrend = Array.from({ length: 12 }, (_, index) => {
      const hourDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() - 11 + index);
      const hour = hourDate.getHours();
      const value = todayPayments.filter((payment) => dateFrom(payment.created_at)?.getHours() === hour).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
      return { label: hourDate.toLocaleTimeString([], { hour: "numeric" }), value };
    });
    const maxSales = Math.max(1, ...salesTrend.map((point) => point.value));

    const ordersByTable = currentOrders.reduce((grouped, order) => {
      if (!order.table_id) return grouped;
      grouped[order.table_id] = (grouped[order.table_id] || 0) + Number(order.grand_total || 0);
      return grouped;
    }, {});
    const diningTables = tables.slice(0, 8).map((table) => ({
      ...table,
      guestCount: Number(table.occupied_seats || 0),
      amount: ordersByTable[table.id] > 0 ? money(ordersByTable[table.id]) : `${Number(table.available_seats ?? table.capacity ?? 0)} available`,
    }));

    const channels = [
      { label: "Dine-in", type: "dine_in", color: "bg-blue-500 dark:bg-[#828FFF]" },
      { label: "Delivery", type: "delivery", color: "bg-emerald-500" },
      { label: "Takeaway", type: "takeaway", color: "bg-amber-500" },
    ].map((channel) => {
      const count = todayOrders.filter((order) => order.order_type === channel.type).length;
      return { ...channel, count, percent: todayOrders.length ? Math.round(count / todayOrders.length * 100) : 0 };
    });

    const itemSales = new Map();
    todayOrders.filter((order) => !["cancelled", "draft"].includes(order.status)).forEach((order) => {
      (order.items || []).forEach((item) => {
        const id = item.menu_item_id ?? item.menuItem?.id ?? item.id;
        const name = item.menuItem?.name || item.menu_item?.name || `Menu item #${id}`;
        const quantity = Number(item.quantity || 0);
        const gross = Number(item.total_price ?? Number(item.unit_price || 0) * quantity);
        const net = Math.max(0, gross - Number(item.discount || 0) * quantity);
        const current = itemSales.get(id) || { id, name, sold: 0, revenue: 0 };
        current.sold += quantity;
        current.revenue += net;
        itemSales.set(id, current);
      });
    });
    const topItems = [...itemSales.values()].sort((a, b) => b.sold - a.sold).slice(0, 4);
    const maxSold = Math.max(1, ...topItems.map((item) => item.sold));
    const recentOrders = [...orders].sort((a, b) => new Date(b.ordered_at || b.created_at || 0) - new Date(a.ordered_at || a.created_at || 0)).slice(0, 6);
    const activeMaterials = rawMaterials.filter((material) => material.is_active !== false);
    const activeCustomers = customers.filter((customer) => customer.status === "active").length;
    const newCustomersToday = customers.filter((customer) => isToday(customer.created_at)).length;
    const readyCount = kitchenOrders.filter((order) => order.status === "ready").length;

    return {
      todayOrders,
      currentOrders,
      kitchenOrders,
      todayRevenue,
      salesTrend,
      maxSales,
      diningTables,
      channels,
      topItems: topItems.map((item) => ({ ...item, progress: item.sold / maxSold * 100 })),
      recentOrders,
      activeMaterials,
      activeCustomers,
      newCustomersToday,
      readyCount,
    };
  }, [orders, tables, customers, rawMaterials]);

  const stats = [
    { label: "Today's Revenue", value: money(dashboardData.todayRevenue), trend: `${dashboardData.todayOrders.length} orders today`, detail: "Payments recorded today", icon: FiDollarSign, tone: "blue" },
    { label: "Open Orders", value: dashboardData.currentOrders.length, trend: `${dashboardData.currentOrders.filter((order) => Number(order.balance_due || 0) > 0).length} awaiting payment`, detail: "Orders not completed or cancelled", icon: FiShoppingBag, tone: "emerald" },
    { label: "Kitchen Queue", value: dashboardData.kitchenOrders.length, trend: `${dashboardData.readyCount} ready`, detail: "Confirmed, preparing, and ready", icon: FiClock, tone: "amber" },
    { label: "Active Customers", value: dashboardData.activeCustomers, trend: `${dashboardData.newCustomersToday} added today`, detail: "From the customer records", icon: FiUsers, tone: "violet" },
  ];

  return (
    <div className="space-y-5 text-slate-900 dark:text-[#D0D6E0]">
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-sm font-medium text-slate-600 shadow-sm dark:border-white/5 dark:bg-[#121314] dark:text-[#D0D6E0]"><FiActivity className="size-4 text-emerald-500" />Live restaurant operations</div>
          <h1 className="text-2xl font-bold tracking-normal text-slate-950 dark:text-[#F7F8F8]">Good {new Date().getHours() < 12 ? "morning" : new Date().getHours() < 17 ? "afternoon" : "evening"}, here is today&apos;s service.</h1>
          <p className="mt-2 max-w-3xl text-base text-slate-600 dark:text-[#8A8F98]">Live order, payment, table, menu, customer, and inventory information.</p>
          {refreshError && <p role="status" className="mt-2 text-sm text-amber-700 dark:text-amber-300">{refreshError}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 shadow-sm dark:border-white/5 dark:bg-[#121314] dark:text-[#D0D6E0]"><FiCalendar className="size-4" />{new Date().toLocaleDateString()}</div>
          <button type="button" onClick={loadDashboard} disabled={loading} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60 dark:bg-[#161719] dark:text-[#D0D6E0] dark:hover:bg-[#1A1C20]"><FiCheckCircle className="size-4" />{loading ? "Refreshing…" : "Refresh data"}</button>
        </div>
      </div>

      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return <Panel key={stat.label} className="p-4.5"><div className="flex items-start justify-between gap-3.5"><span className={`grid size-11 place-items-center rounded-lg ring-1 ${toneClasses[stat.tone]}`}><Icon className="size-5" /></span><span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"><FiArrowUpRight className="size-3.5" />{stat.trend}</span></div><div className="mt-5"><p className="text-sm font-medium text-slate-500 dark:text-[#8A8F98]">{stat.label}</p><p className="mt-1 text-2xl font-bold text-slate-950 dark:text-[#F7F8F8]">{loading ? "—" : stat.value}</p><p className="mt-2 text-sm text-slate-500 dark:text-[#8A8F98]">{stat.detail}</p></div></Panel>;
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(360px,0.85fr)]">
        <Panel>
          <SectionHeader icon={FiDollarSign} title="Revenue Flow Today" />
          <div className="px-4.5 py-4.5">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3.5"><div><p className="text-sm font-medium text-slate-500 dark:text-[#8A8F98]">Payments recorded today</p><p className="mt-1 text-xl font-semibold text-slate-950 dark:text-[#F7F8F8]">{money(dashboardData.todayRevenue)}</p></div><div className="rounded-lg bg-slate-100 px-2.5 py-2 text-sm text-slate-600 dark:bg-[#161719] dark:text-[#D0D6E0]">{dashboardData.todayOrders.length} orders placed today</div></div>
            <div className="flex h-48 items-end gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 pb-3 pt-5 dark:border-white/5 dark:bg-black/12">
              {dashboardData.salesTrend.map((point) => <div key={point.label} title={`${point.label}: ${money(point.value)}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"><div className="w-full rounded-t-lg bg-gradient-to-t from-blue-600 to-cyan-400 shadow-sm shadow-blue-500/20 dark:from-white dark:to-slate-400 dark:shadow-white/10" style={{ height: `${point.value ? Math.max(4, point.value / dashboardData.maxSales * 100) : 2}%` }} /><span className="text-[10px] font-medium text-slate-500 dark:text-[#8A8F98]">{point.label}</span></div>)}
            </div>
          </div>
        </Panel>

        <Panel>
          <SectionHeader icon={FiGrid} title="Dining Room" />
          {dashboardData.diningTables.length ? <div className="grid grid-cols-2 gap-2.5 p-4.5 sm:grid-cols-4 xl:grid-cols-2">{dashboardData.diningTables.map((table) => <div key={table.id} className={`rounded-lg border border-slate-200 p-2.5 dark:border-white/5 ${statusClass(table.status)}`}><div className="flex items-center justify-between gap-2"><span className="text-base font-semibold">{table.table_number || table.name || `Table ${table.id}`}</span><StatusPill status={table.status} /></div><div className="mt-4 flex items-end justify-between gap-2"><span className="flex items-center gap-1 text-sm font-medium"><FiUsers className="size-4" />{table.guestCount}/{table.capacity || 0}</span><span className="text-right text-xs font-semibold">{table.amount}</span></div></div>)}</div> : <div className="p-6 text-sm text-slate-500">{loading ? "Loading tables…" : "No restaurant tables found."}</div>}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Panel className="xl:col-span-2"><SectionHeader icon={FiCoffee} title="Kitchen Queue" />
          {dashboardData.kitchenOrders.length ? <div className="divide-y divide-slate-200/80 dark:divide-white/10">{dashboardData.kitchenOrders.slice(0, 6).map((order) => <div key={order.id} className="grid gap-2.5 px-4.5 py-3.5 sm:grid-cols-[100px_minmax(0,1fr)_110px_100px] sm:items-center"><span className="font-semibold text-slate-950 dark:text-[#F7F8F8]">{order.order_number || `#${order.id}`}</span><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900 dark:text-[#D0D6E0]">{(order.items || []).map((item) => item.menuItem?.name || item.menu_item?.name).filter(Boolean).slice(0, 2).join(", ") || customerName(order.customer)}</p><p className="mt-1 truncate text-xs font-medium text-slate-500 dark:text-[#8A8F98]">{customerName(order.customer)} · {formatStatus(order.order_type)}</p></div><StatusPill status={order.status} /><span className="text-sm font-semibold text-slate-600 dark:text-[#D0D6E0]">{money(order.grand_total)}</span></div>)}</div> : <div className="p-6 text-sm text-slate-500">{loading ? "Loading orders…" : "Kitchen queue is clear."}</div>}
        </Panel>
        <Panel><SectionHeader icon={FiTruck} title="Order Channels Today" /><div className="space-y-4.5 p-4.5">{dashboardData.channels.map((channel) => <div key={channel.type}><div className="mb-2 flex items-center justify-between text-sm"><span className="font-semibold text-slate-800 dark:text-[#D0D6E0]">{channel.label}</span><span className="font-medium text-slate-500 dark:text-[#8A8F98]">{channel.count} orders</span></div><div className="h-2 rounded-full bg-slate-100 dark:bg-[#161719]"><div className={`h-full rounded-full ${channel.color}`} style={{ width: `${channel.percent}%` }} /></div></div>)}</div></Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(340px,0.8fr)]">
        <Panel><SectionHeader icon={FiShoppingBag} title="Top Menu Items Today" /><div className="space-y-4.5 p-4.5">{dashboardData.topItems.length ? dashboardData.topItems.map((item) => <div key={item.id}><div className="mb-2 flex items-start justify-between gap-2.5"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900 dark:text-[#D0D6E0]">{item.name}</p><p className="mt-1 text-xs font-medium text-slate-500 dark:text-[#8A8F98]">{item.sold} sold</p></div><span className="text-sm font-semibold text-slate-700 dark:text-[#D0D6E0]">{money(item.revenue)}</span></div><div className="h-2 rounded-full bg-slate-100 dark:bg-[#161719]"><div className="h-full rounded-full bg-blue-500 dark:bg-[#828FFF]" style={{ width: `${item.progress}%` }} /></div></div>) : <p className="text-sm text-slate-500">No menu items sold today.</p>}</div></Panel>

        <Panel><SectionHeader icon={FiUsers} title="Customer Overview" /><div className="space-y-3.5 p-4.5"><div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-white/5 dark:bg-[#121314]"><p className="text-sm text-slate-500 dark:text-[#8A8F98]">Customer records</p><p className="mt-1 text-2xl font-bold text-slate-950 dark:text-[#F7F8F8]">{loading ? "—" : customers.length}</p></div><div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 dark:border-white/5"><span className="text-sm text-slate-600 dark:text-[#D0D6E0]">Active customers</span><strong>{dashboardData.activeCustomers}</strong></div><div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 dark:border-white/5"><span className="text-sm text-slate-600 dark:text-[#D0D6E0]">Added today</span><strong>{dashboardData.newCustomersToday}</strong></div></div></Panel>

        <Panel><SectionHeader icon={FiAlertTriangle} title="Inventory Catalog" /><div className="space-y-2.5 p-4.5">{dashboardData.activeMaterials.length ? dashboardData.activeMaterials.slice(0, 5).map((material) => <div key={material.id} className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-white/5 dark:bg-[#121314]"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white text-amber-600 dark:bg-[#161719] dark:text-amber-300"><FiAlertTriangle className="size-4" /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{material.name}</p><p className="truncate text-xs font-medium text-slate-500 dark:text-[#8A8F98]">{material.sku || material.base_unit?.name || "Active raw material"}</p></div><span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">Active</span></div>) : <p className="text-sm text-slate-500">{loading ? "Loading inventory…" : "No active raw materials found."}</p>}</div></Panel>
      </div>

      <Panel><SectionHeader icon={FiClock} title="Recent Orders" /><div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead className="bg-slate-50 text-xs font-semibold uppercase tracking-normal text-slate-500 dark:bg-[#121314] dark:text-[#8A8F98]"><tr><th className="px-4.5 py-2">Order</th><th className="px-4.5 py-2">Customer</th><th className="px-4.5 py-2">Type</th><th className="px-4.5 py-2">Total</th><th className="px-4.5 py-2">Status</th></tr></thead><tbody className="divide-y divide-slate-200/80 dark:divide-white/10">{dashboardData.recentOrders.map((order) => <tr key={order.id} className="transition hover:bg-slate-50 dark:hover:bg-[#1A1C20]"><td className="px-4.5 py-2.5 font-semibold text-slate-950 dark:text-[#F7F8F8]">{order.order_number || `#${order.id}`}</td><td className="px-4.5 py-2.5 text-slate-600 dark:text-[#D0D6E0]">{order.table?.table_number ? `Table ${order.table.table_number}` : customerName(order.customer)}</td><td className="px-4.5 py-2.5 text-slate-600 dark:text-[#D0D6E0]">{formatStatus(order.order_type)}</td><td className="px-4.5 py-2.5 font-semibold text-slate-800 dark:text-[#D0D6E0]">{money(order.grand_total)}</td><td className="px-4.5 py-2.5"><StatusPill status={order.status} /></td></tr>)}</tbody></table>{!dashboardData.recentOrders.length && <div className="p-6 text-sm text-slate-500">{loading ? "Loading orders…" : "No orders found."}</div>}</div></Panel>
    </div>
  );
};
