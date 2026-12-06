import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class GuardDashboard extends ConsumerStatefulWidget {
  const GuardDashboard({super.key});

  @override
  ConsumerState<GuardDashboard> createState() => _GuardDashboardState();
}

class _GuardDashboardState extends ConsumerState<GuardDashboard> {
  final _personCtrl = TextEditingController();
  final _purposeCtrl = TextEditingController();
  final _vehicleCtrl = TextEditingController();
  String _entryType = 'visitor_entry';
  bool _loading = true;
  bool _submitting = false;
  bool _endpointPending = false;
  List<Map<String, dynamic>> _logs = const [];

  @override
  void initState() {
    super.initState();
    _loadLogs();
  }

  @override
  void dispose() {
    _personCtrl.dispose();
    _purposeCtrl.dispose();
    _vehicleCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadLogs() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    setState(() {
      _loading = true;
      _endpointPending = false;
    });
    try {
      final rows = await ref
          .read(schoolRepositoryProvider)
          .fetchGateLogs(active.schoolId);
      if (!mounted) return;
      setState(() => _logs = rows);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _endpointPending = e.isEndpointPending);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _logGateEntry() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null ||
        _personCtrl.text.trim().isEmpty ||
        _purposeCtrl.text.trim().isEmpty) {
      return;
    }
    setState(() => _submitting = true);
    try {
      await ref.read(schoolRepositoryProvider).createGateLog(
        schoolId: active.schoolId,
        payload: {
          'entryType': _entryType,
          'direction': 'in',
          'personName': _personCtrl.text.trim(),
          'purpose': _purposeCtrl.text.trim(),
          if (_vehicleCtrl.text.trim().isNotEmpty)
            'vehicleNumber': _vehicleCtrl.text.trim(),
        },
      );
      _personCtrl.clear();
      _purposeCtrl.clear();
      _vehicleCtrl.clear();
      await _loadLogs();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _endpointPending = e.isEndpointPending);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            e.isEndpointPending
                ? 'Gate Logs API route pending deployment on server.'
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
    return Scaffold(
      appBar: AppBar(
        title: const Text('Security Guard Desk'),
        actions: [
          IconButton(
            tooltip: 'Alerts',
            icon: const Icon(Icons.notifications_outlined),
            onPressed: () => context.push('/shared/feed'),
          ),
          IconButton(
            tooltip: 'Account & Privacy',
            icon: const Icon(Icons.manage_accounts_outlined),
            onPressed: () => context.push('/shared/settings'),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          const ContextSwitcherBar(),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => context.push('/staff/leaves'),
                    icon: const Icon(Icons.event_available_outlined),
                    label: const Text('Leaves'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => context.push('/staff/salary'),
                    icon: const Icon(Icons.receipt_long_outlined),
                    label: const Text('Salary Slips'),
                  ),
                ),
              ],
            ),
          ),
          if (_endpointPending)
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              child: EndpointPendingNotice(
                featureName: 'Gate & Pickup Logs',
                endpointPath: '/api/v1/schools/:schoolId/gate-logs',
              ),
            ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'Record Gate Entry',
                      style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
                    ),
                    const SizedBox(height: 10),
                    DropdownButtonFormField<String>(
                      initialValue: _entryType,
                      decoration: const InputDecoration(labelText: 'Entry Type'),
                      items: const [
                        DropdownMenuItem(
                          value: 'visitor_entry',
                          child: Text('Visitor Entry'),
                        ),
                        DropdownMenuItem(
                          value: 'parent_pickup',
                          child: Text('Parent Pickup'),
                        ),
                        DropdownMenuItem(
                          value: 'student_late_arrival',
                          child: Text('Student Late Arrival'),
                        ),
                        DropdownMenuItem(
                          value: 'student_early_exit',
                          child: Text('Student Early Exit'),
                        ),
                        DropdownMenuItem(
                          value: 'delivery',
                          child: Text('School Delivery'),
                        ),
                      ],
                      onChanged: (v) {
                        if (v != null) setState(() => _entryType = v);
                      },
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _personCtrl,
                      decoration: const InputDecoration(labelText: 'Person Name'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _purposeCtrl,
                      decoration: const InputDecoration(labelText: 'Purpose / Note'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _vehicleCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Vehicle Number (optional)',
                      ),
                    ),
                    const SizedBox(height: 12),
                    FilledButton(
                      onPressed: _submitting ? null : _logGateEntry,
                      child: const Text('Log Gate Event'),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text(
              'Recent Gate Logs',
              style: Theme.of(context).textTheme.titleMedium,
            ),
          ),
          const SizedBox(height: 8),
          if (_loading)
            const Center(child: CircularProgressIndicator())
          else if (_logs.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 16),
              child: Card(
                child: Padding(
                  padding: EdgeInsets.all(14),
                  child: Text('No gate entries recorded today.'),
                ),
              ),
            )
          else
            for (final log in _logs)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Card(
                  child: ListTile(
                    title: Text((log['person_name'] as String?) ?? 'Visitor'),
                    subtitle: Text(
                      '${log['entry_type'] ?? ''} • ${log['purpose'] ?? ''}',
                    ),
                  ),
                ),
              ),
        ],
      ),
    );
  }
}
