import React, { useMemo } from "react";
import { CheckboxField } from "./DataFields";
import { Dialog } from "./Popups";

export const PermissionCheckboxDialog = ({
  isOpen,
  title,
  catalog = {},
  selected = [],
  onChange,
  onSave,
  onClose,
  saving = false,
  inheritRole = false,
  onInheritChange,
}) => {
  const groups = useMemo(() => Object.entries(catalog).reduce((result, [key, permission]) => {
    const group = permission.group || "Other";
    result[group] ??= [];
    result[group].push({ key, ...permission });
    return result;
  }, {}), [catalog]);

  const toggle = (key, checked) => {
    onChange(checked
      ? [...new Set([...selected, key])]
      : selected.filter((permission) => permission !== key));
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="medium"
      primaryButtonText={saving ? "Saving..." : "Save"}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={saving}
      secondaryButtonDisabled={saving}
      onPrimaryButtonClick={onSave}
      onSecondaryButtonClick={onClose}
    >
      {onInheritChange && (
        <label className="mb-4 flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-sm dark:border-[#1F2226]">
          <input type="checkbox" checked={inheritRole} onChange={(event) => onInheritChange(event.target.checked)} />
          Inherit permissions from the assigned role
        </label>
      )}
      <div className="max-h-[58vh] space-y-4 overflow-y-auto pr-1">
        {Object.entries(groups).map(([group, permissions]) => (
          <section key={group} className="rounded-lg border border-slate-200 p-3 dark:border-[#1F2226]">
            <h3 className="mb-2 text-sm font-semibold text-slate-900 dark:text-[#F7F8F8]">{group}</h3>
            <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
              {permissions.map((permission) => (
                <CheckboxField
                  key={permission.key}
                  label={permission.label}
                  checked={selected.includes(permission.key)}
                  disabled={saving || inheritRole || permission.key.startsWith("branch_context.") || ["roles.permissions.customize", "users.permissions.customize"].includes(permission.key)}
                  onChange={(event) => toggle(permission.key, event.target.checked)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </Dialog>
  );
};
