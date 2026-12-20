import { useCallback, useEffect, useState } from "react";
import { ActionMenu } from "../components/ActionMenu";
import { Button, PhoneField, SelectField, TextAreaField, TextField } from "../components/DataFields";
import { Dialog } from "../components/Popups";
import { Table } from "../components/Tables";
import { Chip } from "../components/Chip";
import api from "../axiosClient";

const emptySupplier = {
  company_name: "",
  contact_person: "",
  email: "",
  phone: "",
  whatsapp: "",
  tax_number: "",
  address_line1: "",
  address_line2: "",
  city: "",
  district: "",
  postal_code: "",
  payment_terms: "",
  notes: "",
};

const districtOptions = [
  "Ampara", "Anuradhapura", "Badulla", "Batticaloa", "Colombo", "Galle", "Gampaha", "Hambantota", "Jaffna", "Kalutara", "Kandy", "Kegalle", "Kilinochchi", "Kurunegala", "Mannar", "Matale", "Matara", "Monaragala", "Mullaitivu", "Nuwara Eliya", "Polonnaruwa", "Puttalam", "Ratnapura", "Trincomalee", "Vavuniya",
].map((district) => ({ value: district, label: district }));

const defaultPaymentTerms = [
  "Due on receipt", "Due on delivery", "Cash on delivery", "Net 7", "Net 15", "Net 30", "Net 45", "Net 60",
];

