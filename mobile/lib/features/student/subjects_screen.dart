import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/models/user_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../data/school_repository.dart';

class SubjectsScreen extends ConsumerStatefulWidget {
  const SubjectsScreen({super.key});

  @override
  ConsumerState<SubjectsScreen> createState() => _SubjectsScreenState();
}

class _SubjectsScreenState extends ConsumerState<SubjectsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _subjects = const [];
  List<Map<String, dynamic>> _mappings = const [];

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
      final res = await Future.wait([
        repo.fetchSubjects(active.schoolId),
        repo.fetchClassSubjects(
          active.schoolId,
          classId: active.resolvedClassId,
          mine: active.type == ContextType.teacher,
        ),
      ]);
      if (!mounted) return;
      setState(() {
        _subjects = res[0];
        _mappings = res[1];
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
    final rows = _mappings.isNotEmpty ? _mappings : _subjects;

    return Scaffold(
      appBar: AppBar(title: const Text('Subjects')),
      body: _loading
          ? const SkeletonListView()
          : _error != null
              ? ErrorRetryView(message: _error!, onRetry: _load)
              : rows.isEmpty
                  ? const EmptyStateView(
                      icon: Icons.menu_book_outlined,
                      title: 'No Subjects Found',
                      message:
                          'Subjects assigned by the school administrator will appear here.',
                    )
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          if (active != null && active.classSectionLabel.isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 10),
                              child: Text(
                                'Class Curriculum • ${active.classSectionLabel}',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.muted,
                                ),
                              ),
                            ),
                          for (final item in rows) ...[
                            Card(
                              child: ListTile(
                                leading: CircleAvatar(
                                  backgroundColor: AppColors.primarySoft,
                                  foregroundColor: AppColors.primaryDark,
                                  child: Text(
                                    ((item['subject_code'] ??
                                            item['code'] ??
                                            item['subject_name'] ??
                                            item['name'] ??
                                            'S') as String)
                                        .trim()
                                        .substring(0, 1)
                                        .toUpperCase(),
                                    style: const TextStyle(
                                        fontWeight: FontWeight.w700),
                                  ),
                                ),
                                title: Text(
                                  (item['subject_name'] ??
                                          item['name'] ??
                                          'Subject')
                                      .toString(),
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w600),
                                ),
                                subtitle: Text(
                                  [
                                    if (item['subject_code'] != null ||
                                        item['code'] != null)
                                      'Code: ${item['subject_code'] ?? item['code']}',
                                    if (item['teacher_name'] != null)
                                      'Faculty: ${item['teacher_name']}',
                                    if (item['class_name'] != null)
                                      '${item['class_name']}${item['section_name'] != null ? ' • ${item['section_name']}' : ''}',
                                  ].join(' • '),
                                  style: const TextStyle(fontSize: 12),
                                ),
                              ),
                            ),
                            const SizedBox(height: 8),
                          ],
                        ],
                      ),
                    ),
    );
  }
}
