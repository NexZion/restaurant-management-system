<?php

namespace Database\Seeders;

use App\Models\Order;
use App\Models\OrderPayment;
use App\Models\User;
use Illuminate\Database\Seeder;

class OrderPaymentSeeder extends Seeder
{
    private const SEED_ORDER_NUMBERS = [
        'ORD-SEED-0001', 'ORD-SEED-0002', 'ORD-SEED-0003', 'ORD-SEED-0004',
        'ORD-SEED-0005', 'ORD-SEED-0006', 'ORD-SEED-0007', 'ORD-SEED-0008',
        'ORD-SEED-0009', 'ORD-SEED-0010', 'ORD-SEED-0011',
    ];

    public function run(): void
    {
        $cashierId = User::where('username', 'cashier')->value('id');
        $orders = Order::query()->whereIn('order_number', self::SEED_ORDER_NUMBERS)->get();

        foreach ($orders as $order) {
            // Rebuild fixture payments so rerunning the seeder cannot leave stale paid or due totals.
            $order->payments()->delete();
            $total = round((float) $order->grand_total, 2);
            $amounts = match ($order->order_number) {
                'ORD-SEED-0002' => [['cash', round($total * 0.4, 2)], ['card', round($total * 0.6, 2)]],
                'ORD-SEED-0003', 'ORD-SEED-0005', 'ORD-SEED-0009' => [['cash', $total]],
                'ORD-SEED-0004' => [['card', $total]],
                'ORD-SEED-0006' => [['cash', round($total * 0.35, 2)], ['card', round($total * 0.65, 2)]],
                'ORD-SEED-0007' => [['cash', round($total * 0.35, 2)], ['card', round($total * 0.35, 2)], ['online', round($total * 0.3, 2)]],
                'ORD-SEED-0010' => [['cash', round($total * 0.2, 2)], ['card', round($total * 0.3, 2)], ['online', round($total * 0.5, 2)]],
                'ORD-SEED-0011' => [['cash', round($total * 0.4, 2)]],
                default => [],
            };

            if ($amounts && $order->order_type !== 'bulk') {
                $lastIndex = array_key_last($amounts);
                $amounts[$lastIndex][1] = round(
                    $total - collect($amounts)->take($lastIndex)->sum(fn ($payment) => $payment[1]),
                    2,
                );
            }

            foreach ($amounts as $index => [$method, $amount]) {
                OrderPayment::create([
                    'order_id' => $order->id,
                    'payment_method' => $method,
                    'amount' => $amount,
                    'transaction_reference' => $method === 'card' || $method === 'online'
                        ? 'SEED-' . strtoupper($method) . '-' . $order->id
                        : null,
                    'notes' => $method === 'cash'
                        ? json_encode($order->order_type === 'bulk'
                            ? ['change_given' => 0]
                            : ['cash_received' => $amount, 'change_given' => 0])
                        : (count($amounts) > 1 ? 'Split payment example ' . ($index + 1) : null),
                    'created_by' => $cashierId,
                ]);
            }

            $paid = round((float) $order->payments()->sum('amount'), 2);
            $balance = in_array($order->status, ['draft', 'cancelled'], true)
                ? 0
                : max(0, round($total - $paid, 2));
            $paymentStatus = $balance === 0.0 && $paid > 0
                ? 'paid'
                : ($paid > 0 ? 'partial' : 'unpaid');

            $order->update([
                'paid_total' => $paid,
                'balance_due' => $balance,
                'payment_status' => $paymentStatus,
            ]);
        }
    }
}
