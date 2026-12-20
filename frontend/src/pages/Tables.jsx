import { useEffect, useState } from "react";
import { ActionMenu } from "../components/ActionMenu";
import { Button, NumberField, SelectField, TextField } from "../components/DataFields";
import { Dialog } from "../components/Popups";
import { Table } from "../components/Tables";
import { Chip } from "../components/Chip";
import api from "../axiosClient";
import { isAllBranchContext } from "../utils/permissions";

const emptyForm = {
  table_number: "",
  capacity: "2",
  table_type: "normal",
  section: "",
  status: "available",
};

const tableTypeOptions = [
  { value: "normal", label: "Normal" },
  { value: "family", label: "Family" },
  { value: "vip", label: "VIP" },
  { value: "private", label: "Private" },
  { value: "outdoor", label: "Outdoor" },
];

const statusOptions = [
  { value: "available", label: "Available" },
  { value: "occupied", label: "Occupied" },
  { value: "reserved", label: "Reserved" },
  { value: "cleaning", label: "Cleaning" },
  { value: "out_of_service", label: "Out of service" },
];

export const Tables = () => {
  const allBranches = isAllBranchContext();
  const [tables, setTables] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [errors, setErrors] = useState({});
  const [tableToDelete, setTableToDelete] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  const loadTables = async () => {
    setIsLoading(true);
    setLoadError("");
    try {
      const { data } = await api.get("/restaurant-tables");
      setTables(Array.isArray(data?.data) ? data.data : []);
    } catch (error) {
      setLoadError(error.response?.data?.message || "Unable to load tables.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTables();
  }, []);

  const openCreate = () => {
    if (allBranches) return;
    setEditingId(null);
    setForm(emptyForm);
    setErrors({});
    setFormError("");
    setIsFormOpen(true);
  };

  const openEdit = (row) => {
    setEditingId(row.id);
    setForm({
      table_number: row.table_number ?? "",
      capacity: String(row.capacity ?? 2),
      table_type: row.table_type ?? "normal",
      section: row.section ?? "",
      status: row.status ?? "available",
    });
    setErrors({});
    setFormError("");
    setIsFormOpen(true);
  };

  const save = async () => {
    if (allBranches && !editingId) return;
    const nextErrors = {};
    if (!form.table_number.trim()) nextErrors.table_number = "Table number is required.";
    if (!Number.isInteger(Number(form.capacity)) || Number(form.capacity) < 1) {
      nextErrors.capacity = "Capacity must be at least 1 seat.";
    }
    setErrors(nextErrors);
    setFormError("");
    if (Object.keys(nextErrors).length) return;

    const payload = {
      table_number: form.table_number.trim(),
      capacity: Number(form.capacity),
      table_type: form.table_type,
      section: form.section.trim() || null,
      status: form.status,
    };

    setIsSubmitting(true);
    try {
      if (editingId) await api.put(`/restaurant-tables/${editingId}`, payload);
      else await api.post("/restaurant-tables", payload);
      setIsFormOpen(false);
      await loadTables();
    } catch (error) {
      const responseErrors = error.response?.data?.errors ?? {};
      setErrors(
        Object.fromEntries(
          Object.entries(responseErrors).map(([key, messages]) => [key, messages?.[0] || "Invalid value."]),
        ),
      );
      setFormError(
        error.response?.data?.message || "Unable to save this table. Check the details and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!tableToDelete) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      await api.delete(`/restaurant-tables/${tableToDelete.id}`);
      setTableToDelete(null);
      await loadTables();
    } catch (error) {
      setDeleteError(error.response?.data?.message || "Unable to delete this table.");
    } finally {
      setIsDeleting(false);
    }
  };

  const rows = tables.map((table) => ({
    ...table,
    branch_label: table.branch?.name || "Shared",
    table_type_label: tableTypeOptions.find((option) => option.value === table.table_type)?.label || table.table_type,
    status_label: <Chip status={table.status || "available"} size="small" />,
    occupied_seats: Number(table.occupied_seats || 0),
    available_seats: Number(table.available_seats ?? table.capacity ?? 0),
  }));
  const columns = [
    ...(allBranches ? [{ key: "branch_label", label: "Branch" }] : []),
    { key: "table_number", label: "Table", sortable: true },
    { key: "capacity", label: "Total Seats", sortable: true },
    { key: "occupied_seats", label: "Occupied", sortable: true },
    { key: "available_seats", label: "Available", sortable: true },
    { key: "table_type_label", label: "Type", sortable: true },
    { key: "section", label: "Section", sortable: true },
    { key: "status_label", label: "Status" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-950 dark:text-[#F7F8F8]">Tables</h1>
          <p className="text-sm text-slate-500 dark:text-[#8A8F98]">Manage dining tables, seating capacity, and service status.</p>
        </div>
        <Button variant="primary" disabled={allBranches} title={allBranches ? "Select a branch to create a table" : undefined} onClick={openCreate}>Add Table</Button>
      </div>

      {loadError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          <span>{loadError}</span>
          <Button variant="secondary" onClick={loadTables}>Retry</Button>
        </div>
      )}

      <Table
        columns={columns}
        data={rows}
        loading={isLoading}
        selectable={false}
        expandable={false}
        searchable
        filterable={false}
        pagination
        actionsAlign="right"
        showActionsHeader={false}
        actions={(row) => ((allBranches && row.branch_id) || (!allBranches && !row.branch_id)) ? [] : [{
          label: "Table actions",
          render: () => (
            <ActionMenu
              label={`Actions for table ${row.table_number}`}
              items={[
                { label: "Edit table", onClick: () => openEdit(row) },
                { label: "Delete table", variant: "danger", onClick: () => { setDeleteError(""); setTableToDelete(row); } },
              ]}
            />
          ),
        }]}
      />

      <Dialog
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editingId ? "Edit Table" : "Add Table"}
        size="small"
        primaryButtonText={isSubmitting ? "Saving..." : editingId ? "Update Table" : "Save Table"}
        primaryButtonDisabled={(allBranches && !editingId) || isSubmitting}
        secondaryButtonDisabled={isSubmitting}
        onPrimaryButtonClick={save}
        onSecondaryButtonClick={() => setIsFormOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-500 dark:text-[#8A8F98]">Enter the table label and its seating details.</p>
          {formError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">{formError}</p>}
          <TextField
            label="Table number or name"
            required
            value={form.table_number}
            error={!!errors.table_number}
            helperText={errors.table_number}
            onChange={(event) => setForm((current) => ({ ...current, table_number: event.target.value }))}
          />
          <NumberField
            label="Seating capacity"
            required
            min={1}
            integerOnly
            value={form.capacity}
            error={!!errors.capacity}
            helperText={errors.capacity}
            onChange={(event) => setForm((current) => ({ ...current, capacity: event.target.value }))}
          />
          <SelectField
            label="Table type"
            required
            value={form.table_type}
            options={tableTypeOptions}
            onChange={(event) => setForm((current) => ({ ...current, table_type: event.target.value }))}
          />
          <TextField
            label="Section (optional)"
            value={form.section}
            helperText="For example, Patio or Main Dining Room"
            onChange={(event) => setForm((current) => ({ ...current, section: event.target.value }))}
          />
          <SelectField
            label="Status"
            value={form.status}
            options={statusOptions}
            onChange={(event) => setForm((current) => ({ ...current, status: event.target.value }))}
          />
        </div>
      </Dialog>

      <Dialog
        isOpen={!!tableToDelete}
        onClose={() => !isDeleting && setTableToDelete(null)}
        title="Delete Table"
        size="small"
        primaryButtonText={isDeleting ? "Deleting..." : "Delete Table"}
        primaryButtonDisabled={isDeleting}
        secondaryButtonDisabled={isDeleting}
        onPrimaryButtonClick={confirmDelete}
        onSecondaryButtonClick={() => setTableToDelete(null)}
      >
        <div className="space-y-3">
          <p className="text-sm text-slate-700 dark:text-[#D0D6E0]">
            Delete table <strong>{tableToDelete?.table_number}</strong>? This removes it from the active table list.
          </p>
          {deleteError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{deleteError}</p>}
        </div>
      </Dialog>
    </div>
  );
};

export default Tables;
