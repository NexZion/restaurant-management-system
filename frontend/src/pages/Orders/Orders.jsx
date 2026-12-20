/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useMemo, useState } from "react";
import {
  SelectField,
  TextField,
  NumberField,
  CheckboxField,
  RadioField,
  Button,
  TextAreaField,
  ToggleSwitch,
  ImageUploadField,
  CategoryTreeField,
  PhoneField,
} from "../../components/DataFields";
import { Table } from "../../components/Tables";
import { ActionMenu } from "../../components/ActionMenu";
import { Accordion } from "../../components/Accordion";
import { Dialog } from "../../components/Popups";
import { Chip } from "../../components/Chip";
import { Stepper } from "../../components/Stepper";
import api from "../../axiosClient";
import { getStoredUser } from "../../utils/authStorage";
import { storageUrl } from "../../utils/storageUrl";
import { getActiveBranchId, hasPermission, isAllBranchContext } from "../../utils/permissions";

const formatText = (value) => {
  if (!value) return "N/A";

  return String(value)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
};

const formatDate = (value) => {
  if (!value) return "N/A";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
};

const formatDateTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
};

const cashAmountSuggestions = (amount) => {
  let previous = 0;
  return [100, 500, 1000, 5000].map((step) => {
    let suggested = Math.ceil((amount - 0.000001) / step) * step;
    if (suggested <= previous) suggested = (Math.floor(previous / step) + 1) * step;
    previous = suggested;
    return suggested;
  });
};

const getOrderLifecycleSteps = (order) => (order.order_type === "delivery"
  ? [
      ["confirmed", "confirmed_at"],
      ["preparing", "preparing_at"],
      ["ready", "ready_at"],
      ["out_for_delivery", "out_for_delivery_at"],
      ["delivered", "delivered_at"],
      ["completed", "completed_at"],
    ]
  : [
      ["confirmed", "confirmed_at"],
      ["preparing", "preparing_at"],
      ["ready", "ready_at"],
      ["served", "served_at"],
      ["completed", "completed_at"],
    ]).map(([status, timestampField]) => ({
  status,
  timestampField,
  label: formatText(status),
  icon: <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />,
}));

const getNextOrderStatus = (order) => {
  const status = String(order.rawStatus || order.status || "").toLowerCase();
  if (status === "confirmed") return "preparing";
  if (status === "preparing") return "ready";
  if (status === "ready") return order.orderType === "delivery" || order.order_type === "delivery" ? "out_for_delivery" : "served";
  if (status === "out_for_delivery") return "delivered";
  if (status === "served" || status === "delivered") return "completed";
  return null;
};

const getTodayDate = () => {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");

  return `${today.getFullYear()}-${month}-${day}`;
};

const formatMoney = (value) => {
  if (value === null || value === undefined || value === "") return "N/A";

  const amount = Number(value);

  return Number.isNaN(amount) ? value : amount.toFixed(2);
};

const escapeHtml = (value) => String(value ?? "").replace(/[&<>\"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  "\"": "&quot;",
  "'": "&#39;",
}[character]));

const customerName = (customer) => {
  if (!customer) return "Walk-in Customer";

  return (
    `${customer.first_name || ""} ${customer.last_name || ""}`.trim() ||
    customer.customer_code ||
    "Walk-in Customer"
  );
};

const calculateDiscountAmount = (unitPrice, discountType, discountValue) => {
  const price = Number(unitPrice || 0);
  const discount = Number(discountValue || 0);

  if (!Number.isFinite(price) || price < 0) return 0;
  if (!discountType || discountType === "none") return 0;
  if (discountType === "percent") return (price * discount) / 100;
  if (discountType === "fixed") return discount;

  return 0;
};

