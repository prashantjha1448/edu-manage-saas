import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../core/widgets/common_widgets.dart';
import '../../core/widgets/role_mobile_shell.dart';
import '../../data/school_repository.dart';
import '../shared/academics_hub_screen.dart';
import '../shared/leaves_screen.dart';
import '../shared/profile_settings_screen.dart';
import 'attendance_mark_screen.dart';

class TeacherDashboard extends ConsumerStatefulWidget {
  const TeacherDashboard({super.key});

  @override
  ConsumerState<TeacherDashboard> createState() => _TeacherDashboardState();
}

class _TeacherDashboardState extends ConsumerState<TeacherDashboard> {
  final _shellKey = GlobalKey<RoleMobileShellState>();

  @override
  Widget build(BuildContext context) {
    return RoleMobileShell(
      key: _shellKey,
      profileTabIndex: 4,
      onOpenNotificationsRoute: () => context.push('/shared/feed'),
      tabs: [
        RoleNavTab(
          label: 'Home',
          icon: Icons.home_outlined,
          selectedIcon: Icons.home,
          builder: (_) => _TeacherHomeView(
            onJumpTab: (i) => _shellKey.currentState?.switchToTab(i),
          ),
        ),
        RoleNavTab(
          label: 'Attendance',
          icon: Icons.fact_check_outlined,
          selectedIcon: Icons.fact_check,
          builder: (_) => const AttendanceMarkScreen(embedded: true),
        ),
        RoleNavTab(
          label: 'Classes',
          icon: Icons.class_outlined,
          selectedIcon: Icons.class_,
          builder: (_) => const AcademicsHubScreen(embedded: true),
        ),
        RoleNavTab(
          label: 'Leave',
          icon: Icons.event_available_outlined,
          selectedIcon: Icons.event_available,
          builder: (_) => const LeavesScreen(embedded: true),
        ),
        RoleNavTab(
          label: 'Profile',
          icon: Icons.person_outline,
          selectedIcon: Icons.person,
          builder: (_) => const ProfileSettingsScreen(embedded: true),
        ),
      ],
    );
  }
}

class _TeacherHomeView extends ConsumerStatefulWidget {
  const _TeacherHomeView({required this.onJumpTab});
  final void Function(int tabIndex) onJumpTab;

  @override
  ConsumerState<_TeacherHomeView> createState() => _TeacherHomeViewState();
}

class _TeacherHomeViewState extends ConsumerState<_TeacherHomeView> {
  bool _loading = true;
  String? _error;
  int? _loadedContextId;

  List<Map<String, dynamic>> _timetable = const [];
  List<Map<String, dynamic>> _assigned = const [];
  List<Map<String, dynamic>> _leaves = const [];
  List<Map<String, dynamic>> _slips = const [];
  List<Map<String, dynamic>> _announcements = const [];

  @override
  void initState() {
    super.initState();
    _loadDashboard();
  }

  Future<void> _loadDashboard() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    _loadedContextId = active.contextId;
    setState(() {
      _loading = true;
      _error = null;
    });

