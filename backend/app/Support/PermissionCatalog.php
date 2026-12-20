<?php

namespace App\Support;

use App\Models\Role;
use App\Models\User;

class PermissionCatalog
{
    /** @return array<string, array{label: string, group: string, level: int}> */
    public static function all(): array
    {
        $definitions = [];
        $groups = [
            'Dashboard' => ['dashboard.view' => ['View dashboard', 40]],
            'Branch context' => [
                'branch_context.switch' => ['Switch branch context', 100],
                'branch_context.view_all' => ['View all branches', 100],
                'branch_context.select_branch' => ['Select a branch', 100],
                'branch_context.audit' => ['View branch context history', 100],
            ],
            'Branches' => ['branches.view' => ['View branches', 80], 'branches.create' => ['Create branches', 100], 'branches.update' => ['Update branches', 100], 'branches.delete' => ['Delete branches', 100]],
            'Users' => ['users.view' => ['View users', 100], 'users.create' => ['Create users', 100], 'users.update' => ['Update users', 100], 'users.delete' => ['Deactivate or delete users', 100], 'users.permissions.customize' => ['Customize user permissions', 100]],
            'Roles' => ['roles.view' => ['View roles', 100], 'roles.create' => ['Create roles', 100], 'roles.update' => ['Update roles', 100], 'roles.delete' => ['Delete roles', 100], 'roles.permissions.customize' => ['Customize role permissions', 100]],
            'Customers' => ['customers.view' => ['View customers', 40], 'customers.create' => ['Create customers', 40], 'customers.update' => ['Update customers', 60], 'customers.delete' => ['Delete customers', 80]],
            'Suppliers' => ['suppliers.view' => ['View suppliers', 80], 'suppliers.create' => ['Create suppliers', 80], 'suppliers.update' => ['Update suppliers', 80], 'suppliers.delete' => ['Delete suppliers', 100]],
            'Menu' => ['menu.view' => ['View menus and items', 40], 'menu.create' => ['Create menus and items', 80], 'menu.update' => ['Update menus and items', 80], 'menu.delete' => ['Delete menus and items', 100], 'menu.availability.update' => ['Change item availability', 50]],
            'Tables' => ['tables.view' => ['View tables', 40], 'tables.create' => ['Create tables', 80], 'tables.update' => ['Update tables', 80], 'tables.delete' => ['Delete tables', 100]],
            'Orders' => ['orders.view' => ['View orders', 40], 'orders.create' => ['Create orders', 40], 'orders.update' => ['Update orders', 60], 'orders.delete' => ['Delete orders', 100], 'orders.cancel' => ['Cancel orders', 80], 'orders.view_delivery_details' => ['View delivery and billing details', 60], 'orders.price_override' => ['Override prices and charges', 80], 'orders.kitchen.view' => ['View kitchen queue', 50], 'orders.kitchen.update' => ['Update kitchen status', 50], 'orders.delivery.update' => ['Update delivery status', 60]],
            'Billing and payments' => ['billing.view' => ['View bills', 60], 'billing.create' => ['Create bills', 60], 'billing.update' => ['Update bills', 60], 'payments.view' => ['View payments', 60], 'payments.record' => ['Record payments', 60], 'payments.refund' => ['Refund payments', 80]],
            'Inventory and GRN' => ['inventory.view' => ['View inventory', 80], 'inventory.adjust' => ['Adjust stock', 80], 'inventory.view_all_branches' => ['View inventory across branches', 100], 'materials.view' => ['View materials', 80], 'materials.create' => ['Create materials', 80], 'materials.update' => ['Update materials', 80], 'materials.delete' => ['Delete materials', 100], 'grn.view' => ['View goods received notes', 80], 'grn.create' => ['Create goods received notes', 80], 'grn.update' => ['Update goods received notes', 80]],
            'Supplies and recipes' => ['units.view' => ['View units', 80], 'units.manage' => ['Manage units', 80], 'recipes.view' => ['View recipes', 80], 'recipes.manage' => ['Manage recipes', 80], 'variants.view' => ['View variants', 80], 'variants.manage' => ['Manage variants', 80]],
            'Reports' => ['reports.view' => ['View reports', 60], 'reports.all_branches.view' => ['View reports across branches', 100]],
            'Settings' => ['settings.view' => ['View settings', 80], 'settings.manage' => ['Manage settings', 100]],
        ];

        foreach ($groups as $group => $permissions) {
            foreach ($permissions as $key => [$label, $level]) {
                $definitions[$key] = compact('label', 'group', 'level');
            }
        }

        return $definitions;
    }

    /** @return list<string> */
    public static function keys(): array
    {
        return array_keys(self::all());
    }

    /** @return list<string> */
    public static function forRole(Role $role): array
    {
        if (self::isAdminRole($role)) {
            return self::keys();
        }

        $permissionKeys = $role->permission_mode === 'custom'
            ? array_values(array_intersect(self::keys(), $role->permissions ?? []))
            : array_keys(array_filter(self::all(), fn (array $permission): bool => $role->access_level >= $permission['level']));

        return array_values(array_filter($permissionKeys, fn (string $key): bool => !self::requiresAdminAssignment($key)));
    }

    /** @return list<string> */
    public static function forUser(User $user): array
    {
        $role = $user->role;
        if (!$role) {
            return [];
        }

        if (self::isAdminRole($role)) {
            return self::keys();
        }

        if ($user->permission_mode === 'custom') {
            return array_values(array_filter(array_intersect(self::keys(), $user->permissions ?? []), fn (string $key): bool => !self::requiresAdminAssignment($key)));
        }

        return self::forRole($role);
    }

    public static function isAdminRole(Role $role): bool
    {
        return $role->access_level >= 100 || strtolower($role->name) === 'admin';
    }

    public static function isAdmin(?User $user): bool
    {
        return $user?->role ? self::isAdminRole($user->role) : false;
    }

    private static function requiresAdminAssignment(string $permission): bool
    {
        return str_starts_with($permission, 'branch_context.')
            || in_array($permission, ['roles.permissions.customize', 'users.permissions.customize'], true);
    }
}
