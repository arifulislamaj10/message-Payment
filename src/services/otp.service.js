const crypto = require('crypto');
const { generateOTP } = require('../utils/otpGenerator');
const tokenService = require('./token.service');
const userService = require('./user.service');
const { tokenTypes } = require('../config/tokens');
const { Token } = require('../models');
const config = require('../config/config');

/**
 * Generate OTP for email verification
 * @param {string} email - User's email
 * @param {string} [type='verification'] - Type of OTP ('verification', 'reset_password', 'login')
 * @returns {Promise<Object>} - Object containing OTP and expiration time
 */
const generateOTPForEmail = async (email, type = 'verification') => {
  // Generate a 6-digit OTP
  const otp = generateOTP(6);

  // Calculate expiration time based on type
  let expirationMinutes;
  switch (type) {
    case 'reset_password':
      expirationMinutes = config.jwt.resetPasswordExpirationMinutes;
      break;
    case 'verification':
      expirationMinutes = config.jwt.verifyEmailExpirationMinutes;
      break;
    case 'login':
      expirationMinutes = 10; // Login OTP expires in 10 minutes
      break;
    default:
      expirationMinutes = 10; // Default to 10 minutes
  }

  // Create a token for the OTP
  const expirationTime = new Date(Date.now() + expirationMinutes * 60 * 1000);

  // Store the OTP in the database
  const otpToken = await tokenService.createToken(
    email, // Using email as userId for OTP tokens
    expirationTime,
    type === 'verification' ? tokenTypes.EMAIL_OTP :
    type === 'reset_password' ? tokenTypes.RESET_PASSWORD_OTP :
    tokenTypes.LOGIN_OTP,
    otp
  );

  return {
    otp,
    expiresAt: expirationTime,
    token: otpToken.token,
  };
};

/**
 * Verify OTP for email verification
 * @param {string} email - User's email
 * @param {string} otp - OTP to verify
 * @param {string} [type='verification'] - Type of OTP to verify
 * @returns {Promise<boolean>} - True if OTP is valid and not expired, false otherwise
 */
const verifyOTPForEmail = async (email, otp, type = 'verification') => {
  // Determine the token type based on the OTP type
  let tokenType;
  switch (type) {
    case 'reset_password':
      tokenType = tokenTypes.RESET_PASSWORD_OTP;
      break;
    case 'verification':
      tokenType = tokenTypes.EMAIL_OTP;
      break;
    case 'login':
      tokenType = tokenTypes.LOGIN_OTP;
      break;
    default:
      tokenType = tokenTypes.EMAIL_OTP;
  }

  // Find the token in the database
  const tokenDoc = await Token.findOne({
    user: email,
    type: tokenType,
    token: otp,
    expires: { $gt: new Date() }, // Ensure token hasn't expired
  });

  if (!tokenDoc) {
    return false; // OTP not found or expired
  }

  // Delete the token after successful verification (OTP can only be used once)
  await Token.deleteOne({ _id: tokenDoc._id });

  return true;
};

/**
 * Send OTP to user's email
 * @param {string} email - User's email
 * @param {string} [type='verification'] - Type of OTP
 * @returns {Promise<Object>} - Object containing OTP and other details
 */
const sendOTPToEmail = async (email, type = 'verification') => {
  // Generate OTP
  const { otp, expiresAt, token } = await generateOTPForEmail(email, type);

  // Send email based on type
  const emailService = require('./email.service'); // Require here to avoid circular dependency

  switch (type) {
    case 'reset_password':
      await emailService.sendResetPasswordEmail(email, otp);
      break;
    case 'verification':
      await emailService.sendEmailVerification(email, otp);
      break;
    case 'login':
      await emailService.sendEmailVerification(email, otp); // Use same template as verification
      break;
    default:
      await emailService.sendEmailVerification(email, otp);
  }

  return {
    success: true,
    message: `OTP sent to ${email}`,
    expiresAt,
    otp, // In production, you might not want to return the OTP in the response
  };
};

/**
 * Resend OTP to user's email
 * @param {string} email - User's email
 * @param {string} [type='verification'] - Type of OTP
 * @returns {Promise<Object>} - Object containing OTP and other details
 */
const resendOTP = async (email, type = 'verification') => {
  // First, delete any existing OTP tokens for this email and type
  let tokenType;
  switch (type) {
    case 'reset_password':
      tokenType = tokenTypes.RESET_PASSWORD_OTP;
      break;
    case 'verification':
      tokenType = tokenTypes.EMAIL_OTP;
      break;
    case 'login':
      tokenType = tokenTypes.LOGIN_OTP;
      break;
    default:
      tokenType = tokenTypes.EMAIL_OTP;
  }

  await Token.deleteMany({
    user: email,
    type: tokenType,
  });

  // Then send a new OTP
  return await sendOTPToEmail(email, type);
};

module.exports = {
  generateOTPForEmail,
  verifyOTPForEmail,
  sendOTPToEmail,
  resendOTP,
};