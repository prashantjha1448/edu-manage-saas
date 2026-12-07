import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class ExamResultsScreen extends ConsumerStatefulWidget {
  const ExamResultsScreen({super.key, this.embedded = false});
  final bool embedded;

  @override
  ConsumerState<ExamResultsScreen> createState() => _ExamResultsScreenState();
}

class _ExamResultsScreenState extends ConsumerState<ExamResultsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _exams = const [];
  int? _selectedExamId;
  Map<String, dynamic>? _result;
  Map<String, dynamic>? _performance;
  int? _loadedStudentId;

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  Future<void> _loadAll() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    final studentId = active?.targetStudentId;
    if (active == null || studentId == null) {
      setState(() {
        _loading = false;
        _error = 'Select a student or parent child profile first.';
      });
      return;
    }

    _loadedStudentId = studentId;
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final repo = ref.read(schoolRepositoryProvider);
      final exams = await repo.fetchSchoolExams(
        active.schoolId,
        academicYearId: active.resolvedAcademicYearId,
      );
      Map<String, dynamic>? perf;
      try {
        perf = await repo.fetchStudentPerformance(
          schoolId: active.schoolId,
          studentId: studentId,
        );
      } catch (_) {}

      final publishedFirst =
          exams.where((e) => e['is_published'] == true).firstOrNull ??
              exams.firstOrNull;
      final defaultExamId = (publishedFirst?['id'] as num?)?.toInt();

      Map<String, dynamic>? result;
      if (defaultExamId != null) {
        try {
          result = await repo.fetchExamResult(
            schoolId: active.schoolId,
            examId: defaultExamId,
            studentId: studentId,
          );
        } on ApiException {
          result = null;
        }
      }

      if (!mounted) return;
      setState(() {
        _exams = exams;
        _selectedExamId = defaultExamId;
        _performance = perf;
        _result = result;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _selectExam(int examId) async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    final studentId = active?.targetStudentId;
    if (active == null || studentId == null) return;
    setState(() {
      _selectedExamId = examId;
      _result = null;
      _error = null;
    });
    try {
      final res = await ref.read(schoolRepositoryProvider).fetchExamResult(
            schoolId: active.schoolId,
            examId: examId,
            studentId: studentId,
          );
      if (mounted) setState(() => _result = res);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final active = ref.watch(authControllerProvider).value?.activeContext;
    if (active != null && active.targetStudentId != _loadedStudentId) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _loadAll());
    }

    final summary = (_result?['summary'] as Map<String, dynamic>?) ?? const {};
    final marks = (_result?['marks'] as List?)
            ?.whereType<Map<String, dynamic>>()
            .toList() ??
        const [];
    final percentage = (summary['percentage'] as num?)?.toDouble() ?? 0;

    final body = _loading
        ? const SkeletonListView(itemCount: 4)
        : RefreshIndicator(
            onRefresh: _loadAll,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
              children: [
                if (_performance != null) ...[
                  Row(
                    children: [
                      Expanded(
                        child: AppMetricTile(
                          icon: Icons.school_outlined,
                          label: 'Exam Avg',
                          value:
                              '${((_performance!['exams']?['percentage'] as num?) ?? 0).toStringAsFixed(1)}%',
                          tint: AppColors.primary,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: AppMetricTile(
                          icon: Icons.quiz_outlined,
                          label: 'Class Tests Avg',
                          value:
                              '${((_performance!['classTests']?['percentage'] as num?) ?? 0).toStringAsFixed(1)}%',
                          tint: AppColors.accent,
                          onTap: () => context.push('/academics/class-tests'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                ],
                if (_exams.isNotEmpty) ...[
                  DropdownButtonFormField<int>(
                    initialValue: _selectedExamId,
                    decoration:
                        const InputDecoration(labelText: 'Select Examination'),
                    items: _exams
                        .map((e) => DropdownMenuItem<int>(
                              value: (e['id'] as num).toInt(),
                              child: Text(
                                '${e['name']} (${e['is_published'] == true ? 'Published' : 'Upcoming'})',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) _selectExam(v);
                    },
                  ),
                  const SizedBox(height: 14),
                ],
                if (_error != null) ...[
                  Card(
                    color: AppColors.warningSoft,
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Text(
                        _error!,
                        style: const TextStyle(color: AppColors.warning),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                ],
                if (_result != null) ...[
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  'Overall Grade: ${summary['grade'] ?? '-'}',
                                  style: const TextStyle(
                                    fontSize: 17,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                              Text(
                                '${percentage.toStringAsFixed(1)}%',
                                style: const TextStyle(
                                  fontSize: 18,
                                  fontWeight: FontWeight.w800,
                                  color: AppColors.primary,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(8),
                            child: LinearProgressIndicator(
                              value: (percentage / 100).clamp(0.0, 1.0),
                              minHeight: 8,
                              backgroundColor: AppColors.borderMuted,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'Marks Obtained: ${summary['totalObtained'] ?? 0} / ${summary['totalMax'] ?? 0}',
                            style: const TextStyle(
                                fontSize: 12, color: AppColors.muted),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  for (final m in marks) ...[
                    Card(
                      child: ListTile(
                        title: Text(
                          '${m['subject_name'] ?? 'Subject'}',
                          style: const TextStyle(fontWeight: FontWeight.w600),
                        ),
                        subtitle: Text(m['remarks']?.toString() ?? ''),
                        trailing: Text(
                          m['is_absent'] == true
                              ? 'ABSENT'
                              : '${m['marks_obtained'] ?? 0} / ${m['max_marks'] ?? 100}',
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            color: AppColors.ink,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                ] else if (_exams.isEmpty)
                  const EmptyStateView(
                    icon: Icons.bar_chart_outlined,
                    title: 'No Examinations Published Yet',
                    message:
                        'Exam schedules and published report cards will appear here.',
                  ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () => context.push('/academics/class-tests'),
                        icon: const Icon(Icons.quiz_outlined, size: 18),
                        label: const Text('Class Tests'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () => context.push('/academics/projects'),
                        icon: const Icon(Icons.workspaces_outline, size: 18),
                        label: const Text('Projects'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          );

    return SecureScreenGuard(
      child: widget.embedded
          ? body
          : Scaffold(
              appBar: AppBar(title: const Text('Results & Academic Performance')),
              body: body,
            ),
    );
  }
}
