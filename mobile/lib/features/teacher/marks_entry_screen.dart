import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class MarksEntryScreen extends ConsumerStatefulWidget {
  const MarksEntryScreen({super.key});

  @override
  ConsumerState<MarksEntryScreen> createState() => _MarksEntryScreenState();
}

class _MarksEntryScreenState extends ConsumerState<MarksEntryScreen> {
  final _examIdCtrl = TextEditingController(text: '1');
  final _studentIdCtrl = TextEditingController();
  final _marksCtrl = TextEditingController();
  final _maxMarksCtrl = TextEditingController(text: '100');

  List<Map<String, dynamic>> _classes = const [];
  List<Map<String, dynamic>> _subjects = const [];
  List<Map<String, dynamic>> _classTests = const [];
  int? _classId;
  int? _subjectId;
  bool _submitting = false;
  bool _testsPending = false;

  @override
  void initState() {
    super.initState();
    _loadMetadata();
  }

  @override
  void dispose() {
    _examIdCtrl.dispose();
    _studentIdCtrl.dispose();
    _marksCtrl.dispose();
    _maxMarksCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadMetadata() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    final repo = ref.read(schoolRepositoryProvider);
    try {
      final classes = await repo.fetchClasses(active.schoolId);
      final subjects = await repo.fetchSubjects(active.schoolId);
      if (!mounted) return;
      setState(() {
        _classes = classes;
        _subjects = subjects;
        _classId = (classes.firstOrNull?['id'] as num?)?.toInt();
        _subjectId = (subjects.firstOrNull?['id'] as num?)?.toInt();
      });
      await _loadClassTests();
    } catch (_) {}
  }

  Future<void> _loadClassTests() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    try {
      final tests = await ref
          .read(schoolRepositoryProvider)
          .fetchClassTests(schoolId: active.schoolId, classId: _classId);
      if (!mounted) return;
      setState(() {
        _classTests = tests;
        _testsPending = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _testsPending = e.isEndpointPending);
    }
  }

  Future<void> _submitSingleExamMark() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null || _classId == null || _subjectId == null) return;

    final examId = int.tryParse(_examIdCtrl.text.trim());
    final studentId = int.tryParse(_studentIdCtrl.text.trim());
    final marks = num.tryParse(_marksCtrl.text.trim());
    final maxMarks = num.tryParse(_maxMarksCtrl.text.trim());
    if (examId == null || studentId == null || marks == null || maxMarks == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter valid numeric exam, student, and marks values.')),
      );
      return;
    }

    setState(() => _submitting = true);
    try {
      await ref.read(schoolRepositoryProvider).submitBulkMarks(
            schoolId: active.schoolId,
            examId: examId,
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
      body: ListView(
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
                    style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
                  ),
                  const SizedBox(height: 12),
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
                    decoration: const InputDecoration(labelText: 'Subject'),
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
                          controller: _examIdCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: 'Exam ID'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextField(
                          controller: _maxMarksCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: 'Max Marks'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _studentIdCtrl,
                          keyboardType: TextInputType.number,
                          decoration:
                              const InputDecoration(labelText: 'Student ID'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextField(
                          controller: _marksCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: 'Marks'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed: _submitting ? null : _submitSingleExamMark,
                    child: const Text('Save Marks'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Text(
            'Daily / Weekly Class Tests',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          if (_testsPending)
            const EndpointPendingNotice(
              featureName: 'Class Tests',
              endpointPath: '/api/v1/schools/:schoolId/academics/class-tests',
            )
          else if (_classTests.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(14),
                child: Text('No class tests recorded yet.'),
              ),
            )
          else
            for (final ct in _classTests)
              Card(
                child: ListTile(
                  title: Text((ct['title'] as String?) ?? 'Class Test'),
                  subtitle: Text('Max Marks: ${ct['max_marks'] ?? '-'}'),
                ),
              ),
        ],
      ),
    );
  }
}
