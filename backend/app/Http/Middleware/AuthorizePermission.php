<?php

namespace App\Http\Middleware;

use App\Support\PermissionCatalog;
use App\Models\Branch;
use App\Models\Order;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AuthorizePermission
{
    public function handle(Request $request, Closure $next): Response
    {
        $permission = $this->permissionFor($request);
        $user = $request->user();

        if (PermissionCatalog::isAdmin($user)) {
            $context = $request->header('X-Branch-Context', 'all');

            if ($context === 'all') {
                if (!in_array('branch_context.view_all', PermissionCatalog::forUser($user), true)) {
                    return response()->json(['success' => false, 'message' => 'All-branch access is not permitted.'], 403);
                }
            } elseif (ctype_digit((string) $context) && Branch::whereKey((int) $context)->exists()) {
                if (!in_array('branch_context.select_branch', PermissionCatalog::forUser($user), true)) {
                    return response()->json(['success' => false, 'message' => 'Branch selection is not permitted.'], 403);
                }
                $request->merge(['branch_id' => (int) $context]);
            } else {
                return response()->json(['success' => false, 'message' => 'Invalid branch context.'], 422);
            }

            $request->attributes->set('branch_context', $context);

            if ($context === 'all' && in_array($request->method(), ['POST', 'PUT', 'PATCH', 'DELETE'], true)
                && preg_match('#^(api/)?(orders|inventory|goods-received-notes)(/|$)#', ltrim($request->path(), '/'))) {
                return response()->json(['success' => false, 'message' => 'Select one branch before making this change.'], 422);
            }

            $routeOrderId = $request->route('order');
            if ($routeOrderId !== null && $context !== 'all') {
                $orderId = $routeOrderId instanceof Order ? $routeOrderId->getKey() : $routeOrderId;
                if (!Order::whereKey($orderId)->where('branch_id', (int) $context)->exists()) {
                    return response()->json(['success' => false, 'message' => 'The order is outside your active branch context.'], 404);
                }
            }

            return $next($request);
        }

        if ($user?->branch_id) {
            $context = $request->header('X-Branch-Context');
            if ($context !== null && (string) $context !== (string) $user->branch_id) {
                return response()->json(['success' => false, 'message' => 'You can only access your assigned branch.'], 403);
            }
            $request->attributes->set('branch_context', (string) $user->branch_id);
        } elseif ($user && preg_match('#^(api/)?(orders|inventory|goods-received-notes|reports)(/|$)#', ltrim($request->path(), '/'))) {
            return response()->json(['success' => false, 'message' => 'An assigned branch is required for this operation.'], 403);
        }

        $routeOrderId = $request->route('order');
        $activeBranch = $request->attributes->get('branch_context');
        if ($routeOrderId !== null && $activeBranch !== null && $activeBranch !== 'all') {
            $orderId = $routeOrderId instanceof Order ? $routeOrderId->getKey() : $routeOrderId;
            if (!Order::whereKey($orderId)->where('branch_id', (int) $activeBranch)->exists()) {
                return response()->json(['success' => false, 'message' => 'The order is outside your active branch context.'], 404);
            }
        }

        if (!$permission || !in_array($permission, PermissionCatalog::forUser($user), true)) {
            return response()->json(['success' => false, 'message' => 'You do not have permission to perform this action.'], 403);
        }

        return $next($request);
    }

    private function permissionFor(Request $request): ?string
    {
        $route = $request->route();
        $action = $route?->getActionMethod();
        $controller = class_basename($route?->getControllerClass() ?? '');
        $method = $request->method();
        $resource = match ($controller) {
            'RoleController' => 'roles', 'UserController' => 'users', 'CustomerController' => 'customers',
            'SupplierController' => 'suppliers', 'BranchController' => 'branches', 'MenuCategoryController', 'MenuItemController', 'MenuItemImageController', 'MenuController', 'MenuMenuItemController' => 'menu',
            'RestaurantTableController' => 'tables', 'OrderController', 'OrderItemController' => 'orders',
            'PaymentController' => 'payments', 'InventoryController' => 'inventory', 'RawMaterialController' => 'materials',
            'UnitController' => 'units', 'RecipeController' => 'recipes', 'VariantController' => 'variants',
            'ReportController' => 'reports', default => null,
        };

        $special = match ($controller.'@'.$action) {
            'RoleController@customizePermissions' => 'roles.permissions.customize',
            'UserController@customizePermissions' => 'users.permissions.customize',
            'OrderController@kitchenQueue' => 'orders.kitchen.view',
            'OrderController@updateDeliveryStatus' => 'orders.delivery.update',
            'MenuItemAvailabilityController@show' => 'menu.view',
            'MenuItemAvailabilityController@update', 'MenuController@updateAvailability' => 'menu.availability.update',
            'InventoryController@grns', 'InventoryController@showGrn' => 'grn.view',
            'InventoryController@storeGrn' => 'grn.create',
            'InventoryController@adjust' => 'inventory.adjust',
            'PaymentController@recordOrderPayments' => 'payments.record',
            'ReportController@index' => 'reports.view',
            'PermissionController@index' => 'roles.permissions.customize',
            'BranchContextController@switch' => 'branch_context.switch',
            'BranchContextController@history' => 'branch_context.audit',
            'MenuController@updateBranches', 'MenuMenuItemController@attach', 'MenuMenuItemController@sync', 'MenuMenuItemController@detach', 'MenuMenuItemController@updateOrder' => 'menu.update',
            'MenuCategoryController@reassignItems' => 'menu.update',
            default => null,
        };

        if ($special) {
            return $special;
        }

        if ($controller === 'OrderController' && $action === 'update') {
            return match ($request->input('status')) {
                'cancelled' => 'orders.cancel',
                'out_for_delivery', 'delivered' => 'orders.delivery.update',
                'preparing', 'ready', 'served' => 'orders.kitchen.update',
                default => null,
            } ?? ($method === 'PATCH' || $method === 'PUT' ? 'orders.update' : null);
        }

        if ($controller === 'OrderItemController') {
            if ($action === 'updateStatus') {
                return 'orders.kitchen.update';
            }
            return match ($method) {
                'GET' => 'orders.view', 'POST' => 'orders.update', 'PUT', 'PATCH' => 'orders.update', 'DELETE' => 'orders.update', default => null,
            };
        }

        if (!$resource) {
            return null;
        }

        if (in_array($controller, ['UnitController', 'RecipeController', 'VariantController'], true)
            && in_array($action, ['store', 'update', 'destroy'], true)) {
            return match ($controller) {
                'UnitController' => 'units.manage',
                'RecipeController' => 'recipes.manage',
                'VariantController' => 'variants.manage',
            };
        }

        if ($resource === 'inventory' && $action === 'index') {
            return 'inventory.view';
        }

        if ($resource === 'orders' && $action === 'destroy') {
            return 'orders.delete';
        }

        return match ($method) {
            'GET', 'HEAD' => $resource.'.view',
            'POST' => $resource.'.create',
            'PUT', 'PATCH' => $resource.'.update',
            'DELETE' => $resource.'.delete',
            default => null,
        };
    }
}
