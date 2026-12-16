import { useNavigate } from "react-router-dom";
import { Button } from "../components/DataFields";

const terminalOptions = [
  {
    title: "New Order",
    description: "Browse the live menu, build an order, and send it to the kitchen.",
    path: "/pos/new-order",
    color: "blue",
    icon: <path d="M12 5v14m-7-7h14" />,
  },
  {
    title: "Billing",
    description: "Find served orders, review the bill, print a receipt, and record payment.",
    path: "/pos/billing",
    color: "emerald",
    icon: <><path d="M4 3h16v18l-3-2-3 2-3-2-3 2-4-2V3Z" /><path d="M8 8h8M8 12h8M8 16h4" /></>,
  },
];

export const POSTerminal = () => {
  const navigate = useNavigate();

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-950 dark:bg-[#090A0B] dark:text-[#F7F8F8] sm:p-6 lg:p-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-600 dark:text-[#B7BEFF]">Restaurant operations</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">Ordering &amp; Billing Terminal</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-[#8A8F98]">Choose a workflow to get started. Orders, menu items, served tickets, and payments are loaded from your restaurant data.</p>
          </div>
          <Button variant="outlined" onClick={() => navigate("/dashboard")}>Back to dashboard</Button>
        </header>

        <section className="mt-8 grid gap-5 md:grid-cols-2" aria-label="Terminal workflows">
          {terminalOptions.map((option) => (
            <button
              key={option.path}
              type="button"
              onClick={() => navigate(option.path)}
              className="group min-h-64 rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:-translate-y-1 hover:border-indigo-300 hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-[#27292D] dark:bg-[#121314] dark:hover:border-[#7178FF]"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700 dark:bg-[#1D2034] dark:text-[#B7BEFF]">
                <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{option.icon}</svg>
              </span>
              <h2 className="mt-6 text-xl font-semibold">{option.title}</h2>
              <p className="mt-2 max-w-md text-sm leading-6 text-slate-600 dark:text-[#8A8F98]">{option.description}</p>
              <span className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 group-hover:gap-3 dark:text-[#B7BEFF]">Open {option.title}<span aria-hidden="true">→</span></span>
            </button>
          ))}
        </section>
      </div>
    </main>
  );
};

export default POSTerminal;
