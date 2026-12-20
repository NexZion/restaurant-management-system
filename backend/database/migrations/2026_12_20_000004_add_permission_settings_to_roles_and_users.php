<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('roles', function (Blueprint $table): void {
            $table->string('permission_mode')->default('level')->after('access_level');
            $table->json('permissions')->nullable()->after('permission_mode');
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->string('permission_mode')->default('inherit')->after('role_id');
            $table->json('permissions')->nullable()->after('permission_mode');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn(['permission_mode', 'permissions']);
        });

        Schema::table('roles', function (Blueprint $table): void {
            $table->dropColumn(['permission_mode', 'permissions']);
        });
    }
};
