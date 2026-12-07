import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../data/school_repository.dart';

class MarksEntryScreen extends ConsumerStatefulWidget {
  const MarksEntryScreen({super.key});

  @override
  ConsumerState<MarksEntryScreen> createState() => _MarksEntryScreenState();
}

class _MarksEntryScreenState extends ConsumerState<MarksEntryScreen> {
  final _studentIdCtrl = TextEditingController();
  final _marksCtrl = TextEditingController();
  final _maxMarksCtrl = TextEditingController(text: '100');

  List<Map<String, dynamic>> _classes = const [];
  List<Map<String, dynamic>> _subjects = const [];
  List<Map<String, dynamic>> _exams = const [];
  List<Map<String, dynamic>> _classTests = const [];
  int? _classId;
  int? _subjectId;
  int? _examId;
  bool _loading = true;
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _loadMetadata();
  }

  @override
  void dispose() {
    _studentIdCtrl.dispose();
    _marksCtrl.dispose();
    _maxMarksCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadMetadata() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    setState(() => _loading = true);
    final repo = ref.read(schoolRepositoryProvider);
    try {
      final res = await Future.wait([
        repo.fetchClasses(active.schoolId),
        repo.fetchSubjects(active.schoolId),
        repo.fetchSchoolExams(active.schoolId),
      ]);
      if (!mounted) return;
      setState(() {
        _classes = res[0];
        _subjects = res[1];
        _exams = res[2];
        _classId = (res[0].firstOrNull?['id'] as num?)?.toInt();
        _subjectId = (res[1].firstOrNull?['id'] as num?)?.toInt();
        _examId = (res[2].firstOrNull?['id'] as num?)?.toInt();
      });
      await _loadClassTests();
    } catch (_) {} finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadClassTests() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    try {
      final tests = await ref
          .read(schoolRepositoryProvider)
          .fetchClassTests(schoolId: active.schoolId, classId: _classId);
      if (mounted) setState(() => _classTests = tests);
    } catch (_) {}
  }

  Future<void> _submitSingleExamMark() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null ||
        _classId == null ||
        _subjectId == null ||
        _examId == null) {
      return;
    }

    final studentId = int.tryParse(_studentIdCtrl.text.trim());
    final marks = num.tryParse(_marksCtrl.text.trim());
    final maxMarks = num.tryParse(_maxMarksCtrl.text.trim());
    if (studentId == null || marks == null || maxMarks == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Enter valid numeric student ID, marks, and max marks.'),
        ),
      );
      return;
    }

    final ok = await showAppConfirmDialog(
      context,
      title: 'Save Exam Marks',
      message: 'Record $marks / $maxMarks for Student #$studentId?',
      confirmLabel: 'Save Marks',
    );
    if (!ok) return;

    setState(() => _submitting = true);
    try {
      await ref.read(schoolRepositoryProvider).submitBulkMarks(
            schoolId: active.schoolId,
            examId: _examId!,
            classId: _classId!,
            subjectId: _subjectId!,
            maxMarks: maxMarks,
            entries: [
              {
                'studentId': studentId,
                'marksObtained': marks,
                'isAbsent': false,
              },
            ],
          );
      if (!mounted) return;
      _studentIdCtrl.clear();
      _marksCtrl.clear();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Exam marks saved successfully.')),
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Exam Marks & Class Tests')),
      body: _loading
          ? const SkeletonListView(itemCount: 3)
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const Text(
                          'Enter Exam Marks',
                          style: TextStyle(
                              fontWeight: FontWeight.w700, fontSize: 16),
                        ),
                        const SizedBox(height: 12),
                        if (_exams.isNotEmpty) ...[
                          DropdownButtonFormField<int>(
                            initialValue: _examId,
                            decoration:
                                const InputDecoration(labelText: 'Exam'),
                            items: _exams
                                .map(
                                  (e) => DropdownMenuItem(
                                    value: (e['id'] as num).toInt(),
                                    child: Text((e['name'] ?? '').toString()),
                                  ),
                                )
                                .toList(),
                            onChanged: (v) => setState(() => _examId = v),
                          ),
                          const SizedBox(height: 10),
                        ],
                        DropdownButtonFormField<int>(
                          initialValue: _classId,
                          decoration: const InputDecoration(labelText: 'Class'),
                          items: _classes
                              .map(
                                (c) => DropdownMenuItem(
                                  value: (c['id'] as num).toInt(),
                                  child: Text((c['name'] as String?) ?? ''),
                                ),
                              )
                              .toList(),
                          onChanged: (v) {
                            setState(() => _classId = v);
                            _loadClassTests();
                          },
                        ),
                        const SizedBox(height: 10),
                        DropdownButtonFormField<int>(
                          initialValue: _subjectId,
                          decoration:
                              const InputDecoration(labelText: 'Subject'),
                          items: _subjects
                              .map(
                                (s) => DropdownMenuItem(
                                  value: (s['id'] as num).toInt(),
                                  child: Text((s['name'] as String?) ?? ''),
                                ),
                              )
                              .toList(),
                          onChanged: (v) => setState(() => _subjectId = v),
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _studentIdCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                    labelText: 'Student ID'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: TextField(
                                controller: _marksCtrl,
                                keyboardType: TextInputType.number,
                                decoration:
                                    const InputDecoration(labelText: 'Marks'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: TextField(
                                controller: _maxMarksCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                    labelText: 'Max Marks'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        FilledButton(
                          onPressed:
                              _submitting || _examId == null ? null : _submitSingleExamMark,
                          child: const Text('Save Marks'),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 18),
                AppSectionHeader(
                  title: 'Class Tests (${_classTests.length})',
                  actionLabel: 'Manage Tests',
                  onAction: () => context.push('/academics/class-tests'),
                ),
                const SizedBox(height: 8),
                if (_classTests.isEmpty)
                  const EmptyStateView(
                    icon: Icons.quiz_outlined,
                    title: 'No Class Tests Yet',
                    message:
                        'Open Manage Tests to create and publish weekly class tests.',
                  )
                else
                  for (final ct in _classTests) ...[
                    Card(
                      child: ListTile(
                        title: Text(
                          (ct['title'] as String?) ?? 'Class Test',
                          style: const TextStyle(fontWeight: FontWeight.w600),
                        ),
                        subtitle: Text(
                          '${ct['subject_name'] ?? ''} • Max Marks: ${ct['max_marks'] ?? '-'}',
                          style: const TextStyle(fontSize: 12, color: AppColors.muted),
                        ),
                        trailing: StatusBadge(
                          status:
                              ct['is_published'] == true ? 'published' : 'pending',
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
