import { useCallback, useEffect, useState } from "react";
import api from "../../axiosClient";
import { getBranchContext, isAllBranchContext } from "../../utils/permissions";

const localDate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const useReportData = () => {
  const [from, setFrom] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 29);
    return localDate(date);
  });
  const [to, setTo] = useState(() => localDate(new Date()));
  const [branchId, setBranchId] = useState(() => /^\d+$/.test(getBranchContext()) ? getBranchContext() : "");
  const branchLocked = !isAllBranchContext();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!from || !to || from > to) {
      setError("Choose a valid date range.");
      return;
    }
    setLoading(true);
    try {
      const response = await api.get("/reports", { params: { from, to, ...(branchId ? { branch_id: branchId } : {}) } });
      setData(response.data);
      setError("");
    } catch (reason) {
      setError(reason.response?.data?.message || "Unable to load report data.");
    } finally {
      setLoading(false);
    }
  }, [from, to, branchId]);

  useEffect(() => { load(); }, [load]);
  return { from, setFrom, to, setTo, branchId, setBranchId, branchLocked, data, loading, error, refresh: load };
};
