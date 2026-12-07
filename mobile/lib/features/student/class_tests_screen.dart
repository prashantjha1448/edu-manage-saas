import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/models/user_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../data/school_repository.dart';

class ClassTestsScreen extends ConsumerStatefulWidget {
  const ClassTestsScreen({super.key});

  @override
  ConsumerState<ClassTestsScreen> createState() => _ClassTestsScreenState();
}

class _ClassTestsScreenState extends ConsumerState<ClassTestsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _tests = const [];
  List<Map<String, dynamic>> _classes = const [];
  List<Map<String, dynamic>> _subjects = const [];
  int? _academicYearId;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = ref.read(schoolRepositoryProvider);
      final tests = await repo.fetchClassTests(
        schoolId: active.schoolId,
        classId: active.resolvedClassId,
        sectionId: active.resolvedSectionId,
        studentId: active.targetStudentId,
      );
      if (active.type == ContextType.teacher) {
        final years = await repo.fetchAcademicYears(active.schoolId);
        final classes = await repo.fetchClasses(active.schoolId);
        final subjects = await repo.fetchSubjects(active.schoolId);
        final curYear = years.where((y) => y['is_current'] == true).firstOrNull ??
            years.firstOrNull;
        _academicYearId = (curYear?['id'] as num?)?.toInt();
        _classes = classes;
        _subjects = subjects;
      }
      if (!mounted) return;
      setState(() => _tests = tests);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openCreateTestSheet() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null ||
        _academicYearId == null ||
        _classes.isEmpty ||
        _subjects.isEmpty) {
      return;
    }

    final titleCtrl = TextEditingController();
    final topicCtrl = TextEditingController();
    final maxCtrl = TextEditingController(text: '20');
    int classId = (_classes.first['id'] as num).toInt();
    int subjectId = (_subjects.first['id'] as num).toInt();
    DateTime testDate = DateTime.now();

    final created = await showAppBottomSheet<bool>(
      context: context,
      title: 'Create Class Test',
      child: StatefulBuilder(
        builder: (ctx, setSheetState) => Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            DropdownButtonFormField<int>(
              initialValue: classId,
              decoration: const InputDecoration(labelText: 'Class'),
              items: _classes
                  .map((c) => DropdownMenuItem<int>(
                        value: (c['id'] as num).toInt(),
                        child: Text(c['name'].toString()),
                      ))
                  .toList(),
              onChanged: (v) => setSheetState(() => classId = v ?? classId),
            ),
            const SizedBox(height: 10),
            DropdownButtonFormField<int>(
              initialValue: subjectId,
              decoration: const InputDecoration(labelText: 'Subject'),
              items: _subjects
                  .map((s) => DropdownMenuItem<int>(
                        value: (s['id'] as num).toInt(),
                        child: Text(s['name'].toString()),
                      ))
                  .toList(),
              onChanged: (v) => setSheetState(() => subjectId = v ?? subjectId),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: titleCtrl,
              decoration: const InputDecoration(labelText: 'Test Title *'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: topicCtrl,
              decoration: const InputDecoration(labelText: 'Topic (optional)'),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: maxCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Max Marks *'),
                  ),
                ),
                const SizedBox(width: 10),
                OutlinedButton.icon(
                  onPressed: () async {
                    final picked = await showDatePicker(
                      context: ctx,
                      firstDate:
                          DateTime.now().subtract(const Duration(days: 30)),
                      lastDate: DateTime.now().add(const Duration(days: 90)),
                      initialDate: testDate,
                    );
                    if (picked != null) setSheetState(() => testDate = picked);
                  },
                  icon: const Icon(Icons.event, size: 16),
                  label: Text(DateFormat('dd MMM').format(testDate)),
                ),
              ],
            ),
            const SizedBox(height: 14),
            FilledButton(
              onPressed: () async {
                final maxMarks = double.tryParse(maxCtrl.text.trim());
                if (titleCtrl.text.trim().length < 2 || maxMarks == null) return;
                await ref.read(schoolRepositoryProvider).createClassTest(
                      schoolId: active.schoolId,
                      academicYearId: _academicYearId!,
                      classId: classId,
                      subjectId: subjectId,
                      title: titleCtrl.text.trim(),
                      topic: topicCtrl.text.trim(),
                      testDate: DateFormat('yyyy-MM-dd').format(testDate),
                      maxMarks: maxMarks,
                    );
                if (ctx.mounted) Navigator.of(ctx).pop(true);
              },
              child: const Text('Publish Class Test'),
            ),
          ],
        ),
      ),
    );
    if (created == true) {
      await _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final active = ref.watch(authControllerProvider).value?.activeContext;
    final isTeacher = active?.type == ContextType.teacher;

    return Scaffold(
      appBar: AppBar(title: const Text('Class Test Reports')),
      floatingActionButton: isTeacher
          ? FloatingActionButton.extended(
              onPressed: _openCreateTestSheet,
              icon: const Icon(Icons.add),
              label: const Text('New Test'),
            )
          : null,
      body: _loading
          ? const SkeletonListView()
          : _error != null
              ? ErrorRetryView(message: _error!, onRetry: _load)
              : _tests.isEmpty
                  ? const EmptyStateView(
                      icon: Icons.quiz_outlined,
                      title: 'No Class Tests Recorded',
                      message:
                          'Unit quizzes and weekly class test scores will appear here.',
                    )
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.separated(
                        padding: const EdgeInsets.fromLTRB(16, 16, 16, 84),
                        itemCount: _tests.length,
                        separatorBuilder: (_, _) => const SizedBox(height: 10),
                        itemBuilder: (_, i) {
                          final t = _tests[i];
                          final maxMarks =
                              (t['max_marks'] as num?)?.toDouble() ?? 0;
                          final obtained =
                              (t['student_marks_obtained'] as num?)?.toDouble();
                          final absent = t['student_is_absent'] == true;
                          final pct = (obtained != null && maxMarks > 0)
                              ? (obtained / maxMarks)
                              : 0.0;

                          return Card(
                            child: Padding(
                              padding: const EdgeInsets.all(14),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          (t['title'] ?? 'Class Test')
                                              .toString(),
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w700,
                                            fontSize: 15,
                                          ),
                                        ),
                                      ),
                                      StatusBadge(
                                        status: absent
                                            ? 'absent'
                                            : obtained != null
                                                ? 'graded'
                                                : (t['is_published'] == true
                                                    ? 'published'
                                                    : 'pending'),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    '${t['subject_name'] ?? ''} • ${t['class_name'] ?? ''} • Date: ${t['test_date'] ?? '-'}',
                                    style: const TextStyle(
                                        fontSize: 12, color: AppColors.muted),
                                  ),
                                  if (t['topic'] != null &&
                                      t['topic'].toString().isNotEmpty) ...[
                                    const SizedBox(height: 4),
                                    Text(
                                      'Topic: ${t['topic']}',
                                      style: const TextStyle(fontSize: 13),
                                    ),
                                  ],
                                  const SizedBox(height: 10),
                                  if (obtained != null || absent) ...[
                                    ClipRRect(
                                      borderRadius: BorderRadius.circular(6),
                                      child: LinearProgressIndicator(
                                        value: absent ? 0 : pct.clamp(0.0, 1.0),
                                        minHeight: 7,
                                        backgroundColor: AppColors.borderMuted,
                                      ),
                                    ),
                                    const SizedBox(height: 6),
                                    Text(
                                      absent
                                          ? 'Marked Absent'
                                          : 'Score: $obtained / $maxMarks (${(pct * 100).toStringAsFixed(1)}%)',
                                      style: const TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ] else
                                    Text(
                                      'Max Marks: $maxMarks • Faculty: ${t['teacher_name'] ?? 'Teacher'}',
                                      style: const TextStyle(
                                          fontSize: 12, color: AppColors.muted),
                                    ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),
    );
  }
}
