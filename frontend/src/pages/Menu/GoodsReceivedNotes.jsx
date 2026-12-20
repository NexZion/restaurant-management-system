import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { FiPlus, FiTrash2 } from "react-icons/fi";
import { Button, NumberField, SelectField, TextField } from "../../components/DataFields";
import { Dialog } from "../../components/Popups";
import { Table } from "../../components/Tables";
import api from "../../axiosClient";
import { getActiveBranchId, isAllBranchContext } from "../../utils/permissions";

const money = (value) => new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", minimumFractionDigits: 2 }).format(Number(value || 0));
const dateTimeLocal = () => {
  const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
  return date.toISOString().slice(0, 16);
};
const readBranchId = () => String(getActiveBranchId() || "");
const newLine = () => ({ raw_material_id: "", quantity: "1", unit_cost: "0" });

export const GoodsReceivedNotes = () => {
  const location = useLocation();
  const allBranches = isAllBranchContext();
  const autoOpenHandled = useRef(false);
  const branchId = readBranchId();
  const [suppliers, setSuppliers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [selectedNote, setSelectedNote] = useState(null);
  const [form, setForm] = useState({ supplier_id: "", received_at: dateTimeLocal(), supplier_invoice_number: "", discount_type: "amount", discount_value: "0", tax_amount: "0", other_charges_amount: "0", notes: "", items: [] });
  const [itemEntry, setItemEntry] = useState(newLine);
  const supplierOptions = suppliers.filter((supplier) => supplier.status === "active").map((supplier) => ({ value: String(supplier.id), label: `${supplier.company_name}${supplier.supplier_code ? ` · ${supplier.supplier_code}` : ""}` }));
  const materialOptions = materials.map((material) => ({ value: String(material.raw_material_id), label: `${material.name} (${material.sku}) · ${material.base_unit?.symbol || "unit"}` }));
  const subtotal = useMemo(() => form.items.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_cost || 0), 0), [form.items]);
  const discountValue = Number(form.discount_value || 0);
  const discountAmount = form.discount_type === "percentage" ? subtotal * discountValue / 100 : discountValue;
  const total = Math.max(0, subtotal - discountAmount + Number(form.tax_amount || 0) + Number(form.other_charges_amount || 0));

  const loadPageData = useCallback(async () => {
    if (!branchId && !allBranches) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [grnResponse, supplierResponse, inventoryResponse] = await Promise.all([
        api.get("/goods-received-notes"),
        api.get("/suppliers"),
        api.get("/inventory"),
      ]);
      setNotes(Array.isArray(grnResponse.data.data) ? grnResponse.data.data : []);
      setSuppliers(Array.isArray(supplierResponse.data.data) ? supplierResponse.data.data : []);
      setMaterials(Array.isArray(inventoryResponse.data.data) ? inventoryResponse.data.data : []);
    } catch (reason) {
      setError(reason.response?.data?.message || "Unable to load GRN data.");
    } finally {
      setLoading(false);
    }
  }, [allBranches, branchId]);

  useEffect(() => { loadPageData(); }, [loadPageData]);

  const createNew = () => {
    if (allBranches) return;
    setForm({ supplier_id: "", received_at: dateTimeLocal(), supplier_invoice_number: "", discount_type: "amount", discount_value: "0", tax_amount: "0", other_charges_amount: "0", notes: "", items: [] });
    setItemEntry(newLine());
    setError("");
    setOpen(true);
  };

  useEffect(() => {
    if (location.state?.createNew && !loading && !autoOpenHandled.current) {
      autoOpenHandled.current = true;
      createNew();
    }
  }, [location.state, loading]);

  const addItem = () => {
    if (!itemEntry.raw_material_id || Number(itemEntry.quantity) <= 0 || Number(itemEntry.unit_cost) < 0) return;
    setForm((current) => ({ ...current, items: [...current.items, { ...itemEntry }] }));
    setItemEntry(newLine());
  };

  const removeItem = (index) => setForm((current) => ({ ...current, items: current.items.filter((_, itemIndex) => itemIndex !== index) }));

  const itemRows = form.items.map((item, index) => {
    const material = materials.find((row) => String(row.raw_material_id) === item.raw_material_id);
    return {
      id: index,
      material: material ? `${material.name} (${material.sku})` : "Raw material",
      quantity_label: `${Number(item.quantity).toLocaleString()} ${material?.base_unit?.symbol || ""}`.trim(),
      unit_cost_label: money(item.unit_cost),
      line_total_label: money(Number(item.quantity) * Number(item.unit_cost)),
    };
  });

  const save = async () => {
    if (allBranches || !branchId || !form.supplier_id || !form.items.length || form.items.some((item) => !item.raw_material_id || Number(item.quantity) <= 0) || discountAmount > subtotal || (form.discount_type === "percentage" && discountValue > 100)) return;
    setSaving(true);
    setError("");
    try {
      await api.post("/goods-received-notes", {
        supplier_id: Number(form.supplier_id),
        received_at: form.received_at,
        supplier_invoice_number: form.supplier_invoice_number || null,
        discount_type: form.discount_type,
        discount_value: discountValue,
        tax_amount: Number(form.tax_amount || 0),
        other_charges_amount: Number(form.other_charges_amount || 0),
        notes: form.notes || null,
        items: form.items.map((item) => ({ raw_material_id: Number(item.raw_material_id), quantity: Number(item.quantity), unit_cost: Number(item.unit_cost || 0) })),
      });
      setOpen(false);
      await loadPageData();
    } catch (reason) {
      setError(reason.response?.data?.errors ? Object.values(reason.response.data.errors).flat().join(" ") : reason.response?.data?.message || "Unable to save GRN.");
    } finally {
      setSaving(false);
    }
  };

  const rows = notes.map((note) => ({
    ...note,
    received_date: note.received_at ? new Date(note.received_at).toLocaleString() : "—",
    supplier_name: note.supplier?.company_name || "—",
    branch_name: note.branch?.name || "—",
    item_count: note.items?.length || 0,
    total_label: money(note.total_cost),
  }));

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-600 dark:text-[#B7BEFF]">Stock control</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 dark:text-[#F7F8F8]">Goods Received Notes</h1><p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">Record supplier deliveries and add received quantities to branch inventory.</p></div>
        <div className="flex flex-wrap items-end gap-2">
          <Button variant="primary" onClick={createNew} disabled={allBranches || !branchId || !supplierOptions.length || !materialOptions.length} title={allBranches ? "Select a branch to create a GRN" : undefined}><FiPlus /> New GRN</Button>
        </div>
      </header>

      {error && !open && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
      <Table columns={[...(allBranches ? [{ key: "branch_name", label: "Branch" }] : []), { key: "grn_number", label: "GRN Number" }, { key: "received_date", label: "Received at" }, { key: "supplier_name", label: "Supplier" }, { key: "supplier_invoice_number", label: "Supplier invoice" }, { key: "item_count", label: "Items" }, { key: "total_label", label: "Total" }]} data={rows} loading={loading} selectable={false} expandable={false} searchable pagination filterable={false} emptyMessage="No goods receipts recorded for this branch." onRowClick={(row) => setSelectedNote(row)} />

      <Dialog isOpen={open} onClose={() => !saving && setOpen(false)} title="New Goods Received Note" size="large" primaryButtonText={saving ? "Saving..." : "Save and receive stock"} secondaryButtonText="Cancel" primaryButtonDisabled={allBranches || saving || !form.supplier_id || !form.items.length || form.items.some((item) => !item.raw_material_id || Number(item.quantity) <= 0) || discountAmount > subtotal || (form.discount_type === "percentage" && discountValue > 100)} secondaryButtonDisabled={saving} onPrimaryButtonClick={save} onSecondaryButtonClick={() => setOpen(false)}>
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Supplier" required fullWidth value={form.supplier_id} options={supplierOptions} onChange={(event) => setForm({ ...form, supplier_id: event.target.value })} />
            <TextField label="Received at" type="datetime-local" required value={form.received_at} onChange={(event) => setForm({ ...form, received_at: event.target.value })} />
            <TextField label="Supplier invoice number" value={form.supplier_invoice_number} onChange={(event) => setForm({ ...form, supplier_invoice_number: event.target.value })} />
            <TextField label="Notes" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </div>
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-[#1F2226] dark:bg-[#121314]">
            <div>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-[#F7F8F8]">Received Items</h3>
              <p className="text-xs text-gray-500 dark:text-[#8A8F98]">Add received materials to the GRN table.</p>
            </div>
            <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(100px,1fr)_minmax(120px,1fr)_auto]">
              <SelectField label="Raw material" required fullWidth value={itemEntry.raw_material_id} options={materialOptions} onChange={(event) => {
                const material = materials.find((row) => String(row.raw_material_id) === event.target.value);
                setItemEntry((current) => ({ ...current, raw_material_id: event.target.value, unit_cost: String(material?.average_unit_cost ?? 0) }));
              }} />
              <NumberField label={`Quantity${materials.find((row) => String(row.raw_material_id) === itemEntry.raw_material_id)?.base_unit?.symbol ? ` (${materials.find((row) => String(row.raw_material_id) === itemEntry.raw_material_id).base_unit.symbol})` : ""}`} min={0.0001} decimals={4} value={itemEntry.quantity} onChange={(event) => setItemEntry((current) => ({ ...current, quantity: event.target.value }))} />
              <NumberField label="Unit cost" min={0} decimals={4} value={itemEntry.unit_cost} onChange={(event) => setItemEntry((current) => ({ ...current, unit_cost: event.target.value }))} />
              <Button variant="primary" onClick={addItem} disabled={!itemEntry.raw_material_id || Number(itemEntry.quantity) <= 0 || Number(itemEntry.unit_cost) < 0}><FiPlus /> Add item</Button>
            </div>
            {itemRows.length === 0 ? <div className="rounded border border-dashed border-slate-200 px-3.5 py-5 text-center text-sm text-gray-500 dark:border-[#1F2226] dark:text-[#8A8F98]">No materials added yet.</div> : <Table columns={[{ key: "material", label: "Raw Material" }, { key: "quantity_label", label: "Quantity" }, { key: "unit_cost_label", label: "Unit Cost" }, { key: "line_total_label", label: "Total" }]} data={itemRows} pagination={false} selectable={false} expandable={false} actionsAlign="right" actions={(row) => [{ label: "Remove item", icon: <FiTrash2 />, onClick: () => removeItem(row.id) }]} />}
          </section>
          <section className="space-y-3 rounded-xl border border-slate-200 p-3.5 dark:border-[#1F2226]">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-[#F7F8F8]">Invoice adjustments</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <SelectField label="Discount type" value={form.discount_type} options={[{ value: "amount", label: "Amount" }, { value: "percentage", label: "Percentage" }]} onChange={(event) => setForm((current) => ({ ...current, discount_type: event.target.value, discount_value: "0" }))} />
              <NumberField label={form.discount_type === "percentage" ? "Discount (%)" : "Discount amount"} min={0} max={form.discount_type === "percentage" ? 100 : undefined} decimals={2} value={form.discount_value} onChange={(event) => setForm((current) => ({ ...current, discount_value: event.target.value }))} />
              <NumberField label="Tax" min={0} decimals={2} value={form.tax_amount} onChange={(event) => setForm((current) => ({ ...current, tax_amount: event.target.value }))} />
              <NumberField label="Freight / other charges" min={0} decimals={2} value={form.other_charges_amount} onChange={(event) => setForm((current) => ({ ...current, other_charges_amount: event.target.value }))} />
            </div>
            {discountAmount > subtotal && <p className="text-sm text-red-600 dark:text-red-300">Discount cannot exceed the items subtotal.</p>}
            {form.discount_type === "percentage" && discountValue > 100 && <p className="text-sm text-red-600 dark:text-red-300">Percentage discount cannot exceed 100%.</p>}
            <div className="space-y-1 border-t border-slate-200 pt-3 text-sm dark:border-[#27292D]">
              <div className="flex justify-between"><span className="text-slate-500">Items subtotal</span><span>{money(subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Discount {form.discount_type === "percentage" ? `(${discountValue}%)` : ""}</span><span>-{money(discountAmount)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Tax</span><span>{money(form.tax_amount)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Freight / other charges</span><span>{money(form.other_charges_amount)}</span></div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold dark:border-[#27292D]"><span>GRN total</span><span className="tabular-nums">{money(total)}</span></div>
            </div>
          </section>
          {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
        </div>
      </Dialog>

      <Dialog isOpen={!!selectedNote} onClose={() => setSelectedNote(null)} title={selectedNote?.grn_number || "GRN Details"} size="large" showFooter={false}>
        {selectedNote && <div className="space-y-4">
          <div className="grid gap-3 rounded-xl border border-slate-200 p-4 text-sm dark:border-[#27292D] sm:grid-cols-2"><p><span className="text-slate-500">Supplier</span><br /><strong>{selectedNote.supplier?.company_name || "—"}</strong></p><p><span className="text-slate-500">Received at</span><br /><strong>{selectedNote.received_at ? new Date(selectedNote.received_at).toLocaleString() : "—"}</strong></p><p><span className="text-slate-500">Branch</span><br /><strong>{selectedNote.branch?.name || "—"}</strong></p><p><span className="text-slate-500">Supplier invoice</span><br /><strong>{selectedNote.supplier_invoice_number || "—"}</strong></p></div>
          <Table columns={[{ key: "sku", label: "SKU" }, { key: "name", label: "Raw Material" }, { key: "quantity_label", label: "Quantity" }, { key: "unit_cost_label", label: "Unit cost" }, { key: "line_total_label", label: "Line total" }]} data={(selectedNote.items || []).map((item) => ({ id: item.id, sku: item.raw_material?.sku, name: item.raw_material?.name, quantity_label: `${item.quantity} ${item.raw_material?.base_unit?.symbol || ""}`.trim(), unit_cost_label: money(item.unit_cost), line_total_label: money(item.line_total) }))} pagination={false} selectable={false} expandable={false} />
          {selectedNote.notes && <p className="whitespace-pre-wrap text-sm text-slate-600 dark:text-[#D0D6E0]">{selectedNote.notes}</p>}
          <div className="ml-auto max-w-sm space-y-1 border-t border-slate-200 pt-3 text-sm dark:border-[#27292D]">
            <div className="flex justify-between"><span className="text-slate-500">Items subtotal</span><span>{money(selectedNote.subtotal)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Discount {selectedNote.discount_type === "percentage" ? `(${Number(selectedNote.discount_value || 0)}%)` : ""}</span><span>-{money(selectedNote.discount_amount)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Tax</span><span>{money(selectedNote.tax_amount)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Freight / other charges</span><span>{money(selectedNote.other_charges_amount)}</span></div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold dark:border-[#27292D]"><span>Total</span><span>{money(selectedNote.total_cost)}</span></div>
          </div>
        </div>}
      </Dialog>
    </div>
  );
};

export default GoodsReceivedNotes;
