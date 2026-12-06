import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/models/user_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../data/school_repository.dart';

class AcademicsHubScreen extends ConsumerStatefulWidget {
  const AcademicsHubScreen({super.key, this.embedded = false});
  final bool embedded;

  @override
  ConsumerState<AcademicsHubScreen> createState() => _AcademicsHubScreenState();
}

class _AcademicsHubScreenState extends ConsumerState<AcademicsHubScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _classes = const [];
  List<Map<String, dynamic>> _subjects = const [];
  List<Map<String, dynamic>> _classSubjects = const [];
  List<Map<String, dynamic>> _exams = const [];
  int? _loadedKey;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    _loadedKey = active.contextId;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = ref.read(schoolRepositoryProvider);
      final isTeacher = active.type == ContextType.teacher;
      final res = await Future.wait([
        repo.fetchClasses(active.schoolId),
        repo.fetchSubjects(active.schoolId),
        repo.fetchClassSubjects(
          active.schoolId,
          classId: active.resolvedClassId,
          mine: isTeacher,
        ),
        repo.fetchSchoolExams(
          active.schoolId,
          academicYearId: active.resolvedAcademicYearId,
        ),
      ]);
      if (!mounted) return;
      setState(() {
        _classes = res[0];
        _subjects = res[1];
        _classSubjects = res[2];
        _exams = res[3];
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

    if (_loadedKey != active.contextId) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _load());
    }

    final isTeacher = active.type == ContextType.teacher;
    final modules = [
      (
        Icons.assignment_outlined,
        'Homework',
        isTeacher ? 'Create & grade homework' : 'Pending & submitted work',
        '/teacher/homework',
        AppColors.primary,
      ),
      (
        Icons.schedule_outlined,
        'Timetable',
        'Weekly class periods',
        '/academics/timetable',
        AppColors.accent,
      ),
      (
        Icons.menu_book_outlined,
        'Subjects',
        '${_subjects.length} subjects active',
        '/academics/subjects',
        const Color(0xFF7C3AED),
      ),
      (
        Icons.bar_chart_outlined,
        isTeacher ? 'Exam Marks' : 'Results & Marks',
        '${_exams.length} school exams',
        isTeacher ? '/teacher/marks' : '/student/results',
        AppColors.success,
      ),
      (
        Icons.quiz_outlined,
        'Class Test Reports',
        'Weekly quiz & test scores',
        '/academics/class-tests',
        AppColors.warning,
      ),
      (
        Icons.workspaces_outline,
        'Projects',
        'Assignments & submissions',
        '/academics/projects',
        const Color(0xFF0D9488),
      ),
      (
        Icons.how_to_reg_outlined,
        'Attendance',
        isTeacher ? 'Mark class attendance' : '30-day attendance log',
        isTeacher ? '/teacher/attendance' : '/student/attendance',
        AppColors.primaryDark,
      ),
      (
        Icons.directions_bus_outlined,
        'Transport',
        'Routes & bus stop details',
        '/student/transport',
        const Color(0xFFEA580C),
      ),
      (
        Icons.campaign_outlined,
        'Announcements',
        'School circulars & events',
        '/shared/announcements',
        const Color(0xFFDB2777),
      ),
    ];

    final body = _loading
        ? const SkeletonListView(itemCount: 4)
        : _error != null
            ? ErrorRetryView(message: _error!, onRetry: _load)
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
                  children: [
                    if (active.classSectionLabel.isNotEmpty)
                      Card(
                        color: AppColors.primarySoft,
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Row(
                            children: [
                              const Icon(Icons.class_outlined,
                                  color: AppColors.primary),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      active.primaryTitle,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                        color: AppColors.ink,
                                      ),
                                    ),
                                    Text(
                                      'Enrolled in ${active.classSectionLabel}',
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
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Expanded(
                          child: AppMetricTile(
                            icon: Icons.apartment_outlined,
                            label: isTeacher ? 'Assigned' : 'School Classes',
                            value: isTeacher
                                ? '${_classSubjects.length}'
                                : '${_classes.length}',
                            subtitle: isTeacher ? 'Subject slots' : 'Active grades',
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: AppMetricTile(
                            icon: Icons.auto_stories_outlined,
                            label: 'Subjects',
                            value: '${_subjects.length}',
                            tint: AppColors.accent,
                            onTap: () => context.push('/academics/subjects'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 18),
                    const AppSectionHeader(title: 'Academic Modules'),
                    const SizedBox(height: 8),
                    for (final m in modules) ...[
                      Card(
                        child: ListTile(
                          contentPadding: const EdgeInsets.symmetric(
                              horizontal: 14, vertical: 6),
                          leading: Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: m.$5.withAlpha(24),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Icon(m.$1, color: m.$5, size: 22),
                          ),
                          title: Text(
                            m.$2,
                            style: const TextStyle(
                              fontWeight: FontWeight.w600,
                              fontSize: 15,
                            ),
                          ),
                          subtitle: Text(
                            m.$3,
                            style: const TextStyle(fontSize: 12),
                          ),
                          trailing: const Icon(Icons.chevron_right,
                              color: AppColors.muted),
                          onTap: () => context.push(m.$4),
                        ),
                      ),
                      const SizedBox(height: 8),
                    ],
                  ],
                ),
              );

    if (widget.embedded) return body;
    return Scaffold(
      appBar: AppBar(title: const Text('Academics & Classes')),
      body: body,
    );
  }
}
