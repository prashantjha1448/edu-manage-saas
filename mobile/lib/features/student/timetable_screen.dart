import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/models/user_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../data/school_repository.dart';

class TimetableScreen extends ConsumerStatefulWidget {
  const TimetableScreen({super.key, this.embedded = false});
  final bool embedded;

  @override
  ConsumerState<TimetableScreen> createState() => _TimetableScreenState();
}

class _TimetableScreenState extends ConsumerState<TimetableScreen> {
  int? _academicYearId;
  int? _classId;
  int? _sectionId;
  int _selectedDay = DateTime.now().weekday.clamp(1, 6);
  List<Map<String, dynamic>> _classes = const [];
  List<Map<String, dynamic>> _sections = const [];
  List<Map<String, dynamic>> _slots = const [];
  bool _loading = true;
  String? _error;

  static const _dayShort = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  static const _dayFull = [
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
      if (active.type == ContextType.teacher) {
        final teacherSlots = await repo.fetchTeacherTimetable(active.schoolId);
        if (!mounted) return;
        setState(() => _slots = teacherSlots);
        return;
      }

      final years = await repo.fetchAcademicYears(active.schoolId);
      final classes = await repo.fetchClasses(active.schoolId);
      final currentYear =
          years.where((y) => y['is_current'] == true).firstOrNull ??
              years.firstOrNull;
      final resolvedYearId =
          active.resolvedAcademicYearId ?? (currentYear?['id'] as num?)?.toInt();
      final resolvedClassId =
          active.resolvedClassId ?? (classes.firstOrNull?['id'] as num?)?.toInt();

      if (!mounted) return;
      setState(() {
        _academicYearId = resolvedYearId;
        _classes = classes;
        _classId = resolvedClassId;
      });
      if (resolvedClassId != null) {
        await _loadSections(resolvedClassId,
            preferredSectionId: active.resolvedSectionId);
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadSections(int classId, {int? preferredSectionId}) async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    final sections = await ref
        .read(schoolRepositoryProvider)
        .fetchSections(active.schoolId, classId);
    if (!mounted) return;
    final matched = preferredSectionId != null
        ? sections
            .where((s) => (s['id'] as num).toInt() == preferredSectionId)
            .firstOrNull
        : null;
    setState(() {
      _sections = sections;
      _sectionId = ((matched ?? sections.firstOrNull)?['id'] as num?)?.toInt();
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
    final active = ref.watch(authControllerProvider).value?.activeContext;
    final isTeacher = active?.type == ContextType.teacher;
    final daySlots = _slots
        .where((s) => (s['day_of_week'] as num?)?.toInt() == _selectedDay)
        .toList();

    final body = Column(
      children: [
        if (!isTeacher && _classes.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            child: Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<int>(
                    initialValue: _classId,
                    decoration: const InputDecoration(labelText: 'Class'),
                    items: _classes
                        .map((c) => DropdownMenuItem(
                              value: (c['id'] as num).toInt(),
                              child: Text((c['name'] as String?) ?? ''),
                            ))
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
                        .map((s) => DropdownMenuItem(
                              value: (s['id'] as num).toInt(),
                              child: Text((s['name'] as String?) ?? ''),
                            ))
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
        SizedBox(
          height: 52,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            itemCount: 6,
            separatorBuilder: (_, _) => const SizedBox(width: 8),
            itemBuilder: (_, idx) {
              final day = idx + 1;
              return ChoiceChip(
                label: Text(_dayShort[day]),
                selected: _selectedDay == day,
                onSelected: (_) => setState(() => _selectedDay = day),
              );
            },
          ),
        ),
        Expanded(
          child: _loading
              ? const SkeletonListView(itemCount: 4)
              : _error != null
                  ? ErrorRetryView(message: _error!, onRetry: _init)
                  : daySlots.isEmpty
                      ? EmptyStateView(
                          icon: Icons.schedule_outlined,
                          title: 'No Classes on ${_dayFull[_selectedDay]}',
                          message:
                              'Timetable periods for ${_dayFull[_selectedDay]} have not been scheduled yet.',
                        )
                      : RefreshIndicator(
                          onRefresh: isTeacher ? _init : _loadTimetable,
                          child: ListView.separated(
                            padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
                            itemCount: daySlots.length,
                            separatorBuilder: (_, _) =>
                                const SizedBox(height: 10),
                            itemBuilder: (_, i) {
                              final slot = daySlots[i];
                              return Card(
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Row(
                                    children: [
                                      Container(
                                        width: 44,
                                        height: 44,
                                        alignment: Alignment.center,
                                        decoration: BoxDecoration(
                                          color: AppColors.primarySoft,
                                          borderRadius:
                                              BorderRadius.circular(12),
                                        ),
                                        child: Text(
                                          'P${slot['period_number'] ?? i + 1}',
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w800,
                                            color: AppColors.primaryDark,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              (slot['subject_name'] as String?) ??
                                                  'Subject #${slot['subject_id']}',
                                              style: const TextStyle(
                                                fontWeight: FontWeight.w700,
                                                fontSize: 15,
                                              ),
                                            ),
                                            const SizedBox(height: 2),
                                            Text(
                                              '${slot['start_time']} - ${slot['end_time']}${slot['class_name'] != null ? ' • ${slot['class_name']} ${slot['section_name'] ?? ''}' : ''}',
                                              style: const TextStyle(
                                                fontSize: 12,
                                                color: AppColors.muted,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      if (slot['teacher_name'] != null)
                                        Text(
                                          slot['teacher_name'].toString(),
                                          style: const TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w600,
                                            color: AppColors.primaryDark,
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
        ),
      ],
    );

    if (widget.embedded) return body;
    return Scaffold(
      appBar: AppBar(title: const Text('Class Schedule & Timetable')),
      body: body,
    );
  }
}
