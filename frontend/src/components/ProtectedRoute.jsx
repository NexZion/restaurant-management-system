import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  clearAuthSession,
  getAuthExpiry,
  isSessionValid,
} from "../utils/authStorage";
import { hasPermission, isAllBranchContext, permissionForPath } from "../utils/permissions";

export const ProtectedRoute = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [sessionValid, setSessionValid] = useState(() => isSessionValid());
  const user = JSON.parse(localStorage.getItem("USER") || "{}");
  const requiredPermission = permissionForPath(location.pathname);
  const normalizedPath = location.pathname.toLowerCase();
  const requiresBranch = normalizedPath === "/pos"
    || normalizedPath.startsWith("/pos/")
    || normalizedPath === "/billing"
    || normalizedPath === "/orders"
    || normalizedPath.startsWith("/orders/");
  const isKitchenDisplay = normalizedPath === "/kitchen-display";

  useEffect(() => {
    if (!sessionValid) {
      return;
    }

    const authExpiry = getAuthExpiry();

    if (!authExpiry) {
      return;
    }

    const logoutTimer = window.setTimeout(
      () => {
        clearAuthSession();
        setSessionValid(false);
        navigate("/", { replace: true });
      },
      Math.max(authExpiry - Date.now(), 0),
    );

    return () => {
      window.clearTimeout(logoutTimer);
    };
  }, [navigate, sessionValid]);

  if (!sessionValid) {
    return <Navigate to="/" replace />;
  }

  if ((requiresBranch || isKitchenDisplay) && isAllBranchContext()) {
    return <Navigate to="/dashboard" replace />;
  }

  if (requiredPermission && !hasPermission(user, requiredPermission)) {
    return (
      <div className="m-6 rounded-xl border border-slate-200 p-5 text-sm text-slate-600 dark:border-[#1F2226] dark:text-[#D0D6E0]">
        You do not have permission to view this page.
      </div>
    );
  }

  return children;
};
