export const hasPermission = (user, permission) => {
  const role = user?.role;
  const isAdmin = Number(role?.access_level) >= 100 || role?.name?.toLowerCase() === "admin";
  if (permission.startsWith("branch_context.") && !isAdmin) return false;
  if (isAdmin) return true;
  return Array.isArray(user?.permissions) && user.permissions.includes(permission);
};

export const getBranchContext = () => localStorage.getItem("BRANCH_CONTEXT") || "all";

export const getActiveBranchId = () => {
  const context = getBranchContext();
  try {
    const user = JSON.parse(localStorage.getItem("USER") || "{}");
    const isAdmin = Number(user?.role?.access_level) >= 100 || user?.role?.name?.toLowerCase() === "admin";
    if (isAdmin) return /^\d+$/.test(context) ? context : "";
    return user?.branch_id || user?.branch?.id || localStorage.getItem("BRANCH_ID") || "";
  } catch {
    return localStorage.getItem("BRANCH_ID") || "";
  }
};

export const isAllBranchContext = () => {
  if (getBranchContext() !== "all") return false;
  try {
    const user = JSON.parse(localStorage.getItem("USER") || "{}");
    return Number(user?.role?.access_level) >= 100 || user?.role?.name?.toLowerCase() === "admin";
  } catch {
    return false;
  }
};

export const permissionForPath = (path = "") => {
  const normalized = path.toLowerCase();
  if (normalized.includes("/kitchen-display")) return "orders.kitchen.view";
  if (normalized.includes("/pos/new-order") || normalized === "/pos") return "orders.create";
  if (normalized.includes("/dashboard")) return "dashboard.view";
  if (normalized.includes("/components")) return "settings.view";
  if (normalized.includes("/users")) return "users.view";
  if (normalized.includes("/roles")) return "roles.view";
  if (normalized.includes("/branches")) return "branches.view";
  if (normalized.includes("/customers")) return "customers.view";
  if (normalized.includes("/suppliers")) return "suppliers.view";
  if (normalized.includes("/raw-materials/materials")) return "materials.view";
  if (normalized.includes("/raw-materials/units")) return "units.view";
  if (normalized.includes("/raw-materials/inventory")) return "inventory.view";
  if (normalized.includes("/raw-materials/grn")) return "grn.view";
  if (normalized.includes("/orders/payments")) return "payments.view";
  if (normalized.includes("/pos/billing") || normalized.includes("/billing")) return "billing.view";
  if (normalized.includes("/orders")) return "orders.view";
  if (normalized.includes("/reports")) return "reports.view";
  if (normalized.includes("/menu/variants")) return "variants.view";
  if (normalized.includes("/menu/recipes")) return "recipes.view";
  if (normalized.includes("/menu/")) return "menu.view";
  if (normalized.includes("/settings/tables")) return "tables.view";
  if (normalized === "/tables") return "tables.view";
  return null;
};
