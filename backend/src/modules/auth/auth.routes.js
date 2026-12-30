import { Router } from 'express';
import * as authController from './auth.controller.js';
import { validate } from '../../middleware/validate.js';
import { 
  registerSchema, 
  sendRegisterOtpSchema,
  verifyRegisterOtpSchema,
  loginSchema, 
  forgotPasswordSchema, 
  verifyOtpSchema, 
  resetPasswordWithOtpSchema 
} from './auth.schema.js';
import { authenticate } from '../../middleware/auth.js';

const router = Router();

router.post('/send-register-otp', validate(sendRegisterOtpSchema), authController.sendRegisterOtp);
router.post('/verify-register-otp', validate(verifyRegisterOtpSchema), authController.verifyRegisterOtp);
router.post('/register', validate(registerSchema), authController.register);
router.post('/login', validate(loginSchema), authController.login);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.me);
router.post('/verify-password', authenticate, authController.verifyPassword);
router.post('/workspace-profile/send-otp', authenticate, authController.sendWorkspaceProfileOtp);
router.post('/workspace-profile/verify-otp', authenticate, authController.verifyWorkspaceProfileOtp);
router.patch('/workspace-profile', authenticate, authController.updateWorkspaceProfile);

// Password Reset via Email OTP
router.post('/forgot-password', validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/verify-otp', validate(verifyOtpSchema), authController.verifyOtp);
router.post('/reset-password', validate(resetPasswordWithOtpSchema), authController.resetPassword);

export default router;
