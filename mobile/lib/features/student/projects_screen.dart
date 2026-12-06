import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/models/user_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../data/school_repository.dart';

class ProjectsScreen extends ConsumerStatefulWidget {
  const ProjectsScreen({super.key});

  @override
  ConsumerState<ProjectsScreen> createState() => _ProjectsScreenState();
}

class _ProjectsScreenState extends ConsumerState<ProjectsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _projects = const [];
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
      final projects = await repo.fetchProjects(
        schoolId: active.schoolId,
        classId: active.resolvedClassId,
        sectionId: active.resolvedSectionId,
        studentId: active.targetStudentId,
      );
      if (active.type == ContextType.teacher) {
        final years = await repo.fetchAcademicYears(active.schoolId);
        final classes = await repo.fetchClasses(active.schoolId);
        final subjects = await repo.fetchSubjects(active.schoolId);
        final cur = years.where((y) => y['is_current'] == true).firstOrNull ??
            years.firstOrNull;
        _academicYearId = (cur?['id'] as num?)?.toInt();
        _classes = classes;
        _subjects = subjects;
      }
      if (!mounted) return;
      setState(() => _projects = projects);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openSubmitSheet(Map<String, dynamic> project) async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    final studentId = active?.targetStudentId;
    if (active == null || studentId == null) return;

    final noteCtrl = TextEditingController();
    final linkCtrl = TextEditingController();

    final ok = await showAppBottomSheet<bool>(
      context: context,
      title: 'Submit Project',
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            (project['title'] ?? 'Project').toString(),
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: noteCtrl,
            maxLines: 3,
            decoration: const InputDecoration(
              labelText: 'Submission Summary / Notes',
            ),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: linkCtrl,
            decoration: const InputDecoration(
              labelText: 'External Link (Google Drive / GitHub URL, optional)',
            ),
          ),
          const SizedBox(height: 14),
          FilledButton(
            onPressed: () async {
              if (noteCtrl.text.trim().isEmpty && linkCtrl.text.trim().isEmpty) {
                return;
              }
              await ref.read(schoolRepositoryProvider).submitProject(
                    schoolId: active.schoolId,
                    projectId: (project['id'] as num).toInt(),
                    studentId: studentId,
                    submissionText: noteCtrl.text.trim(),
                    externalUrl: linkCtrl.text.trim(),
                  );
              if (mounted) Navigator.of(context).pop(true);
            },
            child: const Text('Submit Work'),
          ),
        ],
      ),
    );

    if (ok == true) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Project submitted successfully.')),
        );
      }
      await _load();
    }
  }

  Future<void> _openCreateProjectSheet() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null || _academicYearId == null || _classes.isEmpty) return;

    final titleCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    int classId = (_classes.first['id'] as num).toInt();
    int? subjectId = (_subjects.firstOrNull?['id'] as num?)?.toInt();
    DateTime dueDate = DateTime.now().add(const Duration(days: 7));

    final created = await showAppBottomSheet<bool>(
      context: context,
      title: 'Assign New Project',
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
            if (_subjects.isNotEmpty) ...[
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
                onChanged: (v) => setSheetState(() => subjectId = v),
              ),
            ],
            const SizedBox(height: 10),
            TextField(
              controller: titleCtrl,
              decoration: const InputDecoration(labelText: 'Project Title *'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: descCtrl,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Instructions *'),
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: () async {
                final picked = await showDatePicker(
                  context: ctx,
                  firstDate: DateTime.now(),
                  lastDate: DateTime.now().add(const Duration(days: 120)),
                  initialDate: dueDate,
                );
                if (picked != null) setSheetState(() => dueDate = picked);
              },
              icon: const Icon(Icons.event, size: 16),
              label: Text('Due: ${DateFormat('yyyy-MM-dd').format(dueDate)}'),
            ),
            const SizedBox(height: 14),
            FilledButton(
              onPressed: () async {
                if (titleCtrl.text.trim().length < 2 ||
                    descCtrl.text.trim().length < 3) {
                  return;
                }
                await ref.read(schoolRepositoryProvider).createProject(
                      schoolId: active.schoolId,
                      academicYearId: _academicYearId!,
                      classId: classId,
                      subjectId: subjectId,
                      title: titleCtrl.text.trim(),
                      description: descCtrl.text.trim(),
                      dueDate: DateFormat('yyyy-MM-dd').format(dueDate),
                    );
                if (ctx.mounted) Navigator.of(ctx).pop(true);
              },
              child: const Text('Assign Project'),
            ),
          ],
        ),
      ),
    );
    if (created == true) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final active = ref.watch(authControllerProvider).value?.activeContext;
    final isTeacher = active?.type == ContextType.teacher;
    final canSubmit = active?.targetStudentId != null;

    return Scaffold(
      appBar: AppBar(title: const Text('Projects')),
      floatingActionButton: isTeacher
          ? FloatingActionButton.extended(
              onPressed: _openCreateProjectSheet,
              icon: const Icon(Icons.add),
              label: const Text('Assign Project'),
            )
          : null,
      body: _loading
          ? const SkeletonListView()
          : _error != null
              ? ErrorRetryView(message: _error!, onRetry: _load)
              : _projects.isEmpty
                  ? const EmptyStateView(
                      icon: Icons.workspaces_outline,
                      title: 'No Projects Assigned',
                      message:
                          'Class and subject project assignments will appear here.',
                    )
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.separated(
                        padding: const EdgeInsets.fromLTRB(16, 16, 16, 84),
                        itemCount: _projects.length,
                        separatorBuilder: (_, _) => const SizedBox(height: 10),
                        itemBuilder: (_, i) {
                          final p = _projects[i];
                          final subStatus = p['submission_status'] as String?;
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
                                          (p['title'] ?? 'Project').toString(),
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w700,
                                            fontSize: 15,
                                          ),
                                        ),
                                      ),
                                      StatusBadge(
                                        status: subStatus ??
                                            (p['assignment_mode'] ?? 'individual')
                                                .toString(),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    '${p['subject_name'] ?? 'General'} • ${p['class_name'] ?? ''} • Due: ${p['due_date'] ?? '-'}',
                                    style: const TextStyle(
                                        fontSize: 12, color: AppColors.muted),
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    (p['description'] ?? '').toString(),
                                    style: const TextStyle(fontSize: 13),
                                  ),
                                  if (canSubmit && subStatus != 'graded') ...[
                                    const SizedBox(height: 10),
                                    OutlinedButton.icon(
                                      onPressed: () => _openSubmitSheet(p),
                                      icon: const Icon(Icons.upload_file,
                                          size: 16),
                                      label: Text(subStatus == null
                                          ? 'Submit Project'
                                          : 'Update Submission'),
                                    ),
                                  ],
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