    final repo = ref.read(schoolRepositoryProvider);
    try {
      final res = await Future.wait([
        repo
            .fetchTeacherTimetable(active.schoolId)
            .catchError((_) => const <Map<String, dynamic>>[]),
        repo
            .fetchClassSubjects(active.schoolId, mine: true)
            .catchError((_) => const <Map<String, dynamic>>[]),
        repo
            .fetchLeaves(active.schoolId)
            .catchError((_) => const <Map<String, dynamic>>[]),
        repo
            .fetchMySalarySlips(
              schoolId: active.schoolId,
              activeRole: active.type,
            )
            .catchError((_) => const <Map<String, dynamic>>[]),
        repo
            .fetchSchoolAnnouncements(active.schoolId)
            .catchError((_) => const <Map<String, dynamic>>[]),
      ]);
      if (!mounted) return;
      setState(() {
        _timetable = res[0];
        _assigned = res[1];
        _leaves = res[2];
        _slips = res[3];
        _announcements = res[4];
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _openMoreSheet() {
    showAppBottomSheet<void>(
      context: context,
      title: 'Teacher Tools',
      child: Wrap(
        spacing: 10,
        runSpacing: 10,
        children: [
          for (final item in [
            (Icons.assignment_outlined, 'Homework', '/teacher/homework'),
            (Icons.grading_outlined, 'Marks Entry', '/teacher/marks'),
            (Icons.quiz_outlined, 'Class Tests', '/academics/class-tests'),
            (Icons.workspaces_outline, 'Projects', '/academics/projects'),
            (Icons.schedule_outlined, 'Timetable', '/academics/timetable'),
            (Icons.receipt_long_outlined, 'Salary Slips', '/staff/salary'),
            (Icons.notifications_outlined, 'Notifications', '/shared/feed'),
            (Icons.campaign_outlined, 'Announcements', '/shared/announcements'),
          ])
            ActionChip(
              avatar: Icon(item.$1, size: 17, color: AppColors.primary),
              label: Text(item.$2),
              onPressed: () {
                Navigator.of(context).pop();
                context.push(item.$3);
              },
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authControllerProvider).value;
    final active = auth?.activeContext;
    if (active == null) return const SizedBox.shrink();

    if (active.contextId != _loadedContextId) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _loadDashboard());
    }

    if (_loading) return const SkeletonListView(itemCount: 5);
    if (_error != null) {
      return ErrorRetryView(message: _error!, onRetry: _loadDashboard);
    }

    final todayWeekday = DateTime.now().weekday;
    final todaySlots = _timetable
        .where((s) => (s['day_of_week'] as num?)?.toInt() == todayWeekday)
        .toList();
    final pendingLeaves =
        _leaves.where((l) => l['status'] == 'pending').length;
    final latestSlip = _slips.firstOrNull;

    return RefreshIndicator(
      onRefresh: _loadDashboard,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Hello, ${auth?.user?.name.split(' ').first ?? 'Faculty'}',
                      style: Theme.of(context).textTheme.headlineSmall,
                    ),
                    Text(
                      '${active.qualification ?? 'Teacher'} • ${active.employeeCode ?? active.schoolCode}',
                      style: const TextStyle(
                          fontSize: 12, color: AppColors.muted),
                    ),
                  ],
                ),
              ),
              FilledButton.icon(
                onPressed: () => widget.onJumpTab(1),
                icon: const Icon(Icons.fact_check_outlined, size: 18),
                label: const Text('Attendance'),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: AppMetricTile(
                  icon: Icons.class_outlined,
                  label: 'Classes Assigned',
                  value: '${_assigned.length}',
                  subtitle: 'Subject allocations',
                  tint: AppColors.primary,
                  onTap: () => widget.onJumpTab(2),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: AppMetricTile(
                  icon: Icons.schedule_outlined,
                  label: "Today's Periods",
                  value: '${todaySlots.length}',
                  subtitle: 'Scheduled classes',
                  tint: AppColors.accent,
                  onTap: () => context.push('/academics/timetable'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: AppMetricTile(
                  icon: Icons.event_available_outlined,
                  label: 'Leave Status',
                  value: '${_leaves.length}',
                  subtitle: '$pendingLeaves pending',
                  tint: AppColors.warning,
                  onTap: () => widget.onJumpTab(3),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: AppMetricTile(
                  icon: Icons.receipt_long_outlined,
                  label: 'Latest Salary',
                  value: latestSlip != null
                      ? formatInrPaise((latestSlip['net_paise'] as num?) ?? 0)
                      : 'No Slips',
                  subtitle: latestSlip != null
                      ? '${latestSlip['salary_month']}/${latestSlip['salary_year']}'
                      : 'Payroll',
                  tint: AppColors.success,
                  onTap: () => context.push('/staff/salary'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          AppSectionHeader(
            title: "Today's Schedule",
            actionLabel: 'Full Week',
            onAction: () => context.push('/academics/timetable'),
          ),
          const SizedBox(height: 8),
          if (todaySlots.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(14),
                child: Text('No periods scheduled for today.'),
              ),
            )
          else
            for (final slot in todaySlots.take(4)) ...[
              Card(
                child: ListTile(
                  leading: CircleAvatar(
                    backgroundColor: AppColors.primarySoft,
                    foregroundColor: AppColors.primaryDark,
                    child: Text('P${slot['period_number'] ?? ''}'),
                  ),
                  title: Text(
                    (slot['subject_name'] ?? 'Class').toString(),
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  subtitle: Text(
                    '${slot['class_name'] ?? ''} ${slot['section_name'] ?? ''} • ${slot['start_time']} - ${slot['end_time']}',
                  ),
                ),
              ),
              const SizedBox(height: 8),
            ],
          const SizedBox(height: 14),
          AppSectionHeader(
            title: 'Quick Actions',
            actionLabel: 'More',
            onAction: _openMoreSheet,
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final act in [
                (Icons.assignment_outlined, 'Homework', '/teacher/homework'),
                (Icons.grading_outlined, 'Marks', '/teacher/marks'),
                (Icons.quiz_outlined, 'Class Tests', '/academics/class-tests'),
                (Icons.workspaces_outline, 'Projects', '/academics/projects'),
                (Icons.notifications_outlined, 'Alerts', '/shared/feed'),
              ])
                ActionChip(
                  avatar: Icon(act.$1, size: 17, color: AppColors.primary),
                  label: Text(act.$2),
                  onPressed: () => context.push(act.$3),
                ),
            ],
          ),
          const SizedBox(height: 16),
          AppSectionHeader(
            title: 'Announcements',
            actionLabel: 'View All',
            onAction: () => context.push('/shared/announcements'),
          ),
          const SizedBox(height: 8),
          if (_announcements.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(14),
                child: Text('No school announcements posted.'),
              ),
            )
          else
            for (final a in _announcements.take(3)) ...[
              Card(
                child: ListTile(
                  title: Text(
                    (a['title'] ?? '').toString(),
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  subtitle: Text(
                    (a['body'] ?? '').toString(),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
              const SizedBox(height: 8),
            ],
        ],
      ),
    );
  }
}
