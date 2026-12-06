import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class ExamResultsScreen extends ConsumerStatefulWidget {
  const ExamResultsScreen({super.key});

  @override
  ConsumerState<ExamResultsScreen> createState() => _ExamResultsScreenState();
}

class _ExamResultsScreenState extends ConsumerState<ExamResultsScreen> {
  final _examIdCtrl = TextEditingController(text: '1');
  bool _loading = false;
  bool _perfPending = false;
  bool _projPending = false;
  String? _error;
  Map<String, dynamic>? _result;
  Map<String, dynamic>? _performance;
  List<Map<String, dynamic>> _projects = const [];

  @override
  void initState() {
    super.initState();
    _loadExtras();
  }

  @override
  void dispose() {
    _examIdCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadExtras() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    final studentId = active?.targetStudentId;
    if (active == null || studentId == null) return;
    final repo = ref.read(schoolRepositoryProvider);

    try {
      final perf = await repo.fetchStudentPerformance(
        schoolId: active.schoolId,
        studentId: studentId,
      );
      if (mounted) setState(() => _performance = perf);
    } on ApiException catch (e) {
      if (mounted) setState(() => _perfPending = e.isEndpointPending);
    }

    try {
      final projs = await repo.fetchProjects(schoolId: active.schoolId);
      if (mounted) setState(() => _projects = projs);
    } on ApiException catch (e) {
      if (mounted) setState(() => _projPending = e.isEndpointPending);
    }
  }

  Future<void> _fetchMarksheet() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    final studentId = active?.targetStudentId;
    final examId = int.tryParse(_examIdCtrl.text.trim());
    if (active == null || studentId == null || examId == null) return;

    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await ref.read(schoolRepositoryProvider).fetchExamResult(
            schoolId: active.schoolId,
            examId: examId,
            studentId: studentId,
          );
      if (!mounted) return;
      setState(() => _result = data);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final marks = (_result?['marks'] as List?)
            ?.whereType<Map<String, dynamic>>()
            .toList() ??
        const [];
    final summary = _result?['summary'] as Map<String, dynamic>?;

    return SecureScreenGuard(
      child: Scaffold(
        appBar: AppBar(title: const Text('Results, Performance & Projects')),
        body: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _examIdCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'Exam ID',
                          hintText: 'e.g., 1',
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    FilledButton(
                      onPressed: _loading ? null : _fetchMarksheet,
                      child: const Text('Load Marksheet'),
                    ),
                  ],
                ),
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(_error!, style: const TextStyle(color: Colors.red)),
            ],
            if (summary != null) ...[
              const SizedBox(height: 12),
              Card(
                child: ListTile(
                  title: Text(
                    'Overall: ${summary['percentage'] ?? 0}% (Grade ${summary['grade'] ?? '-'})',
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                  subtitle: Text(
                    'Marks: ${summary['totalObtained'] ?? 0} / ${summary['totalMax'] ?? 0}',
                  ),
                ),
              ),
            ],
            for (final m in marks)
              Card(
                child: ListTile(
                  title: Text(
                    (m['subject_name'] as String?) ??
                        'Subject #${m['subject_id']}',
                  ),
                  trailing: Text(
                    m['is_absent'] == true
                        ? 'Absent'
                        : '${m['marks_obtained'] ?? 0} / ${m['max_marks'] ?? 100}',
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                ),
              ),
            const SizedBox(height: 16),
            Text(
              'Student Performance Analytics',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            if (_perfPending)
              const EndpointPendingNotice(
                featureName: 'Performance Analytics',
                endpointPath:
                    '/api/v1/schools/:schoolId/academics/students/:studentId/performance',
              )
            else if (_performance != null)
              Card(
                child: ListTile(
                  title: const Text('Academic Standing'),
                  subtitle: Text(_performance.toString()),
                ),
              )
            else
              const Card(
                child: Padding(
                  padding: EdgeInsets.all(14),
                  child: Text('Load an exam marksheet above to view scores.'),
                ),
              ),
            const SizedBox(height: 16),
            Text(
              'Assigned Projects',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            if (_projPending)
              const EndpointPendingNotice(
                featureName: 'Projects',
                endpointPath: '/api/v1/schools/:schoolId/academics/projects',
              )
            else if (_projects.isEmpty)
              const Card(
                child: Padding(
                  padding: EdgeInsets.all(14),
                  child: Text('No projects assigned yet.'),
                ),
              )
            else
              for (final p in _projects)
                Card(
                  child: ListTile(
                    title: Text((p['title'] as String?) ?? 'Project'),
                    subtitle: Text((p['due_date'] as String?) ?? ''),
                  ),
                ),
          ],
        ),
      ),
    );
  }
}
