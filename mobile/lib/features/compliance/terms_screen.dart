import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/state/auth_controller.dart';

class TermsScreen extends ConsumerWidget {
  const TermsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Terms & Conditions')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'CHH School Connect — Terms of Use',
            style: Theme.of(context).textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
          ),
          const SizedBox(height: 12),
          const Card(
            child: Padding(
              padding: EdgeInsets.all(14),
              child: Text(
                '1. Authorized Use: Access is restricted to verified teachers, students, parents, guards, and drivers '
                'enrolled with a participating school. Credential sharing or attempting to access another student’s or school’s '
                'records is strictly prohibited.\n\n'
                '2. School Fee Payments: Tuition and transport fees paid through Razorpay settle directly with your school. '
                'Official receipts are issued only after backend HMAC-SHA256 verification.\n\n'
                '3. Driver Location & Guard Gate Logs: Drivers and guards must only submit accurate operational trip and '
                'visitor/pickup records during authorized school duty.\n\n'
                '4. Account Lifecycle: Accounts are provisioned by your school administrator. You may request account deletion '
                'or deactivation from Account Settings or the external Account Deletion webpage at any time.',
                style: TextStyle(height: 1.45),
              ),
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => launchUrl(
              Uri.parse(config.termsUrl),
              mode: LaunchMode.externalApplication,
            ),
            icon: const Icon(Icons.open_in_new),
            label: const Text('View Terms Online'),
          ),
        ],
      ),
    );
  }
}
