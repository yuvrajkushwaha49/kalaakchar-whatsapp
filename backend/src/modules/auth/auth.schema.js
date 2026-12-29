import { z } from 'zod';

export const registerSchema = {
  body: z.object({
    businessName: z.string().min(2, 'Business name must be at least 2 characters'),
    name: z.string().min(2, 'Name must be at least 2 characters'),
    email: z.string().email('Valid email address required'),
    phone: z.string().trim().min(7, 'Valid contact number is required').max(25, 'Contact number is too long'),
    emailVerificationToken: z.string().min(10, 'Please verify your email address before creating an account'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    timezone: z.string().optional().default('UTC')
  })
};

export const sendRegisterOtpSchema = {
  body: z.object({
    email: z.string().email('Valid email address required'),
    name: z.string().optional()
  })
};

export const verifyRegisterOtpSchema = {
  body: z.object({
    email: z.string().email('Valid email address required'),
    otp: z.string().min(4, 'OTP must be at least 4 digits').max(10, 'Invalid OTP format')
  })
};

export const loginSchema = {
  body: z.object({
    email: z.string().email('Valid email address required'),
    password: z.string().min(1, 'Password is required')
  })
};

export const forgotPasswordSchema = {
  body: z.object({
    email: z.string().email('Valid email address required')
  })
};

export const verifyOtpSchema = {
  body: z.object({
    email: z.string().email('Valid email address required'),
    otp: z.string().min(4, 'OTP must be at least 4 digits').max(10, 'Invalid OTP format')
  })
};

export const resetPasswordWithOtpSchema = {
  body: z.object({
    email: z.string().email('Valid email address required'),
    resetToken: z.string().min(10, 'Valid reset token required'),
    newPassword: z.string().min(8, 'Password must be at least 8 characters')
  })
};

export default {
  registerSchema,
  sendRegisterOtpSchema,
  verifyRegisterOtpSchema,
  loginSchema,
  forgotPasswordSchema,
  verifyOtpSchema,
  resetPasswordWithOtpSchema
};
