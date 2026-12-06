enum ContextType {
  teacher,
  student,
  parent,
  guard,
  driver;

  static ContextType? tryParse(String? raw) {
    switch (raw?.trim().toLowerCase()) {
      case 'teacher':
        return ContextType.teacher;
      case 'student':
        return ContextType.student;
      case 'parent':
        return ContextType.parent;
      case 'guard':
        return ContextType.guard;
      case 'driver':
        return ContextType.driver;
      default:
        return null;
    }
  }

  String get apiValue => name;

  String get displayLabel {
    switch (this) {
      case ContextType.teacher:
        return 'Teacher';
      case ContextType.student:
        return 'Student';
      case ContextType.parent:
        return 'Parent';
      case ContextType.guard:
        return 'Guard';
      case ContextType.driver:
        return 'Driver';
    }
  }

  bool get isStaffWithSalary =>
      this == ContextType.teacher ||
      this == ContextType.guard ||
      this == ContextType.driver;
}

class UserSummary {
  const UserSummary({
    required this.id,
    required this.name,
    this.email,
    this.phone,
    this.avatarUrl,
    this.bio,
  });

  final int id;
  final String name;
  final String? email;
  final String? phone;
  final String? avatarUrl;
  final String? bio;

  factory UserSummary.fromJson(Map<String, dynamic> json) {
    return UserSummary(
      id: (json['id'] as num).toInt(),
      name: (json['name'] as String?) ?? '',
      email: json['email'] as String?,
      phone: json['phone'] as String?,
      avatarUrl: json['avatar_url'] as String? ?? json['avatarUrl'] as String?,
      bio: json['bio'] as String?,
    );
  }
}

class LinkedChild {
  const LinkedChild({
    required this.id,
    required this.scholarNumber,
    required this.fullName,
    required this.relationship,
    required this.isPrimaryContact,
    required this.canPickup,
    this.academicYearId,
    this.classId,
    this.sectionId,
    this.className,
    this.sectionName,
    this.rollNumber,
  });

  final int id;
  final String scholarNumber;
  final String fullName;
  final String relationship;
  final bool isPrimaryContact;
  final bool canPickup;
  final int? academicYearId;
  final int? classId;
  final int? sectionId;
  final String? className;
  final String? sectionName;
  final int? rollNumber;

  String get classSectionLabel {
    if (className == null || className!.isEmpty) return '';
    if (sectionName == null || sectionName!.isEmpty) return className!;
    return '$className • $sectionName';
  }

