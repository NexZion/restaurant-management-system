<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\OrderBill;
use App\Models\Order;
use App\Models\OrderPayment;
use App\Models\Payment;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Auth;

class PaymentController extends Controller
{
    public function recordOrderPayments(Request $request, Order $order)
    {
        $validated = $request->validate([
            'payments' => 'required|array|min:1',
            'payments.*.payment_method' => 'required|in:cash,card,online',
            'payments.*.amount' => 'required|decimal:0,2|min:0.01',
            'payments.*.transaction_reference' => 'nullable|string|max:255',
            'payments.*.notes' => 'nullable|string|max:1000',
        ]);

        $result = DB::transaction(function () use ($validated, $order, $request) {
            $lockedOrder = Order::whereKey($order->id)->lockForUpdate()->firstOrFail();
            if (in_array($lockedOrder->status, ['draft', 'cancelled'], true)) {
                abort(409, 'Draft or cancelled orders cannot receive payments.');
            }

            $remaining = max(0, round((float) $lockedOrder->grand_total - (float) $lockedOrder->paid_total, 2));
            if ($remaining <= 0) {
                abort(409, 'This order is already fully paid.');
            }

            $paymentLines = collect($validated['payments']);
            $nonCashPayments = $paymentLines->where('payment_method', '!=', 'cash');
            $nonCashTotal = round($nonCashPayments->sum(fn ($payment) => (float) $payment['amount']), 2);
            $cashTenderTotal = round($paymentLines->where('payment_method', 'cash')->sum(fn ($payment) => (float) $payment['amount']), 2);
            if ($nonCashTotal > $remaining) {
                abort(422, 'Card and online payment amounts exceed the remaining balance of ' . number_format($remaining, 2) . '.');
            }

            $cashAppliedTotal = min($cashTenderTotal, max(0, $remaining - $nonCashTotal));
            if ($cashTenderTotal > 0 && $cashAppliedTotal <= 0) {
                abort(422, 'Cash must contribute to the bill; card and online payments already cover the balance.');
            }

            $records = $nonCashPayments->map(function ($payment) use ($lockedOrder, $request) {
                return $lockedOrder->payments()->create([
                    ...$payment,
                    'created_by' => $request->user()?->id,
                ]);
            });
            if ($cashAppliedTotal > 0) {
                $records->push($lockedOrder->payments()->create([
                    'payment_method' => 'cash',
                    'amount' => $cashAppliedTotal,
                    'transaction_reference' => null,
                    'notes' => json_encode($lockedOrder->order_type === 'bulk'
                        ? [
                            'change_given' => max(0, round($cashTenderTotal - $cashAppliedTotal, 2)),
                        ]
                        : [
                            'cash_received' => $cashTenderTotal,
                            'change_given' => max(0, round($cashTenderTotal - $cashAppliedTotal, 2)),
                        ]),
                    'created_by' => $request->user()?->id,
                ]));
            }

            $paymentTotal = round($nonCashTotal + $cashAppliedTotal, 2);
            if ($lockedOrder->order_type !== 'bulk' && $paymentTotal + 0.001 < $remaining) {
                abort(422, 'Only bulk orders can be paid partially.');
            }
            $paidTotal = round((float) $lockedOrder->paid_total + $paymentTotal, 2);
            $balanceDue = max(0, round((float) $lockedOrder->grand_total - $paidTotal, 2));
            $lockedOrder->update([
                'paid_total' => $paidTotal,
                'balance_due' => $balanceDue,
                'payment_status' => $balanceDue === 0.0 ? 'paid' : 'partial',
            ]);

            return [
                'order' => $lockedOrder->fresh()->load('payments'),
                'payments' => $records,
                'remaining_balance' => $balanceDue,
            ];
        });

        if (!in_array('orders.view_delivery_details', $request->user()->effectivePermissions(), true)) {
            foreach ([
                'delivery_name', 'delivery_address_line1', 'delivery_address_line2', 'delivery_city',
                'delivery_district', 'delivery_postal_code', 'delivery_phone', 'billing_name',
                'billing_address_line1', 'billing_address_line2', 'billing_city', 'billing_district',
                'billing_postal_code', 'billing_phone',
            ] as $field) {
                $result['order']->setAttribute($field, null);
            }
        }

        return response()->json([
            'success' => true,
            'message' => $result['remaining_balance'] === 0.0
                ? 'Payment recorded and order fully paid.'
                : 'Payment recorded. A balance remains due.',
            'data' => $result,
        ]);
    }

    public function pay(Request $request, OrderBill $bill)
    {
        $request->validate([

            'payment_method' => 'required|in:cash,card,online',

            'amount_received' => 'required|numeric|min:0',

            'transaction_reference' => 'nullable|string|max:255'

        ]);

        // Bill already paid
        if ($bill->bill_status == 'paid') {

            return response()->json([
                'success' => false,
                'message' => 'Bill already paid.'
            ], 409);
        }

        // Payment already exists
        if ($bill->payment) {

            return response()->json([
                'success' => false,
                'message' => 'Payment already exists.'
            ], 409);
        }

        $amountPaid = $bill->grand_total;

        if ($request->amount_received < $amountPaid) {

            return response()->json([
                'success' => false,
                'message' => 'Insufficient payment amount.'
            ], 400);
        }

        $balance =

            $request->amount_received

            -

            $amountPaid;

        $payment = Payment::create([

            'order_bill_id' => $bill->id,

            'payment_method' => $request->payment_method,

            'amount_paid' => $amountPaid,

            'amount_received' => $request->amount_received,

            'balance_amount' => $balance,

            'payment_status' => 'paid',

            'transaction_reference'
            => $request->transaction_reference,

            'created_by'
            => $request->user()->id
        ]);

        $bill->update([
            'bill_status' => 'paid'
        ]);

        $bill->order->update([
            'status' => 'completed'
        ]);

        return response()->json([

            'success' => true,

            'message' => 'Payment successful.',

            'data' => $payment

        ]);
    }

    public function show(OrderBill $bill)
    {
        if (!$bill->payment) {

            return response()->json([
                'success' => false,
                'message' => 'Payment not found.'
            ], 404);
        }

        return response()->json([
            'success' => true,
            'data' => $bill->payment
        ]);
    }
    public function update(Request $request, OrderBill $bill)
    {
        if (!$bill->payment) {

            return response()->json([
                'success' => false,
                'message' => 'Payment not found.'
            ], 404);
        }

        $request->validate([

            'payment_method' => 'required|in:cash,card,online',

            'amount_received' => 'required|numeric|min:0',

            'transaction_reference' => 'nullable|string|max:255',

            'notes' => 'nullable|string'

        ]);

        $payment = $bill->payment;

        if ($request->amount_received < $payment->amount_paid) {

            return response()->json([
                'success' => false,
                'message' => 'Insufficient payment amount.'
            ], 400);
        }

        $balance =

            $request->amount_received

            -

            $payment->amount_paid;

        $payment->update([

            'payment_method' => $request->payment_method,

            'amount_received' => $request->amount_received,

            'balance_amount' => $balance,

            'transaction_reference' => $request->transaction_reference,

            'notes' => $request->notes

        ]);

        return response()->json([

            'success' => true,

            'message' => 'Payment updated successfully.',

            'data' => $payment

        ]);
    }
    public function destroy(OrderBill $bill)
    {
        if (!$bill->payment) {

            return response()->json([
                'success' => false,
                'message' => 'Payment not found.'
            ], 404);
        }

        $bill->payment->delete();

        return response()->json([
            'success' => true,
            'message' => 'Payment deleted successfully.'
        ]);
    }
}
