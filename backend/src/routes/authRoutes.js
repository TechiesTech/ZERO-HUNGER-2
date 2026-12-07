import express from 'express';
import authenticate from '../middleware/authenticate.js';
import validate from '../middleware/validate.js';
import {
    registerSchema,
    verifyEmailSchema,
    emailSchema,
    loginSchema,
    resetPasswordSchema,
    changePasswordSchema,
} from '../validators/authValidator.js';
import {
    register,
    verifyEmail,
    resendCode,
    login,
    forgotPassword,
    resetPassword,
    logout,
    getMe,
    changePassword,
} from '../controllers/authController.js';
import {
    registerLimiter,
    verifyCodeLimiter,
    codeIpLimiter,
    codeEmailLimiter,
    loginIpLimiter,
    loginAccountLimiter,
    changePasswordLimiter,
} from '../middleware/rateLimiter.js';

const router = express.Router();

// Limiters that read req.body run AFTER validate(), so they see the cleaned values
router.post('/register', validate(registerSchema), registerLimiter, register);
router.post('/verifyEmail', validate(verifyEmailSchema), verifyCodeLimiter, verifyEmail);
router.post('/resendCode', validate(emailSchema), codeIpLimiter, codeEmailLimiter, resendCode);
router.post('/login', validate(loginSchema), loginIpLimiter, loginAccountLimiter, login);
router.post('/forgotPassword', validate(emailSchema), codeIpLimiter, codeEmailLimiter, forgotPassword);
router.post('/resetPassword', validate(resetPasswordSchema), verifyCodeLimiter, resetPassword);

router.post('/logout', logout);
router.get('/me', authenticate, getMe);
// This limiter reads req.user, so it runs AFTER authenticate
router.post('/changePassword', authenticate, changePasswordLimiter, validate(changePasswordSchema), changePassword);

export default router;