  factory LinkedChild.fromJson(Map<String, dynamic> json) {
    return LinkedChild(
      id: (json['id'] as num).toInt(),
      scholarNumber: (json['scholarNumber'] as String?) ?? '',
      fullName: (json['fullName'] as String?) ?? '',
      relationship: (json['relationship'] as String?) ?? 'parent',
      isPrimaryContact: (json['isPrimaryContact'] as bool?) ?? false,
      canPickup: (json['canPickup'] as bool?) ?? false,
      academicYearId: (json['academicYearId'] as num?)?.toInt(),
      classId: (json['classId'] as num?)?.toInt(),
      sectionId: (json['sectionId'] as num?)?.toInt(),
      className: json['className'] as String?,
      sectionName: json['sectionName'] as String?,
      rollNumber: (json['rollNumber'] as num?)?.toInt(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'scholarNumber': scholarNumber,
        'fullName': fullName,
        'relationship': relationship,
        'isPrimaryContact': isPrimaryContact,
        'canPickup': canPickup,
        if (academicYearId != null) 'academicYearId': academicYearId,
        if (classId != null) 'classId': classId,
        if (sectionId != null) 'sectionId': sectionId,
        if (className != null) 'className': className,
        if (sectionName != null) 'sectionName': sectionName,
        if (rollNumber != null) 'rollNumber': rollNumber,
      };
}

class AppContext {
  const AppContext({
    required this.type,
    required this.contextId,
    required this.schoolId,
    required this.schoolCode,
    required this.schoolName,
    this.schoolLogoUrl,
    this.employeeCode,
    this.qualification,
    this.specialization,
    this.scholarNumber,
    this.fullName,
    this.parentId,
    this.student,
    this.academicYearId,
    this.classId,
    this.sectionId,
    this.className,
    this.sectionName,
    this.rollNumber,
  });

  final ContextType type;
  final int contextId;
  final int schoolId;
  final String schoolCode;
  final String schoolName;
  final String? schoolLogoUrl;
  final String? employeeCode;
  final String? qualification;
  final String? specialization;
  final String? scholarNumber;
  final String? fullName;
  final int? parentId;
  final LinkedChild? student;
  final int? academicYearId;
  final int? classId;
  final int? sectionId;
  final String? className;
  final String? sectionName;
  final int? rollNumber;

  String get identityKey => '${type.apiValue}:$contextId:$schoolId';

  String get shortSchoolName {
    final cleaned = schoolName.trim();
    if (cleaned.length <= 24) return cleaned;
    return schoolCode.trim().isNotEmpty ? schoolCode.trim() : '${cleaned.substring(0, 21)}...';
  }

  String get classSectionLabel {
    if (type == ContextType.parent && student != null) {
      return student!.classSectionLabel;
    }
    if (className == null || className!.isEmpty) return '';
    if (sectionName == null || sectionName!.isEmpty) return className!;
    return '$className • $sectionName';
  }

  int? get resolvedAcademicYearId =>
      type == ContextType.parent ? (student?.academicYearId ?? academicYearId) : academicYearId;

  int? get resolvedClassId =>
      type == ContextType.parent ? (student?.classId ?? classId) : classId;

  int? get resolvedSectionId =>
      type == ContextType.parent ? (student?.sectionId ?? sectionId) : sectionId;

  String get primaryTitle {
    if (type == ContextType.parent && student != null) {
      return student!.fullName;
    }
    return fullName ?? type.displayLabel;
  }

  String get subtitle {
    switch (type) {
      case ContextType.teacher:
        return '$schoolName (${employeeCode ?? 'Teacher'})';
      case ContextType.student:
        return '$schoolName • ${scholarNumber ?? ''}';
      case ContextType.parent:
        final rel = student?.relationship ?? 'Child';
        final sch = student?.scholarNumber ?? '';
        return '$schoolName • $rel ($sch)';
      case ContextType.guard:
      case ContextType.driver:
        return '$schoolName • ${employeeCode ?? type.displayLabel}';
    }
  }

  /// Target studentId for Student or Parent context; null for Teacher/Guard/Driver.
  int? get targetStudentId {
    if (type == ContextType.student) return contextId;
    if (type == ContextType.parent) return student?.id ?? contextId;
    return null;
  }

  factory AppContext.fromJson(Map<String, dynamic> json) {
    final type = ContextType.tryParse(json['type'] as String?);
    if (type == null) {
      throw FormatException('Unsupported mobile context type: ${json['type']}');
    }
    final studentMap = json['student'];
    return AppContext(
      type: type,
      contextId: (json['contextId'] as num).toInt(),
      schoolId: (json['schoolId'] as num).toInt(),
      schoolCode: (json['schoolCode'] as String?) ?? '',
      schoolName: (json['schoolName'] as String?) ?? '',
      schoolLogoUrl: json['schoolLogoUrl'] as String?,
      employeeCode: json['employeeCode'] as String?,
      qualification: json['qualification'] as String?,
      specialization: json['specialization'] as String?,
      scholarNumber: json['scholarNumber'] as String?,
      fullName: json['fullName'] as String?,
      parentId: (json['parentId'] as num?)?.toInt(),
      student: studentMap is Map<String, dynamic>
          ? LinkedChild.fromJson(studentMap)
          : null,
      academicYearId: (json['academicYearId'] as num?)?.toInt(),
      classId: (json['classId'] as num?)?.toInt(),
      sectionId: (json['sectionId'] as num?)?.toInt(),
      className: json['className'] as String?,
      sectionName: json['sectionName'] as String?,
      rollNumber: (json['rollNumber'] as num?)?.toInt(),
    );
  }

  Map<String, dynamic> toJson() => {
        'type': type.apiValue,
        'contextId': contextId,
        'schoolId': schoolId,
        'schoolCode': schoolCode,
        'schoolName': schoolName,
        if (schoolLogoUrl != null) 'schoolLogoUrl': schoolLogoUrl,
        'employeeCode': employeeCode,
        'qualification': qualification,
        'specialization': specialization,
        'scholarNumber': scholarNumber,
        'fullName': fullName,
        'parentId': parentId,
        'student': student?.toJson(),
        if (academicYearId != null) 'academicYearId': academicYearId,
        if (classId != null) 'classId': classId,
        if (sectionId != null) 'sectionId': sectionId,
        if (className != null) 'className': className,
        if (sectionName != null) 'sectionName': sectionName,
        if (rollNumber != null) 'rollNumber': rollNumber,
      };
}
