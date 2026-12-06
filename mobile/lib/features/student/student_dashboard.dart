import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/common_widgets.dart';

class StudentDashboard extends ConsumerWidget {
  const StudentDashboard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final active = ref.watch(authControllerProvider).value?.activeContext;
    if (active == null) return const SizedBox.shrink();

    final items = [
      (Icons.how_to_reg_outlined, 'Attendance', '/student/attendance'),
      (Icons.assignment_outlined, 'Homework', '/teacher/homework'),
      (Icons.schedule_outlined, 'Timetable & Subjects', '/academics/timetable'),
      (Icons.bar_chart_outlined, 'Results & Projects', '/student/results'),
      (Icons.directions_bus_outlined, 'Bus Route', '/student/transport'),
      (Icons.payments_outlined, 'Fee Status', '/student/fees'),
      (Icons.calendar_month_outlined, 'Calendar & Holidays', '/shared/calendar'),
      (Icons.notifications_outlined, 'Alerts & Feed', '/shared/feed'),
    ];

    return Scaffold(
      appBar: AppBar(
        title: const Text('Student Portal'),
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
          const SizedBox(height: 8),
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
