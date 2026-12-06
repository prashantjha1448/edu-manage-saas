import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class TransportInfoScreen extends ConsumerStatefulWidget {
  const TransportInfoScreen({super.key});

  @override
  ConsumerState<TransportInfoScreen> createState() =>
      _TransportInfoScreenState();
}

class _TransportInfoScreenState extends ConsumerState<TransportInfoScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _assignment;
  List<Map<String, dynamic>> _routes = const [];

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
      final studentId = active.targetStudentId;
      Map<String, dynamic>? assignment;
      if (studentId != null) {
        assignment = await repo.fetchStudentBusAssignment(
          schoolId: active.schoolId,
          studentId: studentId,
        );
      }
      final routes = await repo.fetchBusRoutes(active.schoolId);
      if (!mounted) return;
      setState(() {
        _assignment = assignment;
        _routes = routes;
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
    return Scaffold(
      appBar: AppBar(title: const Text('Bus Routes & Transport')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!))
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      if (_assignment != null) ...[
                        Card(
                          color: const Color(0xFFF0FDF4),
                          child: ListTile(
                            leading: const Icon(
                              Icons.directions_bus,
                              color: Colors.green,
                            ),
                            title: Text(
                              'Assigned: ${_assignment!['route_name']} (${_assignment!['route_code']})',
                              style: const TextStyle(fontWeight: FontWeight.w700),
                            ),
                            subtitle: Text(
                              'Stop: ${_assignment!['stop_name']}\n'
                              'Pickup: ${_assignment!['pickup_time']} • Drop: ${_assignment!['drop_time']}\n'
                              'Vehicle: ${_assignment!['vehicle_number']} • Fee: ${formatInrPaise((_assignment!['monthly_fee_paise'] as num?) ?? 0)}/mo',
                            ),
                            isThreeLine: true,
                          ),
                        ),
                        const SizedBox(height: 14),
                      ],
                      Text(
                        'School Bus Routes',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 8),
                      if (_routes.isEmpty)
                        const Card(
                          child: Padding(
                            padding: EdgeInsets.all(16),
                            child: Text('No active bus routes found.'),
                          ),
                        )
                      else
                        for (final r in _routes)
                          Card(
                            child: ExpansionTile(
                              leading: const Icon(Icons.route_outlined),
                              title: Text(
                                '${r['route_name']} (${r['route_code']})',
                              ),
                              subtitle: Text(
                                'Vehicle: ${r['vehicle_number']} • Driver: ${r['driver_name'] ?? 'Assigned'}',
                              ),
                              children: [
                                for (final stop in (r['stops'] as List?)
                                        ?.whereType<Map<String, dynamic>>() ??
                                    const <Map<String, dynamic>>[])
                                  ListTile(
                                    dense: true,
                                    title: Text((stop['stop_name'] as String?) ?? ''),
                                    trailing: Text(
                                      '${stop['pickup_time']} / ${stop['drop_time']}',
                                    ),
                                  ),
                              ],
                            ),
                          ),
                    ],
                  ),
                ),
    );
  }
}