export const Suppliers = () => {
  const [suppliers, setSuppliers] = useState([]);
  const [form, setForm] = useState(emptySupplier);
  const [editingId, setEditingId] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [viewSupplier, setViewSupplier] = useState(null);
  const [supplierToDelete, setSupplierToDelete] = useState(null);
  const paymentTermOptions = [
    { value: "", label: "Select payment terms" },
    ...Array.from(new Set([
      ...defaultPaymentTerms,
      ...suppliers.map((supplier) => supplier.payment_terms).filter(Boolean),
      form.payment_terms,
    ].filter(Boolean))).map((term) => ({ value: term, label: term })),
  ];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/suppliers");
      setSuppliers(Array.isArray(data.data) ? data.data : []);
      setError("");
    } catch (reason) {
      setError(reason.response?.data?.message || "Unable to load suppliers.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const startCreate = () => {
    setEditingId(null);
    setForm(emptySupplier);
    setError("");
    setOpen(true);
  };

  const startEdit = async (row) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.get(`/suppliers/${row.id}`);
      const supplier = data.data;
      setEditingId(supplier.id);
      setForm(Object.fromEntries(Object.keys(emptySupplier).map((key) => [key, supplier[key] ?? emptySupplier[key]])));
      setOpen(true);
    } catch (reason) {
      setError(reason.response?.data?.message || "Unable to load this supplier.");
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      if (editingId) await api.put(`/suppliers/${editingId}`, form);
      else await api.post("/suppliers", form);
      await load();
      setOpen(false);
      setEditingId(null);
      setForm(emptySupplier);
    } catch (reason) {
      const errors = reason.response?.data?.errors;
      setError(errors ? Object.values(errors).flat().join(" ") : reason.response?.data?.message || "Unable to save supplier.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!supplierToDelete) return;
    setBusy(true);
    try {
      await api.delete(`/suppliers/${supplierToDelete.id}`);
      await load();
      setSupplierToDelete(null);
    } catch (reason) {
      setError(reason.response?.data?.message || "Unable to delete supplier.");
    } finally {
      setBusy(false);
    }
  };

  const updateSupplierStatus = async (row, status) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.get(`/suppliers/${row.id}`);
      await api.put(`/suppliers/${row.id}`, { ...data.data, status });
      await load();
    } catch (reason) {
      setError(reason.response?.data?.message || `Unable to ${status === "active" ? "reactivate" : "deactivate"} supplier.`);
    } finally {
      setBusy(false);
    }
  };

  const rows = suppliers.map((supplier) => ({
    ...supplier,
    status_label: <Chip status={supplier.status || "active"} size="small" />,
    location: [supplier.city, supplier.district].filter(Boolean).join(", ") || "—",
    contact: supplier.contact_person || "—",
    phone: supplier.phone || "—",
    payment_terms: supplier.payment_terms || "—",
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-950 dark:text-[#F7F8F8]">Suppliers</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">Manage supplier contacts, delivery details, and payment terms.</p>
        </div>
        <Button variant="primary" onClick={startCreate}>Add Supplier</Button>
      </div>

      {error && !open && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{error}</div>}

      <Table
        columns={[
          { key: "supplier_code", label: "Supplier Code", sortable: true },
          { key: "company_name", label: "Company", sortable: true },
          { key: "contact", label: "Contact Person" },
          { key: "phone", label: "Phone" },
          { key: "location", label: "Location" },
          { key: "status_label", label: "Status" },
        ]}
        data={rows}
        loading={loading}
        emptyMessage="No suppliers found. Add your first supplier to get started."
        selectable={false}
        expandable={false}
        searchable
        pagination
        filterable={false}
        onRowClick={(row) => setViewSupplier(row)}
        actions={(row) => [{
          label: "Supplier actions",
          render: () => <ActionMenu label={`Actions for ${row.company_name}`} items={[
            { label: "Edit supplier", onClick: () => startEdit(row) },
            row.status === "active"
              ? { label: "Deactivate supplier", onClick: () => updateSupplierStatus(row, "inactive") }
              : { label: "Reactivate supplier", onClick: () => updateSupplierStatus(row, "active") },
            { label: "Delete supplier", variant: "danger", onClick: () => setSupplierToDelete(row) },
          ]} />,
        }]}
      />

      <Dialog isOpen={!!supplierToDelete} onClose={() => !busy && setSupplierToDelete(null)} title="Delete Supplier" size="small" primaryButtonText={busy ? "Deleting..." : "Delete Supplier"} secondaryButtonText="Cancel" primaryButtonDisabled={busy} secondaryButtonDisabled={busy} onPrimaryButtonClick={remove} onSecondaryButtonClick={() => setSupplierToDelete(null)}>
        <p>Are you sure you want to delete {supplierToDelete?.company_name || "this supplier"}? It will be removed from the supplier list.</p>
      </Dialog>

      <Dialog isOpen={!!viewSupplier} onClose={() => setViewSupplier(null)} title="Supplier Details" size="medium" showFooter={false}>
        {viewSupplier && <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#27292D]">
            <div><h2 className="text-xl font-bold text-slate-950 dark:text-[#F7F8F8]">{viewSupplier.company_name}</h2><p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">{viewSupplier.supplier_code}</p></div>
            <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold capitalize ${viewSupplier.status === "active" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-slate-100 text-slate-700 dark:bg-[#1A1C20] dark:text-[#D0D6E0]"}`}>
              {viewSupplier.status || "inactive"}
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {[["Contact Person", viewSupplier.contact_person], ["Email", viewSupplier.email], ["Phone", viewSupplier.phone], ["WhatsApp", viewSupplier.whatsapp], ["Tax / Registration Number", viewSupplier.tax_number], ["Payment Terms", viewSupplier.payment_terms], ["Address", [viewSupplier.address_line1, viewSupplier.address_line2, viewSupplier.city, viewSupplier.district, viewSupplier.postal_code].filter(Boolean).join(", ")], ["Notes", viewSupplier.notes]].map(([label, value]) => <div key={label}><p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#8A8F98]">{label}</p><p className="mt-1 whitespace-pre-wrap text-sm text-slate-900 dark:text-[#D0D6E0]">{value || "—"}</p></div>)}
          </div>
        </div>}
      </Dialog>

      <Dialog
        isOpen={open}
        onClose={() => !busy && setOpen(false)}
        title={editingId ? "Edit Supplier" : "Add Supplier"}
        size="medium"
        primaryButtonText={busy ? "Saving..." : editingId ? "Update Supplier" : "Save Supplier"}
        secondaryButtonText="Cancel"
        primaryButtonDisabled={busy}
        secondaryButtonDisabled={busy}
        onPrimaryButtonClick={save}
        onSecondaryButtonClick={() => setOpen(false)}
      >
        <div className="grid gap-4 pb-2 sm:grid-cols-2">
          <TextField label="Company Name" required value={form.company_name} onChange={(event) => setForm({ ...form, company_name: event.target.value })} />
          <TextField label="Contact Person" value={form.contact_person} onChange={(event) => setForm({ ...form, contact_person: event.target.value })} />
          <TextField label="Email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          <PhoneField label="Phone" value={form.phone} defaultCode="+94" onChange={(value) => setForm({ ...form, phone: value })} fullWidth />
          <PhoneField label="WhatsApp" value={form.whatsapp} defaultCode="+94" onChange={(value) => setForm({ ...form, whatsapp: value })} fullWidth />
          <TextField label="Tax / Registration Number" value={form.tax_number} onChange={(event) => setForm({ ...form, tax_number: event.target.value })} />
          <TextField label="Address Line 1" value={form.address_line1} onChange={(event) => setForm({ ...form, address_line1: event.target.value })} />
          <TextField label="Address Line 2" value={form.address_line2} onChange={(event) => setForm({ ...form, address_line2: event.target.value })} />
          <TextField label="City" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} />
          <SelectField label="District" fullWidth value={form.district} options={[{ value: "", label: "Select a district" }, ...districtOptions]} onChange={(event) => setForm({ ...form, district: event.target.value })} />
          <TextField label="Postal Code" value={form.postal_code} onChange={(event) => setForm({ ...form, postal_code: event.target.value })} />
          <SelectField label="Payment Terms" fullWidth value={form.payment_terms} options={paymentTermOptions} onChange={(event) => setForm({ ...form, payment_terms: event.target.value })} />
          <div className="sm:col-span-2"><TextAreaField label="Notes" rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></div>
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400 sm:col-span-2">{error}</p>}
        </div>
      </Dialog>
    </div>
  );
};

export default Suppliers;
