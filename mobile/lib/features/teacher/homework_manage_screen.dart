import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/models/user_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../data/school_repository.dart';

class HomeworkManageScreen extends ConsumerStatefulWidget {
  const HomeworkManageScreen({super.key});

  @override
  ConsumerState<HomeworkManageScreen> createState() =>
      _HomeworkManageScreenState();
}

class _HomeworkManageScreenState extends ConsumerState<HomeworkManageScreen> {
  List<Map<String, dynamic>> _classes = const [];
  List<Map<String, dynamic>> _subjects = const [];
  List<Map<String, dynamic>> _homework = const [];
  int? _classId;
  int? _academicYearId;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _initData();
  }

  Future<void> _initData() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = ref.read(schoolRepositoryProvider);
      final years = await repo.fetchAcademicYears(active.schoolId);
      final classes = await repo.fetchClasses(active.schoolId);
      final subjects = await repo.fetchSubjects(active.schoolId);

      final currentYear = years.where((y) => y['is_current'] == true).firstOrNull ??
          years.firstOrNull;

      if (!mounted) return;
      setState(() {
        _academicYearId = (currentYear?['id'] as num?)?.toInt();
        _classes = classes;
        _subjects = subjects;
        _classId = classes.isNotEmpty ? (classes.first['id'] as num).toInt() : null;
      });
      if (_classId != null) await _loadHomework();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadHomework() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null || _classId == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await ref.read(schoolRepositoryProvider).fetchHomework(
            schoolId: active.schoolId,
            classId: _classId!,
          );
      if (!mounted) return;
      setState(() => _homework = rows);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openCreateHomeworkDialog() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null ||
        _classId == null ||
        _academicYearId == null ||
        _subjects.isEmpty) {
      return;
    }

    final titleCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    int subjectId = (_subjects.first['id'] as num).toInt();
    DateTime dueDate = DateTime.now().add(const Duration(days: 2));

    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: const Text('Assign Homework'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<int>(
                  initialValue: subjectId,
                  decoration: const InputDecoration(labelText: 'Subject'),
                  items: _subjects
                      .map(
                        (s) => DropdownMenuItem(
                          value: (s['id'] as num).toInt(),
                          child: Text((s['name'] as String?) ?? ''),
                        ),
                      )
                      .toList(),
                  onChanged: (v) {
                    if (v != null) setModalState(() => subjectId = v);
                  },
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(labelText: 'Title'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: descCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(labelText: 'Instructions'),
                ),
                const SizedBox(height: 10),
                OutlinedButton(
                  onPressed: () async {
                    final picked = await showDatePicker(
                      context: ctx,
                      initialDate: dueDate,
                      firstDate: DateTime.now(),
                      lastDate: DateTime(2028),
                    );
                    if (picked != null) setModalState(() => dueDate = picked);
                  },
                  child: Text('Due: ${DateFormat('yyyy-MM-dd').format(dueDate)}'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () async {
                try {
                  await ref.read(schoolRepositoryProvider).createHomework(
                        schoolId: active.schoolId,
                        academicYearId: _academicYearId!,
                        classId: _classId!,
                        subjectId: subjectId,
                        title: titleCtrl.text.trim(),
                        description: descCtrl.text.trim(),
                        dueDate: DateFormat('yyyy-MM-dd').format(dueDate),
                      );
                  if (ctx.mounted) Navigator.of(ctx).pop(true);
                } on ApiException catch (e) {
                  if (ctx.mounted) {
                    ScaffoldMessenger.of(ctx)
                        .showSnackBar(SnackBar(content: Text(e.message)));
                  }
                }
              },
              child: const Text('Publish'),
            ),
          ],
        ),
      ),
    );
    titleCtrl.dispose();
    descCtrl.dispose();
    if (created == true) await _loadHomework();
  }

  @override
  Widget build(BuildContext context) {
    final active = ref.watch(authControllerProvider).value?.activeContext;
    final canCreate = active?.type == ContextType.teacher;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Homework'),
        actions: [
          if (canCreate)
            IconButton(
              tooltip: 'Assign Homework',
              icon: const Icon(Icons.add),
              onPressed: _openCreateHomeworkDialog,
            ),
        ],
      ),
      body: Column(
        children: [
          if (_classes.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
              child: DropdownButtonFormField<int>(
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
                  if (v != null) {
                    setState(() => _classId = v);
                    _loadHomework();
                  }
                },
              ),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Center(child: Text(_error!))
                    : RefreshIndicator(
                        onRefresh: _loadHomework,
                        child: _homework.isEmpty
                            ? ListView(
                                children: const [
                                  SizedBox(height: 120),
                                  Center(
                                    child: Text('No homework posted for this class.'),
                                  ),
                                ],
                              )
                            : ListView.builder(
                                padding: const EdgeInsets.all(14),
                                itemCount: _homework.length,
                                itemBuilder: (ctx, i) {
                                  final hw = _homework[i];
                                  return Card(
                                    child: ListTile(
                                      title: Text(
                                        (hw['title'] as String?) ?? 'Homework',
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                      subtitle: Text(
                                        '${hw['description'] ?? ''}\nDue: ${hw['due_date'] ?? '-'}',
                                      ),
                                      isThreeLine: true,
                                    ),
                                  );
                                },
                              ),
                      ),
          ),
        ],
      ),
    );
  }
}
