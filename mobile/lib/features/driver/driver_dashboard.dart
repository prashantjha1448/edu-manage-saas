import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import '../../core/network/api_exception.dart';
import '../../core/security/permission_service.dart';
import '../../core/state/auth_controller.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class DriverDashboard extends ConsumerStatefulWidget {
  const DriverDashboard({super.key});

  @override
  ConsumerState<DriverDashboard> createState() => _DriverDashboardState();
}

class _DriverDashboardState extends ConsumerState<DriverDashboard> {
  bool _loading = true;
  bool _tripActive = false;
  bool _tripsPending = false;
  int? _activeTripId;
  Position? _latestPosition;
  StreamSubscription<Position>? _positionSub;
  List<Map<String, dynamic>> _routes = const [];
  int? _selectedRouteId;
  String _tripType = 'morning_pickup';

  @override
  void initState() {
    super.initState();
    _loadRoutes();
  }

  @override
  void dispose() {
    _stopForegroundLocation();
    super.dispose();
  }

  void _stopForegroundLocation() {
    _positionSub?.cancel();
    _positionSub = null;
  }

  Future<void> _loadRoutes() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    setState(() => _loading = true);
    try {
      final routes = await ref
          .read(schoolRepositoryProvider)
          .fetchBusRoutes(active.schoolId);
      if (!mounted) return;
      setState(() {
        _routes = routes;
        _selectedRouteId = (routes.firstOrNull?['id'] as num?)?.toInt();
      });
    } catch (_) {}
    finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _startTrip() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null || _selectedRouteId == null) return;

    // Google Play Location Policy: Prominent disclosure before foreground-only permission prompt
    final hasLocation =
        await PermissionService.requestDriverTripLocationWithDisclosure(context);

    Position? initialPos;
    if (hasLocation) {
      try {
        initialPos = await Geolocator.getCurrentPosition(
          locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.high,
          ),
        );
        _positionSub = Geolocator.getPositionStream(
          locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.medium,
            distanceFilter: 30,
          ),
        ).listen((pos) {
          if (mounted && _tripActive) {
            setState(() => _latestPosition = pos);
          }
        });
      } catch (_) {
        // Location failure never blocks trip recording
      }
    }

    try {
      final trip = await ref.read(schoolRepositoryProvider).startDriverTrip(
            schoolId: active.schoolId,
            routeId: _selectedRouteId!,
            tripType: _tripType,
            latitude: initialPos?.latitude,
            longitude: initialPos?.longitude,
          );
      if (!mounted) return;
      setState(() {
        _tripActive = true;
        _tripsPending = false;
        _activeTripId = (trip['id'] as num?)?.toInt();
        _latestPosition = initialPos;
      });
    } on ApiException catch (e) {
      _stopForegroundLocation();
      if (!mounted) return;
      setState(() => _tripsPending = e.isEndpointPending);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            e.isEndpointPending
                ? 'Driver Trip API route pending deployment on server.'
                : e.message,
          ),
        ),
      );
    }
  }

  Future<void> _endTrip() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    _stopForegroundLocation();

    if (active != null && _activeTripId != null) {
      try {
        await ref.read(schoolRepositoryProvider).endDriverTrip(
              schoolId: active.schoolId,
              tripId: _activeTripId!,
              latitude: _latestPosition?.latitude,
              longitude: _latestPosition?.longitude,
            );
      } catch (_) {}
    }

    if (!mounted) return;
    setState(() {
      _tripActive = false;
      _activeTripId = null;
      _latestPosition = null;
    });
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Trip ended and foreground location collection stopped.'),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Bus Driver Console'),
        actions: [
          IconButton(
            tooltip: 'Alerts',
            icon: const Icon(Icons.notifications_outlined),
            onPressed: () => context.push('/shared/feed'),
          ),
          IconButton(
            tooltip: 'Account & Privacy',
            icon: const Icon(Icons.manage_accounts_outlined),
            onPressed: () => context.push('/shared/settings'),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          const ContextSwitcherBar(),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => context.push('/staff/leaves'),
                    icon: const Icon(Icons.event_available_outlined),
                    label: const Text('Leaves'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => context.push('/staff/salary'),
                    icon: const Icon(Icons.receipt_long_outlined),
                    label: const Text('Salary Slips'),
                  ),
                ),
              ],
            ),
          ),
          if (_tripsPending)
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              child: EndpointPendingNotice(
                featureName: 'Driver Trip Logging',
                endpointPath: '/api/v1/schools/:schoolId/transport/trips',
              ),
            ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: _loading
                    ? const Center(child: CircularProgressIndicator())
                    : Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text(
                            'Active Bus Trip (Foreground Location Only)',
                            style: TextStyle(
                              fontWeight: FontWeight.w600,
                              fontSize: 16,
                            ),
                          ),
                          const SizedBox(height: 10),
                          if (_routes.isNotEmpty)
                            DropdownButtonFormField<int>(
                              initialValue: _selectedRouteId,
                              decoration:
                                  const InputDecoration(labelText: 'Bus Route'),
                              items: _routes
                                  .map(
                                    (r) => DropdownMenuItem(
                                      value: (r['id'] as num).toInt(),
                                      child: Text(
                                        '${r['route_name']} (${r['route_code']})',
                                      ),
                                    ),
                                  )
                                  .toList(),
                              onChanged: _tripActive
                                  ? null
                                  : (v) => setState(() => _selectedRouteId = v),
                            ),
                          const SizedBox(height: 10),
                          DropdownButtonFormField<String>(
                            initialValue: _tripType,
                            decoration:
                                const InputDecoration(labelText: 'Trip Type'),
                            items: const [
                              DropdownMenuItem(
                                value: 'morning_pickup',
                                child: Text('Morning Pickup'),
                              ),
                              DropdownMenuItem(
                                value: 'afternoon_drop',
                                child: Text('Afternoon Drop'),
                              ),
                            ],
                            onChanged: _tripActive
                                ? null
                                : (v) {
                                    if (v != null) {
                                      setState(() => _tripType = v);
                                    }
                                  },
                          ),
                          const SizedBox(height: 12),
                          if (_tripActive && _latestPosition != null)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 10),
                              child: Text(
                                'Foreground GPS Active: '
                                '${_latestPosition!.latitude.toStringAsFixed(5)}, '
                                '${_latestPosition!.longitude.toStringAsFixed(5)}',
                                style: const TextStyle(
                                  color: Colors.green,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                          FilledButton.icon(
                            onPressed: _routes.isEmpty
                                ? null
                                : (_tripActive ? _endTrip : _startTrip),
                            style: _tripActive
                                ? FilledButton.styleFrom(
                                    backgroundColor: Colors.red.shade700,
                                  )
                                : null,
                            icon: Icon(
                              _tripActive ? Icons.stop_circle : Icons.play_arrow,
                            ),
                            label: Text(
                              _tripActive
                                  ? 'End Trip & Stop Location'
                                  : 'Start Trip',
                            ),
                          ),
                        ],
                      ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: OutlinedButton.icon(
              onPressed: () => context.push('/student/transport'),
              icon: const Icon(Icons.route_outlined),
              label: const Text('View Assigned Route Stops'),
            ),
          ),
        ],
      ),
    );
  }
}
