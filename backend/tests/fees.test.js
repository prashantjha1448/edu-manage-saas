import crypto from 'crypto';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';
process.env.RAZORPAY_KEY_SECRET = 'test_rzp_secret_123';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_rzp_webhook_456';

import app from '../src/app.js';
import {
  collectCashFeePayment,
  computeRemainingPaise,
  initiateRazorpayOrder,
  processRazorpayWebhook,
  verifyRazorpayCheckout,
  verifyRazorpayCheckoutSignature,
} from '../src/modules/fees/fees.service.js';

describe('Phase 4: Fees & Razorpay Payment Idempotency', () => {
  it('computes remaining balance accurately in integer paise', () => {
    const remaining = computeRemainingPaise({
      base_amount_paise: 500000,
      discount_paise: 50000,
      late_fee_paise: 10000,
      paid_paise: 200000,
    });
    assert.equal(remaining, 260000);
  });

  it('replays existing payment cleanly when idempotencyKey matches', async () => {
    let gatewayCalled = false;
    const res = await initiateRazorpayOrder(
      {
        schoolId: 1,
        studentFeeId: 10,
        idempotencyKey: 'idem-key-12345678',
        actorUserId: 7,
        actorRoles: ['parent'],
      },
      {
        findPaymentByIdempotencyKey: async () => ({
          id: 99,
          razorpay_order_id: 'order_abc',
          status: 'created',
        }),
        createRazorpayGatewayOrder: async () => {
          gatewayCalled = true;
          return {};
        },
      }
    );

    assert.equal(res.idempotentReplay, true);
    assert.equal(gatewayCalled, false);
    assert.equal(res.payment.razorpay_order_id, 'order_abc');
  });

  it('rejects overpayment above remaining balance', async () => {
    await assert.rejects(
      () =>
        initiateRazorpayOrder(
          {
            schoolId: 1,
            studentFeeId: 10,
            amountPaise: 300000,
            idempotencyKey: 'idem-overpay-1234',
            actorUserId: 2,
            actorRoles: ['admin'],
          },
          {
            findPaymentByIdempotencyKey: async () => null,
            findStudentFeeById: async () => ({
              id: 10,
              school_id: 1,
              student_id: 5,
              base_amount_paise: 200000,
              discount_paise: 0,
              late_fee_paise: 0,
              paid_paise: 50000,
              status: 'partial',
            }),
            findStudentWithActiveEnrollment: async () => ({ id: 5, user_id: null }),
          }
        ),
      { statusCode: 400 }
    );
  });

  it('verifies Razorpay HMAC signature and dispatches receipt notification', async () => {
    const orderId = 'order_test_001';
    const paymentId = 'pay_test_001';
    const signature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    assert.equal(
      verifyRazorpayCheckoutSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature,
      }),
      true
    );

    let updatedStatus = null;
    const captured = await verifyRazorpayCheckout(
      {
        schoolId: 1,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature,
        paymentMode: 'upi',
        actorUserId: 7,
        ipAddress: '127.0.0.1',
      },
      {
        captureRazorpayPaymentTx: async () => ({
          alreadyCaptured: false,
          payment: { id: 15, status: 'captured' },
          receipt: { id: 22, receipt_number: 'CHH-RCP-2026-00001', parent_phone: '+919876543210' },
          studentFee: { id: 10, status: 'paid' },
        }),
        dispatchReceiptNotification: async () => 'sent',
        updateReceiptNotificationStatus: async (_id, status) => {
          updatedStatus = status;
        },
      }
    );

    assert.equal(captured.payment.status, 'captured');
    assert.equal(updatedStatus, 'sent');
  });

  it('rejects tampered Razorpay checkout and webhook signatures', async () => {
    await assert.rejects(
      () =>
        verifyRazorpayCheckout({
          schoolId: 1,
          razorpayOrderId: 'order_1',
          razorpayPaymentId: 'pay_1',
          razorpaySignature: 'tampered_signature',
          actorUserId: 1,
        }),
      { statusCode: 400 }
    );

    await assert.rejects(
      () =>
        processRazorpayWebhook({
          rawBody: Buffer.from('{"event":"payment.captured"}'),
          signature: 'bad_webhook_sig',
          payload: { event: 'payment.captured' },
        }),
      { statusCode: 401 }
    );
  });

  it('processes valid Razorpay webhook payment.captured idempotently', async () => {
    const bodyObj = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: { id: 'pay_wh_1', order_id: 'order_wh_1', method: 'netbanking' },
        },
      },
    };
    const rawBody = Buffer.from(JSON.stringify(bodyObj));
    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    const res = await processRazorpayWebhook(
      { rawBody, signature: sig, payload: bodyObj, ipAddress: '127.0.0.1' },
      {
        captureRazorpayPaymentTx: async ({ paymentMode }) => {
          assert.equal(paymentMode, 'netbanking');
          return {
            alreadyCaptured: true,
            payment: { id: 30, status: 'captured' },
            receipt: { id: 31 },
          };
        },
      }
    );

    assert.equal(res.ignored, false);
    assert.equal(res.alreadyCaptured, true);
  });

  it('records cash payment with receipt', async () => {
    const res = await collectCashFeePayment(
      {
        schoolId: 1,
        studentFeeId: 10,
        idempotencyKey: 'cash-idem-12345678',
        collectedBy: 1,
        ipAddress: '127.0.0.1',
      },
      {
        findStudentFeeById: async () => ({
          id: 10,
          school_id: 1,
          student_id: 5,
          base_amount_paise: 100000,
          discount_paise: 0,
          late_fee_paise: 0,
          paid_paise: 0,
          status: 'pending',
        }),
        recordCashPaymentTx: async ({ amountPaise }) => ({
          alreadyCaptured: false,
          payment: { id: 50, payment_mode: 'cash', amount_paise: amountPaise },
          receipt: { id: 51, receipt_number: 'CHH-RCP-2026-00002', parent_phone: null },
        }),
        dispatchReceiptNotification: async () => 'skipped',
        updateReceiptNotificationStatus: async () => {},
      }
    );

    assert.equal(res.payment.amount_paise, 100000);
    assert.equal(res.receipt.notification_status, 'skipped');
  });
});

describe('Phase 4 HTTP Fee & Webhook Protection', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('rejects unauthenticated fee endpoints (401) and unsigned Razorpay webhooks (401)', async () => {
    const feeRes = await fetch(`${baseUrl}/api/v1/schools/1/fees/structures`);
    assert.equal(feeRes.status, 401);

    const whRes = await fetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'payment.captured' }),
    });
    assert.equal(whRes.status, 401);
  });
});
