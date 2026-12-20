import { BrowserRouter, Routes, Route } from "react-router-dom";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { ThemeProvider } from "./context/ThemeContext";
import { DashboardLayout } from "./layouts/dashboardLayout";
import { Dashboard } from "./pages/dashboard";
import { Components } from "./pages/components";
import { Login } from "./pages/Login";
import { Users } from "./pages/Users";
import { Customers } from "./pages/Customers";
import { Orders } from "./pages/Orders/Orders";
import { Payments } from "./pages/Orders/Payments";
import { Menus } from "./pages/Menu/Menus";
import { MenuItems } from "./pages/Menu/MenuItems";
import { MenuCategories } from "./pages/Menu/MenuCategories";
import { RawMaterials } from "./pages/Menu/RawMaterials";
import { Units } from "./pages/Menu/Units";
import { Recipes } from "./pages/Menu/Recipes";
import { Variants } from "./pages/Menu/Variants";
import { CashierBilling } from "./pages/CashierBilling";
import { POSNewOrder } from "./pages/WaiterOrdering";
import { POSTerminal } from "./pages/POSTerminal";
import { NotFound } from "./pages/NotFound";
import { Roles } from "./pages/Roles";
import { Branches } from "./pages/Branches";
import { Tables } from "./pages/Tables";
import { KitchenDisplay } from "./pages/KitchenDisplay";
import { Suppliers } from "./pages/Suppliers";
import { Inventory } from "./pages/Menu/Inventory";
import { GoodsReceivedNotes } from "./pages/Menu/GoodsReceivedNotes";
import { ReportsHome } from "./pages/Reports/ReportsHome";
import { SalesReport } from "./pages/Reports/SalesReport";
import { PaymentsReport } from "./pages/Reports/PaymentsReport";
import { MenuPerformanceReport } from "./pages/Reports/MenuPerformanceReport";
import { CustomersReport } from "./pages/Reports/CustomersReport";
import { InventoryReport } from "./pages/Reports/InventoryReport";
import { OperationsReport } from "./pages/Reports/OperationsReport";
import { BranchReport } from "./pages/Reports/BranchReport";
import { StaffReport } from "./pages/Reports/StaffReport";
import { SuppliersReport } from "./pages/Reports/SuppliersReport";
import { OrdersReport } from "./pages/Reports/OrdersReport";

function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Routes>
          {/* <Route path="/" element={<Login />} /> */}
          <Route path="/" element={<Login />} />
          <Route
            path="/pos"
            element={
              <ProtectedRoute>
                <POSTerminal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pos/new-order"
            element={
              <ProtectedRoute>
                <POSNewOrder />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pos/billing"
            element={
              <ProtectedRoute>
                <CashierBilling />
              </ProtectedRoute>
            }
          />
          <Route
            path="/kitchen-display"
            element={
              <ProtectedRoute>
                <KitchenDisplay />
              </ProtectedRoute>
            }
          />
          <Route
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/users" element={<Users />} />
            <Route path="/customers" element={<Customers />} />
            <Route path="/suppliers" element={<Suppliers />} />
            <Route path="/reports" element={<ReportsHome />} />
            <Route path="/reports/orders" element={<OrdersReport />} />
            <Route path="/reports/sales" element={<SalesReport />} />
            <Route path="/reports/payments" element={<PaymentsReport />} />
            <Route path="/reports/menu-performance" element={<MenuPerformanceReport />} />
            <Route path="/reports/customers" element={<CustomersReport />} />
            <Route path="/reports/inventory" element={<InventoryReport />} />
            <Route path="/reports/operations" element={<OperationsReport />} />
            <Route path="/reports/branches" element={<BranchReport />} />
            <Route path="/reports/staff" element={<StaffReport />} />
            <Route path="/reports/suppliers" element={<SuppliersReport />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/components" element={<Components />} />
            <Route path="/orders" element={<Orders />} />
            <Route path="/Orders/Orders" element={<Orders />} />
            <Route path="/orders/orders" element={<Orders />} />
            <Route path="/Orders/Payments" element={<Payments />} />
            <Route path="/orders/payments" element={<Payments />} />
            <Route path="/menu/menus" element={<Menus />} />
            <Route path="/menu/menu-items" element={<MenuItems />} />
            <Route path="/menu/variants" element={<Variants />} />
            <Route path="/menu/menu-categories" element={<MenuCategories />} />
            <Route path="/settings/roles" element={<Roles />} />
            <Route path="/roles" element={<Roles />} />
            <Route path="/settings/branches" element={<Branches />} />
            <Route path="/settings/tables" element={<Tables />} />
            <Route path="/tables" element={<Tables />} />
            <Route path="/branches" element={<Branches />} />
            <Route path="/menu/recipes" element={<Recipes />} />
            <Route path="/raw-materials/materials" element={<RawMaterials />} />
            <Route path="/raw-materials/inventory" element={<Inventory />} />
            <Route path="/raw-materials/grn" element={<GoodsReceivedNotes />} />
            <Route path="/raw-materials/units" element={<Units />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
