import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class FeesPaymentScreen extends ConsumerStatefulWidget {
  const FeesPaymentScreen({super.key});

  @override
  ConsumerState<FeesPaymentScreen> createState() => _FeesPaymentScreenState();
}

class _FeesPaymentScreenState extends ConsumerState<FeesPaymentScreen> {
  final Razorpay _razorpay = Razorpay();
  bool _loading = true;
  bool _processing = false;
  String? _error;
  Map<String, dynamic> _ledger = const {};
  int? _pendingSchoolId;

  @override
  void initState() {
    super.initState();
    _razorpay.on(Razorpay.EVENT_PAYMENT_SUCCESS, _onPaymentSuccess);
    _razorpay.on(Razorpay.EVENT_PAYMENT_ERROR, _onPaymentError);
    _razorpay.on(Razorpay.EVENT_EXTERNAL_WALLET, _onExternalWallet);
    _loadLedger();
  }

  @override
  void dispose() {
    _razorpay.clear();
    super.dispose();
  }

  Future<void> _loadLedger() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    final studentId = active?.targetStudentId;
    if (active == null || studentId == null) {
      setState(() {
        _loading = false;
        _error = 'Select a student or parent child profile first.';
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data =
          await ref.read(schoolRepositoryProvider).fetchStudentFeeLedger(
                schoolId: active.schoolId,
                studentId: studentId,
              );
      if (!mounted) return;
      setState(() => _ledger = data);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _startRazorpayPayment(Map<String, dynamic> invoice) async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    final user = ref.read(authControllerProvider).value?.user;
    final config = ref.read(appConfigProvider);
    if (active == null) return;

    final studentFeeId = (invoice['id'] as num?)?.toInt();
    if (studentFeeId == null) return;

    setState(() => _processing = true);
    try {
      final rng = Random.secure();
      final bytes = List<int>.generate(12, (_) => rng.nextInt(256));
      final idempotencyKey =
          'fee-${bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join()}';
      final orderData =
          await ref.read(schoolRepositoryProvider).createRazorpayOrder(
                schoolId: active.schoolId,
                studentFeeId: studentFeeId,
                paymentMode: 'razorpay',
                idempotencyKey: idempotencyKey,
              );

      final keyId = (orderData['keyId'] as String?) ?? config.razorpayKeyId;
      final orderId = (orderData['razorpayOrderId'] as String?) ??
          (orderData['order']?['id'] as String?) ??
          '';
      final amountPaise = (orderData['amountPaise'] as num?)?.toInt() ?? 0;

      if (keyId.isEmpty || orderId.isEmpty || amountPaise <= 0) {
        throw const ApiException(
          message: 'Payment gateway order details incomplete on server.',
        );
      }

      _pendingSchoolId = active.schoolId;
      _razorpay.open({
        'key': keyId,
        'amount': amountPaise,
        'order_id': orderId,
        'name': active.schoolName,
        'description': 'School Fee Payment (${invoice['period_label'] ?? ''})',
        'prefill': {
          if (user?.phone != null) 'contact': user!.phone,
          if (user?.email != null) 'email': user!.email,
        },
        'theme': {'color': '#1D4ED8'},
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _processing = false);
    }
  }

  Future<void> _onPaymentSuccess(PaymentSuccessResponse response) async {
    final schoolId = _pendingSchoolId;
    if (schoolId == null) return;
    try {
      await ref.read(schoolRepositoryProvider).verifyRazorpayPayment(
            schoolId: schoolId,
            razorpayOrderId: response.orderId ?? '',
            razorpayPaymentId: response.paymentId ?? '',
            razorpaySignature: response.signature ?? '',
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Payment verified and receipt issued.')),
      );
      await _loadLedger();
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  void _onPaymentError(PaymentFailureResponse response) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          'Payment cancelled or failed: ${response.message ?? 'Try again'}',
        ),
      ),
    );
  }

  void _onExternalWallet(ExternalWalletResponse response) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Selected wallet: ${response.walletName ?? ''}')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final totalDue = (_ledger['totalDuePaise'] as num?) ?? 0;
    final invoices = (_ledger['invoices'] as List?)
            ?.whereType<Map<String, dynamic>>()
            .toList() ??
        const [];

    return SecureScreenGuard(
      child: Scaffold(
        appBar: AppBar(title: const Text('School Fees & Receipts')),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? Center(child: Text(_error!))
                : RefreshIndicator(
                    onRefresh: _loadLedger,
                    child: ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        Card(
                          color: const Color(0xFFEFF6FF),
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Total Outstanding Balance',
                                  style: Theme.of(context).textTheme.bodyMedium,
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  formatInrPaise(totalDue),
                                  style: Theme.of(context)
                                      .textTheme
                                      .headlineMedium
                                      ?.copyWith(fontWeight: FontWeight.bold),
                                ),
                                const SizedBox(height: 8),
                                const Text(
                                  'School tuition & bus fees are real-world educational services '
                                  'processed directly via Razorpay and verified server-side. '
                                  'Card numbers and CVVs are never stored by this app.',
                                  style: TextStyle(fontSize: 12),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        if (invoices.isEmpty)
                          const Card(
                            child: Padding(
                              padding: EdgeInsets.all(16),
                              child: Text('No fee invoices assigned yet.'),
                            ),
                          )
                        else
                          for (final inv in invoices)
                            Card(
                              child: ListTile(
                                title: Text(
                                  '${inv['fee_name'] ?? 'School Fee'} (${inv['period_label'] ?? ''})',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                subtitle: Text(
                                  'Due: ${inv['due_date'] ?? '-'} • Status: ${inv['status'] ?? ''}',
                                ),
                                trailing: inv['status'] == 'paid'
                                    ? const Chip(label: Text('Paid'))
                                    : FilledButton(
                                        onPressed: _processing
                                            ? null
                                            : () => _startRazorpayPayment(inv),
                                        child: const Text('Pay'),
                                      ),
                              ),
                            ),
                      ],
                    ),
                  ),
      ),
    );
  }
}
