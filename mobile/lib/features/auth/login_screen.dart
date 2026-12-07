import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _otpFormKey = GlobalKey<FormState>();
  final _identifierCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _schoolCodeCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();
  bool _obscurePassword = true;
  bool _showSchoolCode = false;

  @override
  void dispose() {
    _identifierCtrl.dispose();
    _passwordCtrl.dispose();
    _schoolCodeCtrl.dispose();
    _otpCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    _otpCtrl.clear();
    await ref.read(authControllerProvider.notifier).login(
          identifier: _identifierCtrl.text,
          password: _passwordCtrl.text,
          schoolCode: _showSchoolCode ? _schoolCodeCtrl.text : null,
        );
  }

  Future<void> _submitOtp() async {
    if (!_otpFormKey.currentState!.validate()) return;
    await ref.read(authControllerProvider.notifier).verifyMobile2fa(_otpCtrl.text);
  }

  @override
  Widget build(BuildContext context) {
    final authAsync = ref.watch(authControllerProvider);
    final config = ref.watch(appConfigProvider);
    final isLoading =
        authAsync.isLoading || (authAsync.value?.isSubmitting ?? false);
    final banner = authAsync.value?.sessionBanner;
    final mfaChallenge = authAsync.value?.mfaChallenge;
    final error = authAsync.hasError ? authAsync.error : null;

    String? errorMessage = authAsync.value?.errorMessage;
    if (errorMessage == null && error is ApiException) {
      errorMessage = error.message;
    } else if (errorMessage == null && error != null) {
      errorMessage = error.toString();
    }

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: mfaChallenge != null
                  ? Form(
                      key: _otpFormKey,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Container(
                            width: 60,
                            height: 60,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: const Color(0xFFEFF6FF),
                              borderRadius: BorderRadius.circular(18),
                            ),
                            child: const Icon(
                              Icons.mark_email_read_outlined,
                              size: 32,
                              color: Color(0xFF2563EB),
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text(
                            'Verify Login OTP',
                            textAlign: TextAlign.center,
                            style: Theme.of(context).textTheme.headlineSmall,
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Enter the 6-digit verification code sent to your registered ${mfaChallenge.channel}.',
                            textAlign: TextAlign.center,
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                          const SizedBox(height: 18),
                          if (errorMessage != null) ...[
                            _AlertBanner(
                              icon: Icons.error_outline,
                              color: Colors.red.shade800,
                              background: Colors.red.shade50,
                              message: errorMessage,
                            ),
                            const SizedBox(height: 14),
                          ],
                          if (!config.isProduction &&
                              mfaChallenge.devOtp != null &&
                              mfaChallenge.devOtp!.isNotEmpty) ...[
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: const Color(0xFFFEF3C7),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                    color: const Color(0xFFF59E0B)),
                              ),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      'Dev OTP: ${mfaChallenge.devOtp}',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                        color: Color(0xFF92400E),
                                      ),
                                    ),
                                  ),
                                  TextButton(
                                    onPressed: () {
                                      setState(() {
                                        _otpCtrl.text = mfaChallenge.devOtp!;
                                      });
                                    },
                                    child: const Text('Fill OTP'),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 14),
                          ],
                          TextFormField(
                            controller: _otpCtrl,
                            keyboardType: TextInputType.number,
                            maxLength: 6,
                            autofillHints: const [AutofillHints.oneTimeCode],
                            decoration: const InputDecoration(
                              labelText: '6-Digit OTP Code',
                              prefixIcon: Icon(Icons.pin_outlined),
                              counterText: '',
                            ),
                            validator: (v) {
                              final digits = (v ?? '').trim();
                              if (!RegExp(r'^\d{6}$').hasMatch(digits)) {
                                return 'Enter valid 6-digit OTP';
                              }
                              return null;
                            },
                          ),
                          const SizedBox(height: 16),
                          FilledButton(
                            onPressed: isLoading ? null : _submitOtp,
                            child: isLoading
                                ? const SizedBox(
                                    height: 20,
                                    width: 20,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: Colors.white,
                                    ),
                                  )
                                : const Text('Verify & Continue'),
                          ),
                          const SizedBox(height: 10),
                          OutlinedButton(
                            onPressed: isLoading
                                ? null
                                : () {
                                    _otpCtrl.clear();
                                    ref
                                        .read(authControllerProvider.notifier)
                                        .cancelMfaChallenge();
                                  },
                            child: const Text('Back to Sign In'),
                          ),
                        ],
                      ),
                    )
                  : Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Icon(
                      Icons.school_rounded,
                      size: 56,
                      color: Color(0xFF1D4ED8),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'CHH School Connect',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                            fontWeight: FontWeight.bold,
                          ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Authorized Mobile Portal for Teachers, Parents, Students, Guards & Drivers',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                            color: Colors.grey.shade700,
                          ),
                    ),
                    const SizedBox(height: 24),
                    if (banner != null && banner.isNotEmpty) ...[
                      _AlertBanner(
                        icon: Icons.lock_clock,
                        color: Colors.orange.shade800,
                        background: Colors.orange.shade50,
                        message: banner,
                      ),
                      const SizedBox(height: 16),
                    ],
                    if (errorMessage != null) ...[
                      _AlertBanner(
                        icon: Icons.error_outline,
                        color: Colors.red.shade800,
                        background: Colors.red.shade50,
                        message: errorMessage,
                      ),
                      const SizedBox(height: 16),
                    ],
                    TextFormField(
                      controller: _identifierCtrl,
                      textInputAction: TextInputAction.next,
                      autofillHints: const [AutofillHints.username],
                      decoration: const InputDecoration(
                        labelText: 'Email, Phone, Employee ID, or Scholar ID',
                        prefixIcon: Icon(Icons.person_outline),
                      ),
                      validator: (v) {
                        if (v == null || v.trim().isEmpty) {
                          return 'Enter your email, phone, or school ID';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 14),
                    TextFormField(
                      controller: _passwordCtrl,
                      obscureText: _obscurePassword,
                      textInputAction: TextInputAction.done,
                      autofillHints: const [AutofillHints.password],
                      onFieldSubmitted: (_) => isLoading ? null : _submit(),
                      decoration: InputDecoration(
                        labelText: 'Password',
                        prefixIcon: const Icon(Icons.lock_outline),
                        suffixIcon: IconButton(
                          tooltip: _obscurePassword ? 'Show password' : 'Hide password',
                          icon: Icon(
                            _obscurePassword
                                ? Icons.visibility_outlined
                                : Icons.visibility_off_outlined,
                          ),
                          onPressed: () {
                            setState(() => _obscurePassword = !_obscurePassword);
                          },
                        ),
                      ),
                      validator: (v) {
                        if (v == null || v.isEmpty) {
                          return 'Enter your password';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 8),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton.icon(
                        onPressed: () => setState(() => _showSchoolCode = !_showSchoolCode),
                        icon: Icon(
                          _showSchoolCode ? Icons.expand_less : Icons.expand_more,
                        ),
                        label: const Text('Specify School Code (for multi-school IDs)'),
                      ),
                    ),
                    if (_showSchoolCode) ...[
                      TextFormField(
                        controller: _schoolCodeCtrl,
                        textCapitalization: TextCapitalization.characters,
                        decoration: const InputDecoration(
                          labelText: 'School Code (e.g., CHH-DEMO)',
                          prefixIcon: Icon(Icons.domain_outlined),
                        ),
                      ),
                      const SizedBox(height: 12),
                    ],
                    const SizedBox(height: 12),
                    FilledButton(
                      onPressed: isLoading ? null : _submit,
                      style: FilledButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                      ),
                      child: isLoading
                          ? const SizedBox(
                              height: 20,
                              width: 20,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Text('Sign In'),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      'School Admins must sign in via the Desktop Web Portal.',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: Colors.grey.shade600,
                          ),
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      alignment: WrapAlignment.center,
                      spacing: 8,
                      children: [
                        TextButton(
                          onPressed: () => context.push('/legal/privacy'),
                          child: const Text('Privacy Policy'),
                        ),
                        TextButton(
                          onPressed: () => context.push('/legal/terms'),
                          child: const Text('Terms'),
                        ),
                        TextButton(
                          onPressed: () => context.push('/legal/deletion'),
                          child: const Text('Account Deletion'),
                        ),
                      ],
                    ),
                    if (!config.isProduction)
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Text(
                          'Environment: ${config.environment.name.toUpperCase()}',
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.labelSmall?.copyWith(
                                color: Colors.grey.shade600,
                              ),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _AlertBanner extends StatelessWidget {
  const _AlertBanner({
    required this.icon,
    required this.color,
    required this.background,
    required this.message,
  });

  final IconData icon;
  final Color color;
  final Color background;
  final String message;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: color.withAlpha(80)),
      ),
      child: Row(
        children: [
          Icon(icon, color: color, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: TextStyle(color: color, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}
