import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import lightModeLogo from "../assets/logo-light.png";
import darkModeLogo from "../assets/logo-dark.png";
import {
  Button,
  CheckboxField,
  NumberField,
  PhoneField,
  SelectField,
  TextAreaField,
  TextField,
  ToggleSwitch,
} from "../components/DataFields";
import { MenuItemCardList } from "../components/MenuItemCardList";
import { Dialog } from "../components/Popups";
import { Table } from "../components/Tables";
import { useTheme } from "../context/ThemeContext";
import axiosClient from "../axiosClient";
import { getStoredUser } from "../utils/authStorage";
import { storageUrl } from "../utils/storageUrl";
import { getActiveBranchId } from "../utils/permissions";

const formatPhoneWithCountryCode = (value) => {
  const phone = String(value || "").trim();
  if (!phone) return "";
  if (phone.startsWith("+")) return phone;
  const digits = phone.replace(/\D/g, "");
  if (!digits) return phone;
  if (digits.startsWith("00")) return `+${digits.slice(2)}`;
  if (digits.startsWith("94")) return `+${digits}`;
  return `+94 ${digits.startsWith("0") ? digits.slice(1) : digits}`;
};
const splitPhoneWithCountryCode = (value) => {
  const formatted = formatPhoneWithCountryCode(value);
  const spacedMatch = formatted.match(/^(\+\d{1,4})\s+(.+)$/);
  if (spacedMatch) return { countryCode: spacedMatch[1], number: spacedMatch[2] };
  const sriLankaMatch = formatted.match(/^(\+94)(.*)$/);
  if (sriLankaMatch) return { countryCode: sriLankaMatch[1], number: sriLankaMatch[2].trim() };
  return { countryCode: "", number: formatted };
};