export const Orders = () => {
  const [formData, setFormData] = useState({
    id: "",
    date: getTodayDate(),
    customerId: "",
    customerName: "",
    orderType: "dine_in",
    orderNumber: "",
    tableNumber: "",
    seatCount: "",
    menuItem: "",
    attributes: "",
    quantity: "1",
    unitPrice: "",
    discountType: "none",
    discount: "0",
    overallDiscountType: "none",
    overallDiscountAmount: "0",
    includeTax: false,
    serviceCharge: "0",
    status: "",
    paymentStatus: "unpaid",
    netTotalAmount: "",
    totalAmount: "",
    CustomerNotes: "",
    InternalNotes: "",
  });

  const [showAddOrder, setShowAddOrder] = useState(false);
  const [isItemsOnlyEdit, setIsItemsOnlyEdit] = useState(false);
  const [orders, setOrders] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [sortDirection, setSortDirection] = useState("desc");
  const [filters, setFilters] = useState({
    date: "",
    status: "all",
    customerId: "all",
  });
  const [showViewOrder, setShowViewOrder] = useState(false);
  const [viewOrder, setViewOrder] = useState(null);
  const [payingOrder, setPayingOrder] = useState(null);
  const [paymentLines, setPaymentLines] = useState([]);
  const [paymentFormError, setPaymentFormError] = useState("");
  const [isRecordingPayment, setIsRecordingPayment] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isFormRole, setIsFormRole] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [tables, setTables] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [orderItems, setOrderItems] = useState([]);
  const [editingOrderItemId, setEditingOrderItemId] = useState(null);
  const [selectedVariantOptionIds, setSelectedVariantOptionIds] = useState([]);
  const [showAddCustomerDialog, setShowAddCustomerDialog] = useState(false);
  const [customerDialogData, setCustomerDialogData] = useState({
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
    customer_type: "",
    id_number: "",
    id_type: "nic",
    statusOption: "active",
  });
  const [customerDialogErrors, setCustomerDialogErrors] = useState({});
  const [isCustomerSubmitting, setIsCustomerSubmitting] = useState(false);
  const [isSameAsPhone, setIsSameAsPhone] = useState(false);
  const [isDisabledWhatsapp, setIsDisabledWhatsapp] = useState(false);
  const [selectedImageOptionLarge, setSelectedImageOptionLarge] = useState("")
  const currentUser = getStoredUser();
  const allBranches = isAllBranchContext();
  const canEditUnitPrice = hasPermission(currentUser, "orders.price_override");
  const selectedMenuItemForForm = menuItems.find(
    (item) => String(item.id) === String(formData.menuItem),
  );
  const selectedTableForForm = tables.find(
    (table) => String(table.id) === String(formData.tableNumber),
  );
  const selectedTableAvailableSeats = selectedTableForForm
    ? Number(selectedTableForForm.available_seats ?? selectedTableForForm.capacity ?? 0) +
      (editingOrder && String(editingOrder.table_id) === String(selectedTableForForm.id) &&
      ["confirmed", "preparing", "ready", "served"].includes(editingOrder.status)
        ? Number(editingOrder.seat_count || 0)
        : 0)
    : 0;
  const selectedVariantGroups = useMemo(() => {
    const grouped = (selectedMenuItemForForm?.variantOptions ?? []).reduce((groups, option) => {
      const id = Number(option.variant_id);
      if (!groups[id]) {
        groups[id] = {
          id,
          name: option.variant_name || "Options",
          selectionType: option.selection_type || "single",
          min: Number(option.min_select ?? (option.selection_type === "single" ? 1 : 0)),
          max: Number(option.max_select ?? (option.selection_type === "single" ? 1 : Number.MAX_SAFE_INTEGER)),
          options: [],
        };
      }
      groups[id].options.push(option);
      return groups;
    }, {});
    return Object.values(grouped);
  }, [selectedMenuItemForForm]);
  const updateVariantSelection = (group, option, checked) => {
    const groupOptionIds = new Set(group.options.map((entry) => Number(entry.id)));
    let nextIds = selectedVariantOptionIds.filter((id) => !groupOptionIds.has(id));
    if (group.selectionType === "single") {
      if (checked) nextIds = [...nextIds, Number(option.id)];
    } else {
      const currentGroupIds = selectedVariantOptionIds.filter((id) => groupOptionIds.has(id));
      if (checked && currentGroupIds.length >= group.max) return;
      nextIds = checked
        ? [...selectedVariantOptionIds, Number(option.id)]
        : selectedVariantOptionIds.filter((id) => id !== Number(option.id));
    }
    setSelectedVariantOptionIds(nextIds);
    const selectedPrice = (selectedMenuItemForForm?.variantOptions ?? [])
      .filter((entry) => nextIds.includes(Number(entry.id)))
      .reduce((sum, entry) => sum + Number(entry.additional_price || 0), 0);
    setFormData((prev) => ({
      ...prev,
      unitPrice: String(Number(selectedMenuItemForForm?.price || 0) + selectedPrice),
    }));
    setFieldError("variantOptions", "");
  };

  const fetchOrders = async () => {
    setIsLoading(true);

    try {
      const response = await api.get("/orders");
      const ordersData = response.data.data.map((order) => ({
        id: order.id,
        orderNo: order.order_number,
        branchName: order.branch?.name || "—",
        customer: customerName(order.customer),
        customerId: String(order.customer?.id || order.customer_id || ""),
        type: formatText(order.order_type),
        orderType: order.order_type,
        table: order.table?.table_number || order.table?.name || "N/A",
        waiter: order.assigned_by?.name || order.assignedBy?.name || "N/A",
        date: formatDate(order.created_at),
        rawDate: String(order.created_at || ""),
        status: formatText(order.status),
        statusChip: <Chip status={order.status || "draft"} size="small" />,
        payment: formatText(order.payment_status || "unpaid"),
        rawPaymentStatus: order.payment_status || "unpaid",
        netTotal: formatMoney(order.grand_total),
        paid: formatMoney(
          Array.isArray(order.payments) && order.payments.length > 0
            ? order.payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0)
            : order.paid_total ?? 0,
        ),
        CustomerNotes: order.customer_note || "",
        InternalNotes: order.internal_note || "",
        seatCount: order.seat_count ?? "N/A",
        due:
          order.payment_status === "paid"
            ? formatMoney(0)
            : formatMoney(order.balance_due ?? order.grand_total),
        rawStatus: order.status || "",
      }));

      setOrders(ordersData);
    } catch (error) {
      console.error("Error fetching orders:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchCustomers = async () => {
    try {
      const response = await api.get("/customers");
      const payload =
        response?.data?.data?.data ??
        response?.data?.data ??
        response?.data ??
        [];
      const data = Array.isArray(payload) ? payload : [];

      const normalizedCustomers = data.map((customer) => ({
        id: customer.id,
        name:
          [customer.first_name, customer.last_name]
            .filter(Boolean)
            .join(" ")
            .trim() ||
          customer.name ||
          "Walk-in Customer",
        phone: customer.phone || customer.contact_number || "",
      }));

      setCustomers(normalizedCustomers);
      return normalizedCustomers;
    } catch (error) {
      console.error(error);
      setCustomers([]);
      return [];
    }
  };

  const fetchTables = async () => {
    try {
      const response = await api.get("/restaurant-tables");
      const payload = response?.data?.data ?? [];
      const data = Array.isArray(payload) ? payload : [];

      const normalizedTables = data.map((table) => ({
        id: table.id,
        table_number: table.table_number || "NULL",
        capacity: Number(table.capacity || 0),
        occupied_seats: Number(table.occupied_seats || 0),
        available_seats: Number(table.available_seats ?? table.capacity ?? 0),
        status: table.status || "N/A",
      }));

      setTables(normalizedTables);
      return normalizedTables;
    } catch (error) {
      console.error("Error fetching tables:", error);
      setTables([]);
      return [];
    }
  };

  const fetchMenuItems = async () => {
    try {
      const branchId = getActiveBranchId();
      const response = await api.get("/menu-items", {
        params: branchId ? { branch_id: branchId } : {},
      });
      const payload = response?.data?.data ?? [];
      const data = Array.isArray(payload) ? payload : [];

      const normalizedMenuItems = data.map((item) => ({
        id: item.id,
        name: item.name || "Unnamed item",
        image:
          storageUrl(
            item.images?.[0]?.image_path ||
            item.image ||
            item.image_url ||
            "",
          ),
        price: Number(item.base_price ?? item.price ?? 0),
        variantOptions: (item.variant_options ?? []).filter((option) => option.is_active),
      }));

      setMenuItems(normalizedMenuItems);
      return normalizedMenuItems;
    } catch (error) {
      console.error("Error fetching menu items:", error);
      setMenuItems([]);
      return [];
    }
  };

  useEffect(() => {
    fetchCustomers();
    fetchMenuItems();
    fetchTables();
  }, []);

  useEffect(() => {
    fetchOrders();
  }, []);

  const filteredOrders = useMemo(() => {
    const list = orders.filter((order) => {
      const matchesDate =
        !filters.date || order.rawDate.slice(0, 10) === filters.date;
      const matchesStatus =
        filters.status === "all" || order.rawStatus === filters.status;
      const matchesCustomer =
        filters.customerId === "all" ||
        order.customerId === filters.customerId;

      return matchesDate && matchesStatus && matchesCustomer;
    });

    return [...list].sort((a, b) => {
      const left = Date.parse(a.rawDate) || 0;
      const right = Date.parse(b.rawDate) || 0;

      return sortDirection === "asc" ? left - right : right - left;
    });
  }, [filters, orders, sortDirection]);

  const orderItemsTotal = useMemo(
    () => orderItems.reduce((sum, item) => sum + Number(item.netPrice || 0), 0),
    [orderItems],
  );

  const itemsSubtotal = useMemo(
    () =>
      orderItems.reduce(
        (sum, item) =>
          sum + Number(item.unitPrice || 0) * Number(item.quantity || 0),
        0,
      ),
    [orderItems],
  );

  const itemDiscountTotal = useMemo(
    () =>
      orderItems.reduce(
        (sum, item) =>
          sum +
          Number(item.discountAppliedPerUnit || 0) *
          Number(item.quantity || 0),
        0,
      ),
    [orderItems],
  );

  const overallDiscountAmount = useMemo(() => {
    const subtotal = Number(orderItemsTotal || 0);
    const amount = Number(formData.overallDiscountAmount || 0);

    if (
      !formData.overallDiscountType ||
      formData.overallDiscountType === "none"
    ) {
      return 0;
    }

    if (formData.overallDiscountType === "percent") {
      return (subtotal * amount) / 100;
    }

    if (formData.overallDiscountType === "fixed") {
      return amount;
    }

    return 0;
  }, [
    formData.overallDiscountAmount,
    formData.overallDiscountType,
    orderItemsTotal,
  ]);

  const orderNetTotal = useMemo(
    () =>
      Math.max(
        0,
        Number(orderItemsTotal || 0) -
        Number(overallDiscountAmount || 0) +
        (formData.includeTax
          ? (Number(orderItemsTotal || 0) -
            Number(overallDiscountAmount || 0)) *
          0.18
          : 0) +
        Number(formData.serviceCharge || 0),
      ),
    [
      formData.includeTax,
      formData.serviceCharge,
      orderItemsTotal,
      overallDiscountAmount,
    ],
  );

  const orderTaxAmount = formData.includeTax
    ? Math.max(0, Number(orderItemsTotal || 0) - Number(overallDiscountAmount || 0)) *
    0.18
    : 0;
  const serviceChargeAmount = Number(formData.serviceCharge || 0);
  const totalDiscountAmount =
    Number(itemDiscountTotal || 0) + Number(overallDiscountAmount || 0);

  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      netTotalAmount: orderNetTotal.toFixed(2),
    }));
  }, [orderNetTotal]);

  const setFieldError = (field, message) => {
    setFieldErrors((prev) => {
      const next = { ...prev };

      if (message) {
        next[field] = message;
      } else {
        delete next[field];
      }

      return next;
    });
  };

  const handleEditOrder = async (row, itemsOnly = false) => {
    try {
      const response = await api.get(`/orders/${row.id}`);
      const order = response.data.data;
      const loadedItems = (order.items || []).map((item) => {
        const unitPrice = Number(item.unit_price || 0);
        const quantity = Number(item.quantity || 0);
        const discountAppliedPerUnit = Number(item.discount || 0);

        return {
          id: item.id,
          itemId: item.menu_item_id,
          image: item.menuItem?.image,
          name: item.menuItem?.name || item.name || `Item #${item.menu_item_id}`,
          quantity,
          unitPrice,
          totalPrice: unitPrice * quantity,
          discountAppliedPerUnit,
          discountType: discountAppliedPerUnit > 0 ? "fixed" : "none",
          discountValue: String(discountAppliedPerUnit),
          variantOptions: item.variant_options ?? [],
          variantLabel: (item.variant_options ?? []).map((option) => option.name).join(", "),
          netPrice: Math.max(0, unitPrice - discountAppliedPerUnit) * quantity,
          customerNotes: item.notes || "",
        };
      });
      const itemDiscountTotal = loadedItems.reduce(
        (sum, item) =>
          sum + item.discountAppliedPerUnit * item.quantity,
        0,
      );

      setEditingOrder(order);
      setIsEditMode(true);
      setIsItemsOnlyEdit(itemsOnly);
      setEditingOrderItemId(null);
      setSelectedImageOptionLarge("");
      setSelectedVariantOptionIds([]);
      setFormData({
        id: order.id || "",
        date: String(order.ordered_at || order.created_at || "").slice(0, 10),
        customerId: order.customer_id || "",
        customerName: customerName(order.customer) || "",
        orderNumber: order.order_number || "",
        orderType: order.order_type || "dine_in",
        tableNumber: order.table_id || "",
        status: order.status || "",
        paymentStatus: order.payment_status || "unpaid",
        netTotalAmount: order.grand_total || "",
        totalAmount: order.subtotal ?? order.sub_total ?? "",
        overallDiscountType: Number(order.discount_total || 0) > 0 ? "fixed" : "none",
        overallDiscountAmount: Math.max(
          0,
          Number(order.discount_total || 0) - itemDiscountTotal,
        ),
        includeTax: Number(order.tax_total || 0) > 0,
        serviceCharge: order.service_charge_total ?? "0",
        CustomerNotes: order.customer_note || "",
        InternalNotes: order.internal_note || "",
        seatCount: order.seat_count ?? "",
      });
      setOrderItems(loadedItems);
      setFieldErrors({});
      setShowAddOrder(true);
    } catch (error) {
      console.error("Error loading order for edit:", error);
    }
  };

  const validateSubmit = () => {
    const errors = {};

    // if (!formData.customerId) {
    //   errors.customerId = "Customer is required.";
    // }

    // if (!formData.orderNumber.trim()) {
    //   errors.orderNumber = "Order number is required.";
    // }

    if (!isItemsOnlyEdit && !formData.netTotalAmount) {
      errors.netTotalAmount = "Total amount is required.";
    }

    if (!isItemsOnlyEdit && formData.orderType === "dine_in" && formData.tableNumber) {
      const requestedSeats = Number(formData.seatCount || 0);
      if (requestedSeats < 1) {
        errors.seatCount = "Enter how many guests will use this table.";
      } else if (requestedSeats > selectedTableAvailableSeats) {
        errors.seatCount = `Only ${selectedTableAvailableSeats} seats are available at this table.`;
      }
    }

    if (orderItems.length === 0) {
      errors.orderItems = "At least one order item is required.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const resetAddOrderForm = () => {
    setFormData({
      id: "",
      date: getTodayDate(),
      customerId: "",
      customerName: "",
      orderType: "dine_in",
      orderNumber: "",
      tableNumber: "",
      seatCount: "",
      menuItem: "",
      attributes: "",
      quantity: "1",
      unitPrice: "",
      totalPrice: "",
      discountType: "none",
      discount: "0",
      overallDiscountType: "none",
      overallDiscountAmount: "0",
      includeTax: false,
      serviceCharge: "0",
      status: "",
      paymentStatus: "unpaid",
      netTotalAmount: "",
      TotalAmount: "",
      CustomerNotes: "",
      InternalNotes: "",
    });
    setOrderItems([]);
    setEditingOrderItemId(null);
    setSelectedImageOptionLarge("");
    setSelectedVariantOptionIds([]);
    setFieldErrors({});
  };

  const resetAddCustomerDialogForm = () => {
    setCustomerDialogData({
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
      customer_type: "",
      id_number: "",
      id_type: "nic",
      statusOption: "active",
    });
    setCustomerDialogErrors({});
    setIsSameAsPhone(false);
    setIsDisabledWhatsapp(false);
  };

  const handleCloseAddOrder = () => {
    resetAddOrderForm();
    setShowAddOrder(false);
    setIsEditMode(false);
    setIsItemsOnlyEdit(false);
    setEditingOrder(null);
  };

  const validateCustomerSubmit = () => {
    const errors = {};

    if (!(customerDialogData.first_name || "").trim()) {
      errors.first_name = "First name is required.";
    }

    if (!(customerDialogData.last_name || "").trim()) {
      errors.last_name = "Last name is required.";
    }

    if (!(customerDialogData.id_number || "").trim()) {
      errors.id_number = "ID number is required.";
    }

    if (!(customerDialogData.email || "").trim()) {
      errors.email = "Email is required.";
    }

    if (!customerDialogData.phone) {
      errors.phone = "Phone number is required.";
    }

    if (!customerDialogData.whatsapp) {
      errors.whatsapp = "Whatsapp number is required.";
    }

    setCustomerDialogErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmitCustomerDialog = async () => {
    if (!validateCustomerSubmit()) return;

    setIsCustomerSubmitting(true);

    const customerPayload = {
      first_name: customerDialogData.first_name,
      last_name: customerDialogData.last_name,
      email: customerDialogData.email,
      phone: customerDialogData.phone,
      whatsapp: customerDialogData.whatsapp,
      id_number: customerDialogData.id_number,
      id_type: customerDialogData.id_type,
      customer_type: customerDialogData.customer_type,
      address_line1: customerDialogData.address_line1,
      address_line2: customerDialogData.address_line2,
      city: customerDialogData.city,
      state: customerDialogData.state,
      district: customerDialogData.district,
      postal_code: customerDialogData.postal_code,
      status: customerDialogData.statusOption,
    };

    try {
      const response = await api.post("/customers", customerPayload);
      const createdCustomer =
        response?.data?.data?.customer ??
        response?.data?.data ??
        response?.data ??
        null;
      const createdCustomerId =
        createdCustomer?.id ?? createdCustomer?.customer_id ?? null;

      await fetchCustomers();

      if (createdCustomerId) {
        setFormData((prev) => ({
          ...prev,
          customerId: createdCustomerId,
          customerName:
            `${customerDialogData.first_name || ""} ${customerDialogData.last_name || ""}`.trim() ||
            "Walk-in Customer",
        }));
      }

      resetAddCustomerDialogForm();
      setShowAddCustomerDialog(false);
    } catch (error) {
      console.error("Error creating customer:", error);
    } finally {
      setIsCustomerSubmitting(false);
    }
  };

  const handleAddOrderItem = () => {
    const selectedMenuItem = menuItems.find(
      (item) => String(item.id) === String(formData.menuItem),
      //(item) => String(item.id) === String(selectedImageOptionLarge),
    );

    if (!selectedMenuItem) {
      setFieldError("menuItem", "Please select a menu item.");
      return;
    }

    const selectedOptions = selectedMenuItem.variantOptions.filter((option) =>
      selectedVariantOptionIds.includes(Number(option.id)),
    );
    const variantGroups = Object.values(selectedMenuItem.variantOptions.reduce((groups, option) => {
      const group = groups[option.variant_id] ??= {
        name: option.variant_name,
        selectionType: option.selection_type,
        min: Number(option.min_select ?? (option.selection_type === "single" ? 1 : 0)),
        max: Number(option.max_select ?? (option.selection_type === "single" ? 1 : Infinity)),
        options: [],
      };
      group.options.push(option);
      return groups;
    }, {}));
    for (const group of variantGroups) {
      const selectedCount = selectedOptions.filter((option) =>
        group.options.some((groupOption) => Number(groupOption.id) === Number(option.id)),
      ).length;
      if (selectedCount < group.min || selectedCount > group.max) {
        setFieldError("variantOptions", `${group.name} requires ${group.min === group.max ? group.min : `${group.min}–${group.max}`} selection${group.max === 1 ? "" : "s"}.`);
        return;
      }
    }
    setFieldError("variantOptions", "");

    const quantity = Number(formData.quantity);
    const unitPrice = Number(formData.unitPrice);

    if (!Number.isFinite(quantity) || quantity <= 0) {
      setFieldError("quantity", "Quantity must be greater than zero.");
      return;
    }

    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      setFieldError("unitPrice", "A valid unit price is required.");
      return;
    }

    const finalUnitPrice = unitPrice;
    const discountAppliedPerUnit = calculateDiscountAmount(
      finalUnitPrice,
      formData.discountType,
      formData.discount,
    );
    const netPrice = Math.max(0, finalUnitPrice - discountAppliedPerUnit) * quantity;
    const totalPrice = finalUnitPrice * quantity;
    const newOrderItem = {
      id: editingOrderItemId ?? `${selectedMenuItem.id}-${Date.now()}`,
      itemId: selectedMenuItem.id,
      image: selectedMenuItem.image,
      name: selectedMenuItem.name,
      variantLabel: selectedOptions.map((option) => option.name).join(", "),
      totalPrice,
      quantity,
      unitPrice: finalUnitPrice,
      variantOptions: selectedOptions.map((option) => ({
        id: Number(option.id),
        name: option.name,
        variant_id: Number(option.variant_id),
        variant_name: option.variant_name,
        additional_price: Number(option.additional_price || 0),
      })),
      discountAppliedPerUnit,
      discountType: formData.discountType,
      discountValue: formData.discount,
      netPrice,
    };

    const updatedOrderItems = editingOrderItemId
      ? orderItems.map((item) => item.id === editingOrderItemId ? newOrderItem : item)
      : [...orderItems, newOrderItem];
    const updatedTotal = updatedOrderItems.reduce(
      (sum, item) => sum + Number(item.netPrice || 0),
      0,
    );

    setOrderItems(updatedOrderItems);
    setEditingOrderItemId(null);
    setSelectedImageOptionLarge("");
    setSelectedVariantOptionIds([]);
    setFormData((prev) => ({
      ...prev,
      menuItem: "",
      attributes: "",
      quantity: "1",
      unitPrice: "",
      discountType: "none",
      discount: "0",
      netTotalAmount: updatedTotal.toFixed(2),
      totalAmount: updatedTotal.toFixed(2),
    }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.menuItem;
      delete next.quantity;
      delete next.unitPrice;
      delete next.variantOptions;
      return next;
    });
  };

  const handleEditOrderItem = (itemId) => {
    const item = orderItems.find((entry) => entry.id === itemId);
    if (!item) return;
    setEditingOrderItemId(item.id);
    setSelectedImageOptionLarge(String(item.itemId));
    setSelectedVariantOptionIds((item.variantOptions ?? []).map((option) => Number(option.id)));
    setFormData((prev) => ({
      ...prev,
      menuItem: String(item.itemId),
      quantity: String(item.quantity),
      unitPrice: String(item.unitPrice),
      discountType: item.discountType ?? "none",
      discount: String(item.discountValue ?? "0"),
    }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.menuItem;
      delete next.quantity;
      delete next.unitPrice;
      delete next.variantOptions;
      return next;
    });
  };

  const handleCancelOrderItemEdit = () => {
    setEditingOrderItemId(null);
    setSelectedImageOptionLarge("");
    setSelectedVariantOptionIds([]);
    setFormData((prev) => ({
      ...prev,
      menuItem: "",
      quantity: "1",
      unitPrice: "",
      discountType: "none",
      discount: "0",
    }));
  };

  const handleRemoveOrderItem = (itemId) => {
    const updatedOrderItems = orderItems.filter((item) => item.id !== itemId);
    setOrderItems(updatedOrderItems);
    if (editingOrderItemId === itemId) handleCancelOrderItemEdit();
    setFormData((prev) => ({
      ...prev,
      netTotalAmount: updatedOrderItems
        .reduce((sum, item) => sum + Number(item.netPrice || 0), 0)
        .toFixed(2),
      totalAmount: updatedOrderItems
        .reduce((sum, item) => sum + Number(item.totalPrice || 0), 0)
        .toFixed(2),
    }));
  };

  const handleSubmitOrder = async (status = "confirmed") => {
    if (allBranches) return;
    if (status !== "draft" && !validateSubmit()) return;
    if (status === "draft") setFieldErrors({});

    setIsSubmitting(true);

    const currentUser = getStoredUser();
    const branchId = getActiveBranchId() || currentUser?.branch_id || currentUser?.branch?.id || null;
    console.log("Current User:", currentUser);
    console.log("Branch ID:", branchId);
    console.log("Order Items Total:", orderItemsTotal);
    const subtotal = Number(orderItemsTotal || 0);
    const orderDiscountAmount =
      formData.overallDiscountType === "percent"
        ? (subtotal * Number(formData.overallDiscountAmount || 0)) / 100
        : formData.overallDiscountType === "fixed"
          ? Number(formData.overallDiscountAmount || 0)
          : 0;
    const taxableAmount = Math.max(0, subtotal - orderDiscountAmount);
    const tax =
      canEditUnitPrice && formData.includeTax ? taxableAmount * 0.18 : 0;
    const serviceCharge = canEditUnitPrice
      ? Number(formData.serviceCharge || 0)
      : 0;
    const netTotal = Math.max(
      0,
      subtotal - orderDiscountAmount + tax + serviceCharge,
    );
    console.log("Subtotal:", subtotal);
    console.log("Order Discount:", orderDiscountAmount);
    console.log("Net Total:", netTotal);
    console.log("Form Data:", formData);
    console.log("Order Items:", orderItems);
    console.log("Table Number:", formData.tableNumber);
    console.log(
      "Table ID before payload:",
      formData.tableNumber && /^\d+$/.test(formData.tableNumber)
        ? Number(formData.tableNumber)
        : null,
    );

    const payload = {
      branch_id: branchId,
      customer_id: formData.customerId || null,
      customer_name: formData.customerName || "",
      order_type: formData.orderType,
      seat_count: formData.seatCount ? Number(formData.seatCount) : null,
      table_id:
        formData.tableNumber && /^\d+$/.test(String(formData.tableNumber))
          ? Number(formData.tableNumber)
          : null,
      status,
      customer_note: formData.CustomerNotes,
      internal_note: formData.InternalNotes,
      items: orderItems.map((item) => ({
        menu_item_id: item.itemId,
        quantity: Number(item.quantity || 1),
        unit_price: Number(item.unitPrice || 0),
        discount: Number(item.discountAppliedPerUnit || 0),
        variant_options: item.variantOptions ?? [],
        net_total_price: Number(item.netPrice || 0),
        total_price: Number(item.totalPrice || 0),
        notes: item.customerNotes || null,
      })),
      subtotal: subtotal,
      discount_total: orderDiscountAmount,
      include_tax: canEditUnitPrice && formData.includeTax,
      tax_total: tax,
      service_charge_total: serviceCharge,
      grand_total: netTotal,
      payment_status: formData.paymentStatus || "unpaid",
      paid_total: formData.paymentStatus === "paid" ? netTotal : 0,
      balance_due: formData.paymentStatus === "paid" ? 0 : netTotal,
    };
    console.log("Payload to API:");
    console.log(JSON.stringify(payload, null, 2));

    try {
      if (isEditMode && editingOrder?.id) {
        const response = await api.put(`/orders/${editingOrder.id}`, payload);
        console.log("Update Response:", response);
        console.log("Update Response Data:", response.data);
      } else {
        const response = await api.post("/orders", payload);
        console.log("API Response:", response);
        console.log("Response Data:", response.data);
      }

      setIsEditMode(false);
      setIsItemsOnlyEdit(false);
      resetAddOrderForm();
      fetchOrders();
      fetchTables();
      setShowAddOrder(false);
    } catch (error) {
      console.error("Error saving order:", error);

      if (error.response) {
        console.log("Status:", error.response.status);
        console.log("Response Data:", error.response.data);
        console.log("Headers:", error.response.headers);
        window.alert(
          error.response.data?.message ||
          Object.values(error.response.data?.errors || {})
            .flat()
            .join("\n") ||
          "Unable to save order.",
        );
      } else if (error.request) {
        console.log("Request sent but no response:", error.request);
        window.alert("Unable to save order. Please check the server connection.");
      } else {
        console.log("Error Message:", error.message);
        window.alert("Unable to save order.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteOrder = async (row) => {
    try {
      await api.delete(`/orders/${row.id}`);
      fetchOrders();
      fetchTables();
    } catch (error) {
      console.error("Failed to delete order:", error);
    }
  };

  const handleViewOrder = async (row) => {
    try {
      const response = await api.get(`/orders/${row.id}`);
      setViewOrder(response.data.data);
      setShowViewOrder(true);
    } catch (error) {
      console.error("Error fetching order:", error);
    }
  };

  const handlePrintKOT = async (row) => {
    const printWindow = window.open("", "_blank", "width=420,height=700");
    if (!printWindow) {
      window.alert("Allow pop-ups to print the KOT.");
      return;
    }

    try {
      const response = await api.get(`/orders/${row.id}`);
      const order = response.data.data;
      const itemRows = (order.items || []).map((item) => {
        const menuItem = item.menuItem || item.menu_item;
        const name = menuItem?.name || item.name || `Item #${item.menu_item_id}`;
        const note = item.note || item.notes || item.special_instructions;
        return `<li><span class="qty">${escapeHtml(item.quantity)}×</span><span>${escapeHtml(name)}${note ? `<small>${escapeHtml(note)}</small>` : ""}</span></li>`;
      }).join("");
      const table = order.table?.table_number || order.table?.name || "—";
      const date = formatDateTime(order.ordered_at || order.created_at) || new Date().toLocaleString();
      printWindow.document.write(`<!doctype html><html><head><title>KOT ${escapeHtml(order.order_number || row.orderNo || row.id)}</title><style>
        @page{size:80mm auto;margin:5mm}*{box-sizing:border-box}body{font:14px Arial,sans-serif;color:#000;margin:0;width:100%}
        h1{text-align:center;font-size:24px;margin:0 0 12px}.meta{border-top:1px dashed #000;border-bottom:1px dashed #000;padding:8px 0;line-height:1.6}
        ul{list-style:none;padding:0;margin:10px 0}li{display:flex;gap:10px;padding:7px 0;border-bottom:1px dotted #999;font-size:16px;font-weight:700}.qty{min-width:34px}
        small{display:block;font-size:12px;font-weight:400;margin-top:4px}.note{margin-top:10px;font-weight:700}.footer{text-align:center;margin-top:14px;border-top:1px dashed #000;padding-top:8px}
      </style></head><body><h1>KITCHEN ORDER</h1><div class="meta"><b>Order:</b> ${escapeHtml(order.order_number || `#${order.id}`)}<br><b>Table:</b> ${escapeHtml(table)}<br><b>Type:</b> ${escapeHtml(formatText(order.order_type))}<br><b>Time:</b> ${escapeHtml(date)}</div><ul>${itemRows || "<li>No items</li>"}</ul>${order.customer_note ? `<div class="note">Order note: ${escapeHtml(order.customer_note)}</div>` : ""}<div class="footer">KOT</div><script>window.onload=()=>{window.print();window.onafterprint=()=>window.close()}</script></body></html>`);
      printWindow.document.close();
    } catch (error) {
      printWindow.close();
      console.error("Failed to load order for KOT:", error);
      window.alert("Unable to print the KOT for this order.");
    }
  };

  const handlePrintBill = async (row) => {
    const printWindow = window.open("", "_blank", "width=420,height=700");
    if (!printWindow) {
      window.alert("Allow pop-ups to print the bill.");
      return;
    }

    try {
      const response = await api.get(`/orders/${row.id}`);
      const order = response.data.data;
      const items = (order.items || []).map((item) => {
        const menuItem = item.menuItem || item.menu_item;
        const name = menuItem?.name || item.name || `Item #${item.menu_item_id}`;
        const quantity = Number(item.quantity || 0);
        const lineTotal = Number(item.total_price ?? Number(item.unit_price || 0) * quantity);
        return `<tr><td>${escapeHtml(name)}<small>${escapeHtml(quantity)} × ${escapeHtml(formatMoney(item.unit_price))}</small></td><td class="amount">${escapeHtml(formatMoney(lineTotal))}</td></tr>`;
      }).join("");
      const table = order.table?.table_number || order.table?.name;
      const totalRow = (label, value, strong = false) => `<div class="total${strong ? " strong" : ""}"><span>${label}</span><span>${escapeHtml(formatMoney(value))}</span></div>`;
      const paid = Number(order.paid_total ?? 0);
      const due = Number(order.balance_due ?? Number(order.grand_total || 0) - paid);
      const isBulkOrder = order.order_type === "bulk";
      const cashPayments = (order.payments || []).filter((payment) => payment.payment_method === "cash");
      const cashReceived = isBulkOrder ? 0 : cashPayments.reduce((sum, payment) => {
        try {
          const details = JSON.parse(payment.notes || "{}");
          return sum + Number(details.cash_received ?? payment.amount ?? 0);
        } catch {
          return sum + Number(payment.amount || 0);
        }
      }, 0);
      const changeGiven = cashPayments.reduce((sum, payment) => {
        try {
          return sum + Number(JSON.parse(payment.notes || "{}").change_given || 0);
        } catch {
          return sum;
        }
      }, 0);
      const paidRow = isBulkOrder ? totalRow("Paid", paid) : "";
      const cashReceivedRow = cashReceived > 0 ? totalRow("Cash received", cashReceived) : "";
      const changeGivenRow = due <= 0.001 && changeGiven > 0 ? totalRow("Change given", changeGiven) : "";
      const balanceRow = due > 0.001 ? totalRow("Balance due", due, true) : "";
      const orderDate = formatDateTime(order.ordered_at || order.created_at) || new Date().toLocaleString();
      printWindow.document.write(`<!doctype html><html><head><title>Bill ${escapeHtml(order.order_number || row.orderNo || row.id)}</title><style>
        @page{size:80mm auto;margin:5mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#000;margin:0;width:100%}
        h1{text-align:center;font-size:21px;margin:0 0 3px}.subtitle{text-align:center;margin-bottom:12px}.meta{border-top:1px dashed #000;border-bottom:1px dashed #000;padding:8px 0;line-height:1.6}
        table{width:100%;border-collapse:collapse;margin:10px 0}th{text-align:left;border-bottom:1px solid #000;padding:4px 0}td{padding:6px 0;vertical-align:top;border-bottom:1px dotted #aaa}td.amount,th.amount{text-align:right;white-space:nowrap}small{display:block;font-size:10px;margin-top:3px}.totals{border-top:1px dashed #000;padding-top:6px}.total{display:flex;justify-content:space-between;padding:3px 0}.strong{font-weight:700;font-size:14px;border-top:1px solid #000;margin-top:4px;padding-top:7px}.footer{text-align:center;border-top:1px dashed #000;margin-top:12px;padding-top:9px}
      </style></head><body><h1>${escapeHtml(order.branch?.name || "RECEIPT")}</h1><div class="subtitle">CUSTOMER BILL</div><div class="meta"><b>Order:</b> ${escapeHtml(order.order_number || `#${order.id}`)}<br>${table ? `<b>Table:</b> ${escapeHtml(table)}<br>` : ""}<b>Type:</b> ${escapeHtml(formatText(order.order_type))}<br><b>Date:</b> ${escapeHtml(orderDate)}<br><b>Customer:</b> ${escapeHtml(customerName(order.customer))}</div><table><thead><tr><th>Item</th><th class="amount">Amount</th></tr></thead><tbody>${items || "<tr><td colspan=\"2\">No items</td></tr>"}</tbody></table><div class="totals">${totalRow("Subtotal", order.subtotal ?? order.sub_total ?? 0)}${Number(order.discount_total || 0) ? totalRow("Discount", -Number(order.discount_total)) : ""}${Number(order.tax_total || 0) ? totalRow("Tax", order.tax_total) : ""}${Number(order.service_charge_total || 0) ? totalRow(order.order_type === "delivery" ? "Delivery charges" : "Service charge", order.service_charge_total) : ""}${totalRow("Total", order.grand_total, true)}${paidRow}${cashReceivedRow}${changeGivenRow}${balanceRow}</div><div class="footer">Thank you!</div><script>window.onload=()=>{window.print();window.onafterprint=()=>window.close()}</script></body></html>`);
      printWindow.document.close();
    } catch (error) {
      printWindow.close();
      console.error("Failed to load order for bill:", error);
      window.alert("Unable to print the bill for this order.");
    }
  };

  const updateOrder = async (row, updates = {}) => {
    try {
      const response = await api.get(`/orders/${row.id}`);
      const order = response.data.data;

      await api.put(`/orders/${row.id}`, {
        branch_id: order.branch_id,
        table_id: order.table_id,
        seat_count: order.seat_count,
        customer_id: order.customer_id,
        assigned_by: order.assigned_by,
        order_type: order.order_type,
        status: updates.status || order.status,
        payment_status: updates.payment_status || order.payment_status || "unpaid",
        tax_total: order.tax_total ?? 0,
        service_charge_total: order.service_charge_total ?? 0,
        include_tax: Number(order.tax_total || 0) > 0,
        customer_note: order.customer_note,
        internal_note: order.internal_note,
        ...(updates.cancellation_reason
          ? { cancellation_reason: updates.cancellation_reason }
          : {}),
        grand_total: order.grand_total,
        paid_total: updates.paid_total ?? order.paid_total ?? 0,
        balance_due: updates.balance_due ?? order.balance_due ?? 0,
      });
      fetchOrders();
      fetchTables();
    } catch (error) {
      console.error("Failed to update order:", error);
      window.alert(error.response?.data?.message || "Unable to update order.");
    }
  };

  const handleCancelOrder = async (row) => {
    if (!window.confirm(`Cancel order ${row.orderNo || ""}?`)) return;

    const reason = window.prompt("Please enter a reason for cancelling this order:");
    if (reason === null) return;

    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      window.alert("A cancellation reason is required.");
      return;
    }

    await updateOrder(row, {
      status: "cancelled",
      cancellation_reason: trimmedReason,
    });
  };

  const handlePayOrder = async (row) => {
    try {
      const response = await api.get(`/orders/${row.id}`);
      const order = response.data.data;
      const balanceDue = Math.max(
        0,
        Number(order.balance_due ?? Number(order.grand_total || 0) - Number(order.paid_total || 0)),
      );
      setPayingOrder({ ...order, balance_due: balanceDue });
      setPaymentLines([
        { payment_method: "cash", amount: balanceDue.toFixed(2), transaction_reference: "" },
      ]);
      setPaymentFormError("");
    } catch (error) {
      window.alert(error.response?.data?.message || "Unable to load this order for payment.");
    }
  };

  const submitOrderPayments = async () => {
    if (!payingOrder || isRecordingPayment) return;
    const remaining = Number(payingOrder.balance_due || 0);
    const nonCashTotal = paymentLines
      .filter((line) => line.payment_method !== "cash")
      .reduce((total, line) => total + Number(line.amount || 0), 0);
    const cashTenderTotal = paymentLines
      .filter((line) => line.payment_method === "cash")
      .reduce((total, line) => total + Number(line.amount || 0), 0);
    const cashAppliedTotal = Math.min(cashTenderTotal, Math.max(0, remaining - nonCashTotal));
    const paymentTotal = nonCashTotal + cashAppliedTotal;
    if (paymentLines.some((line) => !Number(line.amount) || Number(line.amount) <= 0)) {
      setPaymentFormError("Enter an amount greater than zero for every payment method.");
      return;
    }
    if (nonCashTotal > remaining + 0.001) {
      setPaymentFormError("Card and online payments cannot exceed the remaining balance.");
      return;
    }
    if (cashTenderTotal > 0 && cashAppliedTotal <= 0) {
      setPaymentFormError("Cash must contribute to the bill.");
      return;
    }
    if (payingOrder.order_type !== "bulk" && paymentTotal + 0.001 < remaining) {
      setPaymentFormError("Only bulk orders can be paid partially.");
      return;
    }

    setIsRecordingPayment(true);
    setPaymentFormError("");
    try {
      await api.post(`/orders/${payingOrder.id}/payments`, {
        payments: paymentLines.map((line) => ({
          payment_method: line.payment_method,
          amount: Number(line.amount),
          transaction_reference: line.transaction_reference?.trim() || null,
        })),
      });
      setPayingOrder(null);
      setPaymentLines([]);
      fetchOrders();
    } catch (error) {
      setPaymentFormError(
        error.response?.data?.message ||
        Object.values(error.response?.data?.errors || {}).flat().join(" ") ||
        "Unable to record this payment. Please try again.",
      );
    } finally {
      setIsRecordingPayment(false);
    }
  };

  const status = [
    { value: "all", label: "All Statuses" },
    { value: "draft", label: "Draft" },
    { value: "confirmed", label: "Confirmed" },
    { value: "preparing", label: "Preparing" },
    { value: "ready", label: "Ready" },
    { value: "served", label: "Served" },
    { value: "out_for_delivery", label: "Out for delivery" },
    { value: "delivered", label: "Delivered" },
    { value: "completed", label: "Completed" },
    { value: "cancelled", label: "Cancelled" },
  ];

  const orderTypes = [
    { value: "dine_in", label: "Dine In" },
    { value: "takeaway", label: "Takeaway" },
    { value: "delivery", label: "Delivery" },
    { value: "bulk", label: "Bulk" },
  ];

  // const tables = [
  //   { value: "T1", label: "Table 1" },
  //   { value: "T2", label: "Table 2" },
  //   { value: "T3", label: "Table 3" },
  // ];

  const customerTypes = [
    { value: "regular", label: "Normal Customer" },
    { value: "corporate", label: "Corporate Customer" },
    { value: "vip", label: "VIP Customer" },
  ];

  const customerStatusOptions = [
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
    { value: "suspended", label: "Suspended" },
  ];

  const customerIdTypes = [
    { value: "nic", label: "NIC" },
    { value: "passport", label: "Passport" },
  ];

  const customerDistricts = [
    { value: "Ampara", label: "Ampara" },
    { value: "Anuradhapura", label: "Anuradhapura" },
    { value: "Badulla", label: "Badulla" },
    { value: "Batticaloa", label: "Batticaloa" },
    { value: "Colombo", label: "Colombo" },
    { value: "Galle", label: "Galle" },
    { value: "Gampaha", label: "Gampaha" },
    { value: "Hambantota", label: "Hambantota" },
    { value: "Jaffna", label: "Jaffna" },
    { value: "Kalutara", label: "Kalutara" },
    { value: "Kandy", label: "Kandy" },
    { value: "Kegalle", label: "Kegalle" },
    { value: "Kilinochchi", label: "Kilinochchi" },
    { value: "Kurunegala", label: "Kurunegala" },
    { value: "Mannar", label: "Mannar" },
    { value: "Matale", label: "Matale" },
    { value: "Matara", label: "Matara" },
    { value: "Monaragala", label: "Monaragala" },
    { value: "Mullaitivu", label: "Mullaitivu" },
    { value: "Nuwara Eliya", label: "Nuwara Eliya" },
    { value: "Polonnaruwa", label: "Polonnaruwa" },
    { value: "Puttalam", label: "Puttalam" },
    { value: "Ratnapura", label: "Ratnapura" },
    { value: "Trincomalee", label: "Trincomalee" },
    { value: "Vavuniya", label: "Vavuniya" },
  ];

  const discountTypes = [
    { value: "none", label: "No Discount" },
    { value: "percent", label: "Percentage" },
    { value: "fixed", label: "Fixed Amount" },
  ];

  const columns = [
    ...(allBranches ? [{ key: "branchName", label: "Branch", sortable: true }] : []),
    { key: "orderNo", label: "Order No", sortable: true },
    { key: "customer", label: "Customer", sortable: true },
    { key: "date", label: "Date", sortable: true },
    { key: "statusChip", label: "Status" },
    { key: "payment", label: "Payment" },
    { key: "netTotal", label: "Net Total" },
    { key: "paid", label: "Paid" },
    { key: "due", label: "Due" },
  ];

  const customerFilterOptions = [
    { value: "all", label: "All Customers" },
    ...customers.map((customer) => ({
      value: String(customer.id),
      label: customer.name,
    })),
  ];

  const cashReceivedForPayment = paymentLines
    .filter((line) => line.payment_method === "cash")
    .reduce((total, line) => total + Number(line.amount || 0), 0);
  const nonCashPaymentTotal = paymentLines
    .filter((line) => line.payment_method !== "cash")
    .reduce((total, line) => total + Number(line.amount || 0), 0);
  const cashChangeForPayment = Math.max(
    0,
    cashReceivedForPayment -
      Math.min(
        cashReceivedForPayment,
        Math.max(0, Number(payingOrder?.balance_due || 0) - nonCashPaymentTotal),
      ),
  );

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-950 dark:text-[#F7F8F8]">
            Orders
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-[#8A8F98]">
            Review order status, fulfillment, and payment details.
          </p>
        </div>
        <Button
          variant="primary"
          disabled={allBranches}
          title={allBranches ? "Select a branch to create an order" : undefined}
          onClick={() => {
            setIsFormRole(true);
            setIsItemsOnlyEdit(false);
            setShowAddOrder(true);
          }}
          startIcon={
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 4v16m8-8H4"
              />
            </svg>
          }
        >
          Add Order
        </Button>
      </div>

      <Accordion
        items={[
          {
            title: "Additional Search",
            content: (
              <div className="grid w-full grid-cols-1 items-end gap-3.5 md:grid-cols-7">
                <TextField
                  floatLabel={true}
                  label="Date"
                  type="date"
                  className="md:col-span-2"
                  value={filters.date}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      date: e.target.value,
                    }))
                  }
                  fullWidth={true}
                />
                <SelectField
                  label="Status"
                  className="md:col-span-2"
                  value={filters.status}
                  options={status}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      status: e.target.value,
                    }))
                  }
                  fullWidth={true}
                />
                <SelectField
                  label="Customer"
                  className="md:col-span-2"
                  value={filters.customerId}
                  options={customerFilterOptions}
                  searchable={true}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      customerId: e.target.value,
                    }))
                  }
                  fullWidth={true}
                />
                <Button
                  variant="secondary"
                  width="100%"
                  onClick={() =>
                    setFilters({
                      date: "",
                      status: "all",
                      customerId: "all",
                    })
                  }
                >
                  Clear filters
                </Button>
              </div>
            ),
          },
        ]}
        allowMultiple={false}
        iconPosition="right"
        defaultExpanded={[]}
        variant="filled"
      />

      <div className="mt-4">
        <Table
          columns={columns}
          data={filteredOrders}
          onRowClick={(row) => handleViewOrder(row)}
          selectable={false}
          expandable={false}
          searchable={true}
          filterable={false}
          loading={isLoading}
          emptyMessage="No orders found"
          customButtons={[
            <button
              key="sort"
              type="button"
              onClick={() =>
                setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
              }
              className="flex items-center gap-2 rounded border border-slate-200 px-2.5 py-2 text-sm text-gray-900 transition-colors hover:bg-slate-50 dark:border-[#1F2226] dark:text-[#F7F8F8] dark:hover:bg-gray-700"
            >
              <svg
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12"
                />
              </svg>
              {sortDirection === "desc" ? "Newest first" : "Oldest first"}
            </button>,
          ]}
          pagination={true}
          actionsAlign="right"
          showActionsHeader={false}
          actions={(row) => [
            {
              label: "Order actions",
              render: () => (
                <ActionMenu
                  label={`Actions for ${row.orderNo || "order"}`}
                  items={[
                    { label: "View order", onClick: () => handleViewOrder(row) },
                    ...(String(row.rawStatus || "").toLowerCase() === "confirmed" ? [{ label: "Print KOT", onClick: () => handlePrintKOT(row) }] : []),
                    ...(["served", "delivered"].includes(String(row.rawStatus || "").toLowerCase()) ? [{ label: "Print Bill", onClick: () => handlePrintBill(row) }] : []),
                    ...(getNextOrderStatus(row) ? [{
                      label: getNextOrderStatus(row) === "out_for_delivery"
                        ? "Out for delivery"
                        : getNextOrderStatus(row) === "served"
                          ? "Mark as served"
                          : getNextOrderStatus(row) === "delivered"
                            ? "Delivered"
                          : getNextOrderStatus(row) === "completed"
                            ? "Complete order"
                            : `Move to ${formatText(getNextOrderStatus(row))}`,
                      onClick: () => updateOrder(row, { status: getNextOrderStatus(row) }),
                    }] : []),
                    { label: "Change items", onClick: () => handleEditOrder(row, true) },
                    {
                      label: "Cancel order",
                      variant: "danger",
                      onClick: () => handleCancelOrder(row),
                    },
                    { label: "Pay for payment", onClick: () => handlePayOrder(row) },
                  ].filter((item) => {
                    if (allBranches && !["View order", "Print KOT", "Print Bill"].includes(item.label)) return false;
                    const orderStatus = String(row.rawStatus || "").toLowerCase();
                    if (item.label === "Pay for payment" && row.rawPaymentStatus === "paid") {
                      return false;
                    }

                    if (orderStatus === "draft") {
                      return ["View order", "Change items", "Cancel order"].includes(item.label);
                    }

                    if (orderStatus === "confirmed") {
                      return ["View order", "Print KOT", "Change items", "Pay for payment", "Move to Preparing"].includes(item.label);
                    }

                    if (["served", "delivered"].includes(orderStatus)) {
                      return ["View order", "Print Bill", "Pay for payment", "Complete order"].includes(item.label);
                    }

                    if (orderStatus === "ready" && row.orderType === "delivery") {
                      return ["View order", "Print Bill", "Pay for payment", "Out for delivery"].includes(item.label);
                    }

                    if (["preparing", "ready", "out_for_delivery"].includes(orderStatus)) {
                      return ["View order", "Print Bill", "Pay for payment", "Move to Ready", "Mark as served", "Delivered"].includes(item.label);
                    }

                    if (orderStatus === "cancelled") {
                      return item.label === "View order";
                    }

                    return ["View order", "Pay for payment"].includes(item.label);
                  })}
                />
              ),
            },
            {
              icon: (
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
                    d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                  />
                </svg>
              ),
              label: "Delete",
              onClick: handleDeleteOrder,
            },
            {
              icon: (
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
                    d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                  />
                </svg>
              ),
              label: "View",
              onClick: handleViewOrder,
            },
          ].slice(0, 1)}
        />
      </div>

      <Dialog
        isOpen={showAddOrder}
        onClose={handleCloseAddOrder}
        title={isItemsOnlyEdit ? "Change Order Items" : isEditMode ? "Edit Order" : "Add Order"}
        size="large"
        primaryButtonText={
          isSubmitting
            ? "Saving..."
            : isItemsOnlyEdit
              ? "Save Item Changes"
              : isEditMode && editingOrder?.status !== "draft"
              ? "Update"
              : "Place Order"
        }
        secondaryButtonText="Cancel"
        thirdButtonText="Save Draft"
        showThirdButton={!isItemsOnlyEdit && (!isEditMode || editingOrder?.status === "draft")}
        primaryButtonDisabled={allBranches || isSubmitting}
        secondaryButtonDisabled={isSubmitting}
        thirdButtonDisabled={allBranches || isSubmitting}
        onPrimaryButtonClick={() =>
          handleSubmitOrder(
            isEditMode
              ? isItemsOnlyEdit && editingOrder?.status === "draft"
                ? "draft"
                : editingOrder?.status === "draft"
                ? "confirmed"
                : formData.status || editingOrder?.status || "confirmed"
              : "confirmed",
          )
        }
        onSecondaryButtonClick={handleCloseAddOrder}
        onThirdButtonClick={() => handleSubmitOrder("draft")}
      >
        {!isItemsOnlyEdit && <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-[#1F2226] dark:bg-[#121314]">

          <h4 className="text-sm font-semibold text-gray-900 dark:text-[#F7F8F8]">
            Order Details
          </h4>

          <div className="mt-3.5 border-t border-slate-200 pt-3.5 dark:border-[#1F2226]">
            <div className="space-y-3.5">
              {/* Row 1 */}
              <div className="grid gap-3.5 md:grid-cols-3">
                <TextField
                  floatLabel={true}
                  label="Order Date"
                  type="date"
                  value={formData.date}
                  onChange={(e) => {
                    setFormData({ ...formData, date: e.target.value });
                    setFieldError("date", "");
                  }}
                  helperText={fieldErrors.date || ""}
                  error={!!fieldErrors.date}
                />

                <SelectField
                  label="Order Type"
                  value={formData.orderType}
                  options={orderTypes}
                  onChange={(e) => {
                    const orderType = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      orderType,
                      tableNumber:
                        orderType === "dine_in" ? prev.tableNumber : "",
                      seatCount:
                        orderType === "dine_in" ? prev.seatCount : "",
                    }));
                    setFieldError("tableNumber", "");
                  }}
                />

                {formData.orderType === "dine_in" && (
                  <NumberField
                    label="Seat Count"
                    min={1}
                    max={selectedTableAvailableSeats || undefined}
                    integerOnly
                    value={formData.seatCount}
                    onChange={(event) => {
                      setFormData((current) => ({ ...current, seatCount: event.target.value }));
                      setFieldError("seatCount", "");
                    }}
                    helperText={fieldErrors.seatCount || (selectedTableForForm ? `${selectedTableAvailableSeats} seat${selectedTableAvailableSeats === 1 ? "" : "s"} available at this table.` : "Select a table to see available seats.")}
                    error={!!fieldErrors.seatCount}
                  />
                )}
              </div>
            </div>
            {/* row 2 */}
            <div className="grid gap-3.5 md:grid-cols-2 mt-3.5">
              <TextField
                label="Customer Note"
                value={formData.CustomerNotes}
                onChange={(e) => {
                  setFormData({ ...formData, CustomerNotes: e.target.value });
                  setFieldError("customerNotes", "");
                }}
                helperText={fieldErrors.customerNotes || ""}
                error={!!fieldErrors.customerNotes}
              />

              <TextField
                label="Internal Note"
                value={formData.InternalNotes}
                onChange={(e) => {
                  setFormData({ ...formData, InternalNotes: e.target.value });
                  setFieldError("internalNotes", "");
                }}
                helperText={fieldErrors.internalNotes || ""}
                error={!!fieldErrors.internalNotes}
              />
            </div>

            {/* Row 3 */}
            <div className="grid gap-3.5 md:grid-cols-[2fr_auto_1fr] mt-3.5 items-end">
              <SelectField
                label="Customer"
                //placeholder="Search Customer..."
                searchable
                value={formData.customerId || ""}
                options={customers.map((customer) => ({
                  value: customer.id,
                  label: `${customer.name}${customer.phone ? ` (${customer.phone})` : ""}`,
                }))}
                helperText={fieldErrors.customerId || ""}
                error={!!fieldErrors.customerId}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    customerId: e.target.value,
                  })
                }
              />

              <Button
                variant="secondary"
                className="h-[42px] px-3.5 whitespace-nowrap"
                onClick={() => {
                  resetAddCustomerDialogForm();
                  setShowAddCustomerDialog(true);
                }}
              >
                Add Customer
              </Button>

              {formData.orderType === "dine_in" && (
                <SelectField
                  label="Table"
                  searchable
                  value={formData.tableNumber || ""}
                  options={tables
                    .filter((table) => {
                      const availableSeats = Number(table.available_seats || 0) +
                        (editingOrder && String(editingOrder.table_id) === String(table.id) &&
                        ["confirmed", "preparing", "ready", "served"].includes(editingOrder.status)
                          ? Number(editingOrder.seat_count || 0)
                          : 0);
                      return availableSeats > 0 && ["available", "occupied"].includes(table.status);
                    })
                    .map((table) => ({
                      value: table.id,
                      label: `Table ${table.table_number} (${Number(table.available_seats || 0) +
                        (editingOrder && String(editingOrder.table_id) === String(table.id) &&
                        ["confirmed", "preparing", "ready", "served"].includes(editingOrder.status)
                          ? Number(editingOrder.seat_count || 0)
                          : 0)} seats available of ${table.capacity})`,
                    }))}
                  helperText={fieldErrors.tableNumber || ""}
                  error={!!fieldErrors.tableNumber}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      tableNumber: e.target.value,
                      seatCount: String(prev.tableNumber) === String(e.target.value)
                        ? prev.seatCount
                        : "",
                    }))
                  }
                />
              )}
            </div>
          </div>
        </div>}

        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-[#1F2226] dark:bg-[#121314]">
          <h4 className="mb-3.5 border-b border-slate-200 pb-2 text-sm font-semibold text-gray-900 dark:border-[#1F2226] dark:text-[#F7F8F8]">
            Add Menu Item
          </h4>
          <div>
            <div className="space-y-3.5">
              <SelectField
                label="Menu Item "
                value={selectedImageOptionLarge}
                options={menuItems.map((item) => ({
                  value: String(item.id),
                  label: item.name,
                  image: item.image,
                }))}
                searchable={true}
                optionImageSize="large"
                onChange={(e) => {
                  const selectedItemId = e.target.value;
                  const selectedItem = menuItems.find(
                    (item) => String(item.id) === String(selectedItemId),
                  );

                  setSelectedImageOptionLarge(selectedItemId);
                  setFormData((prev) => ({
                    ...prev,
                    menuItem: selectedItemId,
                    unitPrice:
                      selectedItem?.price !== undefined
                        ? String(selectedItem.price)
                        : "",
                  }));
                  const defaultsByGroup = (selectedItem?.variantOptions ?? []).reduce((groups, option) => {
                    const id = Number(option.variant_id);
                    groups[id] ??= { max: Number(option.max_select ?? (option.selection_type === "single" ? 1 : Number.MAX_SAFE_INTEGER)), defaults: [] };
                    if (option.is_default && groups[id].defaults.length < groups[id].max) groups[id].defaults.push(Number(option.id));
                    return groups;
                  }, {});
                  const defaultIds = Object.values(defaultsByGroup).flatMap((group) => group.defaults);
                  setSelectedVariantOptionIds(defaultIds);
                  const defaultPrice = (selectedItem?.variantOptions ?? [])
                    .filter((option) => defaultIds.includes(Number(option.id)))
                    .reduce((sum, option) => sum + Number(option.additional_price || 0), 0);
                  setFormData((prev) => ({
                    ...prev,
                    menuItem: selectedItemId,
                    unitPrice: String(Number(selectedItem?.price || 0) + defaultPrice),
                  }));
                  setFieldError("menuItem", "");
                  setFieldError("unitPrice", "");
                  setFieldError("variantOptions", "");
                }}
                helperText={fieldErrors.menuItem || ""}
                error={!!fieldErrors.menuItem}
              />

              {selectedMenuItemForForm && selectedVariantGroups.length > 0 && (
                <div className="space-y-3 rounded-lg border border-slate-200 p-3.5 dark:border-[#1F2226]">
                  {selectedVariantGroups.map((group) => {
                    const groupSelected = selectedVariantOptionIds.filter((id) =>
                      group.options.some((option) => Number(option.id) === id),
                    );
                    return (
                      <fieldset key={group.id} className="border-b border-slate-100 pb-3 last:border-0 last:pb-0 dark:border-[#1F2226]">
                        <legend className="text-sm font-semibold text-gray-900 dark:text-[#F7F8F8]">{group.name}</legend>
                        <p className="mb-2 text-xs text-gray-500 dark:text-[#8A8F98]">
                          {group.min === group.max
                            ? `Select ${group.min}${group.min === 1 ? " option" : " options"}`
                            : `Select ${group.min}–${group.max === Number.MAX_SAFE_INTEGER ? "any" : group.max} options`}
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {group.selectionType === "multiple" ? (
                            group.options.map((option) => {
                              const isSelected = groupSelected.includes(Number(option.id));
                              const isDisabled = !isSelected && groupSelected.length >= group.max;
                              const priceLabel = Number(option.additional_price || 0) > 0
                                ? `+${formatMoney(option.additional_price)}`
                                : "Included";
                              return (
                                <CheckboxField
                                  key={option.id}
                                  checked={isSelected}
                                  disabled={isDisabled}
                                  label={`${option.name} (${priceLabel})`}
                                  onChange={(event) => updateVariantSelection(group, option, event.target.checked)}
                                />
                              );
                            })
                          ) : (
                            <RadioField
                              name={`order-variant-${group.id}`}
                              value={groupSelected[0] == null ? "" : String(groupSelected[0])}
                              options={group.options.map((option) => ({
                                value: String(option.id),
                                label: `${option.name} (${Number(option.additional_price || 0) > 0 ? `+${formatMoney(option.additional_price)}` : "Included"})`,
                              }))}
                              onChange={(event) => {
                                const option = group.options.find((entry) => String(entry.id) === event.target.value);
                                if (option) updateVariantSelection(group, option, true);
                              }}
                            />
                          )}
                        </div>
                      </fieldset>
                    );
                  })}
                  {fieldErrors.variantOptions && <p className="text-xs text-red-500">{fieldErrors.variantOptions}</p>}
                </div>
              )}
              {selectedMenuItemForForm && selectedVariantGroups.length === 0 && (
                <p className="text-xs text-gray-500 dark:text-[#8A8F98]">This menu item has no selectable variants.</p>
              )}
              <div className="grid w-full gap-3.5 md:grid-cols-2">
                <TextField
                  label="Quantity"
                  type="number"
                  value={formData.quantity}
                  onChange={(e) => {
                    setFormData({ ...formData, quantity: e.target.value });
                    setFieldError("quantity", "");
                  }}
                />
                <TextField
                  label="Unit Price"
                  type="number"
                  value={formData.unitPrice}
                  disabled={!formData.menuItem || !canEditUnitPrice}
                  helperText={
                    canEditUnitPrice
                      ? ""
                      : "Only roles with access level above 70 can change the unit price."
                  }
                  onChange={(e) => {
                    if (!canEditUnitPrice) return;
                    setFormData({ ...formData, unitPrice: e.target.value });
                    setFieldError("unitPrice", "");
                  }}
                />
                <SelectField
                  label="Item Discount Type"
                  value={formData.discountType}
                  options={discountTypes}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      discountType: e.target.value,
                    })
                  }
                />
                <TextField
                  label="Item Discount Amount"
                  type="number"
                  value={formData.discount}
                  onChange={(e) =>
                    setFormData({ ...formData, discount: e.target.value })
                  }
                />
                <div className="flex items-end justify-end md:col-span-2">
                  {editingOrderItemId && (
                    <Button variant="secondary" onClick={handleCancelOrderItemEdit}>
                      Cancel Edit
                    </Button>
                  )}
                  <Button variant="primary" onClick={handleAddOrderItem}>
                    {editingOrderItemId ? "Update Item" : "Add"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-[#1F2226] dark:bg-[#121314]">
            <div className="mb-3 flex items-center justify-between gap-2.5">
              <div>
                <h4 className="text-sm font-semibold text-gray-900 dark:text-[#F7F8F8]">
                  Order Items
                </h4>
                <p className="text-xs text-gray-500 dark:text-[#8A8F98]">
                  Added items appear here instantly.
                </p>
              </div>
              <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:bg-[#121314] dark:text-[#D0D6E0]">
                {orderItems.length} item
                {orderItems.length === 1 ? "" : "s"}
              </span>
            </div>

            {orderItems.length === 0 ? (
              <div className="rounded border border-dashed border-slate-200 px-3.5 py-5 text-center text-sm text-gray-500 dark:border-[#1F2226] dark:text-[#8A8F98]">
                No menu items added yet.
              </div>
            ) : (
              <Table
                columns={[
                  { key: "item", label: "Item" },
                  { key: "quantity", label: "Quantity" },
                  { key: "unitPrice", label: "Unit Price" },
                  { key: "totalPrice", label: "Total Price" },
                  { key: "discount", label: "Discount / Unit" },
                  { key: "netPrice", label: "Net Price" },
                ]}
                data={orderItems.map((item) => ({
                  id: item.id,
                  item: (
                    <div className="flex items-center gap-2.5">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.name}
                          className="h-10 w-10 rounded-lg object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-amber-300 to-orange-500 text-xs font-bold text-white">
                          {item.name?.slice(0, 2)?.toUpperCase() || "IT"}
                        </div>
                      )}
                      <span className="font-semibold">{item.name}</span>
                      {item.variantLabel && <span className="text-xs text-gray-500 dark:text-[#8A8F98]">{item.variantLabel}</span>}
                    </div>
                  ),
                  quantity: item.quantity,
                  unitPrice: formatMoney(item.unitPrice),
                  totalPrice: formatMoney(item.totalPrice),
                  discount: formatMoney(item.discountAppliedPerUnit),
                  netPrice: formatMoney(item.netPrice),
                }))}
                pagination={false}
                actionsAlign="right"
                actions={() => [
                  {
                    label: "Edit item",
                    onClick: (item) => handleEditOrderItem(item.id),
                    icon: (
                      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
                      </svg>
                    ),
                  },
                  {
                    label: "Remove item",
                    onClick: (item) => handleRemoveOrderItem(item.id),
                    icon: (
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
                          d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                        />
                      </svg>
                    ),
                  },
                ]}
              />
            )}
        </div>
        {!isItemsOnlyEdit && <>
        <div className="mt-4 grid gap-3.5 md:grid-cols-2">
          <TextField
            label={formData.orderType === "delivery" ? "Delivery charges" : "Service charge"}
            type="number"
            min="0"
            value={formData.serviceCharge}
            disabled={!canEditUnitPrice}
            helperText={
              canEditUnitPrice
                ? ""
                : `Only roles with access level above 70 can change ${formData.orderType === "delivery" ? "delivery charges" : "service charge"}.`
            }
            onChange={(e) =>
              canEditUnitPrice &&
              setFormData({ ...formData, serviceCharge: e.target.value })
            }
          />
          <CheckboxField
            label="Include the tax"
            checked={formData.includeTax}
            disabled={!canEditUnitPrice}
            helperText={
              canEditUnitPrice
                ? ""
                : "Only roles with access level above 70 can include the tax."
            }
            onChange={(e) =>
              canEditUnitPrice &&
              setFormData({ ...formData, includeTax: e.target.checked })
            }
          />
        </div>
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-[#1F2226] dark:bg-[#121314]">

            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 text-sm dark:border-[#1F2226]">
              <span className="font-medium text-gray-700 dark:text-[#D0D6E0]">
                Order Items Total
              </span>
              <span className="font-semibold text-gray-900 dark:text-[#F7F8F8]">
                {formatMoney(orderItemsTotal)}
              </span>
            </div>

            <div className="mt-4 border-t border-slate-200 pt-3.5 dark:border-[#1F2226]">
              <div className="mb-3">
                <h4 className="text-sm font-semibold text-gray-900 dark:text-[#F7F8F8]">
                  Apply Order Discount
                </h4>
              </div>

              <div className="grid w-full gap-3.5 md:grid-cols-2">
                <SelectField
                  label="Discount Type"
                  value={formData.overallDiscountType}
                  options={discountTypes}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      overallDiscountType: e.target.value,
                    })
                  }
                />
                <TextField
                  label="Discount Amount"
                  type="number"
                  value={formData.overallDiscountAmount}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      overallDiscountAmount: e.target.value,
                    })
                  }
                />
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3 text-sm dark:border-[#1F2226]">
                <span className="font-medium text-gray-700 dark:text-[#D0D6E0]">
                  Net Total
                </span>
                <span className="font-semibold text-gray-900 dark:text-[#F7F8F8]">
                  {formatMoney(orderNetTotal)}
                </span>
              </div>
            </div>
        </div>
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-[#1F2226] dark:bg-[#121314]">
          <h4 className="mb-3 text-sm font-semibold text-gray-900 dark:text-[#F7F8F8]">
            Order Summary
          </h4>
          <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-[#1F2226] dark:bg-[#121314]">
            <div className="divide-y divide-slate-200 dark:divide-[#1F2226]">
              <div className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                <span className="text-gray-700 dark:text-[#D0D6E0]">Sub total</span>
                <span className="font-medium text-gray-900 dark:text-[#F7F8F8]">
                  {formatMoney(itemsSubtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                <span className="text-gray-700 dark:text-[#D0D6E0]">Order discount</span>
                <span className="font-medium text-gray-900 dark:text-[#F7F8F8]">
                  {formatMoney(overallDiscountAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                <span className="text-gray-700 dark:text-[#D0D6E0]">Total discount</span>
                <span className="font-medium text-gray-900 dark:text-[#F7F8F8]">
                  {formatMoney(totalDiscountAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                <span className="text-gray-700 dark:text-[#D0D6E0]">VAT</span>
                <span className="font-medium text-gray-900 dark:text-[#F7F8F8]">
                  {formatMoney(orderTaxAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                <span className="text-gray-700 dark:text-[#D0D6E0]">{formData.orderType === "delivery" ? "Delivery charges" : "Service charge"}</span>
                <span className="font-medium text-gray-900 dark:text-[#F7F8F8]">
                  {formatMoney(serviceChargeAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between bg-slate-50 px-3.5 py-3 text-sm dark:bg-[#161719]">
                <span className="font-semibold text-gray-900 dark:text-[#F7F8F8]">Bill total</span>
                <span className="font-bold text-gray-900 dark:text-[#F7F8F8]">
                  {formatMoney(orderNetTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>
        </>}

      </Dialog>

      <Dialog
        isOpen={!!payingOrder}
        onClose={() => !isRecordingPayment && setPayingOrder(null)}
        title="Record Payment"
        size="medium"
        primaryButtonText={isRecordingPayment ? "Recording..." : "Record Payment"}
        primaryButtonDisabled={isRecordingPayment || paymentLines.length === 0}
        secondaryButtonDisabled={isRecordingPayment}
        onPrimaryButtonClick={submitOrderPayments}
        onSecondaryButtonClick={() => setPayingOrder(null)}
      >
        {payingOrder && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-[#27292D]">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-[#8A8F98]">Order</p>
                <p className="mt-1 font-semibold text-slate-900 dark:text-[#F7F8F8]">{payingOrder.order_number}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500 dark:text-[#8A8F98]">Remaining balance</p>
                <p className="text-lg font-bold tabular-nums text-indigo-700 dark:text-[#B7BEFF]">{formatMoney(payingOrder.balance_due)}</p>
              </div>
            </div>

            <div className="space-y-3">
              {paymentLines.map((line, index) => (
                <div key={index} className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-[#27292D]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800 dark:text-[#F7F8F8]">Payment {index + 1}</p>
                    {paymentLines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setPaymentLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}
                        className="text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400"
                      >Remove</button>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <SelectField
                      label="Payment method"
                      required
                      value={line.payment_method}
                      options={[
                        { value: "cash", label: "Cash" },
                        { value: "card", label: "Card" },
                        { value: "online", label: "Online" },
                      ]}
                      onChange={(event) => setPaymentLines((current) => current.map((entry, lineIndex) => lineIndex === index ? { ...entry, payment_method: event.target.value } : entry))}
                    />
                    <NumberField
                      label={line.payment_method === "cash" ? "Cash received" : "Amount"}
                      required
                      min={0.01}
                      max={line.payment_method === "cash" ? undefined : Number(payingOrder.balance_due || 0)}
                      decimals={2}
                      value={line.amount}
                      onChange={(event) => setPaymentLines((current) => current.map((entry, lineIndex) => lineIndex === index ? { ...entry, amount: event.target.value } : entry))}
                    />
                  </div>
                  {line.payment_method === "cash" && <div className="space-y-1"><p className="text-xs text-slate-500">Suggested cash amounts</p><div className="flex flex-wrap gap-2">{cashAmountSuggestions(Math.max(0, Number(payingOrder.balance_due || 0) - paymentLines.filter((entry, lineIndex) => entry.payment_method !== "cash" || lineIndex !== index).reduce((sum, entry) => sum + Number(entry.amount || 0), 0))).map((amount) => <button key={amount} type="button" onClick={() => setPaymentLines((current) => current.map((entry, lineIndex) => lineIndex === index ? { ...entry, amount: amount.toFixed(2) } : entry))} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium hover:border-indigo-500 hover:bg-indigo-50 dark:border-[#383B40] dark:hover:bg-[#25283B]">{formatMoney(amount)}</button>)}</div></div>}
                  {(line.payment_method === "card" || line.payment_method === "online") && (
                    <TextField
                      label="Transaction reference (optional)"
                      value={line.transaction_reference}
                      onChange={(event) => setPaymentLines((current) => current.map((entry, lineIndex) => lineIndex === index ? { ...entry, transaction_reference: event.target.value } : entry))}
                    />
                  )}
                </div>
              ))}
            </div>

            <Button
              variant="secondary"
              onClick={() => setPaymentLines((current) => [...current, { payment_method: "card", amount: "", transaction_reference: "" }])}
            >Add another payment method</Button>

            <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-sm dark:border-[#27292D]">
              <span className="text-slate-600 dark:text-[#D0D6E0]">Amount applied to bill</span>
              <span className="font-semibold tabular-nums text-slate-900 dark:text-[#F7F8F8]">
                {formatMoney(
                  paymentLines.filter((line) => line.payment_method !== "cash").reduce((total, line) => total + Number(line.amount || 0), 0)
                  + Math.min(
                    paymentLines.filter((line) => line.payment_method === "cash").reduce((total, line) => total + Number(line.amount || 0), 0),
                    Math.max(0, Number(payingOrder.balance_due || 0) - paymentLines.filter((line) => line.payment_method !== "cash").reduce((total, line) => total + Number(line.amount || 0), 0)),
                  ),
                )}
              </span>
            </div>
            {paymentLines.some((line) => line.payment_method === "cash") && (
              <div className="flex items-center justify-between text-sm text-emerald-700">
                <span>Change given</span>
                <span>{formatMoney(cashChangeForPayment)}</span>
              </div>
            )}
            {paymentFormError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">{paymentFormError}</p>}
          </div>
        )}
      </Dialog>

      <Dialog
        isOpen={showAddCustomerDialog}
        onClose={() => {
          resetAddCustomerDialogForm();
          setShowAddCustomerDialog(false);
        }}
        title="Add Customer"
        size="large"
        primaryButtonText={isCustomerSubmitting ? "Saving..." : "Save"}
        secondaryButtonText="Cancel"
        primaryButtonDisabled={isCustomerSubmitting}
        secondaryButtonDisabled={isCustomerSubmitting}
        onPrimaryButtonClick={handleSubmitCustomerDialog}
        onSecondaryButtonClick={() => {
          resetAddCustomerDialogForm();
          setShowAddCustomerDialog(false);
        }}
      >
        <Accordion
          items={[
            {
              title: "Basic Information",
              content: (
                <div className="grid w-full grid-cols-2 gap-3.5 pb-4">
                  <SelectField
                    label="Customer Type"
                    value={customerDialogData.customer_type}
                    options={customerTypes}
                    onChange={(e) => {
                      setCustomerDialogData({
                        ...customerDialogData,
                        customer_type: e.target.value,
                      });
                      setCustomerDialogErrors((prev) => ({
                        ...prev,
                        customer_type: "",
                      }));
                    }}
                    helperText={customerDialogErrors.customer_type || ""}
                    error={!!customerDialogErrors.customer_type}
                  />
                  <SelectField
                    label="Status"
                    value={customerDialogData.statusOption}
                    options={customerStatusOptions}
                    onChange={(e) =>
                      setCustomerDialogData({
                        ...customerDialogData,
                        statusOption: e.target.value,
                      })
                    }
                    fullWidth={true}
                  />
                </div>
              ),
            },
            {
              title: "Personal Information",
              content: (
                <div className="grid w-full grid-cols-2 gap-3.5 pb-4">
                  <TextField
                    required
                    label="First Name"
                    value={customerDialogData.first_name}
                    onChange={(e) => {
                      setCustomerDialogData({
                        ...customerDialogData,
                        first_name: e.target.value,
                      });
                      setCustomerDialogErrors((prev) => ({
                        ...prev,
                        first_name: "",
                      }));
                    }}
                    helperText={customerDialogErrors.first_name || ""}
                    error={!!customerDialogErrors.first_name}
                  />
                  <TextField
                    required
                    label="Last Name"
                    value={customerDialogData.last_name}
                    onChange={(e) => {
                      setCustomerDialogData({
                        ...customerDialogData,
                        last_name: e.target.value,
                      });
                      setCustomerDialogErrors((prev) => ({
                        ...prev,
                        last_name: "",
                      }));
                    }}
                    helperText={customerDialogErrors.last_name || ""}
                    error={!!customerDialogErrors.last_name}
                  />
                  <SelectField
                    label="ID Type"
                    value={customerDialogData.id_type}
                    options={customerIdTypes}
                    onChange={(e) => {
                      setCustomerDialogData({
                        ...customerDialogData,
                        id_type: e.target.value,
                      });
                      setCustomerDialogErrors((prev) => ({
                        ...prev,
                        id_type: "",
                      }));
                    }}
                    helperText={customerDialogErrors.id_type || ""}
                    error={!!customerDialogErrors.id_type}
                  />
                  <TextField
                    label="ID Number"
                    value={customerDialogData.id_number}
                    onChange={(e) => {
                      setCustomerDialogData({
                        ...customerDialogData,
                        id_number: e.target.value,
                      });
                      setCustomerDialogErrors((prev) => ({
                        ...prev,
                        id_number: "",
                      }));
                    }}
                    helperText={customerDialogErrors.id_number || ""}
                    error={!!customerDialogErrors.id_number}
                  />
                  <TextField
                    required
                    fullWidth={true}
                    label="Email"
                    type="email"
                    value={customerDialogData.email}
                    onChange={(e) => {
                      setCustomerDialogData({
                        ...customerDialogData,
                        email: e.target.value,
                      });
                      setCustomerDialogErrors((prev) => ({
                        ...prev,
                        email: "",
                      }));
                    }}
                    helperText={customerDialogErrors.email || ""}
                    error={!!customerDialogErrors.email}
                  />
                  <PhoneField
                    required
                    label="Phone Number"
                    defaultCode="+94"
                    value={customerDialogData.phone}
                    onChange={(value) => {
                      setCustomerDialogData({
                        ...customerDialogData,
                        phone: value,
                      });
                      setCustomerDialogErrors((prev) => ({
                        ...prev,
                        phone: "",
                      }));
                    }}
                    fullWidth
                    helperText={customerDialogErrors.phone || ""}
                    error={!!customerDialogErrors.phone}
                  />
                  <PhoneField
                    required
                    label="Whatsapp Number"
                    defaultCode="+94"
                    disabled={isDisabledWhatsapp}
                    value={customerDialogData.whatsapp}
                    onChange={(value) => {
                      setCustomerDialogData({
                        ...customerDialogData,
                        whatsapp: value,
                      });
                      setCustomerDialogErrors((prev) => ({
                        ...prev,
                        whatsapp: "",
                      }));
                    }}
                    fullWidth
                    helperText={customerDialogErrors.whatsapp || ""}
                    error={!!customerDialogErrors.whatsapp}
                  />
                  <CheckboxField
                    label="Same as Phone Number"
                    checked={isSameAsPhone}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setIsSameAsPhone(true);
                        setCustomerDialogData({
                          ...customerDialogData,
                          whatsapp: customerDialogData.phone,
                        });
                        setIsDisabledWhatsapp(true);
                      } else {
                        setIsSameAsPhone(false);
                        setIsDisabledWhatsapp(false);
                      }
                    }}
                  />
                </div>
              ),
            },
            {
              title: "Address",
              content: (
                <div className="space-y-3.5">
                  <TextField
                    label="Address Line 1"
                    value={customerDialogData.address_line1}
                    onChange={(e) => {
                      setCustomerDialogData({
                        ...customerDialogData,
                        address_line1: e.target.value,
                      });
                    }}
                    rows={1}
                    className="mb-4"
                    resize="vertical"
                    maxLength={50}
                  />
                  <TextField
                    label="Address Line 2"
                    value={customerDialogData.address_line2}
                    onChange={(e) => {
                      setCustomerDialogData({
                        ...customerDialogData,
                        address_line2: e.target.value,
                      });
                    }}
                    rows={1}
                    className="mb-4"
                    resize="vertical"
                    maxLength={50}
                  />
                  <div className="grid w-full grid-cols-2 gap-3.5 pb-4">
                    <TextField
                      label="City"
                      value={customerDialogData.city}
                      onChange={(e) => {
                        setCustomerDialogData({
                          ...customerDialogData,
                          city: e.target.value,
                        });
                      }}
                    />
                    <TextField
                      label="State"
                      value={customerDialogData.state}
                      onChange={(e) => {
                        setCustomerDialogData({
                          ...customerDialogData,
                          state: e.target.value,
                        });
                      }}
                    />
                    <SelectField
                      label="District"
                      value={customerDialogData.district}
                      options={customerDistricts}
                      onChange={(e) => {
                        setCustomerDialogData({
                          ...customerDialogData,
                          district: e.target.value,
                        });
                      }}
                    />
                    <TextField
                      label="Postal Code"
                      value={customerDialogData.postal_code}
                      onChange={(e) => {
                        setCustomerDialogData({
                          ...customerDialogData,
                          postal_code: e.target.value,
                        });
                      }}
                    />
                  </div>
                </div>
              ),
            },
          ]}
          allowMultiple={true}
          iconPosition="right"
          defaultExpanded={[0, 1, 2]}
          variant="filled"
        />
      </Dialog>

      <Dialog
        isOpen={showViewOrder}
        onClose={() => setShowViewOrder(false)}
        title="Order Details"
        size="large"
        showFooter={viewOrder?.status === "draft"}
        primaryButtonText="Continue Draft"
        secondaryButtonText="Delete Draft"
        onPrimaryButtonClick={async () => {
          setShowViewOrder(false);
          await handleEditOrder(viewOrder);
        }}
        onSecondaryButtonClick={async () => {
          if (!window.confirm("Cancel and delete this draft order?")) return;

          try {
            await api.delete(`/orders/${viewOrder.id}`);
            setShowViewOrder(false);
            setViewOrder(null);
            fetchOrders();
          } catch (error) {
            console.error("Failed to delete draft order:", error);
            window.alert(
              error.response?.data?.message ||
              "Unable to cancel draft order.",
            );
          }
        }}
      >
        {viewOrder && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-3 dark:border-[#27292D]">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-[#8A8F98]">Order</p>
                <h3 className="mt-1 text-lg font-semibold text-slate-950 dark:text-[#F7F8F8]">{viewOrder.order_number || `#${viewOrder.id}`}</h3>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-[#D0D6E0]">{customerName(viewOrder.customer)} <span className="px-1 text-slate-400">·</span> {viewOrder.branch?.name || "No branch"}</p>
              </div>
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-[#1D2034] dark:text-[#B7BEFF]">{formatText(viewOrder.status)}</span>
            </div>

            {getOrderLifecycleSteps(viewOrder).findIndex((step) => step.status === String(viewOrder.status || "").toLowerCase()) >= 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#1F2226] dark:bg-[#121314]">
                <Stepper
                  steps={getOrderLifecycleSteps(viewOrder).map((step) => ({
                    ...step,
                    label: (
                      <span className="inline-flex max-w-full items-baseline gap-1">
                        <span>{step.label}</span>
                        <span className="text-[9px] font-normal text-slate-500 dark:text-[#8A8F98]">
                          {formatDateTime(viewOrder[step.timestampField]) || "—"}
                        </span>
                      </span>
                    ),
                  }))}
                  activeStep={getOrderLifecycleSteps(viewOrder).findIndex((step) => step.status === String(viewOrder.status || "").toLowerCase())}
                  variant="default"
                  compact
                  clickable={false}
                />
              </div>
            )}

            <Accordion
              allowMultiple
              iconPosition="right"
              defaultExpanded={[0, 1, 2]}
              variant="outlined"
              items={[
                {
                  title: <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1"><span>Items</span><span className="text-xs font-normal text-slate-500 dark:text-[#8A8F98]">{viewOrder.items?.length || 0} line items <span className="px-1">·</span> {formatMoney(viewOrder.grand_total)}</span></div>,
                  content: (
                    <Table
                      columns={[
                        { key: "item", label: "Item" },
                        { key: "quantity", label: "Qty" },
                        { key: "unitPrice", label: "Unit Price" },
                        { key: "itemDiscount", label: "Discount" },
                        { key: "netPrice", label: "Line Total" },
                      ]}
                      data={(viewOrder.items || []).map((item) => {
                        const unitPrice = Number(item.unit_price || 0);
                        const quantity = Number(item.quantity || 0);
                        const discount = Number(item.discount || 0) * quantity;
                        const menuItem = item.menuItem || item.menu_item;
                        const imagePath = menuItem?.images?.find((image) => image.is_primary)?.image_path
                          || menuItem?.images?.[0]?.image_path
                          || menuItem?.image_path
                          || menuItem?.image;
                        const itemName = menuItem?.name || item.name || `Item #${item.menu_item_id}`;
                        return {
                          id: item.id,
                          item: (
                            <div className="flex min-w-44 items-center gap-3">
                              <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-slate-100 dark:bg-[#1B1D20]">
                                {imagePath && (
                                  <img
                                    src={storageUrl(imagePath)}
                                    alt={itemName}
                                    className="h-full w-full object-cover"
                                    onError={(event) => {
                                      event.currentTarget.classList.add("hidden");
                                      event.currentTarget.nextElementSibling.classList.remove("hidden");
                                    }}
                                  />
                                )}
                                <div className={`absolute inset-0 flex items-center justify-center text-slate-400 dark:text-[#8A8F98] ${imagePath ? "hidden" : ""}`}>
                                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-5 w-5" aria-hidden="true">
                                    <rect x="3" y="4" width="18" height="16" rx="2" />
                                    <circle cx="8.5" cy="9" r="1.5" />
                                    <path d="m21 15-5-5L5 20" />
                                  </svg>
                                </div>
                              </div>
                              <span className="font-medium">{itemName}</span>
                            </div>
                          ),
                          quantity,
                          unitPrice: formatMoney(unitPrice),
                          itemDiscount: formatMoney(discount),
                          netPrice: formatMoney(Number(item.total_price || 0) - discount),
                        };
                      })}
                      pagination={false}
                      actionsAlign="right"
                    />
                  ),
                },
                {
                  title: "Order information",
                  content: (
                    <dl className="divide-y divide-slate-100 dark:divide-[#27292D]">
                      {[
                        ["Order type", formatText(viewOrder.order_type)],
                        ["Table", viewOrder.table?.table_number || viewOrder.table?.name],
                        ["Seats", viewOrder.seat_count],
                        ["Placed at", formatDate(viewOrder.ordered_at || viewOrder.created_at)],
                        ...(viewOrder.status === "confirmed" ? [["Confirmed at", formatDate(viewOrder.confirm_at || viewOrder.confirmed_at)]] : []),
                        ...(viewOrder.status === "completed" ? [["Completed at", formatDate(viewOrder.completed_at)]] : []),
                        ...(viewOrder.status === "out_for_delivery" ? [["Out for delivery at", formatDate(viewOrder.out_for_delivery_at)]] : []),
                        ...(viewOrder.status === "delivered" ? [["Delivered at", formatDate(viewOrder.delivered_at)]] : []),
                        ...(viewOrder.status === "cancelled" ? [["Cancelled at", formatDate(viewOrder.cancellation_at || viewOrder.cancelled_at)], ["Cancellation reason", viewOrder.cancellation_reason]] : []),
                        ["Customer note", viewOrder.customer_note],
                        ["Internal note", viewOrder.internal_note],
                      ].filter(([, value]) => value !== null && value !== undefined && value !== "").map(([label, value]) => (
                        <div key={label} className="grid gap-1 py-2.5 sm:grid-cols-[10rem_1fr] sm:gap-4">
                          <dt className="text-xs font-medium text-slate-500 dark:text-[#8A8F98]">{label}</dt>
                          <dd className="break-words text-sm text-slate-900 dark:text-[#F7F8F8]">{value || "—"}</dd>
                        </div>
                      ))}
                    </dl>
                  ),
                },
                {
                  title: <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1"><span>Payment</span><span className="text-xs font-normal text-slate-500 dark:text-[#8A8F98]">{formatText(viewOrder.payment_status || "unpaid")} <span className="px-1">·</span> Balance due {formatMoney(viewOrder.balance_due)}</span></div>,
                  content: (
                    <div>
                      <dl className="divide-y divide-slate-100 dark:divide-[#27292D]">
                        {[
                          ["Subtotal", formatMoney(viewOrder.subtotal ?? viewOrder.sub_total)],
                          ["Discounts", formatMoney(viewOrder.discount_total)],
                          ["Tax", formatMoney(viewOrder.tax_total)],
                          [viewOrder.order_type === "delivery" ? "Delivery charges" : "Service charge", formatMoney(viewOrder.service_charge_total)],
                          ["Paid", formatMoney(viewOrder.paid_total)],
                          ["Balance due", formatMoney(viewOrder.balance_due)],
                        ].map(([label, value]) => (
                          <div key={label} className="flex items-center justify-between gap-4 py-2.5">
                            <dt className="text-sm text-slate-600 dark:text-[#D0D6E0]">{label}</dt>
                            <dd className="text-sm font-medium tabular-nums text-slate-900 dark:text-[#F7F8F8]">{value}</dd>
                          </div>
                        ))}
                      </dl>
                      <div className="mt-3 flex items-center justify-between gap-4 border-t-2 border-slate-200 pt-3 dark:border-[#41444A]">
                        <span className="font-semibold text-slate-900 dark:text-[#F7F8F8]">Grand total</span>
                        <span className="text-xl font-bold tabular-nums text-indigo-700 dark:text-[#B7BEFF]">{formatMoney(viewOrder.grand_total)}</span>
                      </div>
                      {viewOrder.payments?.length > 0 && (
                        <div className="mt-4 border-t border-slate-200 pt-3 dark:border-[#27292D]">
                          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#8A8F98]">Recorded payments</h4>
                          <dl className="divide-y divide-slate-100 dark:divide-[#27292D]">
                            {viewOrder.payments.map((payment) => (
                              <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                                <div>
                                  <dt className="text-sm font-medium text-slate-900 dark:text-[#F7F8F8]">{formatText(payment.payment_method)}</dt>
                                  {payment.transaction_reference && <dd className="text-xs text-slate-500 dark:text-[#8A8F98]">Ref: {payment.transaction_reference}</dd>}
                                </div>
                                <dd className="text-sm font-semibold tabular-nums text-slate-900 dark:text-[#F7F8F8]">{formatMoney(payment.amount)}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          </div>
        )}
      </Dialog>
    </div>
  );
};

export default Orders;
