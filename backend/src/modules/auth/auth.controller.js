import * as authService from './auth.service.js';

export async function sendRegisterOtp(req, res, next) {
  try {
    const result = await authService.requestRegisterEmailOtp(req.body);
    res.json({
      success: true,
      message: 'Verification OTP sent to your email address.',
      data: result
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyRegisterOtp(req, res, next) {
  try {
    const result = await authService.verifyRegisterEmailOtp(req.body);
    res.json({
      success: true,
      message: 'Email verified successfully.',
      data: result
    });
  } catch (error) {
    next(error);
  }
}

export async function register(req, res, next) {
  try {
    const result = await authService.register(req.body);
    if (result?.user) {
      res.locals.auditUserId = result.user.id;
      res.locals.auditBusinessId = result.user.business_id;
      res.locals.auditUserName = result.user.name;
      res.locals.auditUserEmail = result.user.email;
      res.locals.auditUserRole = result.user.role;
    }
    res.status(201).json({
      success: true,
      message: 'Registration successful',
      data: result
    });
  } catch (error) {
    next(error);
  }
}

export async function login(req, res, next) {
  try {
    const result = await authService.login(req.body);
    if (result?.user) {
      res.locals.auditUserId = result.user.id;
      res.locals.auditBusinessId = result.user.business_id;
      res.locals.auditUserName = result.user.name;
      res.locals.auditUserEmail = result.user.email;
      res.locals.auditUserRole = result.user.role;
    }
    res.json({
      success: true,
      message: 'Login successful',
      data: result
    });
  } catch (error) {
    next(error);
  }
}

export async function logout(req, res, next) {
  try {
    // In JWT architecture, client discards token; if sessions table used, revoke here
    res.json({
      success: true,
      message: 'Logged out successfully'
    });
  } catch (error) {
    next(error);
  }
}

export async function me(req, res, next) {
  try {
    const result = await authService.getCurrentUser(req.user.id);
    res.json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyPassword(req, res, next) {
  try {
    const result = await authService.verifyUserPassword(req.user.id, req.body.password);
    res.json({
      success: true,
      message: 'Password verified successfully',
      data: result
    });
  } catch (error) {
    next(error);
  }
}

export async function forgotPassword(req, res, next) {
  try {
    const result = await authService.requestPasswordResetOtp(req.body);
    res.json({
      success: true,
      message: 'Verification OTP has been sent to your email address.',
      data: result
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyOtp(req, res, next) {
  try {
    const result = await authService.verifyPasswordResetOtp(req.body);
    res.json({
      success: true,
      message: 'OTP verified successfully.',
      data: result
    });
  } catch (error) {
    next(error);
  }
}

export async function resetPassword(req, res, next) {
  try {
    const result = await authService.resetPasswordWithToken(req.body);
    res.json({
      success: true,
      message: 'Password has been reset successfully. Please log in with your new password.',
      data: result
    });
  } catch (error) {
    next(error);
  }
}

export async function sendWorkspaceProfileOtp(req, res, next) {
  try {
    const result = await authService.sendWorkspaceProfileOtp(req.user.id);
    res.json({ success: true, message: result.message || 'OTP sent to your registered email', data: result });
  } catch (error) {
    next(error);
  }
}

export async function verifyWorkspaceProfileOtp(req, res, next) {
  try {
    const result = await authService.verifyWorkspaceProfileOtp(req.user.id, req.body?.otp);
    res.json({ success: true, message: 'Email verified successfully', data: result });
  } catch (error) {
    next(error);
  }
}

export async function updateWorkspaceProfile(req, res, next) {
  try {
    const result = await authService.updateWorkspaceProfile(req.user.id, req.body || {});
    res.json({ success: true, message: 'Workspace profile updated successfully', data: result });
  } catch (error) {
    next(error);
  }
}

export default {
  register,
  login,
  logout,
  me,
  verifyPassword,
  forgotPassword,
  verifyOtp,
  resetPassword,
  sendWorkspaceProfileOtp,
  verifyWorkspaceProfileOtp,
  updateWorkspaceProfile
};
