import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../data/school_repository.dart';

class CalendarHolidaysScreen extends ConsumerStatefulWidget {
  const CalendarHolidaysScreen({super.key});

  @override
  ConsumerState<CalendarHolidaysScreen> createState() =>
      _CalendarHolidaysScreenState();
}

class _CalendarHolidaysScreenState
    extends ConsumerState<CalendarHolidaysScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _events = const [];

  @override
  void initState() {
    super.initState();
    _loadEvents();
  }

  Future<void> _loadEvents() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await ref
          .read(schoolRepositoryProvider)
          .fetchCalendarEvents(schoolId: active.schoolId);
      if (!mounted) return;
      setState(() => _events = rows);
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
      appBar: AppBar(title: const Text('School Calendar & Holidays')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!))
              : RefreshIndicator(
                  onRefresh: _loadEvents,
                  child: _events.isEmpty
                      ? ListView(
                          children: const [
                            SizedBox(height: 120),
                            Center(child: Text('No calendar events published.')),
                          ],
                        )
                      : ListView.builder(
                          padding: const EdgeInsets.all(14),
                          itemCount: _events.length,
                          itemBuilder: (ctx, i) {
                            final ev = _events[i];
                            return Card(
                              child: ListTile(
                                leading: const Icon(Icons.event_note),
                                title: Text(
                                  (ev['title'] as String?) ?? 'Event',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                subtitle: Text(
                                  '${ev['start_date'] ?? ''} → ${ev['end_date'] ?? ''}\n${ev['description'] ?? ''}',
                                ),
                                trailing: Chip(
                                  label: Text(
                                    (ev['event_type'] as String?) ?? 'event',
                                  ),
                                  visualDensity: VisualDensity.compact,
                                ),
                              ),
                            );
                          },
                        ),
                ),
    );
  }
}
