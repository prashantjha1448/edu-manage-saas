import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class ParentDashboard extends ConsumerStatefulWidget {
  const ParentDashboard({super.key});

  @override
  ConsumerState<ParentDashboard> createState() => _ParentDashboardState();
}

class _ParentDashboardState extends ConsumerState<ParentDashboard> {
  Map<String, dynamic>? _eligibility;
  int? _loadedForStudentId;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _checkEligibilityIfChildChanged();
  }

  Future<void> _checkEligibilityIfChildChanged() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    final studentId = active?.targetStudentId;
    if (active == null || studentId == null || _loadedForStudentId == studentId) {
      return;
    }
    _loadedForStudentId = studentId;
    try {
      final data = await ref
          .read(schoolRepositoryProvider)
          .fetchStudentLoginEligibility(
            schoolId: active.schoolId,
            studentId: studentId,
          );
      if (mounted) setState(() => _eligibility = data);
    } on ApiException {
      if (mounted) setState(() => _eligibility = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final active = ref.watch(authControllerProvider).value?.activeContext;
    if (active == null) return const SizedBox.shrink();

    // Refresh child-scoped card automatically when parent switches children
    if (active.targetStudentId != _loadedForStudentId) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _checkEligibilityIfChildChanged();
      });
    }

    final items = [
      (Icons.payments_outlined, 'Pay School Fees & Receipts', '/student/fees'),
      (Icons.how_to_reg_outlined, 'Child Attendance', '/student/attendance'),
      (Icons.assignment_outlined, 'Homework', '/teacher/homework'),
      (Icons.schedule_outlined, 'Class Timetable', '/academics/timetable'),
      (Icons.bar_chart_outlined, 'Results & Performance', '/student/results'),
      (Icons.directions_bus_outlined, 'Bus Route & Stop', '/student/transport'),
      (Icons.event_available_outlined, 'Leave Request', '/staff/leaves'),
      (Icons.calendar_month_outlined, 'Holidays & Events', '/shared/calendar'),
      (Icons.notifications_outlined, 'School Alerts & Feed', '/shared/feed'),
    ];

    return Scaffold(
      appBar: AppBar(
        title: const Text('Parent Portal'),
        actions: [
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
          if (_eligibility != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 6, 16, 4),
              child: Card(
                color: Colors.blue.shade50,
                child: ListTile(
                  leading: const Icon(Icons.verified_user_outlined),
                  title: Text(
                    'Independent Student Login: ${_eligibility!['eligible'] == true ? 'Eligible (Class 5+)' : 'Parent-Managed (Below Class 5)'}',
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                  ),
                  subtitle: Text(
                    (_eligibility!['reason'] as String?) ??
                        'Class-gated student safety policy active.',
                    style: const TextStyle(fontSize: 12),
                  ),
                ),
              ),
            ),
          const SizedBox(height: 6),
          for (final item in items)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              child: Card(
                child: ListTile(
                  leading: Icon(item.$1, color: Theme.of(context).colorScheme.primary),
                  title: Text(item.$2, style: const TextStyle(fontWeight: FontWeight.w600)),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => context.push(item.$3),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
