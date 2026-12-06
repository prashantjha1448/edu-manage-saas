import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class AccountDeletionScreen extends ConsumerStatefulWidget {
  const AccountDeletionScreen({super.key});

  @override
  ConsumerState<AccountDeletionScreen> createState() =>
      _AccountDeletionScreenState();
}

class _AccountDeletionScreenState extends ConsumerState<AccountDeletionScreen> {
  final _reasonCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();
  bool _submitting = false;
  bool _endpointPending = false;
  String? _statusMessage;

  @override
  void dispose() {
    _reasonCtrl.dispose();
    _confirmCtrl.dispose();
    super.dispose();
  }

  Future<void> _submitDeletionRequest() async {
    if (_confirmCtrl.text.trim().toUpperCase() != 'DELETE') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Type DELETE to confirm your request.')),
      );
      return;
    }

    setState(() {
      _submitting = true;
      _statusMessage = null;
      _endpointPending = false;
    });

    try {
      await ref.read(schoolRepositoryProvider).submitAccountDeletionRequest(
            reason: _reasonCtrl.text.trim().isEmpty
                ? 'User requested account deletion'
                : _reasonCtrl.text.trim(),
            confirmationText: _confirmCtrl.text.trim(),
          );
      if (!mounted) return;
      setState(() {
        _statusMessage =
            'Your deletion request has been logged for verification and processing.';
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _endpointPending = e.isEndpointPending;
        _statusMessage = e.isEndpointPending
            ? 'In-app deletion endpoint is pending backend deployment. Use the External Account Deletion Webpage below or contact your School Administrator.'
            : e.message;
      });
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final config = ref.watch(appConfigProvider);
    final auth = ref.watch(authControllerProvider).value;
    final isAuthenticated = auth?.isAuthenticated ?? false;

    return Scaffold(
      appBar: AppBar(title: const Text('Account Deletion & Data Retention')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const Card(
            child: Padding(
              padding: EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'School-Provisioned Account Lifecycle',
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
                  ),
                  SizedBox(height: 8),
                  Text(
                    'Your CHH School Connect account is provisioned by your school administrator. '
                    'You can submit an account deletion request directly in this app or via our external deletion webpage without logging in.\n\n'
                    'What is deleted vs. retained:\n'
                    '• Deleted / Anonymized within 30 days: Personal login credentials, active sessions/refresh tokens, device notification tokens, bio, and profile avatar.\n'
                    '• Legally Retained by School (anonymized or archived per statutory educational & tax regulations): Issued fee receipts, statutory attendance/exam registers, and security audit trails.',
                    style: TextStyle(height: 1.45),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => launchUrl(
              Uri.parse(config.accountDeletionUrl),
              mode: LaunchMode.externalApplication,
            ),
            icon: const Icon(Icons.open_in_new),
            label: const Text('Open External Account Deletion Webpage'),
          ),
          const SizedBox(height: 16),
          if (isAuthenticated) ...[
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'Request Account Deletion',
                      style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _reasonCtrl,
                      maxLines: 3,
                      decoration: const InputDecoration(
                        labelText: 'Reason (optional)',
                        hintText: 'e.g., Graduated / transferred / no longer associated',
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _confirmCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Type DELETE to confirm',
                      ),
                    ),
                    const SizedBox(height: 14),
                    FilledButton.tonal(
                      onPressed: _submitting ? null : _submitDeletionRequest,
                      style: FilledButton.styleFrom(
                        backgroundColor: Colors.red.shade50,
                        foregroundColor: Colors.red.shade800,
                      ),
                      child: _submitting
                          ? const SizedBox(
                              height: 18,
                              width: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Text('Submit Account Deletion Request'),
                    ),
                    if (_endpointPending) ...[
                      const SizedBox(height: 12),
                      const EndpointPendingNotice(
                        featureName: 'Account Deletion',
                        endpointPath: 'POST /api/v1/me/deletion-request',
                      ),
                    ] else if (_statusMessage != null) ...[
                      const SizedBox(height: 12),
                      Text(
                        _statusMessage!,
                        style: TextStyle(color: Colors.grey.shade800),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ] else
            const Card(
              child: Padding(
                padding: EdgeInsets.all(14),
                child: Text(
                  'To request deletion while signed out, use the External Account Deletion Webpage button above.',
                ),
              ),
            ),
        ],
      ),
    );
  }
}
