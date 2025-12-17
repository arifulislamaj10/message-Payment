const express = require('express');
const otpController = require('../../controllers/otp.controller');
const auth = require('../../middlewares/auth');

const router = express.Router();

// Public routes for OTP
router.post('/send', otpController.sendOTP);
router.post('/verify', otpController.verifyOTP);
router.post('/resend', otpController.resendOTP);

module.exports = router;