import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../data/school_repository.dart';

class AttendanceHistoryScreen extends ConsumerStatefulWidget {
  const AttendanceHistoryScreen({super.key});

  @override
  ConsumerState<AttendanceHistoryScreen> createState() =>
      _AttendanceHistoryScreenState();
}

class _AttendanceHistoryScreenState
    extends ConsumerState<AttendanceHistoryScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic> _data = const {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    final studentId = active?.targetStudentId;
    if (active == null || studentId == null) {
      setState(() {
        _loading = false;
        _error = 'No student profile selected.';
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });
    final fmt = DateFormat('yyyy-MM-dd');
    final now = DateTime.now();
    final from = now.subtract(const Duration(days: 30));

    try {
      final res =
          await ref.read(schoolRepositoryProvider).fetchStudentAttendanceHistory(
                schoolId: active.schoolId,
                studentId: studentId,
                fromDate: fmt.format(from),
                toDate: fmt.format(now),
              );
      if (!mounted) return;
      setState(() => _data = res);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final summary = (_data['summary'] as Map<String, dynamic>?) ?? const {};
    final records = (_data['records'] as List?)
            ?.whereType<Map<String, dynamic>>()
            .toList() ??
        const [];

    return Scaffold(
      appBar: AppBar(title: const Text('Attendance Record (Last 30 Days)')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!))
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceAround,
                            children: [
                              _StatChip(
                                label: 'Total',
                                value: '${summary['total'] ?? 0}',
                                color: Colors.blue,
                              ),
                              _StatChip(
                                label: 'Present',
                                value: '${summary['present'] ?? 0}',
                                color: Colors.green,
                              ),
                              _StatChip(
                                label: 'Absent',
                                value: '${summary['absent'] ?? 0}',
                                color: Colors.red,
                              ),
                              _StatChip(
                                label: 'Late',
                                value: '${summary['late'] ?? 0}',
                                color: Colors.orange,
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      if (records.isEmpty)
                        const Card(
                          child: Padding(
                            padding: EdgeInsets.all(16),
                            child: Text('No attendance entries in the last 30 days.'),
                          ),
                        )
                      else
                        for (final r in records)
                          Card(
                            child: ListTile(
                              title: Text('${r['attendance_date'] ?? ''}'),
                              subtitle: Text((r['remarks'] as String?) ?? ''),
                              trailing: Chip(
                                label: Text((r['status'] as String?) ?? ''),
                              ),
                            ),
                          ),
                    ],
                  ),
                ),
    );
  }
}

class _StatChip extends StatelessWidget {
  const _StatChip({
    required this.label,
    required this.value,
    required this.color,
  });

  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(
          value,
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.bold,
            color: color,
          ),
        ),
        Text(label, style: const TextStyle(fontSize: 12)),
      ],
    );
  }
}
