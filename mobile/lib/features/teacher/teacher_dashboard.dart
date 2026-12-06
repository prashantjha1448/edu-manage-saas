import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/common_widgets.dart';

class TeacherDashboard extends ConsumerWidget {
  const TeacherDashboard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final active = ref.watch(authControllerProvider).value?.activeContext;
    if (active == null) return const SizedBox.shrink();

    final tiles = [
      _DashAction(
        icon: Icons.fact_check_outlined,
        title: 'Mark Attendance',
        subtitle: 'Class attendance sheet & bulk save',
        onTap: () => context.push('/teacher/attendance'),
      ),
      _DashAction(
        icon: Icons.assignment_outlined,
        title: 'Homework',
        subtitle: 'Assign & review class homework',
        onTap: () => context.push('/teacher/homework'),
      ),
      _DashAction(
        icon: Icons.grading_outlined,
        title: 'Exam Marks & Tests',
        subtitle: 'Enter bulk marks & class tests',
        onTap: () => context.push('/teacher/marks'),
      ),
      _DashAction(
        icon: Icons.schedule_outlined,
        title: 'Class Schedule',
        subtitle: 'Section timetable & subjects',
        onTap: () => context.push('/academics/timetable'),
      ),
      _DashAction(
        icon: Icons.event_available_outlined,
        title: 'Leave Requests',
        subtitle: 'Apply & track leave status',
        onTap: () => context.push('/staff/leaves'),
      ),
      _DashAction(
        icon: Icons.receipt_long_outlined,
        title: 'Salary Slips',
        subtitle: 'Protected monthly payroll slips',
        onTap: () => context.push('/staff/salary'),
      ),
      _DashAction(
        icon: Icons.calendar_month_outlined,
        title: 'Calendar & Holidays',
        subtitle: 'School events & vacations',
        onTap: () => context.push('/shared/calendar'),
      ),
      _DashAction(
        icon: Icons.campaign_outlined,
        title: 'Alerts & Feed',
        subtitle: 'Broadcasts, notifications & feed',
        onTap: () => context.push('/shared/feed'),
      ),
    ];

    return Scaffold(
      appBar: AppBar(
        title: const Text('Teacher Workspace'),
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
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: Text(
              '${active.qualification ?? 'Faculty'} • ${active.specialization ?? active.schoolName}',
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: Colors.grey.shade700,
                  ),
            ),
          ),
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              crossAxisSpacing: 10,
              mainAxisSpacing: 10,
              childAspectRatio: 1.15,
            ),
            itemCount: tiles.length,
            itemBuilder: (ctx, i) {
              final t = tiles[i];
              return Card(
                child: InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: t.onTap,
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Icon(
                          t.icon,
                          size: 28,
                          color: Theme.of(ctx).colorScheme.primary,
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              t.title,
                              style: const TextStyle(
                                fontWeight: FontWeight.w600,
                                fontSize: 15,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              t.subtitle,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 12,
                                color: Colors.grey.shade600,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              );
            },
          ),
        ],
      ),
    );
  }
}

class _DashAction {
  const _DashAction({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
}
