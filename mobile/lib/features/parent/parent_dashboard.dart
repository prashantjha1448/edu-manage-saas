import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../core/widgets/common_widgets.dart';
import '../../core/widgets/role_mobile_shell.dart';
import '../../data/school_repository.dart';
import '../shared/academics_hub_screen.dart';
import '../shared/feed_notifications_screen.dart';
import '../shared/profile_settings_screen.dart';
import '../student/fees_payment_screen.dart';

class ParentDashboard extends ConsumerStatefulWidget {
  const ParentDashboard({super.key});

  @override
  ConsumerState<ParentDashboard> createState() => _ParentDashboardState();
}

class _ParentDashboardState extends ConsumerState<ParentDashboard> {
  final _shellKey = GlobalKey<RoleMobileShellState>();

  @override
  Widget build(BuildContext context) {
    return RoleMobileShell(
      key: _shellKey,
      notificationsTabIndex: 3,
      profileTabIndex: 4,
      tabs: [
        RoleNavTab(
          label: 'Home',
          icon: Icons.home_outlined,
          selectedIcon: Icons.home,
          builder: (_) => _ParentHomeView(
            onJumpTab: (i) => _shellKey.currentState?.switchToTab(i),
          ),
        ),
        RoleNavTab(
          label: 'Academics',
          icon: Icons.school_outlined,
          selectedIcon: Icons.school,
          builder: (_) => const AcademicsHubScreen(embedded: true),
        ),
        RoleNavTab(
          label: 'Fees',
          icon: Icons.payments_outlined,
          selectedIcon: Icons.payments,
          builder: (_) => const FeesPaymentScreen(embedded: true),
        ),
        RoleNavTab(
          label: 'Alerts',
          icon: Icons.notifications_outlined,
          selectedIcon: Icons.notifications,
          builder: (_) => const FeedNotificationsScreen(embedded: true),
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

class _ParentHomeView extends ConsumerStatefulWidget {
  const _ParentHomeView({required this.onJumpTab});
  final void Function(int tabIndex) onJumpTab;

  @override
  ConsumerState<_ParentHomeView> createState() => _ParentHomeViewState();
}

class _ParentHomeViewState extends ConsumerState<_ParentHomeView> {
  bool _loading = true;
  String? _error;
  int? _loadedChildId;

  Map<String, dynamic> _attendance = const {};
  Map<String, dynamic> _fees = const {};
  List<Map<String, dynamic>> _homework = const [];
  List<Map<String, dynamic>> _classTests = const [];
  List<Map<String, dynamic>> _announcements = const [];
  List<Map<String, dynamic>> _events = const [];
  Map<String, dynamic>? _eligibility;

  @override
  void initState() {
    super.initState();
    _loadDashboard();
  }

  Future<void> _loadDashboard() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    final studentId = active?.targetStudentId;
    if (active == null || studentId == null) return;
    _loadedChildId = studentId;

    setState(() {
      _loading = true;
      _error = null;
    });

    final repo = ref.read(schoolRepositoryProvider);
    final fmt = DateFormat('yyyy-MM-dd');
    final now = DateTime.now();
    final from = now.subtract(const Duration(days: 30));

    try {
      final results = await Future.wait([
        repo
            .fetchStudentAttendanceHistory(
              schoolId: active.schoolId,
              studentId: studentId,
              fromDate: fmt.format(from),
              toDate: fmt.format(now),
            )
            .catchError((_) => const <String, dynamic>{}),
        repo
            .fetchStudentFeeLedger(
                schoolId: active.schoolId, studentId: studentId)
            .catchError((_) => const <String, dynamic>{}),
        active.resolvedClassId != null
            ? repo
                .fetchHomework(
                  schoolId: active.schoolId,
                  classId: active.resolvedClassId!,
                  sectionId: active.resolvedSectionId,
                )
                .catchError((_) => const <Map<String, dynamic>>[])
            : Future.value(const <Map<String, dynamic>>[]),
        repo
            .fetchClassTests(
              schoolId: active.schoolId,
              classId: active.resolvedClassId,
              studentId: studentId,
            )
            .catchError((_) => const <Map<String, dynamic>>[]),
        repo
            .fetchSchoolAnnouncements(active.schoolId)
            .catchError((_) => const <Map<String, dynamic>>[]),
        repo
            .fetchCalendarEvents(
              schoolId: active.schoolId,
              fromDate: fmt.format(now),
            )
            .catchError((_) => const <Map<String, dynamic>>[]),
        repo
            .fetchStudentLoginEligibility(
                schoolId: active.schoolId, studentId: studentId)
            .then<Map<String, dynamic>?>((v) => v)
            .catchError((_) => null),
      ]);

      if (!mounted) return;
      setState(() {
        _attendance = results[0] as Map<String, dynamic>;
        _fees = results[1] as Map<String, dynamic>;
        _homework = results[2] as List<Map<String, dynamic>>;
        _classTests = results[3] as List<Map<String, dynamic>>;
        _announcements = results[4] as List<Map<String, dynamic>>;
        _events = results[5] as List<Map<String, dynamic>>;
        _eligibility = results[6] as Map<String, dynamic>?;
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
      title: 'All Parent & Child Tools',
      child: Wrap(
        spacing: 10,
        runSpacing: 10,
        children: [
          for (final item in [
            (Icons.assignment_outlined, 'Homework', '/teacher/homework'),
            (Icons.schedule_outlined, 'Timetable', '/academics/timetable'),
            (Icons.bar_chart_outlined, 'Results', '/student/results'),
            (Icons.quiz_outlined, 'Class Tests', '/academics/class-tests'),
            (Icons.workspaces_outline, 'Projects', '/academics/projects'),
            (Icons.directions_bus_outlined, 'Transport', '/student/transport'),
            (Icons.event_available_outlined, 'Leave Request', '/staff/leaves'),
            (Icons.calendar_month_outlined, 'Events & Holidays', '/shared/calendar'),
            (Icons.campaign_outlined, 'Announcements', '/shared/announcements'),
            (Icons.menu_book_outlined, 'Subjects', '/academics/subjects'),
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

    if (active.targetStudentId != _loadedChildId) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _loadDashboard());
    }

    if (_loading) return const SkeletonListView(itemCount: 5);
    if (_error != null) {
      return ErrorRetryView(message: _error!, onRetry: _loadDashboard);
    }

    final attSummary =
        (_attendance['summary'] as Map<String, dynamic>?) ?? const {};
    final totalDays = (attSummary['total'] as num?)?.toInt() ?? 0;
    final presentDays = (attSummary['present'] as num?)?.toInt() ?? 0;
    final attPct = totalDays > 0 ? (presentDays / totalDays) * 100.0 : 0.0;

    final totalDue = (_fees['totalDuePaise'] as num?) ?? 0;
    final invoices = (_fees['invoices'] as List?) ?? const [];
    final pendingInvCount =
        invoices.where((e) => (e as Map)['status'] != 'paid').length;
    final hasMultiChild =
        (auth?.contexts.where((c) => c.type.apiValue == 'parent').length ?? 0) >
            1;

    return RefreshIndicator(
      onRefresh: _loadDashboard,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
        children: [
          Text(
            'Hello, ${auth?.user?.name.split(' ').first ?? 'Parent'}',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 10),
          // Child summary card + switcher
          Card(
            color: AppColors.primarySoft,
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Row(
                children: [
                  CircleAvatar(
                    radius: 22,
                    backgroundColor: AppColors.primary,
                    foregroundColor: Colors.white,
                    child: Text(
                      active.primaryTitle.isNotEmpty
                          ? active.primaryTitle[0].toUpperCase()
                          : 'C',
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          active.student?.fullName ?? active.primaryTitle,
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: AppColors.ink,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          [
                            if (active.classSectionLabel.isNotEmpty)
                              active.classSectionLabel,
                            if ((active.student?.scholarNumber ?? '').isNotEmpty)
                              'Scholar ${active.student!.scholarNumber}',
                          ].join(' • '),
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.primaryDark,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (hasMultiChild || (auth?.contexts.length ?? 0) > 1)
                    OutlinedButton(
                      onPressed: () => showContextSwitcherSheet(context, ref),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(0, 38),
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                      ),
                      child: const Text('Switch'),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          AttendanceProgressCard(
            title: '30-Day Child Attendance',
            percentage: attPct,
            presentCount: presentDays,
            totalCount: totalDays,
            onTap: () => context.push('/student/attendance'),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: AppMetricTile(
                  icon: Icons.payments_outlined,
                  label: 'Fee Due',
                  value: formatInrPaise(totalDue),
                  subtitle: '$pendingInvCount invoice(s) pending',
                  tint: totalDue > 0 ? AppColors.warning : AppColors.success,
                  onTap: () => widget.onJumpTab(2),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: AppMetricTile(
                  icon: Icons.assignment_outlined,
                  label: 'Homework',
                  value: '${_homework.length}',
                  subtitle: 'Class tasks listed',
                  tint: AppColors.primary,
                  onTap: () => context.push('/teacher/homework'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: AppMetricTile(
                  icon: Icons.quiz_outlined,
                  label: 'Class Tests',
                  value: '${_classTests.length}',
                  subtitle: 'Reports available',
                  tint: AppColors.accent,
                  onTap: () => context.push('/academics/class-tests'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: AppMetricTile(
                  icon: Icons.event_outlined,
                  label: 'Upcoming Events',
                  value: '${_events.length}',
                  subtitle: 'School calendar',
                  tint: const Color(0xFF7C3AED),
                  onTap: () => context.push('/shared/calendar'),
                ),
              ),
            ],
          ),
          if (_eligibility != null) ...[
            const SizedBox(height: 12),
            Card(
              child: ListTile(
                leading: const Icon(Icons.verified_user_outlined,
                    color: AppColors.primary),
                title: Text(
                  _eligibility!['eligible'] == true
                      ? 'Independent Student Login Active'
                      : 'Parent-Managed Student Account',
                  style: const TextStyle(
                      fontSize: 13, fontWeight: FontWeight.w600),
                ),
                subtitle: Text(
                  (_eligibility!['reason'] as String?) ?? '',
                  style: const TextStyle(fontSize: 12),
                ),
              ),
            ),
          ],
          const SizedBox(height: 16),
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
                (Icons.how_to_reg_outlined, 'Attendance', '/student/attendance'),
                (Icons.schedule_outlined, 'Timetable', '/academics/timetable'),
                (Icons.bar_chart_outlined, 'Results', '/student/results'),
                (Icons.directions_bus_outlined, 'Bus Route', '/student/transport'),
                (Icons.event_available_outlined, 'Apply Leave', '/staff/leaves'),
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
            title: 'Recent Announcements',
            actionLabel: 'View All',
            onAction: () => context.push('/shared/announcements'),
          ),
          const SizedBox(height: 8),
          if (_announcements.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(14),
                child: Text('No recent announcements posted yet.'),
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
                  trailing: StatusBadge(
                    status: (a['category'] ?? 'notice').toString(),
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