export const POSNewOrder = () => {
  const [menuItems, setMenuItems] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [tables, setTables] = useState([]);
  const [branchId, setBranchId] = useState(() => getActiveBranchId() || getStoredUser()?.branch_id || "");
  const [loading, setLoading] = useState(true);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");

  const fetchTables = async () => {
    try {
      const tableResponse = await axiosClient.get("/restaurant-tables");
      const tablePayload =
        tableResponse.data?.data?.data ?? tableResponse.data?.data ?? [];
      setTables(Array.isArray(tablePayload) ? tablePayload : []);
    } catch (tableError) {
      console.error("Failed to load restaurant tables:", tableError);
    }
  };

  const fetchTerminalData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      let activeBranchId = branchId;
      if (!activeBranchId) {
        try {
          const branchResponse = await axiosClient.get("/branches");
          const branchPayload =
            branchResponse.data?.data?.data ?? branchResponse.data?.data ?? [];
          activeBranchId = Array.isArray(branchPayload)
            ? branchPayload[0]?.id || ""
            : "";
          if (activeBranchId) setBranchId(activeBranchId);
        } catch (branchError) {
          console.warn(
            "Unable to resolve a default branch for the ordering terminal:",
            branchError,
          );
        }
      }
      const [menuResponse, customerResponse] = await Promise.all([
        axiosClient.get("/menu-items", {
          params: activeBranchId ? { branch_id: activeBranchId } : {},
        }),
        axiosClient.get("/customers"),
      ]);
      const menuPayload =
        menuResponse.data?.data?.data ?? menuResponse.data?.data ?? [];
      setMenuItems(
        (Array.isArray(menuPayload) ? menuPayload : []).map((item) => ({
          ...item,
          image: storageUrl(
            item.images?.find((image) => image.is_primary)?.image_path ||
              item.images?.[0]?.image_path ||
              item.image_path ||
              (typeof item.image === "string"
                ? item.image
                : item.image?.image_path) ||
              item.image_url,
          ),
          price: Number(item.price ?? item.base_price ?? 0),
          category: item.category || item.menu_category?.name || "Other",
          code: item.code || item.sku || "",
          available: item.available ?? item.is_available ?? item.is_active,
        })),
      );
      const customerPayload =
        customerResponse.data?.data?.data ?? customerResponse.data?.data ?? [];
      setCustomers(Array.isArray(customerPayload) ? customerPayload : []);
      await fetchTables();
      if (!silent) setOrderError("");
    } catch (error) {
      console.error("Failed to load ordering terminal data:", error);
      if (!silent) {
        setOrderError(
          error.response?.data?.message ||
            "Unable to load menu and customer data.",
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const categories = [
    "All",
    ...new Set(menuItems.map((item) => item.category)),
  ];
  const orderTypes = [
    { value: "dine_in", label: "Dine in" },
    { value: "takeaway", label: "Takeaway" },
    { value: "delivery", label: "Delivery" },
  ];
  const customerTypes = [
    { value: "regular", label: "Normal Customer" },
    { value: "corporate", label: "Corporate Customer" },
    { value: "vip", label: "VIP Customer" },
  ];
  const customerStatuses = [
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
    { value: "suspended", label: "Suspended" },
  ];
  const customerIdTypes = [
    { value: "nic", label: "NIC" },
    { value: "passport", label: "Passport" },
  ];
  const customerDistricts = [
    "Ampara",
    "Anuradhapura",
    "Badulla",
    "Batticaloa",
    "Colombo",
    "Galle",
    "Gampaha",
    "Hambantota",
    "Jaffna",
    "Kalutara",
    "Kandy",
    "Kegalle",
    "Kilinochchi",
    "Kurunegala",
    "Mannar",
    "Matale",
    "Matara",
    "Monaragala",
    "Mullaitivu",
    "Nuwara Eliya",
    "Polonnaruwa",
    "Puttalam",
    "Ratnapura",
    "Trincomalee",
    "Vavuniya",
  ].map((district) => ({ value: district, label: district }));
  const customerOptions = [
    { value: "walk_in", label: "Walk-in customer" },
    ...customers.map((customer) => ({
      value: String(customer.id),
      label: `${
        [customer.first_name, customer.last_name].filter(Boolean).join(" ") ||
        customer.customer_code ||
        `Customer #${customer.id}`
      }${customer.phone ? ` · ${formatPhoneWithCountryCode(customer.phone)}` : ""}`,
      searchText: (() => {
        const digits = String(customer.phone || "").replace(/\D/g, "");
        const localNumber = digits.startsWith("94") ? `0${digits.slice(2)}` : digits;
        return `${digits} ${localNumber}`;
      })(),
    })),
  ];
  const money = (value) =>
    new Intl.NumberFormat("en-LK", {
      style: "currency",
      currency: "LKR",
      minimumFractionDigits: 2,
    }).format(value);
  const customerName = (customer) =>
    [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") ||
    "Walk-in customer";

  const navigate = useNavigate();
  const { isDarkMode, toggleTheme } = useTheme();
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [ordersSearch, setOrdersSearch] = useState("");
  const ordersSearchInputRef = useRef(null);
  const orderActionMenuRef = useRef(null);
  const [customerId, setCustomerId] = useState("walk_in");
  const [showDeliveryDetailsDialog, setShowDeliveryDetailsDialog] = useState(false);
  const [useCustomerDetails, setUseCustomerDetails] = useState(false);
  const [billingSameAsDelivery, setBillingSameAsDelivery] = useState(true);
  const [deliveryDetails, setDeliveryDetails] = useState({ name: "", address_line1: "", address_line2: "", city: "", district: "", postal_code: "", phone: "" });
  const [billingDetails, setBillingDetails] = useState({ name: "", address_line1: "", address_line2: "", city: "", district: "", postal_code: "", phone: "" });
  const deliveryDialogSnapshotRef = useRef(null);
  const [orderType, setOrderType] = useState("dine_in");
  const [tableId, setTableId] = useState("");
  const [tableIds, setTableIds] = useState([]);
  const [showTableSelection, setShowTableSelection] = useState(false);
  const [seatCount, setSeatCount] = useState(1);
  const [customerNote, setCustomerNote] = useState("");
  const selectedCustomer = customers.find(
    (customer) => String(customer.id) === String(customerId),
  );
  const emptyAddressDetails = () => ({ name: "", address_line1: "", address_line2: "", city: "", district: "", postal_code: "", phone: "" });
  const getSelectedCustomerDetails = (customer) => ({
    name: [customer?.first_name, customer?.last_name].filter(Boolean).join(" "),
    address_line1: customer?.address_line1 || "",
    address_line2: customer?.address_line2 || "",
    city: customer?.city || "",
    district: customer?.district || "",
    postal_code: customer?.postal_code || "",
    phone: customer?.phone || "",
  });
  const handleDeliveryCustomerChange = (event) => {
    const nextId = event.target.value;
    const nextCustomer = customers.find((customer) => String(customer.id) === String(nextId));
    setCustomerId(nextId);
    if (nextId === "walk_in") {
      setUseCustomerDetails(false);
      setDeliveryDetails(emptyAddressDetails());
      setBillingDetails(emptyAddressDetails());
      return;
    }
    if (useCustomerDetails) {
      const details = getSelectedCustomerDetails(nextCustomer);
      setDeliveryDetails(details);
      setBillingDetails(details);
    } else {
      setDeliveryDetails(emptyAddressDetails());
      setBillingDetails(emptyAddressDetails());
    }
  };
  const handleUseCustomerDetailsChange = (event) => {
    const checked = event.target.checked;
    setUseCustomerDetails(checked);
    if (!checked) {
      setDeliveryDetails(emptyAddressDetails());
      setBillingDetails(emptyAddressDetails());
    } else if (selectedCustomer) {
      const details = getSelectedCustomerDetails(selectedCustomer);
      setDeliveryDetails(details);
      setBillingDetails(details);
    }
  };
  const openDeliveryDetailsDialog = () => {
    deliveryDialogSnapshotRef.current = {
      customerId, useCustomerDetails, billingSameAsDelivery,
      deliveryDetails: { ...deliveryDetails }, billingDetails: { ...billingDetails },
    };
    setShowDeliveryDetailsDialog(true);
  };
  const cancelDeliveryDetailsDialog = () => {
    const snapshot = deliveryDialogSnapshotRef.current;
    if (snapshot) {
      setCustomerId(snapshot.customerId);
      setUseCustomerDetails(snapshot.useCustomerDetails);
      setBillingSameAsDelivery(snapshot.billingSameAsDelivery);
      setDeliveryDetails(snapshot.deliveryDetails);
      setBillingDetails(snapshot.billingDetails);
    }
    setShowDeliveryDetailsDialog(false);
  };
  const tableOptions = [
    { value: "", label: "Select a table" },
    ...tables
      .filter(
        (table) => {
          const id = String(table.id);
          return (
            Number(table.available_seats ?? table.capacity ?? 0) >=
              Math.max(1, Number(seatCount) || 1) ||
            id === tableId ||
            tableIds.includes(id)
          );
        },
      )
      .map((table) => ({
        value: String(table.id),
        label: `Table ${table.table_number || table.name || table.id} (${Number(table.available_seats ?? table.capacity ?? 0)} seats available)`,
      })),
  ];
  const needsMultipleTables =
    orderType === "dine_in" && !tableOptions.some((option) => option.value);
  const hasMultipleTableSelection = tableIds.length > 1;
  const availableTableOptions = tables
    .filter((table) => Number(table.available_seats ?? table.capacity ?? 0) > 0)
    .map((table) => ({
      value: String(table.id),
      label: `Table ${table.table_number || table.name || table.id} (${Number(table.available_seats ?? table.capacity ?? 0)} seats available)`,
    }));
  const canCombineTables =
    needsMultipleTables && availableTableOptions.length > 1;
  const selectedTablesCapacity = availableTableOptions
    .filter((table) => tableIds.includes(table.value))
    .reduce(
      (total, table) =>
        total +
        Number(
          tables.find((entry) => String(entry.id) === table.value)
            ?.available_seats ?? 0,
        ),
      0,
    );
  const selectedAvailableTableCount = availableTableOptions.filter((table) =>
    tableIds.includes(table.value),
  ).length;
  const tableSeatAllocations = tableIds.reduce(
    (allocation, tableValue) => {
      const table = tables.find((entry) => String(entry.id) === tableValue);
      const availableSeats = Number(
        table?.available_seats ?? table?.capacity ?? 0,
      );
      const assignedSeats = Math.min(
        availableSeats,
        allocation.remainingSeats,
      );
      allocation.byTable[tableValue] = assignedSeats;
      allocation.remainingSeats -= assignedSeats;
      return allocation;
    },
    {
      byTable: {},
      remainingSeats: Math.max(0, Number(seatCount) || 0),
    },
  );
  const remainingSeatsToCover = tableSeatAllocations.remainingSeats;
  const assignedSeatsToTables =
    Math.max(0, Number(seatCount) || 0) - remainingSeatsToCover;
  const hasValidSeatCount = Number.isInteger(Number(seatCount)) && Number(seatCount) >= 1;
  const hasValidDineInTables =
    hasValidSeatCount &&
    (tableId
      ? tableOptions.some((table) => table.value === tableId)
      : (canCombineTables || hasMultipleTableSelection) &&
        selectedAvailableTableCount >= 2 &&
        selectedAvailableTableCount === tableIds.length &&
        selectedTablesCapacity >= Number(seatCount));
  const [cart, setCart] = useState([]);
  const [configuringItem, setConfiguringItem] = useState(null);
  const [configQuantity, setConfigQuantity] = useState(1);
  const [configDiscountType, setConfigDiscountType] = useState("none");
  const [configDiscountValue, setConfigDiscountValue] = useState("0");
  const [configVariantIds, setConfigVariantIds] = useState([]);
  const [configPreparationNote, setConfigPreparationNote] = useState("");
  const [itemConfigError, setItemConfigError] = useState("");
  const [placedOrders, setPlacedOrders] = useState([]);
  const [editingDraftOrder, setEditingDraftOrder] = useState(null);
  const isAddingToPlacedOrder = Boolean(
    editingDraftOrder &&
      String(editingDraftOrder.status || "").toLowerCase() !== "draft",
  );
  const bookedTableLabels = (tableIds.length
    ? tableIds
    : tableId
      ? [tableId]
      : []
  )
    .map((id) => {
      const table = tables.find((entry) => String(entry.id) === String(id));
      return table?.table_number || String(id);
    })
    .join(" + ");
  const [orderItemsMode, setOrderItemsMode] = useState(null);
  const [showOrdersDrawer, setShowOrdersDrawer] = useState(false);
  const [openOrderActionMenu, setOpenOrderActionMenu] = useState(null);
  const [showDraftOrdersDialog, setShowDraftOrdersDialog] = useState(false);
  const [draftOrderToRemove, setDraftOrderToRemove] = useState(null);
  const [isRemovingDraft, setIsRemovingDraft] = useState(false);
  const [draftRemovalError, setDraftRemovalError] = useState("");
  const [viewOrder, setViewOrder] = useState(null);
  const [orderToLoad, setOrderToLoad] = useState(null);
  const [orderToServe, setOrderToServe] = useState(null);
  const [orderToCancel, setOrderToCancel] = useState(null);
  const [cancellationReason, setCancellationReason] = useState("");
  const [cancellationError, setCancellationError] = useState("");
  const [isCancellingOrder, setIsCancellingOrder] = useState(false);
  const [postPlacementOrder, setPostPlacementOrder] = useState(null);
  const [postPlacementPayments, setPostPlacementPayments] = useState([]);
  const [postPlacementPaymentError, setPostPlacementPaymentError] =
    useState("");
  const [isRecordingPostPlacementPayment, setIsRecordingPostPlacementPayment] =
    useState(false);
  const [orderToPrintKot, setOrderToPrintKot] = useState(null);
  const [showCustomerDialog, setShowCustomerDialog] = useState(false);
  const [customerDraft, setCustomerDraft] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    whatsapp: "",
    address_line1: "",
    address_line2: "",
    city: "",
    state: "",
    district: "",
    postal_code: "",
    customer_type: "regular",
    id_number: "",
    id_type: "nic",
    status: "active",
  });
  const [customerFieldErrors, setCustomerFieldErrors] = useState({});
  const [sameWhatsappAsPhone, setSameWhatsappAsPhone] = useState(false);
  const [isWhatsappDisabled, setIsWhatsappDisabled] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);

  const hasValidDeliveryDetails = Boolean(deliveryDetails.name.trim() && deliveryDetails.phone.trim() && deliveryDetails.address_line1.trim() && deliveryDetails.city.trim());
  const hasValidBillingDetails = Boolean(billingDetails.name.trim() && billingDetails.phone.trim() && billingDetails.address_line1.trim() && billingDetails.city.trim());
  const canPlaceCurrentOrder = Boolean(
    cart.length &&
      !isSubmittingOrder &&
      (editingDraftOrder?.branch_id || branchId) &&
      (orderType !== "dine_in" || hasValidDineInTables) &&
      (orderType !== "delivery" || (hasValidDeliveryDetails && (billingSameAsDelivery || hasValidBillingDetails))),
  );

  const filteredItems = useMemo(
    () =>
      menuItems.filter((item) => {
        const matchesCategory =
          category === "All" || item.category === category;

        const term = search.trim().toLowerCase();

        const matchesSearch =
          !term ||
          item.name.toLowerCase().includes(term) ||
          item.code.toLowerCase().includes(term);

        return matchesCategory && matchesSearch;
      }),
    [menuItems, category, search],
  );

  const configVariantGroups = useMemo(() => {
    const activeOptions = (configuringItem?.variant_options || []).filter(
      (option) => option.is_active !== false,
    );
    const groups = new Map();
    activeOptions.forEach((option) => {
      const id = Number(option.variant_id);
      if (!groups.has(id)) {
        groups.set(id, {
          id,
          name: option.variant_name || "Options",
          selectionType: option.selection_type || "single",
          min: Number(
            option.min_select ?? (option.selection_type === "single" ? 1 : 0),
          ),
          max: Number(
            option.max_select ??
              (option.selection_type === "single"
                ? 1
                : Number.MAX_SAFE_INTEGER),
          ),
          options: [],
        });
      }
      groups.get(id).options.push(option);
    });
    return [...groups.values()];
  }, [configuringItem]);

  const openItemConfiguration = (item) => {
    if (item.available === false) return;
    const defaultOptions = (item.variant_options || []).filter(
      (option) => option.is_active !== false && option.is_default,
    );
    setConfiguringItem(item);
    setConfigQuantity(1);
    setConfigDiscountType("none");
    setConfigDiscountValue("0");
    setConfigVariantIds(defaultOptions.map((option) => Number(option.id)));
    setConfigPreparationNote("");
    setItemConfigError("");
  };

  const toggleConfigVariant = (group, option, checked) => {
    const groupIds = new Set(group.options.map((entry) => Number(entry.id)));
    const currentGroupSelection = configVariantIds.filter((id) =>
      groupIds.has(id),
    );
    let next;
    if (group.selectionType === "single" || group.max === 1) {
      next = checked
        ? [
            ...configVariantIds.filter((id) => !groupIds.has(id)),
            Number(option.id),
          ]
        : configVariantIds.filter((id) => id !== Number(option.id));
    } else if (checked) {
      if (currentGroupSelection.length >= group.max) return;
      next = [...configVariantIds, Number(option.id)];
    } else {
      next = configVariantIds.filter((id) => id !== Number(option.id));
    }
    setConfigVariantIds(next);
    setItemConfigError("");
  };

  const addConfiguredItem = () => {
    if (!configuringItem) return;
    const invalidGroup = configVariantGroups.find((group) => {
      const count = configVariantIds.filter((id) =>
        group.options.some((option) => Number(option.id) === id),
      ).length;
      return count < group.min || count > group.max;
    });
    if (invalidGroup) {
      setItemConfigError(
        `Select ${invalidGroup.min === invalidGroup.max ? invalidGroup.min : `${invalidGroup.min} to ${invalidGroup.max}`} option(s) for ${invalidGroup.name}.`,
      );
      return;
    }

    const selectedOptions = (configuringItem.variant_options || []).filter(
      (option) => configVariantIds.includes(Number(option.id)),
    );
    const unitPrice =
      Number(configuringItem.price || 0) +
      selectedOptions.reduce(
        (sum, option) => sum + Number(option.additional_price || 0),
        0,
      );
    const discountValue = Number(configDiscountValue || 0);
    if (
      !Number.isFinite(discountValue) ||
      discountValue < 0 ||
      (configDiscountType === "percent" && discountValue > 100)
    ) {
      setItemConfigError("Enter a valid discount amount or percentage.");
      return;
    }
    const discount =
      configDiscountType === "percent"
        ? (unitPrice * discountValue) / 100
        : configDiscountType === "fixed"
          ? Math.min(unitPrice, discountValue)
          : 0;
    const variantNames = selectedOptions.map((option) => option.name);
    const cartItem = {
      ...configuringItem,
      id: `${configuringItem.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      menuItemId: configuringItem.id,
      name: configuringItem.name,
      variantNames,
      variantOptions: selectedOptions.map((option) => ({
        id: Number(option.id),
        name: option.name,
        variant_id: Number(option.variant_id),
        variant_name: option.variant_name || null,
        additional_price: Number(option.additional_price || 0),
      })),
      quantity: Math.max(1, Number(configQuantity) || 1),
      price: unitPrice,
      discount,
      discountType: configDiscountType,
      discountValue,
      notes: configPreparationNote.trim(),
    };
    setCart((current) => [...current, cartItem]);
    setConfiguringItem(null);
  };

  const updateQuantity = (id, quantity) => {
    const nextQuantity = Math.max(1, Number(quantity) || 1);
    setCart((current) =>
      current.map((line) =>
        line.id === id ? { ...line, quantity: nextQuantity } : line,
      ),
    );
  };

  const removeFromCart = (id) =>
    setCart((current) => current.filter((line) => line.id !== id));

  const fetchPlacedOrders = async () => {
    try {
      const response = await axiosClient.get("/orders");
      const data = response.data?.data;
      setPlacedOrders(
        Array.isArray(data)
          ? data
              .filter(
                (order) =>
                  order.order_type !== "bulk" &&
                  !["cancelled", "completed"].includes(
                    String(order.status || "").toLowerCase(),
                  ),
              )
              .slice(0, 50)
          : [],
      );
    } catch (error) {
      console.error("Failed to load orders for the terminal:", error);
    }
  };

  useEffect(() => {
    fetchTerminalData();
    fetchPlacedOrders();
  }, []);

  useEffect(() => {
    const refreshInterval = window.setInterval(() => {
      fetchTerminalData(true);
      fetchPlacedOrders();
    }, 30000);
    return () => window.clearInterval(refreshInterval);
  }, [branchId]);

  useEffect(() => {
    if (!showOrdersDrawer) {
      setOrdersSearch("");
      return undefined;
    }
    const focusTimer = window.setTimeout(() => {
      ordersSearchInputRef.current?.focus();
    }, 100);
    return () => window.clearTimeout(focusTimer);
  }, [showOrdersDrawer]);

  useEffect(() => {
    if (!showOrdersDrawer) return undefined;

    const closeOrderActionMenus = (event) => {
      const clickedMenu = event.target.closest?.("[data-order-action-menu]");
      document
        .querySelectorAll("[data-order-action-menu][open]")
        .forEach((menu) => {
          if (menu !== clickedMenu) menu.removeAttribute("open");
        });
      if (!clickedMenu) setOpenOrderActionMenu(null);
    };

    // Dialog stops click bubbling at its container, so capture the event before
    // it reaches that handler.
    document.addEventListener("click", closeOrderActionMenus, true);
    return () =>
      document.removeEventListener("click", closeOrderActionMenus, true);
  }, [showOrdersDrawer]);

  useLayoutEffect(() => {
    if (!openOrderActionMenu || openOrderActionMenu.placement !== "below") {
      return;
    }

    const menuRect = orderActionMenuRef.current?.getBoundingClientRect();
    if (!menuRect || menuRect.bottom <= window.innerHeight - 8) return;

    const aboveTop = openOrderActionMenu.anchorTop - menuRect.height - 4;
    setOpenOrderActionMenu((current) =>
      current?.id === openOrderActionMenu.id
        ? {
            ...current,
            top:
              aboveTop >= 8
                ? aboveTop
                : Math.max(8, window.innerHeight - menuRect.height - 8),
            placement: aboveTop >= 8 ? "above" : "clamped",
          }
        : current,
    );
  }, [openOrderActionMenu]);

  const placeOrder = async (status = "confirmed") => {
    if (!cart.length || isSubmittingOrder) return;
    const orderStatus =
      orderItemsMode === "append" &&
      ["preparing", "ready", "served", "out_for_delivery", "delivered"].includes(
        editingDraftOrder?.status,
      )
        ? "preparing"
        : editingDraftOrder && editingDraftOrder.status !== "draft"
          ? editingDraftOrder.status
          : status;
    if (orderStatus !== "draft" && orderType === "dine_in") {
      if (!tableId) {
        if (
          (!needsMultipleTables && !hasMultipleTableSelection) ||
          tableIds.length < 2 ||
          selectedTablesCapacity < Number(seatCount)
        ) {
          setOrderError(
            "Select a table, or choose multiple tables with enough combined seats.",
          );
          return;
        }
      }
      if (!Number.isInteger(Number(seatCount)) || Number(seatCount) < 1) {
        setOrderError(
          "Enter the number of guests before placing a dine-in order.",
        );
        return;
      }
    }
    if (orderStatus !== "draft" && orderType === "delivery") {
      if (!hasValidDeliveryDetails || (!billingSameAsDelivery && !(billingDetails.name.trim() && billingDetails.phone.trim() && billingDetails.address_line1.trim() && billingDetails.city.trim()))) {
        setOrderError("Complete the delivery and billing details before placing this delivery order.");
        return;
      }
    }
    if (!(editingDraftOrder?.branch_id || branchId)) {
      setOrderError(
        "Your account has no branch assigned. Assign a branch before creating orders.",
      );
      return;
    }
    setIsSubmittingOrder(true);
    setOrderError("");
    try {
      let placedOrderId = editingDraftOrder?.id || null;
      const itemSubtotal = cart.reduce(
        (sum, line) =>
          sum + Number(line.price || 0) * Number(line.quantity || 0),
        0,
      );
      const itemDiscountTotal = cart.reduce(
        (sum, line) =>
          sum + Number(line.discount || 0) * Number(line.quantity || 0),
        0,
      );
      const priorItemDiscountTotal = (editingDraftOrder?.items || []).reduce(
        (sum, item) =>
          sum + Number(item.discount || 0) * Number(item.quantity || 0),
        0,
      );
      const orderDiscount = editingDraftOrder
        ? Math.max(
            0,
            Number(editingDraftOrder.discount_total || 0) -
              priorItemDiscountTotal,
          )
        : 0;
      const isAppendingItems = orderItemsMode === "append";
      const totalSubtotal = isAppendingItems
        ? Number(editingDraftOrder?.subtotal || 0) + itemSubtotal
        : itemSubtotal;
      const totalDiscount = isAppendingItems
        ? Number(editingDraftOrder?.discount_total || 0) + itemDiscountTotal
        : orderDiscount + itemDiscountTotal;
      const existingTax = Number(editingDraftOrder?.tax_total || 0);
      const existingServiceCharge = Number(
        editingDraftOrder?.service_charge_total || 0,
      );
      const assignedTableIds =
        orderType === "dine_in"
          ? isAddingToPlacedOrder
            ? tableIds.length
              ? tableIds
              : tableId
                ? [tableId]
                : []
            : needsMultipleTables || hasMultipleTableSelection
              ? tableIds
              : tableId
                ? [tableId]
                : []
          : [];
      const hasValidSeatCount = Number.isInteger(Number(seatCount)) && Number(seatCount) >= 1;
      const payload = {
        branch_id: editingDraftOrder?.branch_id || branchId,
        order_source: "waiter_ordering",
        customer_id: customerId === "walk_in" ? null : Number(customerId),
        delivery_details: orderType === "delivery" ? deliveryDetails : null,
        billing_details: orderType === "delivery" ? (billingSameAsDelivery ? deliveryDetails : billingDetails) : null,
        order_type: orderType,
        table_id: assignedTableIds.length ? Number(assignedTableIds[0]) : null,
        table_ids: assignedTableIds.length ? assignedTableIds.map(Number) : null,
        seat_count:
          assignedTableIds.length && hasValidSeatCount ? Number(seatCount) : null,
        customer_note: customerNote.trim() || null,
        status: orderStatus,
        payment_status: "unpaid",
        items_mode: orderItemsMode || undefined,
        include_tax: editingDraftOrder
          ? Number(editingDraftOrder.tax_total || 0) > 0
          : false,
        discount_total: orderDiscount,
        grand_total: Math.max(
          0,
          totalSubtotal -
            totalDiscount +
            (isAppendingItems && existingTax > 0
              ? Math.round((totalSubtotal - totalDiscount) * 0.18 * 100) / 100
              : existingTax) +
            existingServiceCharge,
        ),
        items: cart.map((line) => ({
          menu_item_id: line.menuItemId,
          quantity: Number(line.quantity),
          unit_price: Number(line.price),
          discount: Number(line.discount || 0),
          total_price: Number(line.price) * Number(line.quantity),
          notes: line.notes?.trim() || null,
          variant_options: line.variantOptions,
        })),
      };
      if (editingDraftOrder) {
        const response = await axiosClient.put(
          `/orders/${editingDraftOrder.id}`,
          {
            ...payload,
            table_id: payload.table_id,
            seat_count: payload.seat_count,
            customer_note: payload.customer_note,
            internal_note: editingDraftOrder.internal_note,
            grand_total: payload.grand_total,
            discount_total: orderDiscount,
            tax_total: editingDraftOrder.tax_total || 0,
            service_charge_total: editingDraftOrder.service_charge_total || 0,
            paid_total: editingDraftOrder.paid_total || 0,
            balance_due: Math.max(
              0,
              payload.grand_total - Number(editingDraftOrder.paid_total || 0),
            ),
          },
        );
        placedOrderId = response.data?.data?.id || editingDraftOrder.id;
      } else {
        const response = await axiosClient.post("/orders", payload);
        placedOrderId =
          response.data?.data?.id || response.data?.order?.id || null;
      }
      setCart([]);
      setCustomerId("walk_in");
      setUseCustomerDetails(false);
      setBillingSameAsDelivery(true);
      setDeliveryDetails({ name: "", address_line1: "", address_line2: "", city: "", district: "", postal_code: "", phone: "" });
      setBillingDetails({ name: "", address_line1: "", address_line2: "", city: "", district: "", postal_code: "", phone: "" });
      setTableId("");
      setTableIds([]);
      setSeatCount(1);
      setCustomerNote("");
      if (status === "draft") setOrderType("dine_in");
      setEditingDraftOrder(null);
      setOrderItemsMode(null);
      if (orderStatus !== "draft" && ["takeaway", "delivery"].includes(orderType)) {
        navigate(
          `/pos/billing?order_id=${encodeURIComponent(placedOrderId)}`,
        );
        return;
      }
      await fetchPlacedOrders();
      await fetchTables();
      if (orderStatus !== "draft" && orderType === "delivery") {
        try {
          const orderResponse = await axiosClient.get(
            `/orders/${placedOrderId}`,
          );
          const order = orderResponse.data?.data ?? orderResponse.data;
          setPostPlacementOrder(order);
          const balanceDue = Math.max(
            0,
            Number(
              order.balance_due ??
                Number(order.grand_total || 0) - Number(order.paid_total || 0),
            ),
          );
          setPostPlacementPayments(
            balanceDue > 0
              ? [
                  {
                    payment_method: "cash",
                    amount: balanceDue.toFixed(2),
                    transaction_reference: "",
                  },
                ]
              : [],
          );
          setPostPlacementPaymentError("");
        } catch (detailsError) {
          setOrderError(
            detailsError.response?.data?.message ||
              "Order placed, but its details could not be loaded.",
          );
          setShowOrdersDrawer(true);
        }
      } else if (status !== "draft") {
        setShowOrdersDrawer(true);
      }
    } catch (error) {
      console.error("Failed to place order:", error);
      setOrderError(
        error.response?.data?.message ||
          Object.values(error.response?.data?.errors || {})
            .flat()
            .join(" ") ||
          error.response?.data?.error ||
          error.message ||
          "Unable to place this order.",
      );
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const loadOrderForAddingItems = async (row, confirmReplace = false) => {
    if (cart.length && !confirmReplace) {
      setOrderToLoad(row);
      setShowDraftOrdersDialog(false);
      return;
    }
    setOrderToLoad(null);
    try {
      const response = await axiosClient.get(`/orders/${row.id}`);
      const order = response.data.data;
      if (String(order.status || "").toLowerCase() === "completed") {
        setOrderError("Completed orders cannot have more items added.");
        return;
      }
      const itemsMode = ["draft", "confirmed"].includes(
        String(order.status || "").toLowerCase(),
      )
        ? "replace"
        : "append";
      const restoredCart = itemsMode === "replace" ? (order.items || []).map((item) => {
        const menuItem =
          item.menuItem ||
          item.menu_item ||
          menuItems.find(
            (entry) => Number(entry.id) === Number(item.menu_item_id),
          );
        const variants = Array.isArray(item.variant_options)
          ? item.variant_options
          : [];
        return {
          ...menuItem,
          id: `${item.menu_item_id}-${item.id}-${Math.random().toString(36).slice(2, 6)}`,
          menuItemId: Number(item.menu_item_id),
          name: menuItem?.name || `Menu item #${item.menu_item_id}`,
          quantity: Number(item.quantity || 1),
          price: Number(item.unit_price || 0),
          discount: Number(item.discount || 0),
          discountType: Number(item.discount || 0) > 0 ? "fixed" : "none",
          discountValue: Number(item.discount || 0),
          notes: item.notes || "",
          variantOptions: variants,
          variantNames: variants.map((option) => option.name),
        };
      }) : [];
      setCart(restoredCart);
      setEditingDraftOrder(order);
      setOrderItemsMode(itemsMode);
      setCustomerId(order.customer_id ? String(order.customer_id) : "walk_in");
      setOrderType(order.order_type || "dine_in");
      if (order.order_type === "delivery") {
        const delivery = Object.fromEntries(["name", "address_line1", "address_line2", "city", "district", "postal_code", "phone"].map((key) => [key, order[`delivery_${key}`] || ""]));
        const billing = Object.fromEntries(["name", "address_line1", "address_line2", "city", "district", "postal_code", "phone"].map((key) => [key, order[`billing_${key}`] || ""]));
        setDeliveryDetails(delivery);
        setBillingDetails(billing);
        setBillingSameAsDelivery(Object.keys(delivery).every((key) => delivery[key] === billing[key]));
      }
      const assignedTableIds = (order.tables || []).map((table) =>
        String(table.id),
      );
      setTableId(
        assignedTableIds.length > 1
          ? ""
          : order.table_id
            ? String(order.table_id)
            : "",
      );
      setTableIds(
        assignedTableIds.length
          ? assignedTableIds
          : order.table_id
            ? [String(order.table_id)]
            : [],
      );
      setSeatCount(Number(order.seat_count || 1));
      setCustomerNote(order.customer_note || "");
      setShowOrdersDrawer(false);
      setShowDraftOrdersDialog(false);
      setViewOrder(null);
      setOrderError("");
    } catch (error) {
      setOrderError(
        error.response?.data?.message || "Unable to load this order.",
      );
    }
  };

  const openOrderDetails = async (row) => {
    try {
      const response = await axiosClient.get(`/orders/${row.id}`);
      setViewOrder(response.data?.data ?? response.data);
    } catch (error) {
      setOrderError(
        error.response?.data?.message || "Unable to load order details.",
      );
    }
  };

  const handleOrderRowClick = (row) =>
    row.rawStatus === "draft"
      ? loadOrderForAddingItems(row)
      : openOrderDetails(row);

  const printKot = async (row, kotBatch = 1) => {
    const printWindow = window.open("", "_blank", "width=420,height=700");
    if (!printWindow) {
      window.alert("Allow pop-ups to print the KOT.");
      return;
    }

    const escapeHtml = (value) =>
      String(value ?? "").replace(
        /[&<>\"']/g,
        (character) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;",
          })[character],
      );

    try {
      const response = await axiosClient.get(`/orders/${row.id}`);
      const order = response.data?.data ?? response.data;
      const batchItems = (order.items || []).filter(
        (item) => Number(item.kot_batch || 1) === Number(kotBatch),
      );
      const itemRows = batchItems
        .map((item) => {
          const menuItem = item.menuItem || item.menu_item;
          const name =
            menuItem?.name || item.name || `Item #${item.menu_item_id}`;
          const note = item.note || item.notes || item.special_instructions;
          const variants = (item.variant_options || [])
            .map((option) => option.name)
            .filter(Boolean)
            .join(", ");
          const details = [variants, note].filter(Boolean).join(" · ");
          return `<li><span class="qty">${escapeHtml(item.quantity)}×</span><span>${escapeHtml(name)}${details ? `<small>${escapeHtml(details)}</small>` : ""}</span></li>`;
        })
        .join("");
      const table =
        (order.tables || [])
          .map((entry) => entry.table_number || entry.name)
          .filter(Boolean)
          .join(", ") ||
        order.table?.table_number ||
        order.table?.name ||
        "—";
      const date = new Date(
        order.ordered_at || order.created_at || Date.now(),
      ).toLocaleString();
      printWindow.document
        .write(`<!doctype html><html><head><title>KOT ${escapeHtml(order.order_number || row.orderNo || row.id)} - ${escapeHtml(kotBatch)}</title><style>
        @page{size:80mm auto;margin:5mm}*{box-sizing:border-box}body{font:14px Arial,sans-serif;color:#000;margin:0;width:100%}
        h1{text-align:center;font-size:24px;margin:0 0 12px}.meta{border-top:1px dashed #000;border-bottom:1px dashed #000;padding:8px 0;line-height:1.6}
        ul{list-style:none;padding:0;margin:10px 0}li{display:flex;gap:10px;padding:7px 0;border-bottom:1px dotted #999;font-size:16px;font-weight:700}.qty{min-width:34px}
        small{display:block;font-size:12px;font-weight:400;margin-top:4px}.note{margin-top:10px;font-weight:700}.footer{text-align:center;margin-top:14px;border-top:1px dashed #000;padding-top:8px}
      </style></head><body><h1>KITCHEN ORDER ${Number(kotBatch) > 1 ? `· KOT #${escapeHtml(kotBatch)}` : ""}</h1><div class="meta"><b>Order:</b> ${escapeHtml(order.order_number || `#${order.id}`)}<br><b>Table:</b> ${escapeHtml(table)}<br><b>Type:</b> ${escapeHtml(String(order.order_type || "").replace(/_/g, " "))}<br><b>Time:</b> ${escapeHtml(date)}</div><ul>${itemRows || "<li>No items</li>"}</ul>${order.customer_note ? `<div class="note">Order note: ${escapeHtml(order.customer_note)}</div>` : ""}<div class="footer">KOT #${escapeHtml(kotBatch)}</div><script>window.onload=()=>{window.print();window.onafterprint=()=>window.close()}</script></body></html>`);
      printWindow.document.close();
    } catch (error) {
      printWindow.close();
      console.error("Failed to load order for KOT:", error);
      window.alert(
        error.response?.data?.message ||
          "Unable to print the KOT for this order.",
      );
    }
  };

  const confirmPrintKot = async () => {
    if (!orderToPrintKot) return;
    const order = orderToPrintKot;
    setOrderToPrintKot(null);
    await printKot(order, order.kotBatch || 1);
  };

  const getOrderBalanceDue = (order) =>
    Math.max(
      0,
      Number(
        order?.balance_due ??
          Number(order?.grand_total || 0) - Number(order?.paid_total || 0),
      ),
    );
  const postPlacementBalanceDue = getOrderBalanceDue(postPlacementOrder);
  const postPlacementNonCashTotal = postPlacementPayments
    .filter((payment) => payment.payment_method !== "cash")
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  const postPlacementCashTenderTotal = postPlacementPayments
    .filter((payment) => payment.payment_method === "cash")
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  const postPlacementCashAppliedTotal = Math.min(
    postPlacementCashTenderTotal,
    Math.max(0, postPlacementBalanceDue - postPlacementNonCashTotal),
  );
  const postPlacementPaymentTotal =
    postPlacementNonCashTotal + postPlacementCashAppliedTotal;
  const postPlacementChangeDue = Math.max(
    0,
    postPlacementCashTenderTotal - postPlacementCashAppliedTotal,
  );

  const recordPostPlacementPayment = async () => {
    if (
      !postPlacementOrder ||
      isRecordingPostPlacementPayment ||
      postPlacementBalanceDue <= 0
    )
      return;
    if (
      postPlacementPayments.length === 0 ||
      postPlacementPayments.some(
        (payment) => !Number(payment.amount) || Number(payment.amount) <= 0,
      )
    ) {
      setPostPlacementPaymentError(
        "Enter an amount greater than zero for every payment method.",
      );
      return;
    }
    if (postPlacementNonCashTotal > postPlacementBalanceDue + 0.001) {
      setPostPlacementPaymentError(
        "Card and online payments cannot exceed the remaining balance.",
      );
      return;
    }
    if (
      postPlacementCashTenderTotal > 0 &&
      postPlacementCashAppliedTotal <= 0
    ) {
      setPostPlacementPaymentError(
        "Cash must contribute to the bill; card and online payments already cover the balance.",
      );
      return;
    }
    setIsRecordingPostPlacementPayment(true);
    setPostPlacementPaymentError("");
    try {
      await axiosClient.post(`/orders/${postPlacementOrder.id}/payments`, {
        payments: [
          ...postPlacementPayments
            .filter((payment) => payment.payment_method !== "cash")
            .map((payment) => ({
              payment_method: payment.payment_method,
              amount: Number(payment.amount),
              transaction_reference:
                payment.transaction_reference.trim() || null,
            })),
          ...(postPlacementCashAppliedTotal > 0
            ? [
                {
                  payment_method: "cash",
                  amount: postPlacementCashTenderTotal,
                  transaction_reference: null,
                  notes: null,
                },
              ]
            : []),
        ],
      });
      const response = await axiosClient.get(
        `/orders/${postPlacementOrder.id}`,
      );
      const updatedOrder = response.data?.data ?? response.data;
      setPostPlacementOrder(updatedOrder);
      const remaining = getOrderBalanceDue(updatedOrder);
      setPostPlacementPayments(
        remaining > 0
          ? [
              {
                payment_method: "cash",
                amount: remaining.toFixed(2),
                transaction_reference: "",
              },
            ]
          : [],
      );
      await fetchPlacedOrders();
    } catch (error) {
      setPostPlacementPaymentError(
        error.response?.data?.message ||
          Object.values(error.response?.data?.errors || {})
            .flat()
            .join(" ") ||
          "Unable to record payment.",
      );
    } finally {
      setIsRecordingPostPlacementPayment(false);
    }
  };

  const printOrderBill = (order) => {
    if (!order) return;
    const printWindow = window.open("", "_blank", "width=420,height=700");
    if (!printWindow) {
      window.alert("Allow pop-ups to print the bill.");
      return;
    }
    const escape = (value) =>
      String(value ?? "").replace(
        /[&<>\"']/g,
        (character) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;",
          })[character],
      );
    const subtotal = Number(
      order.subtotal ??
        order.sub_total ??
        (order.items || []).reduce(
          (sum, item) =>
            sum + Number(item.unit_price || 0) * Number(item.quantity || 0),
          0,
        ),
    );
    const discount = Number(order.discount_total || 0);
    const tax = Number(order.tax_total || 0);
    const serviceCharge = Number(order.service_charge_total || 0);
    const total = Number(
      order.grand_total ?? subtotal - discount + tax + serviceCharge,
    );
    const paid = Number(order.paid_total || 0);
    const due = getOrderBalanceDue(order);
    const cashPayments = (order.payments || []).filter(
      (payment) => payment.payment_method === "cash",
    );
    const cashReceived = cashPayments.reduce((sum, payment) => {
      try {
        const details = JSON.parse(payment.notes || "{}");
        return sum + Number(details.cash_received ?? payment.amount ?? 0);
      } catch {
        return sum + Number(payment.amount || 0);
      }
    }, 0);
    const change = cashPayments.reduce((sum, payment) => {
      try {
        return (
          sum + Number(JSON.parse(payment.notes || "{}").change_given || 0)
        );
      } catch {
        return sum;
      }
    }, 0);
    const isBulkOrder = order.order_type === "bulk";
    const paidRow = isBulkOrder ? row("Paid", paid) : "";
    const cashReceivedRow = !isBulkOrder && cashReceived > 0 ? row("Cash received", cashReceived) : "";
    const changeRow = due <= 0.001 && change > 0 ? row("Change given", change) : "";
    const balanceRow = due > 0.001 ? row("Balance due", due, true) : "";
    const row = (label, amount, strong = false) =>
      `<div class="row${strong ? " strong" : ""}"><span>${label}</span><span>${money(amount)}</span></div>`;
    const itemRows = (order.items || [])
      .map((item) => {
        const name =
          item.menuItem?.name ||
          item.menu_item?.name ||
          `Item #${item.menu_item_id}`;
        return `<tr><td>${escape(name)}<small>${escape(item.quantity)} × ${money(item.unit_price)}</small></td><td class="amount">${money(item.total_price ?? Number(item.unit_price || 0) * Number(item.quantity || 0))}</td></tr>`;
      })
      .join("");
    const logoUrl = isDarkMode ? darkModeLogo : lightModeLogo;
    printWindow.document.write(
      `<!doctype html><html><head><title>Bill ${escape(order.order_number)}</title><style>@page{size:80mm auto;margin:5mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#000;margin:0}h1{text-align:center;font-size:19px;margin:0 0 4px}.logo{display:block;max-width:42mm;max-height:18mm;margin:0 auto 5px;object-fit:contain}.center{text-align:center}.meta{border-block:1px dashed #000;padding:8px 0;line-height:1.6}table{width:100%;border-collapse:collapse;margin:10px 0}th{text-align:left;border-bottom:1px solid #000;padding:4px 0}td{padding:6px 0;vertical-align:top;border-bottom:1px dotted #aaa}td.amount,th.amount{text-align:right;white-space:nowrap}small{display:block;font-size:10px;margin-top:3px}.totals{border-top:1px dashed #000;padding-top:6px}.row{display:flex;justify-content:space-between;padding:3px 0}.strong{font-weight:bold;font-size:14px;border-top:1px solid #000;margin-top:4px;padding-top:7px}.footer{text-align:center;border-top:1px dashed #000;margin-top:12px;padding-top:9px}</style></head><body><img class="logo" src="${escape(logoUrl)}" alt="Restaurant"><h1>${escape(order.branch?.name || "RECEIPT")}</h1><div class="center">CUSTOMER BILL</div><div class="meta"><b>Order:</b> ${escape(order.order_number || `#${order.id}`)}<br><b>Type:</b> ${escape(String(order.order_type || "").replace(/_/g, " "))}<br><b>Date:</b> ${escape(new Date(order.ordered_at || order.created_at || Date.now()).toLocaleString())}<br><b>Customer:</b> ${escape(customerName(order.customer))}</div><table><thead><tr><th>Item</th><th class="amount">Amount</th></tr></thead><tbody>${itemRows || '<tr><td colspan="2">No items</td></tr>'}</tbody></table><div class="totals">${row("Subtotal", subtotal)}${discount ? row("Discount", -discount) : ""}${tax ? row("Tax", tax) : ""}${serviceCharge ? row(order.order_type === "delivery" ? "Delivery charges" : "Service charge", serviceCharge) : ""}${row("Total", total, true)}${paidRow}${cashReceivedRow}${changeRow}${balanceRow}</div><div class="footer">Thank you!</div><script>window.onload=()=>{window.print();window.onafterprint=()=>window.close()}</script></body></html>`,
    );
    printWindow.document.close();
  };

  const closeOrderEditing = () => {
    setCart([]);
    setEditingDraftOrder(null);
    setOrderItemsMode(null);
    setCustomerId("walk_in");
    setOrderType("dine_in");
    setTableId("");
    setTableIds([]);
    setSeatCount(1);
    setCustomerNote("");
    setDeliveryDetails(emptyAddressDetails());
    setBillingDetails(emptyAddressDetails());
    setUseCustomerDetails(false);
    setBillingSameAsDelivery(true);
    setOrderError("");
  };

  const clearCurrentOrder = async () => {
    if (editingDraftOrder?.status === "draft") {
      try {
        await axiosClient.delete(`/orders/${editingDraftOrder.id}`);
        await fetchPlacedOrders();
      } catch (error) {
        setOrderError(
          error.response?.data?.message || "Unable to delete this draft order.",
        );
        return;
      }
    }

    setCart([]);
    setEditingDraftOrder(null);
    setOrderItemsMode(null);
    setCustomerId("walk_in");
    setOrderType("dine_in");
    setTableId("");
    setTableIds([]);
    setSeatCount(1);
    setCustomerNote("");
    setOrderError("");
  };

  const removeDraftOrder = async () => {
    if (!draftOrderToRemove || isRemovingDraft) return;
    setIsRemovingDraft(true);
    setDraftRemovalError("");
    try {
      await axiosClient.delete(`/orders/${draftOrderToRemove.id}`);
      if (Number(editingDraftOrder?.id) === Number(draftOrderToRemove.id)) {
        setCart([]);
        setEditingDraftOrder(null);
        setOrderItemsMode(null);
        setCustomerId("walk_in");
        setOrderType("dine_in");
        setTableId("");
        setTableIds([]);
        setSeatCount(1);
        setCustomerNote("");
      }
      setDraftOrderToRemove(null);
      await fetchPlacedOrders();
    } catch (error) {
      setDraftRemovalError(
        error.response?.data?.message || "Unable to remove this draft order.",
      );
    } finally {
      setIsRemovingDraft(false);
    }
  };

  const confirmOrderProgress = (order, nextStatus) => {
    if (!nextStatus || order.rawStatus === nextStatus) return;
    setOrderToServe({ ...order, nextStatus });
  };

  const advanceOrderStatus = async () => {
    if (!orderToServe) return;
    try {
      const response = await axiosClient.get(`/orders/${orderToServe.id}`);
      const order = response.data.data;
      await axiosClient.put(`/orders/${order.id}`, {
        branch_id: order.branch_id,
        table_id: order.table_id,
        table_ids: (order.tables || []).map((table) => table.id),
        seat_count: order.seat_count,
        customer_id: order.customer_id,
        order_type: order.order_type,
        status: orderToServe.nextStatus,
        payment_status: order.payment_status || "unpaid",
        customer_note: order.customer_note,
        internal_note: order.internal_note,
        grand_total: order.grand_total,
        include_tax: Number(order.tax_total || 0) > 0,
        tax_total: order.tax_total || 0,
        service_charge_total: order.service_charge_total || 0,
        paid_total: order.paid_total || 0,
        balance_due: order.balance_due ?? order.grand_total,
      });
      setOrderToServe(null);
      await fetchPlacedOrders();
      await fetchTables();
    } catch (error) {
      setOrderError(
        error.response?.data?.message || "Unable to update the order status.",
      );
    }
  };

  const cancelConfirmedOrder = async () => {
    if (!orderToCancel || orderToCancel.rawStatus !== "confirmed") return;
    setIsCancellingOrder(true);
    setCancellationError("");
    try {
      const response = await axiosClient.get(`/orders/${orderToCancel.id}`);
      const order = response.data.data;
      if (order.status !== "confirmed") {
        setCancellationError("Only confirmed orders can be cancelled here.");
        return;
      }
      await axiosClient.put(`/orders/${order.id}`, {
        branch_id: order.branch_id,
        table_id: order.table_id,
        table_ids: (order.tables || []).map((table) => table.id),
        seat_count: order.seat_count,
        customer_id: order.customer_id,
        order_type: order.order_type,
        status: "cancelled",
        payment_status: order.payment_status || "unpaid",
        customer_note: order.customer_note,
        internal_note: order.internal_note,
        grand_total: order.grand_total,
        include_tax: Number(order.tax_total || 0) > 0,
        tax_total: order.tax_total || 0,
        service_charge_total: order.service_charge_total || 0,
        paid_total: order.paid_total || 0,
        balance_due: order.balance_due ?? order.grand_total,
        ...(cancellationReason.trim()
          ? { cancellation_reason: cancellationReason.trim() }
          : {}),
      });
      setOrderToCancel(null);
      setCancellationReason("");
      await fetchPlacedOrders();
      await fetchTables();
    } catch (error) {
      setCancellationError(
        error.response?.data?.message || "Unable to cancel the order.",
      );
    } finally {
      setIsCancellingOrder(false);
    }
  };

  const updateCustomerDraft = (field, value) => {
    setCustomerDraft((current) => ({ ...current, [field]: value }));
    setCustomerFieldErrors((current) => ({ ...current, [field]: "" }));
    setOrderError("");
  };

  const resetCustomerDraft = () => {
    setCustomerDraft({
      first_name: "",
      last_name: "",
      email: "",
      phone: "",
      whatsapp: "",
      address_line1: "",
      address_line2: "",
      city: "",
      state: "",
      district: "",
      postal_code: "",
      customer_type: "regular",
      id_number: "",
      id_type: "nic",
      status: "active",
    });
    setCustomerFieldErrors({});
    setSameWhatsappAsPhone(false);
    setIsWhatsappDisabled(false);
  };

  const openCustomerDialog = () => {
    resetCustomerDraft();
    setOrderError("");
    setShowCustomerDialog(true);
  };

  const closeCustomerDialog = () => {
    if (savingCustomer) return;
    setShowCustomerDialog(false);
    resetCustomerDraft();
    setOrderError("");
  };

  const createCustomer = async () => {
    if (savingCustomer) return;
    const errors = {};
    if (!customerDraft.first_name.trim())
      errors.first_name = "First name is required.";
    if (!customerDraft.last_name.trim())
      errors.last_name = "Last name is required.";
    if (!customerDraft.id_number.trim())
      errors.id_number = "ID number is required.";
    if (!customerDraft.email.trim()) errors.email = "Email is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerDraft.email))
      errors.email = "Enter a valid email address.";
    if (!customerDraft.phone.trim()) errors.phone = "Phone number is required.";
    if (!customerDraft.whatsapp.trim())
      errors.whatsapp = "WhatsApp number is required.";
    setCustomerFieldErrors(errors);
    if (Object.keys(errors).length) return;

    setSavingCustomer(true);
    setOrderError("");
    try {
      const response = await axiosClient.post("/customers", customerDraft);
      const newCustomer = response.data?.data;
      if (!newCustomer?.id)
        throw new Error(
          "The customer was saved, but the server did not return its record.",
        );
      setCustomers((current) => [newCustomer, ...current]);
      setCustomerId(String(newCustomer.id));
      if (useCustomerDetails) {
        const defaults = getSelectedCustomerDetails(newCustomer);
        setDeliveryDetails(defaults);
        setBillingDetails(defaults);
      } else {
        setDeliveryDetails(emptyAddressDetails());
        setBillingDetails(emptyAddressDetails());
      }
      resetCustomerDraft();
      setShowCustomerDialog(false);
    } catch (error) {
      const serverErrors = error.response?.data?.errors;
      if (serverErrors) {
        setCustomerFieldErrors(
          Object.fromEntries(
            Object.entries(serverErrors).map(([field, messages]) => [
              field,
              messages[0],
            ]),
          ),
        );
      }
      setOrderError(
        error.response?.data?.message ||
          Object.values(serverErrors || {})
            .flat()
            .join(" ") ||
          error.message ||
          "Unable to add customer.",
      );
    } finally {
      setSavingCustomer(false);
    }
  };

  const placedOrderRows = useMemo(
    () =>
      placedOrders.map((order) => {
        const served = ["served", "delivered", "completed"].includes(
          order.status,
        );
        const nextStatus =
          order.order_type === "delivery"
            ? {
                ready: "out_for_delivery",
                out_for_delivery: "delivered",
                delivered: "completed",
              }[order.status]
            : { ready: "served" }[order.status];
        const progressLabel = {
          served: "Mark as served",
          out_for_delivery: "Out for delivery",
          delivered: "Mark delivered",
          completed: "Complete order",
        }[nextStatus];
        const items = (order.items || [])
          .map(
            (item) =>
              `${item.menuItem?.name || item.menu_item?.name || "Menu item"} ×${item.quantity}`,
          )
          .join(", ");
        const kotBatches = Array.from(
          new Set((order.items || []).map((item) => Number(item.kot_batch || 1))),
        ).sort((a, b) => a - b);
        const kotItemsByBatch = Object.fromEntries(
          kotBatches.map((batch) => [
            batch,
            (order.items || [])
              .filter((item) => Number(item.kot_batch || 1) === batch)
              .map(
                (item) =>
                  `${item.menuItem?.name || item.menu_item?.name || "Menu item"} ×${item.quantity}`,
              ),
          ]),
        );
        const tableLabel =
          (order.tables || [])
            .map((table) => table.table_number || table.name)
            .filter(Boolean)
            .join(" + ") ||
          order.table?.table_number ||
          order.table?.name ||
          (order.table_id ? `Table ${order.table_id}` : "Table not assigned");
        const balanceDue = Math.max(
          0,
          Number(
            order.balance_due ??
              Number(order.grand_total || 0) - Number(order.paid_total || 0),
          ),
        );
        return {
          ...order,
          rawStatus: order.status,
          orderNo: order.order_number || `#${order.id}`,
          time: new Date(
            order.created_at || order.ordered_at || Date.now(),
          ).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
          customer:
            [order.customer?.first_name, order.customer?.last_name]
              .filter(Boolean)
              .join(" ") || "Walk-in customer",
          type: String(order.order_type || "").replace(/_/g, " "),
          tableLabel,
          items,
          kotBatches: kotBatches.length ? kotBatches : [1],
          kotItemsByBatch,
          itemCount: (order.items || []).reduce(
            (sum, item) => sum + Number(item.quantity || 0),
            0,
          ),
          balanceDue,
          hasBalanceDue:
            String(order.payment_status || "").toLowerCase() !== "paid" &&
            balanceDue > 0.01,
          served,
          nextStatus,
          progressLabel,
          status: (
            <span
              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                served
                  ? "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300"
                  : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
              }`}
            >
              {order.status ? order.status.replace(/_/g, " ") : "Placed"}
            </span>
          ),
        };
      }),
    [placedOrders],
  );
  const filteredPlacedOrderRows = useMemo(() => {
    const term = ordersSearch.trim().toLowerCase();
    return placedOrderRows.filter((row) => row.rawStatus !== "draft").filter(
      (row) =>
        !term ||
        [
          row.tableLabel,
          row.orderNo,
          row.customer,
          row.type,
          row.rawStatus,
          row.items,
        ].some((value) =>
          String(value || "")
            .toLowerCase()
            .includes(term),
        ),
    );
  }, [ordersSearch, placedOrderRows]);
  const draftOrderRows = useMemo(
    () => placedOrderRows.filter((row) => row.rawStatus === "draft"),
    [placedOrderRows],
  );
  const visibleOrderCount = placedOrderRows.filter(
    (row) => row.rawStatus !== "draft",
  ).length;
  const runOrderCardAction = (event, action) => {
    document
      .querySelectorAll("[data-order-action-menu][open]")
      .forEach((menu) => menu.removeAttribute("open"));
    setOpenOrderActionMenu(null);
    action();
  };
  const currentCartSubtotal = cart.reduce(
    (sum, line) =>
      sum + Number(line.price || 0) * Number(line.quantity || 0),
    0,
  );
  const currentCartDiscount = cart.reduce(
    (sum, line) =>
      sum + Number(line.discount || 0) * Number(line.quantity || 0),
    0,
  );
  const priorItemDiscount = (editingDraftOrder?.items || []).reduce(
    (sum, item) =>
      sum + Number(item.discount || 0) * Number(item.quantity || 0),
    0,
  );
  const remainingOrderDiscount = editingDraftOrder
    ? Math.max(
        0,
        Number(editingDraftOrder.discount_total || 0) - priorItemDiscount,
      )
    : 0;
  const isAppendingCartItems = orderItemsMode === "append";
  const billSubtotal = isAppendingCartItems
    ? Number(editingDraftOrder?.subtotal || 0) + currentCartSubtotal
    : currentCartSubtotal;
  const billDiscount = isAppendingCartItems
    ? Number(editingDraftOrder?.discount_total || 0) + currentCartDiscount
    : remainingOrderDiscount + currentCartDiscount;
  const existingOrderTax = Number(editingDraftOrder?.tax_total || 0);
  const billTax =
    isAppendingCartItems && existingOrderTax > 0
      ? Math.round((billSubtotal - billDiscount) * 0.18 * 100) / 100
      : existingOrderTax;
  const currentBillTotal = Math.max(
    0,
    billSubtotal -
      billDiscount +
      billTax +
      Number(editingDraftOrder?.service_charge_total || 0),
  );

  return (
    <main className="h-dvh w-full overflow-hidden bg-slate-50 text-gray-900 dark:bg-[#090A0B] dark:text-[#F7F8F8]">
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-white dark:bg-[#121314]">
        <header className="pointer-events-none absolute inset-x-0 top-3 z-40 flex items-center justify-between px-3.5">
          <img
            src={isDarkMode ? darkModeLogo : lightModeLogo}
            alt="Restaurant"
            className="pointer-events-auto hidden h-9 w-auto max-w-36 object-contain sm:block"
          />
          <nav aria-label="POS sections" className="pointer-events-auto absolute left-1/2 z-40 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full border border-slate-200/80 bg-white/80 px-2 py-1 shadow-lg shadow-slate-900/10 backdrop-blur-xl dark:border-[#1F2226]/90 dark:bg-[#121314]/80 dark:shadow-black/30 sm:max-w-[calc(100vw-13rem)]">
            <div className="flex max-w-full items-center gap-1 overflow-x-auto">
            <Button
              variant="ghost"
              size="small"
              width="auto"
              height={40}
              onClick={() => navigate("/dashboard")}
              aria-label="Go to dashboard"
              title="Dashboard"
              className="gap-2 whitespace-nowrap px-3"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1z" />
              </svg>
              <span>Dashboard</span>
            </Button>
            <Button
              variant="ghost"
              size="small"
              width="auto"
              height={40}
              onClick={() => navigate("/pos/billing")}
              aria-label="Go to billing"
              title="Bill orders"
              className="gap-2 whitespace-nowrap px-3"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 3h14v18l-3-2-4 2-4-2-3 2z" />
                <path d="M8 8h8M8 12h8M8 16h4" />
              </svg>
              <span>Billing</span>
            </Button>
            <Button
              variant="ghost"
              size="small"
              width="auto"
              height={40}
              className={`relative overflow-visible whitespace-nowrap px-3 ${showDraftOrdersDialog ? "text-blue-700 dark:text-[#828FFF]" : ""}`}
              onClick={() => setShowDraftOrdersDialog(true)}
              aria-label={`Open draft orders (${draftOrderRows.length})`}
              title={`Draft orders (${draftOrderRows.length})`}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
                <path d="M14 3v6h6M9 14h6M9 18h6" />
              </svg>
              <span>Drafts</span>
              {draftOrderRows.length > 0 && (
                <span aria-hidden="true" className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold leading-none text-white">
                  {draftOrderRows.length > 99 ? "99+" : draftOrderRows.length}
                </span>
              )}
            </Button>
            <Button
              variant="ghost"
              size="small"
              width="auto"
              height={40}
              onClick={() => setShowOrdersDrawer(true)}
              className={`relative z-10 gap-2 overflow-visible whitespace-nowrap px-3 ${showOrdersDrawer ? "text-blue-700 dark:text-[#828FFF]" : ""}`}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M8 5h12M8 12h12M8 19h12" />
                <path d="M3.5 5h.01M3.5 12h.01M3.5 19h.01" />
              </svg>
              <span>Orders</span>
              {visibleOrderCount > 0 && (
                <span aria-hidden="true" className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold leading-none text-white">
                  {visibleOrderCount > 99 ? "99+" : visibleOrderCount}
                </span>
              )}
            </Button>
            </div>
          </nav>
          <div className="pointer-events-auto">
            <ToggleSwitch
              checked={isDarkMode}
              onChange={toggleTheme}
              size="small"
              leftIcon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></svg>}
              rightIcon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" /></svg>}
            />
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-3.5 overflow-hidden px-3.5 pb-3.5 pt-20 xl:grid-cols-[minmax(0,1fr)_450px] xl:grid-rows-1">
          <section className="min-h-0 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3.5 dark:border-[#1F2226] dark:bg-[#121314]">
            <div className="mb-4">
              <TextField
                placeholder="Search by menu item or code"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                fullWidth
              />
            </div>

            <div className="mb-5 flex gap-2.5 overflow-x-auto pb-2">
              {categories.map((itemCategory) => (
                <Button
                  key={itemCategory}
                  variant={category === itemCategory ? "primary" : "outlined"}
                  size="medium"
                  width="auto"
                  height={42}
                  onClick={() => setCategory(itemCategory)}
                  className="shrink-0 whitespace-nowrap px-4 text-sm font-semibold"
                >
                  {itemCategory}
                </Button>
              ))}
            </div>

            <MenuItemCardList
              items={filteredItems}
              columns={4}
              variant="default"
              gap="normal"
              itemsPerPage={4}
              pagination={false}
              currency="LKR"
              locale="en-LK"
              show={{
                status: false,
                description: false,
                code: false,
                actions: false,
              }}
              imageHeight="h-[218px]"
              onCardClick={openItemConfiguration}
              loading={loading}
            />
          </section>

          <aside className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white p-3.5 dark:border-[#1F2226] dark:bg-[#121314]">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-[#27292D]">
              <h1 className="text-xl font-bold">Current Order</h1>
              <div
                role="group"
                aria-label="Order type"
                className="flex shrink-0 items-center divide-x divide-slate-300 rounded-lg border border-slate-200 dark:divide-[#3A3D42] dark:border-[#27292D]"
              >
                {orderTypes.map((type) => (
                  <button
                    key={type.value}
                    type="button"
                    disabled={Boolean(editingDraftOrder)}
                    aria-pressed={orderType === type.value}
                    onClick={() => {
                      setOrderType(type.value);
                      setOrderError("");
                      if (type.value !== "dine_in") {
                        setTableId("");
                        setTableIds([]);
                        setSeatCount(1);
                      }
                    }}
                    className={`px-2.5 py-2 text-xs font-semibold transition-colors first:rounded-l-lg last:rounded-r-lg disabled:cursor-not-allowed disabled:opacity-60 sm:px-3 ${orderType === type.value ? "bg-blue-600 text-white dark:bg-[#5E6AD2] dark:text-white" : "text-slate-600 hover:bg-slate-50 dark:text-[#C3C7D0] dark:hover:bg-[#1A1C1F]"}`}
                  >
                    {type.label}
                  </button>
                ))}
              </div>
            </div>
            {editingDraftOrder && (
              <div className="-mt-2 mb-3 flex items-start justify-between gap-3 rounded-lg border border-slate-200/70 bg-white/60 px-3 py-2 text-sm font-medium text-slate-800 backdrop-blur-sm dark:border-[#27292D]/70 dark:bg-white/5 dark:text-[#F7F8F8]">
                <div>
                  {editingDraftOrder.status === "draft"
                    ? "Editing draft"
                    : orderItemsMode === "append"
                      ? "Adding items to"
                      : "Editing confirmed order"}{" "}
                  {editingDraftOrder.order_number || `#${editingDraftOrder.id}`}
                  {orderItemsMode === "append" && (
                    <span className="mt-1 block text-xs font-normal text-slate-500 dark:text-[#8A8F98]">
                      Existing items are locked. Only the new items below will go to the kitchen.
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Close order editing"
                  title="Close order editing"
                  onClick={closeOrderEditing}
                  className="-mr-1 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-[#8A8F98] dark:hover:bg-[#1A1C20] dark:hover:text-[#F7F8F8]"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="m18 6-12 12M6 6l12 12" />
                  </svg>
                </button>
              </div>
            )}

            {orderType === "delivery" ? (
              <div className="mb-4">
                <Button
                  variant="outlined"
                  fullWidth
                  width="100%"
                  height={44}
                  className="!rounded-xl !bg-transparent dark:!bg-transparent text-sm hover:!bg-blue-50 dark:hover:!bg-[#1A1C20]"
                  startIcon={<span className="flex h-8 w-8 items-center justify-center rounded-lg"><svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 7h11v10H3zM14 10h4l3 3v4h-7zM7.5 17a1.5 1.5 0 1 0 0 .01M17.5 17a1.5 1.5 0 1 0 0 .01" /></svg></span>}
                  onClick={openDeliveryDetailsDialog}
                >
                  Add Delivery Details
                </Button>
              </div>
            ) : <div className="mb-4 flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <SelectField
                  label="Customer"
                  value={customerId}
                  options={customerOptions}
                  onChange={(event) => setCustomerId(event.target.value)}
                  disabled={isAddingToPlacedOrder}
                  searchable
                  fullWidth
                />
              </div>
              <Button
                variant="primary"
                size="icon"
                width={42}
                height={42}
                disabled={isAddingToPlacedOrder}
                aria-label="Add customer"
                title="Add customer"
                onClick={openCustomerDialog}
              >
                <svg
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 5v14M5 12h14"
                  />
                </svg>
              </Button>
            </div>}

            {orderType === "dine_in" && (
              isAddingToPlacedOrder ? (
                <div className="mb-3 grid grid-cols-[128px_minmax(0,1fr)] items-end gap-2">
                  <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-[#27292D]">
                    <span className="block text-xs text-slate-500 dark:text-[#8A8F98]">
                      Seats
                    </span>
                    <strong className="text-sm">{seatCount}</strong>
                  </div>
                  <div className="min-w-0 rounded-lg border border-slate-200 px-3 py-2 dark:border-[#27292D]">
                    <span className="block text-xs text-slate-500 dark:text-[#8A8F98]">
                      Booked table{tableIds.length === 1 ? "" : "s"}
                    </span>
                    <strong className="block truncate text-sm">
                      {bookedTableLabels || "No table assigned"}
                    </strong>
                  </div>
                </div>
              ) : (
              <div className="mb-3 grid grid-cols-[128px_minmax(0,1fr)] items-end gap-2">
                <NumberField
                  label="Seats (required)"
                  value={seatCount}
                  min={1}
                  integerOnly
                  required
                  disabled={isAddingToPlacedOrder}
                  onChange={(event) => {
                    const nextSeatCount = event.target.value;
                    setSeatCount(nextSeatCount);
                    setTableIds([]);
                    if (tableId) {
                      const table = tables.find(
                        (entry) => String(entry.id) === String(tableId),
                      );
                      if (
                        Number(table?.available_seats ?? table?.capacity ?? 0) <
                        (Number(nextSeatCount) || 1)
                      )
                        setTableId("");
                    }
                  }}
                  fullWidth
                />
                {!needsMultipleTables && !hasMultipleTableSelection ? (
                  <SelectField
                    label="Table (required to place)"
                    value={tableId}
                    options={tableOptions}
                    required
                    disabled={isAddingToPlacedOrder}
                    onChange={(event) => {
                      setTableId(event.target.value);
                      setTableIds([]);
                    }}
                    searchable
                    fullWidth
                  />
                ) : canCombineTables || hasMultipleTableSelection ? (
                  <div className="space-y-1.5">
                    <Button
                      variant="outlined"
                      fullWidth
                      width="100%"
                      height={44}
                      disabled={isAddingToPlacedOrder}
                      className="!rounded-xl !bg-transparent text-sm hover:!bg-blue-50 dark:!bg-transparent dark:hover:!bg-[#1A1C20]"
                      startIcon={<span className="flex h-8 w-8 items-center justify-center"><svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M9 10v10" /></svg></span>}
                      onClick={() => setShowTableSelection(true)}
                    >
                      {tableIds.length ? bookedTableLabels : "Choose multiple tables"}
                    </Button>
                  </div>
                ) : (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    No table or table combination is currently available for{" "}
                    {seatCount} seats.
                  </p>
                )}
              </div>
              )
            )}
            {orderType === "takeaway" && (
              <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#161719] dark:text-[#A8ADB7]">
                Takeaway orders are prepared for customer pickup. Select a
                customer above if you want this order linked to their account.
              </p>
            )}
            {orderType === "delivery" && (
              <div className="mb-3 rounded-lg border border-slate-200 p-3 dark:border-[#27292D]">
                <p className="mb-2 text-sm font-semibold">Delivery details</p>
                {deliveryDetails.name ? <p className="text-xs text-slate-600 dark:text-[#A8ADB7]">{deliveryDetails.name} · {deliveryDetails.phone} · {[deliveryDetails.address_line1, deliveryDetails.city, deliveryDetails.district].filter(Boolean).join(", ")}</p> : <p className="text-xs text-slate-600 dark:text-[#A8ADB7]">Add delivery and billing contact details.</p>}
              </div>
            )}
            <div className="mb-3">
              <TextField
                label="Customer note"
                value={customerNote}
                onChange={(event) => setCustomerNote(event.target.value)}
                placeholder="Add a note for this order"
                fullWidth
              />
            </div>

            <div className="min-h-48 max-h-96 flex-1 overflow-y-auto overscroll-contain border-y border-slate-200 pr-1 dark:border-[#1F2226] xl:min-h-0 xl:max-h-none">
              {cart.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center text-center text-sm text-gray-500 dark:text-[#8A8F98]">
                  <p className="font-medium">Your order is empty</p>
                  <p className="mt-1 text-xs">
                    Select a menu item to add it here.
                  </p>
                </div>
              ) : (
                cart.map((line) => (
                  <div
                    key={line.id}
                    className="grid grid-cols-[minmax(0,1fr)_70px_auto] items-center gap-2 border-b border-gray-100 py-2.5 last:border-0 dark:border-[#1F2226]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold">
                        {line.name}
                      </p>
                      {line.variantNames.length > 0 && (
                        <p className="truncate text-xs text-slate-500 dark:text-[#8A8F98]">
                          {line.variantNames.join(", ")}
                        </p>
                      )}
                      <p className="text-sm text-gray-500 dark:text-[#8A8F98]">
                        {money(line.price - line.discount)} each
                        {line.discount > 0
                          ? ` (discount ${money(line.discount)})`
                          : ""}
                      </p>
                    </div>
                    <NumberField
                      value={line.quantity}
                      min={1}
                      onChange={(event) =>
                        updateQuantity(line.id, event.target.value)
                      }
                    />
                    <div className="flex items-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        width={30}
                        height={30}
                        aria-label={`Remove ${line.name}`}
                        onClick={() => removeFromCart(line.id)}
                      >
                        <svg
                          className="h-4 w-4 text-red-500"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M6 18L18 6M6 6l12 12"
                          />
                        </svg>
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3 text-base font-semibold dark:border-[#27292D]">
              <span>Bill total</span>
              <span className="tabular-nums">{money(currentBillTotal)}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                onClick={clearCurrentOrder}
                disabled={isSubmittingOrder}
              >
                {editingDraftOrder ? "Clear" : "Cancel"}
              </Button>
              <Button
                variant="primary"
                disabled={!canPlaceCurrentOrder}
                onClick={() => placeOrder("confirmed")}
              >
                {isSubmittingOrder
                  ? editingDraftOrder
                    ? "Saving..."
                    : "Placing..."
                  : editingDraftOrder?.status === "draft"
                    ? "Place Order"
                    : editingDraftOrder
                      ? "Add Items"
                      : "Place Order"}
              </Button>
              <Button
                variant="outlined"
                className="col-span-2"
                disabled={
                  !cart.length ||
                  isSubmittingOrder ||
                  (editingDraftOrder && editingDraftOrder.status !== "draft")
                }
                onClick={() => placeOrder("draft")}
              >
                {isSubmittingOrder ? "Saving..." : "Hold as Draft"}
              </Button>
            </div>
            {orderError && (
              <p
                role="alert"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
              >
                {orderError}
              </p>
            )}
          </aside>
        </div>
      </div>

      <Dialog
        isOpen={showDeliveryDetailsDialog}
        onClose={cancelDeliveryDetailsDialog}
        title="Delivery Details"
        size="medium"
        primaryButtonText="Save"
        secondaryButtonText="Cancel"
        onPrimaryButtonClick={() => setShowDeliveryDetailsDialog(false)}
        onSecondaryButtonClick={cancelDeliveryDetailsDialog}
      >
        <div className="space-y-5">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <SelectField label="Customer" value={customerId} options={customerOptions} onChange={handleDeliveryCustomerChange} searchable fullWidth />
            </div>
            <Button variant="primary" size="icon" width={42} height={42} aria-label="Add customer" title="Add customer" className="mb-1 shrink-0 !bg-[#5E6AD2] !border-[#5E6AD2] hover:!bg-[#7170FF] hover:!border-[#7170FF]" onClick={openCustomerDialog}>
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 5v14M5 12h14" />
              </svg>
            </Button>
          </div>
          <CheckboxField label="Default Customer Details" checked={useCustomerDetails} disabled={customerId === "walk_in"} onChange={handleUseCustomerDetailsChange} />
          <section className="space-y-3">
            <h3 className="font-semibold">Delivery Details</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Name" value={deliveryDetails.name} onChange={(event) => setDeliveryDetails((current) => ({ ...current, name: event.target.value }))} fullWidth />
              <PhoneField label="Phone Number" value={deliveryDetails.phone} defaultCode="+94" onChange={(value) => setDeliveryDetails((current) => ({ ...current, phone: value }))} fullWidth />
              {[["address_line1", "Address Line 1"], ["address_line2", "Address Line 2"], ["city", "City"], ["postal_code", "Postal Code"]].map(([key, label]) => <TextField key={key} label={label} value={deliveryDetails[key]} onChange={(event) => setDeliveryDetails((current) => ({ ...current, [key]: event.target.value }))} fullWidth />)}
              <SelectField label="District" value={deliveryDetails.district} options={[{ value: "", label: "Select a district" }, ...customerDistricts]} onChange={(event) => setDeliveryDetails((current) => ({ ...current, district: event.target.value }))} fullWidth />
            </div>
          </section>
          <CheckboxField label="Billing details same as delivery details" checked={billingSameAsDelivery} onChange={(event) => setBillingSameAsDelivery(event.target.checked)} />
          {!billingSameAsDelivery && <section className="space-y-3">
            <h3 className="font-semibold">Billing Details</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {[["name", "Name"], ["phone", "Phone Number"], ["address_line1", "Address Line 1"], ["address_line2", "Address Line 2"], ["city", "City"], ["postal_code", "Postal Code"]].map(([key, label]) => key === "phone" ? <PhoneField key={key} label={label} value={billingDetails[key]} defaultCode="+94" onChange={(value) => setBillingDetails((current) => ({ ...current, [key]: value }))} fullWidth /> : <TextField key={key} label={label} value={billingDetails[key]} onChange={(event) => setBillingDetails((current) => ({ ...current, [key]: event.target.value }))} fullWidth />)}
              <SelectField label="District" value={billingDetails.district} options={[{ value: "", label: "Select a district" }, ...customerDistricts]} onChange={(event) => setBillingDetails((current) => ({ ...current, district: event.target.value }))} fullWidth />
            </div>
          </section>}
        </div>
      </Dialog>

      <Dialog
        isOpen={showDraftOrdersDialog}
        onClose={() => setShowDraftOrdersDialog(false)}
        title={`Draft orders (${draftOrderRows.length})`}
        size="large"
        showFooter={false}
      >
        <div>
          {draftOrderRows.length ? (
            <div className="grid content-start gap-3 sm:grid-cols-2">
              {draftOrderRows.map((row) => (
                <article
                  key={`draft-${row.id}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Load draft order ${row.orderNo}`}
                  onClick={() => loadOrderForAddingItems(row)}
                  onKeyDown={(event) => {
                    if (
                      event.target === event.currentTarget &&
                      (event.key === "Enter" || event.key === " ")
                    ) {
                      event.preventDefault();
                      loadOrderForAddingItems(row);
                    }
                  }}
                  className="flex cursor-pointer flex-col rounded-xl border border-slate-200 bg-white p-4 transition hover:border-indigo-400 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-[#27292D] dark:bg-[#121314]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-[#8A8F98]">
                        Draft order
                      </p>
                      <h2 className="mt-1 break-all font-bold">{row.orderNo}</h2>
                    </div>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700 dark:bg-[#1C1E22] dark:text-[#D0D6E0]">
                      {row.type}
                    </span>
                  </div>
                  <p className="mt-3 truncate text-sm font-medium">
                    {row.customer}
                  </p>
                  {row.order_type === "dine_in" && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-[#8A8F98]">
                      {row.tableLabel}
                    </p>
                  )}
                  <p className="mt-2 text-xs text-slate-500 dark:text-[#8A8F98]">
                    {row.itemCount} {row.itemCount === 1 ? "item" : "items"}
                    {row.items ? ` · ${row.items}` : ""}
                  </p>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-sm dark:border-[#27292D]">
                    <span className="text-xs text-slate-500 dark:text-[#8A8F98]">
                      {row.time}
                    </span>
                    <strong>{money(row.grand_total || 0)}</strong>
                  </div>
                  <Button
                    variant="outlined"
                    size="small"
                    width="100%"
                    className="mt-3"
                    onClick={(event) => {
                      event.stopPropagation();
                      setDraftRemovalError("");
                      setDraftOrderToRemove(row);
                    }}
                  >
                    Remove order
                  </Button>
                </article>
              ))}
            </div>
          ) : (
            <div className="flex min-h-48 flex-col items-center justify-center text-center">
              <p className="font-semibold">No draft orders</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">
                Orders saved as drafts will appear here.
              </p>
            </div>
          )}
        </div>
      </Dialog>

      <Dialog
        isOpen={Boolean(draftOrderToRemove)}
        onClose={() => {
          if (isRemovingDraft) return;
          setDraftOrderToRemove(null);
          setDraftRemovalError("");
        }}
        title="Remove draft order?"
        size="small"
        primaryButtonText={isRemovingDraft ? "Removing..." : "Remove order"}
        primaryButtonDisabled={isRemovingDraft}
        secondaryButtonText="Keep draft"
        secondaryButtonDisabled={isRemovingDraft}
        onPrimaryButtonClick={removeDraftOrder}
        onSecondaryButtonClick={() => {
          setDraftOrderToRemove(null);
          setDraftRemovalError("");
        }}
      >
        <div className="space-y-2">
          <p className="text-sm text-slate-600 dark:text-[#D0D6E0]">
            Remove draft {draftOrderToRemove?.orderNo || "order"}?
          </p>
          {draftRemovalError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {draftRemovalError}
            </p>
          )}
        </div>
      </Dialog>

      <Dialog
        isOpen={showOrdersDrawer}
        onClose={() => setShowOrdersDrawer(false)}
        title="Orders placed now"
        size="extralarge"
        showFooter={false}
      >
        <div className="flex min-h-0 flex-col gap-4">
          <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm text-slate-500 dark:text-[#8A8F98]">
                Delivery orders move from ready to out for delivery, delivered,
                and completed.
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#8A8F98]">
                Select a card to view its details.
              </p>
            </div>
            <div className="w-full sm:w-72">
              <TextField
                inputRef={ordersSearchInputRef}
                placeholder="Search table, order, customer"
                value={ordersSearch}
                onChange={(event) => setOrdersSearch(event.target.value)}
                fullWidth
              />
            </div>
          </div>
          <div className="flex-1">
            {filteredPlacedOrderRows.length ? (
              <div className="grid content-start items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {filteredPlacedOrderRows.map((row) => (
                  <article
                    key={row.id}
                    className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-400 hover:shadow-md dark:border-[#27292D] dark:bg-[#121314]"
                  >
                    <button
                      type="button"
                      onClick={() => handleOrderRowClick(row)}
                      className="flex flex-1 flex-col justify-center text-left"
                    >
                      <div className="my-auto w-full shrink-0">
                        <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-[#8A8F98]">
                            Order
                          </p>
                          <h2 className="mt-1 break-all font-bold">
                            {row.orderNo}
                          </h2>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${row.served ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"}`}
                        >
                          {String(row.rawStatus || "placed").replace(/_/g, " ")}
                        </span>
                      </div>
                      <p className="mt-3 truncate text-sm font-medium">
                        {row.customer}
                      </p>
                      {row.order_type === "dine_in" && (
                        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 dark:border-[#5E6AD2]/40 dark:bg-[#252842]">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-[#B7BEFF]">
                            Table
                          </span>
                          <strong className="truncate text-sm font-bold text-blue-900 dark:text-white">
                            {row.tableLabel}
                          </strong>
                        </div>
                      )}
                      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#8A8F98]">
                        <span className="capitalize">{row.type}</span>
                        <span>{row.time}</span>
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-sm dark:border-[#27292D]">
                        <span>
                          {row.itemCount}{" "}
                          {row.itemCount === 1 ? "item" : "items"}
                        </span>
                        <strong className="text-base">
                          {money(row.grand_total || 0)}
                        </strong>
                      </div>
                        {row.items && (
                          <p className="mt-2 line-clamp-2 text-xs text-slate-500 dark:text-[#8A8F98]">
                            {row.items}
                          </p>
                        )}
                      </div>
                    </button>
                    <div className="mt-3 flex shrink-0 justify-end border-t border-slate-100 pt-3 dark:border-[#27292D]">
                      <details
                        data-order-action-menu
                        className="group relative"
                        onToggle={(event) => {
                          if (event.currentTarget.open) {
                            const rect = event.currentTarget
                              .querySelector("summary")
                              .getBoundingClientRect();
                            setOpenOrderActionMenu({
                              id: row.id,
                              top: rect.bottom + 4,
                              anchorTop: rect.top,
                              right: window.innerWidth - rect.right,
                              placement: "below",
                            });
                          } else {
                            setOpenOrderActionMenu((current) =>
                              current?.id === row.id ? null : current,
                            );
                          }
                        }}
                      >
                        <summary
                          aria-label={`Actions for order ${row.orderNo}`}
                          title="Order actions"
                          className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-[#35383D] dark:text-[#C5C8CE] dark:hover:bg-[#202226] [&::-webkit-details-marker]:hidden"
                        >
                          <svg
                            className="h-5 w-5"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                            aria-hidden="true"
                          >
                            <circle cx="5" cy="12" r="1.8" />
                            <circle cx="12" cy="12" r="1.8" />
                            <circle cx="19" cy="12" r="1.8" />
                          </svg>
                        </summary>
                      </details>
                      {openOrderActionMenu?.id === row.id && createPortal(
                        <div
                          ref={orderActionMenuRef}
                          data-order-action-menu
                          className="fixed z-[100] flex min-w-44 flex-col rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-[#35383D] dark:bg-[#1A1B1E]"
                          style={{
                            top: openOrderActionMenu.top,
                            right: openOrderActionMenu.right,
                          }}
                        >
                        {row.nextStatus && (
                          <button
                            type="button"
                            className="rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-[#292B30]"
                            onClick={(event) =>
                              runOrderCardAction(event, () =>
                                confirmOrderProgress(row, row.nextStatus),
                              )
                            }
                          >
                            {row.progressLabel}
                          </button>
                        )}
                        <button
                          type="button"
                          className="rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-[#292B30]"
                          onClick={(event) =>
                            runOrderCardAction(event, () =>
                              setOrderToPrintKot({
                                ...row,
                                kotBatch:
                                  row.kotBatches[row.kotBatches.length - 1] || 1,
                              }),
                            )
                          }
                        >
                          Print KOT
                        </button>
                        {row.hasBalanceDue && (
                          <button
                            type="button"
                            className="rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-[#292B30]"
                            onClick={(event) =>
                              runOrderCardAction(event, () =>
                                navigate(
                                  `/pos/billing?order_id=${encodeURIComponent(row.id)}`,
                                ),
                              )
                            }
                          >
                            Bill order
                          </button>
                        )}
                        <button
                          type="button"
                          className="rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-[#292B30]"
                          disabled={row.rawStatus === "completed"}
                          onClick={(event) =>
                            runOrderCardAction(event, () =>
                              loadOrderForAddingItems(row),
                            )
                          }
                        >
                          + Add more
                        </button>
                        {row.rawStatus === "confirmed" && (
                          <button
                            type="button"
                            className="rounded-md px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                            onClick={(event) =>
                              runOrderCardAction(event, () => {
                                setOrderToCancel(row);
                                setCancellationReason("");
                                setCancellationError("");
                              })
                            }
                          >
                            Cancel order
                          </button>
                        )}
                        </div>,
                        document.body,
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="flex min-h-64 flex-col items-center justify-center text-center">
                <p className="font-semibold">
                  {ordersSearch ? "No matching orders" : "No orders placed yet"}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Orders placed in this terminal will appear here.
                </p>
              </div>
            )}
          </div>
        </div>
      </Dialog>

      <Dialog
        isOpen={showTableSelection}
        onClose={() => setShowTableSelection(false)}
        title={`Select tables for ${seatCount} guests`}
        size="medium"
        primaryButtonText="Use selected tables"
        primaryButtonDisabled={selectedTablesCapacity < Number(seatCount)}
        secondaryButtonText="Close"
        onPrimaryButtonClick={() => setShowTableSelection(false)}
        onSecondaryButtonClick={() => setShowTableSelection(false)}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-[#161719]">
            <div>
              <span className="text-slate-600 dark:text-[#A8ADB7]">
                Seats still to cover
              </span>
              <p className="text-xs text-slate-500 dark:text-[#8A8F98]">
                Selected tables assigned {assignedSeatsToTables} seats
              </p>
            </div>
            <strong
              className={
                remainingSeatsToCover === 0
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-amber-700 dark:text-amber-300"
              }
            >
              {remainingSeatsToCover} remaining
            </strong>
          </div>
          {availableTableOptions.length ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {availableTableOptions.map((table) => {
                const selected = tableIds.includes(table.value);
                const tableInfo = tables.find(
                  (entry) => String(entry.id) === table.value,
                );
                const capacity = Number(tableInfo?.available_seats ?? 0);
                return (
                  <button
                    key={table.value}
                    type="button"
                    aria-pressed={selected}
                    disabled={
                      !selected &&
                      Number(seatCount) > 0 &&
                      selectedTablesCapacity >= Number(seatCount)
                    }
                    onClick={() => {
                      setTableIds((current) =>
                        current.includes(table.value)
                          ? current.filter((id) => id !== table.value)
                          : [...current, table.value],
                      );
                      setTableId("");
                    }}
                    className={`flex min-h-16 flex-col items-start justify-center rounded-lg border px-3 py-2.5 text-left transition-colors hover:text-slate-950 hover:bg-slate-100 dark:hover:bg-slate-200 dark:hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-45 ${selected ? "border-blue-600 bg-blue-50 text-blue-800 dark:border-[#5E6AD2] dark:bg-[#252842] dark:text-[#D7DAFF]" : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-[#383B40] dark:bg-[#161719] dark:text-[#D0D6E0] dark:hover:border-[#5E6AD2]"}`}
                  >
                    <span className="font-semibold">
                      Table{" "}
                      {tableInfo?.table_number ||
                        tableInfo?.name ||
                        table.value}
                    </span>
                    <span className="mt-1 text-xs opacity-75">
                      {selected
                        ? `#${tableIds.indexOf(table.value) + 1} · ${tableSeatAllocations.byTable[table.value] || 0} of ${capacity} seats assigned`
                        : `${capacity} available seats`}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              No tables currently have available seats.
            </p>
          )}
          {selectedTablesCapacity < Number(seatCount) && (
            <p className="text-xs text-slate-500 dark:text-[#8A8F98]">
              Select enough tables to cover all guests. Additional tables become
              unavailable once the required capacity is reached.
            </p>
          )}
        </div>
      </Dialog>

      <Dialog
        isOpen={Boolean(viewOrder)}
        onClose={() => setViewOrder(null)}
        title="Order Details"
        size="large"
        showFooter={false}
      >
        {viewOrder && (
          <div className="space-y-4 text-gray-900 dark:text-[#F7F8F8]">
            <section className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-[#27292D]">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-[#8A8F98]">
                  Order
                </p>
                <h3 className="mt-1 text-lg font-semibold">
                  {viewOrder.order_number || `#${viewOrder.id}`}
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-[#D0D6E0]">
                  {[
                    viewOrder.customer?.first_name,
                    viewOrder.customer?.last_name,
                  ]
                    .filter(Boolean)
                    .join(" ") || "Walk-in customer"}
                  {viewOrder.branch?.name ? ` · ${viewOrder.branch.name}` : ""}
                </p>
              </div>
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold capitalize text-indigo-700 dark:bg-[#1D2034] dark:text-[#B7BEFF]">
                {String(viewOrder.status || "").replace(/_/g, " ")}
              </span>
              {String(viewOrder.status || "").toLowerCase() !== "completed" && (
                <Button
                  variant="primary"
                  size="small"
                  onClick={() => loadOrderForAddingItems(viewOrder)}
                >
                  Add Items
                </Button>
              )}
            </section>

            <section className="overflow-hidden rounded-xl border border-slate-200 dark:border-[#27292D]">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#27292D]">
                <h4 className="font-semibold">Items</h4>
                <span className="text-sm text-slate-500 dark:text-[#8A8F98]">
                  {viewOrder.items?.length || 0} line items
                </span>
              </div>
              <Table
                columns={[
                  { key: "item", label: "Item" },
                  { key: "quantity", label: "Qty" },
                  { key: "unitPrice", label: "Unit Price" },
                  { key: "discount", label: "Discount" },
                  { key: "total", label: "Line Total" },
                ]}
                data={(viewOrder.items || []).map((item, index) => {
                  const menuItem = item.menuItem || item.menu_item;
                  const quantity = Number(item.quantity || 0);
                  const unitPrice = Number(item.unit_price || 0);
                  const discount = Number(item.discount || 0) * quantity;
                  return {
                    id: item.id || index,
                    item: (
                      <div>
                        <span className="font-medium">
                          {menuItem?.name ||
                            item.name ||
                            `Item #${item.menu_item_id}`}
                        </span>
                        {Array.isArray(item.variant_options) &&
                          item.variant_options.length > 0 && (
                            <span className="mt-0.5 block text-xs text-slate-500 dark:text-[#8A8F98]">
                              {item.variant_options
                                .map((option) => option.name)
                                .filter(Boolean)
                                .join(", ")}
                            </span>
                          )}
                        {(item.note ||
                          item.notes ||
                          item.special_instructions) && (
                          <span className="mt-0.5 block text-xs text-slate-500 dark:text-[#8A8F98]">
                            {item.note ||
                              item.notes ||
                              item.special_instructions}
                          </span>
                        )}
                      </div>
                    ),
                    quantity,
                    unitPrice: money(unitPrice),
                    discount: money(discount),
                    total: money(
                      Number(item.total_price ?? unitPrice * quantity) -
                        discount,
                    ),
                  };
                })}
                pagination={false}
              />
            </section>

            <section className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-[#27292D]">
                <h4 className="mb-3 font-semibold">Order information</h4>
                <dl className="space-y-2 text-sm">
                  {[
                    [
                      "Order type",
                      String(viewOrder.order_type || "").replace(/_/g, " "),
                    ],
                    [
                      "Table",
                      (viewOrder.tables || [])
                        .map((table) => table.table_number || table.name)
                        .filter(Boolean)
                        .join(", ") ||
                        viewOrder.table?.table_number ||
                        viewOrder.table?.name,
                    ],
                    ["Seats", viewOrder.seat_count],
                    [
                      "Placed at",
                      viewOrder.ordered_at || viewOrder.created_at
                        ? new Date(
                            viewOrder.ordered_at || viewOrder.created_at,
                          ).toLocaleString()
                        : "",
                    ],
                    ["Customer note", viewOrder.customer_note],
                    ["Internal note", viewOrder.internal_note],
                  ]
                    .filter(
                      ([, value]) =>
                        value !== null && value !== undefined && value !== "",
                    )
                    .map(([label, value]) => (
                      <div
                        key={label}
                        className="grid grid-cols-[7rem_1fr] gap-2"
                      >
                        <dt className="text-slate-500 dark:text-[#8A8F98]">
                          {label}
                        </dt>
                        <dd className="break-words capitalize">{value}</dd>
                      </div>
                    ))}
                </dl>
                {viewOrder.order_type === "delivery" && (
                  <div className="mt-4 border-t border-slate-200 pt-4 dark:border-[#27292D]">
                    <h4 className="mb-3 font-semibold">Delivery details</h4>
                    <dl className="space-y-2 text-sm">
                      {[
                        ["Name", viewOrder.delivery_name || ""],
                        ["Address Line 1", viewOrder.delivery_address_line1 || ""],
                        ["Address Line 2", viewOrder.delivery_address_line2 || ""],
                        ["City", viewOrder.delivery_city || ""],
                        ["District", viewOrder.delivery_district || ""],
                        ["Postal Code", viewOrder.delivery_postal_code || ""],
                        ["Country Code", splitPhoneWithCountryCode(viewOrder.delivery_phone).countryCode],
                        ["Phone Number", splitPhoneWithCountryCode(viewOrder.delivery_phone).number],
                      ]
                        .filter(([, value]) => value !== null && value !== undefined && value !== "")
                        .map(([label, value]) => (
                          <div key={label} className="grid grid-cols-[7rem_1fr] gap-2">
                            <dt className="text-slate-500 dark:text-[#8A8F98]">{label}</dt>
                            <dd className="break-words">{value}</dd>
                          </div>
                        ))}
                    </dl>
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 p-4 dark:border-[#27292D]">
                <h4 className="mb-3 font-semibold">
                  Payment ·{" "}
                  <span className="capitalize">
                    {String(viewOrder.payment_status || "unpaid").replace(
                      /_/g,
                      " ",
                    )}
                  </span>
                </h4>
                <dl className="space-y-2 text-sm">
                  {[
                    ["Subtotal", viewOrder.subtotal ?? viewOrder.sub_total],
                    ["Discounts", viewOrder.discount_total],
                    ["Tax", viewOrder.tax_total],
                    [viewOrder.order_type === "delivery" ? "Delivery charges" : "Service charge", viewOrder.service_charge_total],
                    ["Paid", viewOrder.paid_total],
                    ["Balance due", viewOrder.balance_due],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-3">
                      <dt className="text-slate-500 dark:text-[#8A8F98]">
                        {label}
                      </dt>
                      <dd className="tabular-nums">{money(value || 0)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 font-semibold dark:border-[#41444A]">
                    <dt>Grand total</dt>
                    <dd className="tabular-nums text-indigo-700 dark:text-[#B7BEFF]">
                      {money(viewOrder.grand_total || 0)}
                    </dd>
                  </div>
                </dl>
                {viewOrder.payments?.length > 0 && (
                  <div className="mt-3 border-t border-slate-200 pt-3 dark:border-[#27292D]">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#8A8F98]">
                      Recorded payments
                    </p>
                    <div className="space-y-2">
                      {viewOrder.payments.map((payment) => (
                        <div
                          key={payment.id}
                          className="flex justify-between gap-3 text-sm"
                        >
                          <span className="capitalize">
                            {String(payment.payment_method || "").replace(
                              /_/g,
                              " ",
                            )}
                            {payment.transaction_reference
                              ? ` · ${payment.transaction_reference}`
                              : ""}
                          </span>
                          <span className="font-medium tabular-nums">
                            {money(payment.amount || 0)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </Dialog>

      <Dialog
        isOpen={Boolean(postPlacementOrder)}
        onClose={() =>
          !isRecordingPostPlacementPayment && setPostPlacementOrder(null)
        }
        title={
          postPlacementOrder?.order_type === "delivery"
            ? "Delivery Order Placed"
            : "Takeaway Order Placed"
        }
        size="large"
        showFooter={false}
      >
        {postPlacementOrder && (
          <div className="space-y-4 text-slate-900 dark:text-[#F7F8F8]">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-[#27292D]">
              <div>
                <h3 className="text-lg font-bold">
                  {postPlacementOrder.order_number ||
                    `#${postPlacementOrder.id}`}
                </h3>
                <p className="mt-1 text-sm capitalize text-slate-500">
                  {String(postPlacementOrder.order_type || "").replace(
                    /_/g,
                    " ",
                  )}{" "}
                  · {customerName(postPlacementOrder.customer)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Placed{" "}
                  {new Date(
                    postPlacementOrder.ordered_at ||
                      postPlacementOrder.created_at ||
                      Date.now(),
                  ).toLocaleString()}
                </p>
              </div>
              <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold capitalize text-amber-700">
                {String(postPlacementOrder.status || "confirmed").replace(
                  /_/g,
                  " ",
                )}
              </span>
            </div>

            {postPlacementOrder.customer_note && (
              <div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-[#161719]">
                <strong>Order note:</strong> {postPlacementOrder.customer_note}
              </div>
            )}
            {(postPlacementOrder.delivery_phone || postPlacementOrder.customer?.phone ||
              postPlacementOrder.delivery_address_line1 || postPlacementOrder.customer?.address_line1) && (
              <div className="grid gap-2 rounded-lg border border-slate-200 p-3 text-sm sm:grid-cols-2 dark:border-[#27292D]">
                {(postPlacementOrder.delivery_phone || postPlacementOrder.customer?.phone) && (() => {
                  const phone = splitPhoneWithCountryCode(postPlacementOrder.delivery_phone || postPlacementOrder.customer?.phone);
                  return <>
                    <div>
                      <span className="text-slate-500">Country code</span>
                      <p className="font-medium">{phone.countryCode}</p>
                    </div>
                    <div>
                      <span className="text-slate-500">Phone number</span>
                      <p className="font-medium">{phone.number}</p>
                    </div>
                  </>;
                })()}
                {(postPlacementOrder.delivery_address_line1 || postPlacementOrder.customer?.address_line1) && (
                  <div>
                    <span className="text-slate-500">Delivery address</span>
                    <p className="font-medium">
                      {[
                        postPlacementOrder.delivery_address_line1 || postPlacementOrder.customer?.address_line1,
                        postPlacementOrder.delivery_address_line2 || postPlacementOrder.customer?.address_line2,
                        postPlacementOrder.delivery_city || postPlacementOrder.customer?.city,
                        postPlacementOrder.delivery_district || postPlacementOrder.customer?.district,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>
                )}
              </div>
            )}

            <section className="overflow-hidden rounded-xl border border-slate-200 dark:border-[#27292D]">
              <div className="border-b border-slate-200 px-4 py-3 font-semibold dark:border-[#27292D]">
                Order items
              </div>
              <div className="divide-y divide-slate-100 dark:divide-[#27292D]">
                {(postPlacementOrder.items || []).map((item) => {
                  const menuItem = item.menuItem || item.menu_item;
                  const quantity = Number(item.quantity || 0);
                  const unitPrice = Number(item.unit_price || 0);
                  const discount = Number(item.discount || 0) * quantity;
                  return (
                    <div
                      key={item.id}
                      className="flex justify-between gap-3 px-4 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {menuItem?.name || `Item #${item.menu_item_id}`}
                        </p>
                        <p className="text-xs text-slate-500">
                          {quantity} × {money(unitPrice)}
                          {discount > 0 ? ` · Discount ${money(discount)}` : ""}
                        </p>
                        {item.variant_options?.length > 0 && (
                          <p className="text-xs text-slate-500">
                            {item.variant_options
                              .map((option) => option.name)
                              .filter(Boolean)
                              .join(", ")}
                          </p>
                        )}
                      </div>
                      <strong className="shrink-0">
                        {money(
                          Number(item.total_price ?? unitPrice * quantity) -
                            discount,
                        )}
                      </strong>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-[#27292D]">
                <h4 className="mb-3 font-semibold">Bill totals</h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Subtotal</span>
                    <span>
                      {money(
                        postPlacementOrder.subtotal ??
                          postPlacementOrder.sub_total,
                      )}
                    </span>
                  </div>
                  {Number(postPlacementOrder.discount_total || 0) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Discount</span>
                      <span>-{money(postPlacementOrder.discount_total)}</span>
                    </div>
                  )}
                  {Number(postPlacementOrder.tax_total || 0) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Tax</span>
                      <span>{money(postPlacementOrder.tax_total)}</span>
                    </div>
                  )}
                  {Number(postPlacementOrder.service_charge_total || 0) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">{postPlacementOrder.order_type === "delivery" ? "Delivery charges" : "Service charge"}</span>
                      <span>
                        {money(postPlacementOrder.service_charge_total)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-slate-200 pt-2 font-bold dark:border-[#27292D]">
                    <span>Grand total</span>
                    <span>{money(postPlacementOrder.grand_total)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Paid</span>
                    <span>{money(postPlacementOrder.paid_total)}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold">
                    <span>Balance due</span>
                    <span>{money(postPlacementBalanceDue)}</span>
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 p-4 dark:border-[#27292D]">
                <h4 className="mb-3 font-semibold">Payment details</h4>
                {(postPlacementOrder.payments || []).length > 0 ? (
                  <div className="space-y-2 text-sm">
                    {postPlacementOrder.payments.map((payment) => (
                      <div
                        key={payment.id}
                        className="flex justify-between gap-3"
                      >
                        <span className="capitalize">
                          {String(payment.payment_method || "").replace(
                            /_/g,
                            " ",
                          )}
                          {payment.transaction_reference
                            ? ` · ${payment.transaction_reference}`
                            : ""}
                        </span>
                        <strong>{money(payment.amount)}</strong>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">
                    No payments recorded yet.
                  </p>
                )}
                {postPlacementBalanceDue > 0 && (
                  <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 dark:border-[#27292D]">
                    {postPlacementPayments.map((payment, index) => (
                      <div
                        key={index}
                        className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-[#27292D]"
                      >
                        <div className="flex items-center justify-between">
                          <strong className="text-sm">
                            Payment {index + 1}
                          </strong>
                          {postPlacementPayments.length > 1 && (
                            <button
                              type="button"
                              className="text-xs text-red-600"
                              onClick={() =>
                                setPostPlacementPayments((current) =>
                                  current.filter(
                                    (_, lineIndex) => lineIndex !== index,
                                  ),
                                )
                              }
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <SelectField
                            label="Method"
                            value={payment.payment_method}
                            options={[
                              { value: "cash", label: "Cash" },
                              { value: "card", label: "Card" },
                              { value: "online", label: "Online" },
                            ]}
                            onChange={(event) =>
                              setPostPlacementPayments((current) =>
                                current.map((line, lineIndex) =>
                                  lineIndex === index
                                    ? {
                                        ...line,
                                        payment_method: event.target.value,
                                      }
                                    : line,
                                ),
                              )
                            }
                            fullWidth
                          />
                          <NumberField
                            label="Amount"
                            value={payment.amount}
                            min={0.01}
                            decimals={2}
                            onChange={(event) =>
                              setPostPlacementPayments((current) =>
                                current.map((line, lineIndex) =>
                                  lineIndex === index
                                    ? { ...line, amount: event.target.value }
                                    : line,
                                ),
                              )
                            }
                            fullWidth
                          />
                        </div>
                        {(payment.payment_method === "card" ||
                          payment.payment_method === "online") && (
                          <TextField
                            label="Transaction reference (optional)"
                            value={payment.transaction_reference}
                            onChange={(event) =>
                              setPostPlacementPayments((current) =>
                                current.map((line, lineIndex) =>
                                  lineIndex === index
                                    ? {
                                        ...line,
                                        transaction_reference:
                                          event.target.value,
                                      }
                                    : line,
                                ),
                              )
                            }
                            fullWidth
                          />
                        )}
                      </div>
                    ))}
                    <Button
                      variant="outlined"
                      onClick={() =>
                        setPostPlacementPayments((current) => [
                          ...current,
                          {
                            payment_method: "card",
                            amount: "",
                            transaction_reference: "",
                          },
                        ])
                      }
                    >
                      Add payment method
                    </Button>
                    <div className="flex justify-between border-t border-slate-200 pt-2 text-sm dark:border-[#27292D]">
                      <span>Amount being recorded</span>
                      <strong>{money(postPlacementPaymentTotal)}</strong>
                    </div>
                    {postPlacementCashTenderTotal > 0 && (
                      <div className="space-y-1 text-sm">
                        <div className="flex justify-between">
                          <span>Cash received</span>
                          <strong>{money(postPlacementCashTenderTotal)}</strong>
                        </div>
                        {postPlacementChangeDue > 0 && (
                          <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                            <span>Change</span>
                            <strong>{money(postPlacementChangeDue)}</strong>
                          </div>
                        )}
                      </div>
                    )}
                    {postPlacementPayments.some(
                      (payment) => payment.payment_method === "cash",
                    ) && (
                      <p className="text-xs text-slate-500 dark:text-[#8A8F98]">
                        Cash may exceed the balance; change will be recorded and
                        shown on the bill. Card and online amounts must fit the
                        remaining balance.
                      </p>
                    )}
                    {postPlacementPaymentError && (
                      <p role="alert" className="text-sm text-red-600">
                        {postPlacementPaymentError}
                      </p>
                    )}
                    <Button
                      variant="primary"
                      disabled={
                        isRecordingPostPlacementPayment ||
                        postPlacementPayments.length === 0 ||
                        postPlacementPayments.some(
                          (payment) =>
                            !Number(payment.amount) ||
                            Number(payment.amount) <= 0,
                        ) ||
                        postPlacementNonCashTotal >
                          postPlacementBalanceDue + 0.001 ||
                        (postPlacementCashTenderTotal > 0 &&
                          postPlacementCashAppliedTotal <= 0)
                      }
                      onClick={recordPostPlacementPayment}
                      fullWidth
                    >
                      {isRecordingPostPlacementPayment
                        ? "Recording payment..."
                        : "Record payment"}
                    </Button>
                  </div>
                )}
              </div>
            </section>

            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outlined"
                onClick={() => printOrderBill(postPlacementOrder)}
              >
                Print bill
              </Button>
              <Button
                variant="secondary"
                disabled={isRecordingPostPlacementPayment}
                onClick={() => setPostPlacementOrder(null)}
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        isOpen={Boolean(orderToLoad)}
        onClose={() => setOrderToLoad(null)}
        title="Replace current order?"
        size="small"
        primaryButtonText="Replace and continue"
        secondaryButtonText="Keep current order"
        onPrimaryButtonClick={() =>
          orderToLoad && loadOrderForAddingItems(orderToLoad, true)
        }
        onSecondaryButtonClick={() => setOrderToLoad(null)}
      >
        <p className="text-sm text-slate-600 dark:text-[#D0D6E0]">
          Loading {orderToLoad?.orderNo || "this order"} will replace the items
          currently in your order.
        </p>
      </Dialog>

      <Dialog
        isOpen={Boolean(orderToCancel)}
        onClose={() => {
          if (isCancellingOrder) return;
          setOrderToCancel(null);
          setCancellationReason("");
          setCancellationError("");
        }}
        title="Cancel confirmed order?"
        size="small"
        primaryButtonText={isCancellingOrder ? "Cancelling..." : "Cancel order"}
        primaryButtonDisabled={isCancellingOrder}
        secondaryButtonText="Keep order"
        secondaryButtonDisabled={isCancellingOrder}
        onPrimaryButtonClick={cancelConfirmedOrder}
        onSecondaryButtonClick={() => {
          setOrderToCancel(null);
          setCancellationReason("");
          setCancellationError("");
        }}
      >
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-[#D0D6E0]">
            This will cancel {orderToCancel?.orderNo || "this order"}.
          </p>
          <TextAreaField
            label="Reason (optional)"
            value={cancellationReason}
            onChange={(event) => setCancellationReason(event.target.value)}
            placeholder="Add a cancellation reason"
            rows={3}
            maxLength={1000}
            fullWidth
          />
          {cancellationError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {cancellationError}
            </p>
          )}
        </div>
      </Dialog>

      <Dialog
        isOpen={Boolean(orderToServe)}
        onClose={() => setOrderToServe(null)}
        title={
          orderToServe?.nextStatus === "served"
            ? "Mark order as served?"
            : `Update order to ${String(orderToServe?.nextStatus || "").replace(/_/g, " ")}?`
        }
        size="small"
        primaryButtonText={String(orderToServe?.nextStatus || "Update")
          .replace(/_/g, " ")
          .replace(/^\w/, (letter) => letter.toUpperCase())}
        secondaryButtonText="Cancel"
        onPrimaryButtonClick={advanceOrderStatus}
        onSecondaryButtonClick={() => setOrderToServe(null)}
      >
        <div className="space-y-2.5">
          <p className="text-sm text-gray-600 dark:text-[#D0D6E0]">
            Are you sure you want to move this order to{" "}
            {String(orderToServe?.nextStatus || "the next status").replace(
              /_/g,
              " ",
            )}
            ?
          </p>
          {orderToServe && (
            <div className="rounded-lg bg-gray-50 p-2.5 text-sm dark:bg-[#161719]">
              <p className="font-semibold text-gray-900 dark:text-[#F7F8F8]">
                {orderToServe.orderNo}
              </p>
              <p className="mt-1 text-gray-600 dark:text-[#D0D6E0]">
                {orderToServe.customer}
              </p>
              <p className="mt-1 text-gray-500 dark:text-[#8A8F98]">
                {orderToServe.items}
              </p>
            </div>
          )}
        </div>
      </Dialog>

      <Dialog
        isOpen={Boolean(orderToPrintKot)}
        onClose={() => setOrderToPrintKot(null)}
        title="Choose a KOT to print"
        size="medium"
        primaryButtonText="Print KOT"
        secondaryButtonText="Cancel"
        onPrimaryButtonClick={confirmPrintKot}
        onSecondaryButtonClick={() => setOrderToPrintKot(null)}
      >
        {orderToPrintKot && (
          <div className="space-y-3 text-sm text-gray-600 dark:text-[#D0D6E0]">
            <div className="rounded-lg bg-gray-50 p-3 dark:bg-[#161719]">
              <p className="font-semibold text-gray-900 dark:text-[#F7F8F8]">
                {orderToPrintKot.orderNo}
              </p>
              <p className="mt-1">{orderToPrintKot.customer}</p>
            </div>
            <p className="text-xs text-slate-500 dark:text-[#8A8F98]">
              Select the kitchen ticket to print. Each ticket shows only its items.
            </p>
            <div className="space-y-2">
              {orderToPrintKot.kotBatches.map((batch) => {
                const selected =
                  Number(orderToPrintKot.kotBatch) === Number(batch);
                const items = orderToPrintKot.kotItemsByBatch?.[batch] || [];
                return (
                  <button
                    key={`kot-choice-${orderToPrintKot.id}-${batch}`}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      setOrderToPrintKot((current) => ({
                        ...current,
                        kotBatch: batch,
                      }))
                    }
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${
                      selected
                        ? "border-blue-600 bg-blue-50 text-blue-900 dark:border-[#5E6AD2] dark:bg-[#252842] dark:text-[#F7F8F8]"
                        : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-[#383B40] dark:bg-[#161719] dark:text-[#D0D6E0] dark:hover:border-[#5E6AD2]"
                    }`}
                  >
                    <span className="flex items-center justify-between gap-3">
                      <strong>KOT #{batch}</strong>
                      {selected && (
                        <span className="text-xs font-semibold">Selected</span>
                      )}
                    </span>
                    {items.length ? (
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                        {items.map((item, index) => (
                          <li key={`${batch}-${index}`}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs">No items in this ticket.</p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        isOpen={Boolean(configuringItem)}
        onClose={() => setConfiguringItem(null)}
        title="Customize Menu Item"
        size="medium"
        primaryButtonText="Add to Order"
        secondaryButtonText="Cancel"
        onPrimaryButtonClick={addConfiguredItem}
        onSecondaryButtonClick={() => setConfiguringItem(null)}
      >
        {configuringItem && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-[#27292D]">
              <div>
                <h3 className="font-semibold text-slate-950 dark:text-[#F7F8F8]">
                  {configuringItem.name}
                </h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">
                  Base price: {money(configuringItem.price)}
                </p>
              </div>
              <p className="text-lg font-bold">
                {money(
                  Number(configuringItem.price || 0) +
                    (configuringItem.variant_options || [])
                      .filter((option) =>
                        configVariantIds.includes(Number(option.id)),
                      )
                      .reduce(
                        (sum, option) =>
                          sum + Number(option.additional_price || 0),
                        0,
                      ),
                )}
              </p>
            </div>

            {configVariantGroups.map((group) => (
              <fieldset
                key={group.id}
                className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-[#27292D]"
              >
                <legend className="px-1 text-sm font-semibold">
                  {group.name}{" "}
                  <span className="font-normal text-slate-500">
                    {group.min === group.max
                      ? `(select ${group.min})`
                      : group.max === Number.MAX_SAFE_INTEGER
                        ? `(select at least ${group.min})`
                        : `(select ${group.min} to ${group.max})`}
                  </span>
                </legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {group.options.map((option) => {
                    const selected = configVariantIds.includes(
                      Number(option.id),
                    );
                    const groupSelectionCount = configVariantIds.filter((id) =>
                      group.options.some(
                        (groupOption) => Number(groupOption.id) === id,
                      ),
                    ).length;
                    const isSingleChoice =
                      group.selectionType === "single" || group.max === 1;
                    const disabled =
                      !selected &&
                      !isSingleChoice &&
                      groupSelectionCount >= group.max;

                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={selected}
                        disabled={disabled}
                        onClick={() =>
                          toggleConfigVariant(group, option, !selected)
                        }
                        className={`flex min-h-16 items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          selected
                            ? "border-blue-600 bg-blue-50 text-blue-900 ring-1 ring-blue-600 dark:border-[#5E6AD2] dark:bg-[#252842] dark:text-[#F7F8F8] dark:ring-[#5E6AD2]"
                            : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50 dark:border-[#383B40] dark:bg-[#161719] dark:text-[#D0D6E0] dark:hover:border-[#5E6AD2] dark:hover:bg-[#1C1E22]"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block font-medium">{option.name}</span>
                          {option.description && (
                            <span className="mt-1 block text-xs opacity-70">
                              {option.description}
                            </span>
                          )}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {Number(option.additional_price || 0) > 0 && (
                            <span className="text-xs font-semibold">
                              +{money(option.additional_price)}
                            </span>
                          )}
                          <span
                            aria-hidden="true"
                            className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                              selected
                                ? "border-blue-600 bg-blue-600 text-white dark:border-[#5E6AD2] dark:bg-[#5E6AD2]"
                                : "border-slate-300 dark:border-[#62666D]"
                            }`}
                          >
                            {selected && (
                              <svg
                                className="h-3.5 w-3.5"
                                viewBox="0 0 20 20"
                                fill="currentColor"
                              >
                                <path
                                  fillRule="evenodd"
                                  d="M16.704 5.29a1 1 0 0 1 .006 1.414l-7.2 7.26a1 1 0 0 1-1.42.003l-3.8-3.78a1 1 0 0 1 1.41-1.42l3.09 3.074 6.493-6.545a1 1 0 0 1 1.42-.006Z"
                                  clipRule="evenodd"
                                />
                              </svg>
                            )}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}

            <div className="grid gap-3 sm:grid-cols-2">
              <NumberField
                label="Item count"
                required
                min={1}
                value={configQuantity}
                onChange={(event) => setConfigQuantity(event.target.value)}
                fullWidth
              />
              <SelectField
                label="Discount type"
                value={configDiscountType}
                options={[
                  { value: "none", label: "No discount" },
                  { value: "percent", label: "Percentage" },
                  { value: "fixed", label: "Fixed amount per item" },
                ]}
                onChange={(event) => setConfigDiscountType(event.target.value)}
                fullWidth
              />
            </div>
            {configDiscountType !== "none" && (
              <NumberField
                label={
                  configDiscountType === "percent"
                    ? "Discount rate (%)"
                    : "Discount per item"
                }
                min={0}
                max={configDiscountType === "percent" ? 100 : undefined}
                decimals={2}
                value={configDiscountValue}
                onChange={(event) => setConfigDiscountValue(event.target.value)}
                helperText={
                  configDiscountType === "percent"
                    ? "Applied to each item's price."
                    : "Applied as a fixed amount to each item."
                }
                fullWidth
              />
            )}
            <TextAreaField
              label="Preparation note (optional)"
              rows={3}
              maxLength={500}
              showCharCount
              value={configPreparationNote}
              onChange={(event) =>
                setConfigPreparationNote(event.target.value)
              }
              fullWidth
            />
            {itemConfigError && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {itemConfigError}
              </p>
            )}
          </div>
        )}
      </Dialog>

      <Dialog
        isOpen={showCustomerDialog}
        onClose={closeCustomerDialog}
        title="Add Customer"
        size="medium"
        primaryButtonText={savingCustomer ? "Saving..." : "Save Customer"}
        primaryButtonDisabled={savingCustomer}
        secondaryButtonDisabled={savingCustomer}
        onPrimaryButtonClick={createCustomer}
        onSecondaryButtonClick={closeCustomerDialog}
      >
        <div className="space-y-4">
          <div className="grid w-full grid-cols-1 gap-3.5 pb-1 sm:grid-cols-2">
            <SelectField
              label="Customer Type"
              value={customerDraft.customer_type}
              options={customerTypes}
              onChange={(event) =>
                updateCustomerDraft("customer_type", event.target.value)
              }
              fullWidth
            />
            <SelectField
              label="Status"
              value={customerDraft.status}
              options={customerStatuses}
              onChange={(event) =>
                updateCustomerDraft("status", event.target.value)
              }
              fullWidth
            />
            <TextField
              required
              label="First Name"
              value={customerDraft.first_name}
              onChange={(event) =>
                updateCustomerDraft("first_name", event.target.value)
              }
              helperText={customerFieldErrors.first_name || ""}
              error={!!customerFieldErrors.first_name}
              fullWidth
            />
            <TextField
              required
              label="Last Name"
              value={customerDraft.last_name}
              onChange={(event) =>
                updateCustomerDraft("last_name", event.target.value)
              }
              helperText={customerFieldErrors.last_name || ""}
              error={!!customerFieldErrors.last_name}
              fullWidth
            />
            <SelectField
              label="ID Type"
              value={customerDraft.id_type}
              options={customerIdTypes}
              onChange={(event) =>
                updateCustomerDraft("id_type", event.target.value)
              }
              fullWidth
            />
            <TextField
              required
              label="ID Number"
              value={customerDraft.id_number}
              onChange={(event) =>
                updateCustomerDraft("id_number", event.target.value)
              }
              helperText={customerFieldErrors.id_number || ""}
              error={!!customerFieldErrors.id_number}
              fullWidth
            />
            <TextField
              required
              label="Email"
              type="email"
              value={customerDraft.email}
              onChange={(event) =>
                updateCustomerDraft("email", event.target.value)
              }
              helperText={customerFieldErrors.email || ""}
              error={!!customerFieldErrors.email}
              fullWidth
            />
            <PhoneField
              required
              label="Phone Number"
              defaultCode="+94"
              value={customerDraft.phone}
              onChange={(value) => {
                updateCustomerDraft("phone", value);
                if (sameWhatsappAsPhone) updateCustomerDraft("whatsapp", value);
              }}
              helperText={customerFieldErrors.phone || ""}
              error={!!customerFieldErrors.phone}
              fullWidth
            />
            <PhoneField
              required
              label="WhatsApp Number"
              defaultCode="+94"
              disabled={isWhatsappDisabled}
              value={customerDraft.whatsapp}
              onChange={(value) => updateCustomerDraft("whatsapp", value)}
              helperText={customerFieldErrors.whatsapp || ""}
              error={!!customerFieldErrors.whatsapp}
              fullWidth
            />
            <div className="flex items-center sm:col-span-2">
              <CheckboxField
                label="Same as Phone Number"
                checked={sameWhatsappAsPhone}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setSameWhatsappAsPhone(checked);
                  setIsWhatsappDisabled(checked);
                  if (checked)
                    updateCustomerDraft("whatsapp", customerDraft.phone);
                }}
              />
            </div>
          </div>
          <TextField
            label="Address Line 1"
            value={customerDraft.address_line1}
            onChange={(event) =>
              updateCustomerDraft("address_line1", event.target.value)
            }
            fullWidth
          />
          <TextField
            label="Address Line 2"
            value={customerDraft.address_line2}
            onChange={(event) =>
              updateCustomerDraft("address_line2", event.target.value)
            }
            fullWidth
          />
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <TextField
              label="City"
              value={customerDraft.city}
              onChange={(event) =>
                updateCustomerDraft("city", event.target.value)
              }
              fullWidth
            />
            <TextField
              label="State"
              value={customerDraft.state}
              onChange={(event) =>
                updateCustomerDraft("state", event.target.value)
              }
              fullWidth
            />
            <SelectField
              label="District"
              value={customerDraft.district}
              options={[
                { value: "", label: "Select district" },
                ...customerDistricts,
              ]}
              searchable
              onChange={(event) =>
                updateCustomerDraft("district", event.target.value)
              }
              fullWidth
            />
            <TextField
              label="Postal Code"
              value={customerDraft.postal_code}
              onChange={(event) =>
                updateCustomerDraft("postal_code", event.target.value)
              }
              fullWidth
            />
          </div>
          {orderError && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {orderError}
            </p>
          )}
        </div>
      </Dialog>
    </main>
  );
};
