import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../core/widgets/role_mobile_shell.dart';
import '../../data/school_repository.dart';
import '../shared/academics_hub_screen.dart';
import '../shared/profile_settings_screen.dart';
import 'exam_results_screen.dart';
import 'timetable_screen.dart';

class StudentDashboard extends ConsumerStatefulWidget {
  const StudentDashboard({super.key});

  @override
  ConsumerState<StudentDashboard> createState() => _StudentDashboardState();
}

class _StudentDashboardState extends ConsumerState<StudentDashboard> {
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
          builder: (_) => _StudentHomeView(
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
          label: 'Timetable',
          icon: Icons.schedule_outlined,
          selectedIcon: Icons.schedule,
          builder: (_) => const TimetableScreen(embedded: true),
        ),
        RoleNavTab(
          label: 'Results',
          icon: Icons.bar_chart_outlined,
          selectedIcon: Icons.bar_chart,
          builder: (_) => const ExamResultsScreen(embedded: true),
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

class _StudentHomeView extends ConsumerStatefulWidget {
  const _StudentHomeView({required this.onJumpTab});
  final void Function(int tabIndex) onJumpTab;

  @override
  ConsumerState<_StudentHomeView> createState() => _StudentHomeViewState();
}

class _StudentHomeViewState extends ConsumerState<_StudentHomeView> {
  bool _loading = true;
  String? _error;
  int? _loadedStudentId;

  Map<String, dynamic> _attendance = const {};
  Map<String, dynamic> _performance = const {};
  List<Map<String, dynamic>> _timetable = const [];
  List<Map<String, dynamic>> _homework = const [];
  List<Map<String, dynamic>> _exams = const [];
  List<Map<String, dynamic>> _classTests = const [];
  List<Map<String, dynamic>> _projects = const [];
  List<Map<String, dynamic>> _announcements = const [];

  @override
  void initState() {
    super.initState();
    _loadDashboard();
  }

  Future<void> _loadDashboard() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    final studentId = active?.targetStudentId;
    if (active == null || studentId == null) return;
    _loadedStudentId = studentId;

    setState(() {
      _loading = true;
      _error = null;
    });

    final repo = ref.read(schoolRepositoryProvider);
    final fmt = DateFormat('yyyy-MM-dd');
    final now = DateTime.now();
    final from = now.subtract(const Duration(days: 30));

    try {
      final res = await Future.wait([
        repo
            .fetchStudentAttendanceHistory(
              schoolId: active.schoolId,
              studentId: studentId,
              fromDate: fmt.format(from),
              toDate: fmt.format(now),
            )
            .catchError((_) => const <String, dynamic>{}),
        repo
            .fetchStudentPerformance(
              schoolId: active.schoolId,
              studentId: studentId,
            )
            .catchError((_) => const <String, dynamic>{}),
        (active.resolvedAcademicYearId != null &&
                active.resolvedSectionId != null)
            ? repo
                .fetchTimetable(
                  schoolId: active.schoolId,
                  academicYearId: active.resolvedAcademicYearId!,
                  sectionId: active.resolvedSectionId!,
                )
                .catchError((_) => const <Map<String, dynamic>>[])
            : Future.value(const <Map<String, dynamic>>[]),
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
            .fetchSchoolExams(
              active.schoolId,
              academicYearId: active.resolvedAcademicYearId,
            )
            .catchError((_) => const <Map<String, dynamic>>[]),
        repo
            .fetchClassTests(
              schoolId: active.schoolId,
              classId: active.resolvedClassId,
              studentId: studentId,
            )
            .catchError((_) => const <Map<String, dynamic>>[]),
        repo
            .fetchProjects(
              schoolId: active.schoolId,
              classId: active.resolvedClassId,
              studentId: studentId,
            )
            .catchError((_) => const <Map<String, dynamic>>[]),
        repo
            .fetchSchoolAnnouncements(active.schoolId)
            .catchError((_) => const <Map<String, dynamic>>[]),
      ]);

      if (!mounted) return;
      setState(() {
        _attendance = res[0] as Map<String, dynamic>;
        _performance = res[1] as Map<String, dynamic>;
        _timetable = res[2] as List<Map<String, dynamic>>;
        _homework = res[3] as List<Map<String, dynamic>>;
        _exams = res[4] as List<Map<String, dynamic>>;
        _classTests = res[5] as List<Map<String, dynamic>>;
        _projects = res[6] as List<Map<String, dynamic>>;
        _announcements = res[7] as List<Map<String, dynamic>>;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final active = ref.watch(authControllerProvider).value?.activeContext;
    if (active == null) return const SizedBox.shrink();

    if (active.targetStudentId != _loadedStudentId) {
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
    final todaySlots = _timetable
        .where((s) => (s['day_of_week'] as num?)?.toInt() == DateTime.now().weekday)
        .toList();
    final examAvg =
        (_performance['exams']?['percentage'] as num?)?.toDouble() ?? 0.0;

    return RefreshIndicator(
      onRefresh: _loadDashboard,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
        children: [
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
                          : 'S',
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          active.primaryTitle,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Text(
                          [
                            if (active.classSectionLabel.isNotEmpty)
                              active.classSectionLabel,
                            if ((active.scholarNumber ?? '').isNotEmpty)
                              'Scholar ${active.scholarNumber}',
                            if (active.rollNumber != null)
                              'Roll #${active.rollNumber}',
                          ].join(' • '),
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.primaryDark,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          AttendanceProgressCard(
            title: 'Attendance Percentage (30 Days)',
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
                  icon: Icons.assignment_outlined,
                  label: 'Homework',
                  value: '${_homework.length}',
                  subtitle: 'Class tasks',
                  tint: AppColors.primary,
                  onTap: () => context.push('/teacher/homework'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: AppMetricTile(
                  icon: Icons.bar_chart_outlined,
                  label: 'Latest Results',
                  value: '${examAvg.toStringAsFixed(1)}%',
                  subtitle: '${_exams.length} exams',
                  tint: AppColors.success,
                  onTap: () => widget.onJumpTab(3),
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
                  subtitle: 'View scores',
                  tint: AppColors.accent,
                  onTap: () => context.push('/academics/class-tests'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: AppMetricTile(
                  icon: Icons.workspaces_outline,
                  label: 'Projects',
                  value: '${_projects.length}',
                  subtitle: 'Submissions',
                  tint: AppColors.warning,
                  onTap: () => context.push('/academics/projects'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          AppSectionHeader(
            title: "Today's Timetable",
            actionLabel: 'View Week',
            onAction: () => widget.onJumpTab(2),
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
                    (slot['subject_name'] ?? 'Subject').toString(),
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  subtitle: Text('${slot['start_time']} - ${slot['end_time']}'),
                ),
              ),
              const SizedBox(height: 8),
            ],
          const SizedBox(height: 14),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final act in [
                (Icons.payments_outlined, 'Fees Status', '/student/fees'),
                (Icons.directions_bus_outlined, 'Bus Route', '/student/transport'),
                (Icons.event_available_outlined, 'Leave Request', '/staff/leaves'),
                (Icons.menu_book_outlined, 'Subjects', '/academics/subjects'),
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
            title: 'School Announcements',
            actionLabel: 'View All',
            onAction: () => context.push('/shared/announcements'),
          ),
          const SizedBox(height: 8),
          if (_announcements.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(14),
                child: Text('No school announcements posted yet.'),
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
