import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/state/auth_controller.dart';

class PrivacyPolicyScreen extends ConsumerWidget {
  const PrivacyPolicyScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Privacy Policy')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'CHH School Connect — Privacy Policy',
            style: Theme.of(context).textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
          ),
          const SizedBox(height: 6),
          Text(
            'Effective Date: December 6, 2026',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 16),
          const _PolicySection(
            title: '1. Authorized School-Provisioned Access',
            body:
                'Accounts are provisioned and verified by participating schools. '
                'This mobile app serves five authorized roles: Teachers, Students (Class 5+ with OTP activation), '
                'Parents/Guardians, Security Guards, and Bus Drivers. School administrators use the web portal.',
          ),
          const _PolicySection(
            title: '2. Children & Student Data Protection',
            body:
                'Student attendance, homework, exam marks, bus assignments, and fee ledgers are strictly '
                'isolated per school tenant and verified server-side via parent-child relationships or teacher assignment. '
                'Students in Nursery–Class 4 cannot hold independent logins. We never sell student data or show third-party ads.',
          ),
          const _PolicySection(
            title: '3. Data We Collect & Purpose',
            body:
                '• Identity & Role Data: Name, email/phone, employee/scholar ID, school association (authentication & RBAC).\n'
                '• Academic & Fee Records: Attendance, homework, marksheets, fee receipts (school operations).\n'
                '• Photos (Optional): Profile/student photos selected via Android Photo Picker and uploaded over HTTPS.\n'
                '• Foreground Location (Drivers Only): Collected strictly while an active bus trip is running in the foreground, '
                'after prominent disclosure, and stopped immediately when the trip ends.\n'
                '• Payments: Processed by Razorpay; card numbers and CVVs are never stored on the device or school servers.',
          ),
          const _PolicySection(
            title: '4. Data Security & Retention',
            body:
                'All API communication uses HTTPS/TLS. Access and refresh tokens are encrypted at rest using Android Keystore. '
                'Academic and financial records are retained per applicable Indian education and accounting regulations; '
                'audit logs preserve accountability. See the Account Deletion screen for retention and deletion workflows.',
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => launchUrl(
              Uri.parse(config.privacyPolicyUrl),
              mode: LaunchMode.externalApplication,
            ),
            icon: const Icon(Icons.open_in_new),
            label: const Text('Open External Privacy Policy Webpage'),
          ),
        ],
      ),
    );
  }
}

class _PolicySection extends StatelessWidget {
  const _PolicySection({required this.title, required this.body});

  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
            ),
            const SizedBox(height: 6),
            Text(body, style: const TextStyle(height: 1.4)),
          ],
        ),
      ),
    );
  }
}
