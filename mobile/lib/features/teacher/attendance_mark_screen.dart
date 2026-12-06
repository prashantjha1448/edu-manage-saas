import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../data/school_repository.dart';

class AttendanceMarkScreen extends ConsumerStatefulWidget {
  const AttendanceMarkScreen({super.key, this.embedded = false});
  final bool embedded;

  @override
  ConsumerState<AttendanceMarkScreen> createState() =>
      _AttendanceMarkScreenState();
}

class _AttendanceMarkScreenState extends ConsumerState<AttendanceMarkScreen> {
  DateTime _date = DateTime.now();
  List<Map<String, dynamic>> _classes = const [];
  List<Map<String, dynamic>> _sections = const [];
  int? _classId;
  int? _sectionId;
  bool _loading = true;
  bool _saving = false;
  String? _error;

  // Map<studentId, status>
  final Map<int, String> _statuses = {};
  List<Map<String, dynamic>> _students = const [];

  @override
  void initState() {
    super.initState();
    _loadClasses();
  }

  Future<void> _loadClasses() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final classes =
          await ref.read(schoolRepositoryProvider).fetchClasses(active.schoolId);
      if (!mounted) return;
      setState(() {
        _classes = classes;
        _classId = classes.isNotEmpty ? (classes.first['id'] as num).toInt() : null;
      });
      if (_classId != null) {
        await _loadSections(_classId!);
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadSections(int classId) async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    final sections = await ref
        .read(schoolRepositoryProvider)
        .fetchSections(active.schoolId, classId);
    if (!mounted) return;
    setState(() {
      _sections = sections;
      _sectionId =
          sections.isNotEmpty ? (sections.first['id'] as num).toInt() : null;
    });
    await _loadSheet();
  }

  Future<void> _loadSheet() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null || _classId == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final dateStr = DateFormat('yyyy-MM-dd').format(_date);
      final data =
          await ref.read(schoolRepositoryProvider).fetchClassAttendanceSheet(
                schoolId: active.schoolId,
                date: dateStr,
                classId: _classId!,
                sectionId: _sectionId,
              );
      final list =
          (data['students'] as List?)?.whereType<Map<String, dynamic>>().toList() ??
              const [];
      _statuses.clear();
      for (final s in list) {
        final id = (s['student_id'] as num? ?? s['id'] as num).toInt();
        _statuses[id] = (s['status'] as String?) ?? 'present';
      }
      if (!mounted) return;
      setState(() => _students = list);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _saveBulk() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null || _classId == null || _students.isEmpty) return;

    final confirmed = await showAppConfirmDialog(
      context,
      title: 'Save Class Attendance',
      message:
          'Submit attendance for ${_students.length} students on ${DateFormat('yyyy-MM-dd').format(_date)}?',
      confirmLabel: 'Save Attendance',
    );
    if (!confirmed) return;

    setState(() => _saving = true);
    try {
      final records = _statuses.entries
          .map((e) => {'studentId': e.key, 'status': e.value})
          .toList(growable: false);
      await ref.read(schoolRepositoryProvider).saveBulkStudentAttendance(
            schoolId: active.schoolId,
            attendanceDate: DateFormat('yyyy-MM-dd').format(_date),
            classId: _classId!,
            sectionId: _sectionId,
            records: records,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Saved attendance for ${records.length} students.')),
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final dateStr = DateFormat('yyyy-MM-dd').format(_date);
    final body = Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(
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
                              _loadSections(v);
                            }
                          },
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: DropdownButtonFormField<int>(
                          initialValue: _sectionId,
                          decoration:
                              const InputDecoration(labelText: 'Section'),
                          items: _sections
                              .map(
                                (s) => DropdownMenuItem(
                                  value: (s['id'] as num).toInt(),
                                  child: Text((s['name'] as String?) ?? ''),
                                ),
                              )
                              .toList(),
                          onChanged: (v) {
                            setState(() => _sectionId = v);
                            _loadSheet();
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          icon: const Icon(Icons.calendar_today, size: 16),
                          label: Text('Date: $dateStr'),
                          onPressed: () async {
                            final picked = await showDatePicker(
                              context: context,
                              initialDate: _date,
                              firstDate: DateTime(2025),
                              lastDate: DateTime(2028),
                            );
                            if (picked != null) {
                              setState(() => _date = picked);
                              await _loadSheet();
                            }
                          },
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton(
                        onPressed:
                            _saving || _students.isEmpty ? null : _saveBulk,
                        child: Text(_saving ? 'Saving...' : 'Save All'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
        Expanded(
          child: _loading
              ? const SkeletonListView(itemCount: 4)
              : _error != null
                  ? ErrorRetryView(message: _error!, onRetry: _loadSheet)
                  : _students.isEmpty
                      ? const EmptyStateView(
                          icon: Icons.groups_outlined,
                          title: 'No Students Found',
                          message:
                              'No enrolled students were found for this section.',
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 4, 16, 28),
                          itemCount: _students.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 8),
                          itemBuilder: (ctx, i) {
                            final st = _students[i];
                            final id =
                                (st['student_id'] as num? ?? st['id'] as num)
                                    .toInt();
                            final current = _statuses[id] ?? 'present';
                            return Card(
                              child: ListTile(
                                title: Text(
                                  (st['full_name'] as String?) ?? 'Student #$id',
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w600),
                                ),
                                subtitle: Text(
                                  'Scholar: ${st['scholar_number'] ?? '-'}',
                                ),
                                trailing: DropdownButton<String>(
                                  value: current,
                                  items: const [
                                    DropdownMenuItem(
                                      value: 'present',
                                      child: Text('Present'),
                                    ),
                                    DropdownMenuItem(
                                      value: 'absent',
                                      child: Text('Absent'),
                                    ),
                                    DropdownMenuItem(
                                      value: 'late',
                                      child: Text('Late'),
                                    ),
                                    DropdownMenuItem(
                                      value: 'half_day',
                                      child: Text('Half Day'),
                                    ),
                                    DropdownMenuItem(
                                      value: 'excused',
                                      child: Text('Excused'),
                                    ),
                                  ],
                                  onChanged: (v) {
                                    if (v != null) {
                                      setState(() => _statuses[id] = v);
                                    }
                                  },
                                ),
                              ),
                            );
                          },
                        ),
        ),
      ],
    );

    if (widget.embedded) return body;
    return Scaffold(
      appBar: AppBar(title: const Text('Mark Class Attendance')),
      body: body,
    );
  }
}
