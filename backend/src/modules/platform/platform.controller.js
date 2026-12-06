import {
  createInquirySchema,
  inquiryParamSchema,
  listInquiriesQuerySchema,
  provisionInquirySchema,
  updateInquiryStatusSchema,
} from './platform.schema.js';
import {
  listPlatformSchoolsSummary,
  listSchoolInquiries,
  markInquiryStatus,
  provisionSchoolFromInquiry,
  submitSchoolInquiry,
} from './platform.service.js';

export const createInquiry = async (req, res) => {
  const body = createInquirySchema.parse(req.body);
  const data = await submitSchoolInquiry(body);
  res.status(201).json({
    success: true,
    message:
      'Thank you! Our team will contact your school shortly to verify details and generate your school ID & admin credentials.',
    data,
  });
};

export const getInquiries = async (req, res) => {
  const { status } = listInquiriesQuerySchema.parse(req.query);
  const data = await listSchoolInquiries({ status });
  res.status(200).json({ success: true, data });
};

export const patchInquiryStatus = async (req, res) => {
  const { inquiryId } = inquiryParamSchema.parse(req.params);
  const body = updateInquiryStatusSchema.parse(req.body);
  const data = await markInquiryStatus({
    inquiryId,
    ...body,
    reviewerUserId: req.user.id,
  });
  res.status(200).json({ success: true, data });
};

export const provisionInquiry = async (req, res) => {
  const { inquiryId } = inquiryParamSchema.parse(req.params);
  const body = provisionInquirySchema.parse(req.body);
  const data = await provisionSchoolFromInquiry({
    inquiryId,
    ...body,
    reviewerUserId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(201).json({
    success: true,
    message: 'School tenant provisioned and Admin access granted.',
    data,
  });
};

export const getPlatformSchools = async (_req, res) => {
  const data = await listPlatformSchoolsSummary();
  res.status(200).json({ success: true, data });
};
