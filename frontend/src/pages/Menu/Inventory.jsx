import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, NumberField, SelectField, TextAreaField } from "../../components/DataFields";
import { Chip } from "../../components/Chip";
import { Dialog } from "../../components/Popups";
import { Table } from "../../components/Tables";
import api from "../../axiosClient";
import { getActiveBranchId, isAllBranchContext } from "../../utils/permissions";

const money = (value) => new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", minimumFractionDigits: 2 }).format(Number(value || 0));
const emptyAdjustment = { raw_material_id: "", counted_quantity: "0", reorder_level: "0", notes: "" };
const readBranchId = () => String(getActiveBranchId() || "");

export const Inventory = () => {
  const navigate = useNavigate();
  const allBranches = isAllBranchContext();
  const branchId = readBranchId();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [adjustment, setAdjustment] = useState(emptyAdjustment);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/inventory");
      setRows(Array.isArray(data.data) ? data.data : []);
    } catch (reason) {
      setError(reason.response?.data?.message || "Unable to load inventory.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadInventory(); }, [loadInventory]);

  const summary = useMemo(() => ({
    itemCount: rows.length,
    lowCount: rows.filter((row) => row.is_low_stock).length,
    totalValue: rows.reduce((sum, row) => sum + Number(row.stock_value || 0), 0),
    totalUnits: rows.reduce((sum, row) => sum + Number(row.quantity_on_hand || 0), 0),
  }), [rows]);

  const startAdjustment = (row = null) => {
    if (allBranches) return;
    setAdjustment(row ? {
      raw_material_id: String(row.raw_material_id),
      counted_quantity: String(row.quantity_on_hand ?? 0),
      reorder_level: String(row.reorder_level ?? 0),
      notes: "",
    } : emptyAdjustment);
    setAdjustOpen(true);
  };

  const saveAdjustment = async () => {
    if (allBranches || !branchId || !adjustment.raw_material_id || !adjustment.notes.trim()) return;
    setSaving(true);
    setError("");
    try {
      await api.post("/inventory/adjustments", {
        branch_id: Number(branchId),
        raw_material_id: Number(adjustment.raw_material_id),
        counted_quantity: Number(adjustment.counted_quantity),
        reorder_level: Number(adjustment.reorder_level),
        notes: adjustment.notes.trim(),
      });
      setAdjustOpen(false);
      await loadInventory();
    } catch (reason) {
      setError(reason.response?.data?.errors ? Object.values(reason.response.data.errors).flat().join(" ") : reason.response?.data?.message || "Unable to update stock.");
    } finally {
      setSaving(false);
    }
  };

  const tableRows = rows.map((row) => ({
    ...row,
    id: `${row.branch_id}-${row.raw_material_id}`,
    unit: row.base_unit?.symbol || "—",
    stock: `${Number(row.quantity_on_hand || 0).toLocaleString()} ${row.base_unit?.symbol || ""}`.trim(),
    unit_cost: money(row.average_unit_cost),
    value: money(row.stock_value),
    status: <Chip status={row.is_low_stock ? "warning" : "available"} label={row.is_low_stock ? "Low stock" : "In stock"} size="small" />,
  }));

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-600 dark:text-[#B7BEFF]">Stock control</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 dark:text-[#F7F8F8]">Inventory</h1><p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">On-hand quantities and average purchase cost by branch.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outlined" onClick={() => navigate("/raw-materials/grn")}>View GRNs</Button>
          <Button variant="primary" disabled={allBranches} title={allBranches ? "Select a branch to receive stock" : undefined} onClick={() => navigate("/raw-materials/grn", { state: { createNew: true } })}>Receive stock</Button>
        </div>
      </header>

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
      <div className="rounded-lg border border-slate-200 bg-white/70 px-4 py-3 text-sm text-slate-600 dark:border-[#27292D] dark:bg-[#121314]/70 dark:text-[#D0D6E0]">Stock balances update from GRNs and stock-count adjustments. Recipe usage is not automatically deducted from on-hand quantities.</div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[["Raw materials", summary.itemCount], ["Low stock", summary.lowCount], ["Total stock value", money(summary.totalValue)], ["Quantity on hand", summary.totalUnits.toLocaleString()]].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#1F2226] dark:bg-[#121314]"><p className="text-sm text-slate-500 dark:text-[#8A8F98]">{label}</p><p className="mt-2 text-2xl font-bold tabular-nums text-slate-950 dark:text-[#F7F8F8]">{value}</p></div>)}
      </div>

      <Table columns={[...(allBranches ? [{ key: "branch_name", label: "Branch" }] : []), { key: "sku", label: "SKU" }, { key: "name", label: "Raw Material" }, { key: "unit", label: "Unit" }, { key: "stock", label: "On hand" }, { key: "reorder_level", label: "Reorder level" }, { key: "unit_cost", label: "Avg. unit cost" }, { key: "value", label: "Stock value" }, { key: "status", label: "Status" }]} data={tableRows} loading={loading} selectable={false} expandable={false} searchable pagination filterable={false} emptyMessage="No active raw materials are assigned to this branch." actions={(row) => allBranches ? [] : [{ label: "Adjust stock", onClick: () => startAdjustment(row) }]} />

      <Dialog isOpen={adjustOpen} onClose={() => !saving && setAdjustOpen(false)} title="Adjust Inventory" size="medium" primaryButtonText={saving ? "Saving..." : "Save count"} secondaryButtonText="Cancel" primaryButtonDisabled={allBranches || saving || !adjustment.raw_material_id || !adjustment.notes.trim()} secondaryButtonDisabled={saving} onPrimaryButtonClick={saveAdjustment} onSecondaryButtonClick={() => setAdjustOpen(false)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Raw material" required fullWidth value={adjustment.raw_material_id} options={rows.map((row) => ({ value: String(row.raw_material_id), label: `${row.name} (${row.sku})` }))} onChange={(event) => setAdjustment({ ...adjustment, raw_material_id: event.target.value })} />
          <NumberField label="Counted quantity" min={0} decimals={4} value={adjustment.counted_quantity} onChange={(event) => setAdjustment({ ...adjustment, counted_quantity: event.target.value })} />
          <NumberField label="Low-stock alert at" min={0} decimals={4} value={adjustment.reorder_level} onChange={(event) => setAdjustment({ ...adjustment, reorder_level: event.target.value })} />
          <TextAreaField label="Reason for adjustment" required rows={2} value={adjustment.notes} onChange={(event) => setAdjustment({ ...adjustment, notes: event.target.value })} />
        </div>
      </Dialog>
    </div>
  );
};

export default Inventory;
