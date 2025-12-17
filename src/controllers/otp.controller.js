const httpStatus = require('http-status');
const catchAsync = require('../utils/catchAsync');
const { otpService } = require('../services');
const { userService } = require('../services');

/**
 * Send OTP to user's email for verification
 * @param {import('express').Request} req - Request object
 * @param {import('express').Response} res - Response object
 */
const sendOTP = catchAsync(async (req, res) => {
  const { email, type } = req.body;
  
  // Validate email
  if (!email) {
    return res.status(httpStatus.BAD_REQUEST).json({
      success: false,
      message: 'Email is required',
    });
  }
  
  // Determine the OTP type (verification, reset_password, login)
  const otpType = type || 'verification';
  
  // Check if user exists (optional, depending on your use case)
  if (otpType === 'verification' || otpType === 'reset_password') {
    const user = await userService.getUserByEmail(email);
    if (!user && otpType !== 'verification') {
      return res.status(httpStatus.NOT_FOUND).json({
        success: false,
        message: 'User not found',
      });
    }
  }
  
  // Send OTP
  const result = await otpService.sendOTPToEmail(email, otpType);
  
  res.status(httpStatus.OK).json({
    success: true,
    message: result.message,
    data: {
      email,
      expiresAt: result.expiresAt,
    },
  });
});

/**
 * Verify OTP sent to user's email
 * @param {import('express').Request} req - Request object
 * @param {import('express').Response} res - Response object
 */
const verifyOTP = catchAsync(async (req, res) => {
  const { email, otp, type } = req.body;
  
  // Validate required fields
  if (!email || !otp) {
    return res.status(httpStatus.BAD_REQUEST).json({
      success: false,
      message: 'Email and OTP are required',
    });
  }
  
  // Determine the OTP type
  const otpType = type || 'verification';
  
  // Verify OTP
  const isVerified = await otpService.verifyOTPForEmail(email, otp, otpType);
  
  if (!isVerified) {
    return res.status(httpStatus.UNAUTHORIZED).json({
      success: false,
      message: 'Invalid or expired OTP',
    });
  }
  
  res.status(httpStatus.OK).json({
    success: true,
    message: 'OTP verified successfully',
  });
});

/**
 * Resend OTP to user's email
 * @param {import('express').Request} req - Request object
 * @param {import('express').Response} res - Response object
 */
const resendOTP = catchAsync(async (req, res) => {
  const { email, type } = req.body;
  
  // Validate email
  if (!email) {
    return res.status(httpStatus.BAD_REQUEST).json({
      success: false,
      message: 'Email is required',
    });
  }
  
  // Determine the OTP type
  const otpType = type || 'verification';
  
  // Resend OTP
  const result = await otpService.resendOTP(email, otpType);
  
  res.status(httpStatus.OK).json({
    success: true,
    message: result.message,
    data: {
      email,
      expiresAt: result.expiresAt,
    },
  });
});

module.exports = {
  sendOTP,
  verifyOTP,
  resendOTP,
};