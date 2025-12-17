/**
 * Generate a random OTP code
 * @param {number} length - Length of the OTP (default: 6)
 * @returns {string} - Generated OTP code
 */
const generateOTP = (length = 6) => {
  const digits = '0123456789';
  let otp = '';
  for (let i = 0; i < length; i++) {
    otp += digits[Math.floor(Math.random() * 10)];
  }
  return otp;
};

/**
 * Generate a random alphanumeric code
 * @param {number} length - Length of the code (default: 6)
 * @returns {string} - Generated alphanumeric code
 */
const generateAlphanumericCode = (length = 6) => {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let code = '';
  for (let i = 0; i < length; i++) {
    code += characters.charAt(Math.floor(Math.random() * characters.length));
  }
  return code;
};

/**
 * Validate if an OTP is valid (matches the expected format)
 * @param {string} otp - OTP to validate
 * @param {number} expectedLength - Expected length of OTP (default: 6)
 * @returns {boolean} - True if valid, false otherwise
 */
const validateOTP = (otp, expectedLength = 6) => {
  if (!otp || typeof otp !== 'string') {
    return false;
  }
  // Check if OTP has the expected length and contains only digits
  return otp.length === expectedLength && /^\d+$/.test(otp);
};

module.exports = {
  generateOTP,
  generateAlphanumericCode,
  validateOTP,
};