import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class LeavesScreen extends ConsumerStatefulWidget {
  const LeavesScreen({super.key});

  @override
  ConsumerState<LeavesScreen> createState() => _LeavesScreenState();
}

class _LeavesScreenState extends ConsumerState<LeavesScreen> {
  final _reasonCtrl = TextEditingController();
  String _leaveType = 'casual';
  DateTime _startDate = DateTime.now();
  DateTime _endDate = DateTime.now();
  bool _loading = true;
  bool _submitting = false;
  bool _endpointPending = false;
  String? _error;
  List<Map<String, dynamic>> _leaves = const [];

  @override
  void initState() {
    super.initState();
    _loadLeaves();
  }

  @override
  void dispose() {
    _reasonCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadLeaves() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    setState(() {
      _loading = true;
      _error = null;
      _endpointPending = false;
    });
    try {
      final rows =
          await ref.read(schoolRepositoryProvider).fetchLeaves(active.schoolId);
      if (!mounted) return;
      setState(() => _leaves = rows);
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

  Future<void> _submitLeave() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null || _reasonCtrl.text.trim().isEmpty) return;

    setState(() => _submitting = true);
    final fmt = DateFormat('yyyy-MM-dd');
    try {
      await ref.read(schoolRepositoryProvider).applyLeave(
            schoolId: active.schoolId,
            leaveType: _leaveType,
            startDate: fmt.format(_startDate),
            endDate: fmt.format(_endDate),
            reason: _reasonCtrl.text.trim(),
          );
      _reasonCtrl.clear();
      await _loadLeaves();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _endpointPending = e.isEndpointPending);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            e.isEndpointPending
                ? 'Leave API route pending deployment on server.'
                : e.message,
          ),
        ),
      );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final fmt = DateFormat('yyyy-MM-dd');
    return Scaffold(
      appBar: AppBar(title: const Text('Leave Management')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_endpointPending) ...[
            const EndpointPendingNotice(
              featureName: 'Leave Management',
              endpointPath: '/api/v1/schools/:schoolId/leaves',
            ),
            const SizedBox(height: 12),
          ],
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Apply for Leave',
                    style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: _leaveType,
                    decoration: const InputDecoration(labelText: 'Leave Type'),
                    items: const [
                      DropdownMenuItem(value: 'casual', child: Text('Casual')),
                      DropdownMenuItem(value: 'sick', child: Text('Sick')),
                      DropdownMenuItem(value: 'earned', child: Text('Earned')),
                      DropdownMenuItem(
                        value: 'emergency',
                        child: Text('Emergency'),
                      ),
                      DropdownMenuItem(value: 'other', child: Text('Other')),
                    ],
                    onChanged: (v) {
                      if (v != null) setState(() => _leaveType = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () async {
                            final picked = await showDatePicker(
                              context: context,
                              initialDate: _startDate,
                              firstDate: DateTime(2025),
                              lastDate: DateTime(2028),
                            );
                            if (picked != null) {
                              setState(() {
                                _startDate = picked;
                                if (_endDate.isBefore(_startDate)) {
                                  _endDate = _startDate;
                                }
                              });
                            }
                          },
                          child: Text('From: ${fmt.format(_startDate)}'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () async {
                            final picked = await showDatePicker(
                              context: context,
                              initialDate: _endDate,
                              firstDate: _startDate,
                              lastDate: DateTime(2028),
                            );
                            if (picked != null) {
                              setState(() => _endDate = picked);
                            }
                          },
                          child: Text('To: ${fmt.format(_endDate)}'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _reasonCtrl,
                    maxLines: 2,
                    decoration: const InputDecoration(labelText: 'Reason'),
                  ),
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed: _submitting ? null : _submitLeave,
                    child: const Text('Submit Leave Request'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Text(
            'My Leave History',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          if (_loading)
            const Center(child: CircularProgressIndicator())
          else if (_error != null)
            Text(_error!)
          else if (_leaves.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Text('No leave applications found.'),
              ),
            )
          else
            for (final leave in _leaves)
              Card(
                child: ListTile(
                  title: Text(
                    '${leave['leave_type'] ?? 'leave'} (${leave['start_date']} → ${leave['end_date']})',
                  ),
                  subtitle: Text((leave['reason'] as String?) ?? ''),
                  trailing: Chip(
                    label: Text((leave['status'] as String?) ?? 'pending'),
                  ),
                ),
              ),
        ],
      ),
    );
  }
}
