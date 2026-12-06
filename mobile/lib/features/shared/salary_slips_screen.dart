import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class SalarySlipsScreen extends ConsumerStatefulWidget {
  const SalarySlipsScreen({super.key});

  @override
  ConsumerState<SalarySlipsScreen> createState() => _SalarySlipsScreenState();
}

class _SalarySlipsScreenState extends ConsumerState<SalarySlipsScreen> {
  bool _loading = true;
  bool _endpointPending = false;
  String? _error;
  List<Map<String, dynamic>> _slips = const [];

  @override
  void initState() {
    super.initState();
    _loadSlips();
  }

  Future<void> _loadSlips() async {
    final auth = await ref.read(authControllerProvider.future);
    final active = auth.activeContext;
    if (active == null) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'No active profile selected.';
        });
      }
      return;
    }

    if (!active.type.isStaffWithSalary) {
      setState(() {
        _loading = false;
        _error = 'Access denied: Salary slips are restricted to school staff.';
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
      _endpointPending = false;
    });
    try {
      final rows = await ref.read(schoolRepositoryProvider).fetchMySalarySlips(
            schoolId: active.schoolId,
            activeRole: active.type,
          );
      if (!mounted) return;
      setState(() => _slips = rows);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _endpointPending = e.isEndpointPending;
        _error = e.isEndpointPending ? null : e.message;
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return SecureScreenGuard(
      child: Scaffold(
        appBar: AppBar(title: const Text('My Salary Slips')),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_endpointPending) ...[
                    const EndpointPendingNotice(
                      featureName: 'Salary Slips',
                      endpointPath: '/api/v1/schools/:schoolId/salary-slips/me',
                    ),
                    const SizedBox(height: 12),
                  ],
                  if (_error != null)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Text(_error!),
                      ),
                    )
                  else if (_slips.isEmpty)
                    const Card(
                      child: Padding(
                        padding: EdgeInsets.all(16),
                        child: Text('No salary slips issued yet.'),
                      ),
                    )
                  else
                    for (final slip in _slips)
                      Card(
                        child: ListTile(
                          leading: const Icon(Icons.receipt_long),
                          title: Text(
                            '${slip['salary_month']}/${slip['salary_year']} • ${slip['slip_number'] ?? ''}',
                          ),
                          subtitle: Text(
                            'Net: ${formatInrPaise((slip['net_paise'] as num?) ?? 0)}',
                          ),
                          trailing: Chip(
                            label: Text((slip['status'] as String?) ?? 'issued'),
                          ),
                        ),
                      ),
                ],
              ),
      ),
    );
  }
}
