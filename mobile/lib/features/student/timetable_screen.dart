import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../data/school_repository.dart';

class TimetableScreen extends ConsumerStatefulWidget {
  const TimetableScreen({super.key});

  @override
  ConsumerState<TimetableScreen> createState() => _TimetableScreenState();
}

class _TimetableScreenState extends ConsumerState<TimetableScreen> {
  int? _academicYearId;
  int? _classId;
  int? _sectionId;
  List<Map<String, dynamic>> _classes = const [];
  List<Map<String, dynamic>> _sections = const [];
  List<Map<String, dynamic>> _slots = const [];
  bool _loading = true;
  String? _error;

  static const _dayNames = [
    '',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ];

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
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
      final currentYear =
          years.where((y) => y['is_current'] == true).firstOrNull ??
              years.firstOrNull;
      final firstClassId = (classes.firstOrNull?['id'] as num?)?.toInt();

      if (!mounted) return;
      setState(() {
        _academicYearId = (currentYear?['id'] as num?)?.toInt();
        _classes = classes;
        _classId = firstClassId;
      });
      if (firstClassId != null) {
        await _loadSections(firstClassId);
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
      _sectionId = (sections.firstOrNull?['id'] as num?)?.toInt();
    });
    await _loadTimetable();
  }

  Future<void> _loadTimetable() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null || _academicYearId == null || _sectionId == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await ref.read(schoolRepositoryProvider).fetchTimetable(
            schoolId: active.schoolId,
            academicYearId: _academicYearId!,
            sectionId: _sectionId!,
          );
      if (!mounted) return;
      setState(() => _slots = rows);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Class Schedule & Timetable')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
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
                    decoration: const InputDecoration(labelText: 'Section'),
                    items: _sections
                        .map(
                          (s) => DropdownMenuItem(
                            value: (s['id'] as num).toInt(),
                            child: Text((s['name'] as String?) ?? ''),
                          ),
                        )
                        .toList(),
                    onChanged: (v) {
                      if (v != null) {
                        setState(() => _sectionId = v);
                        _loadTimetable();
                      }
                    },
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Center(child: Text(_error!))
                    : _slots.isEmpty
                        ? const Center(
                            child: Text('No timetable slots configured yet.'),
                          )
                        : ListView.builder(
                            padding: const EdgeInsets.all(12),
                            itemCount: _slots.length,
                            itemBuilder: (ctx, i) {
                              final slot = _slots[i];
                              final dayIdx =
                                  (slot['day_of_week'] as num?)?.toInt() ?? 1;
                              final dayName = dayIdx >= 1 && dayIdx < _dayNames.length
                                  ? _dayNames[dayIdx]
                                  : 'Day $dayIdx';
                              return Card(
                                child: ListTile(
                                  leading: CircleAvatar(
                                    child: Text(
                                      'P${slot['period_number'] ?? i + 1}',
                                    ),
                                  ),
                                  title: Text(
                                    (slot['subject_name'] as String?) ??
                                        'Subject #${slot['subject_id']}',
                                  ),
                                  subtitle: Text(
                                    '$dayName • ${slot['start_time']} - ${slot['end_time']}',
                                  ),
                                  trailing: Text(
                                    (slot['teacher_name'] as String?) ?? '',
                                    style: const TextStyle(fontSize: 12),
                                  ),
                                ),
                              );
                            },
                          ),
          ),
        ],
      ),
    );
  }
}
