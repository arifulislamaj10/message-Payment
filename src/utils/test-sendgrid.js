/**
 * Test script to verify SendGrid email functionality
 * Run with: node src/utils/test-sendgrid.js
 */

require('dotenv').config();
const sgMail = require('@sendgrid/mail');

// Initialize SendGrid
const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY;

if (!SENDGRID_API_KEY || SENDGRID_API_KEY === 'your-sendgrid-api-key-here') {
  console.error('❌ SendGrid API key is not configured properly in .env file');
  console.error('Please update your .env file with a valid SendGrid API key');
  process.exit(1);
}

sgMail.setApiKey(SENDGRID_API_KEY);

// Test email function
async function testSendGrid() {
  try {
    console.log('🚀 Testing SendGrid email functionality...');

    const msg = {
      to: process.env.CONTACT_US_EMAIL || 'test@example.com', // Use the email from env or default
      from: process.env.EMAIL_FROM || 'test@example.com', // Use the email from env or default
      subject: 'SendGrid Test Email',
      text: 'This is a test email to verify SendGrid is working properly.',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee;">
          <h2 style="color: #333;">SendGrid Test Successful! 🎉</h2>
          <p style="color: #666;">This email confirms that your SendGrid integration is working correctly.</p>
          <p style="color: #666;">Your OTP verification system is now ready to use SendGrid for sending emails.</p>
          <hr style="margin: 20px 0; border: none; border-top: 1px solid #eee;">
          <p style="color: #999; font-size: 12px;">This is an automated test email.</p>
        </div>
      `,
    };

    await sgMail.send(msg);
    console.log('✅ Test email sent successfully!');
    console.log('✅ SendGrid is configured and working properly!');
    console.log('✅ Your OTP verification system is ready to send emails via SendGrid!');
  } catch (error) {
    console.error('❌ Error sending test email:', error);
    if (error.response) {
      console.error('Error details:', error.response.body);
    }
  }
}

// Run the test
testSendGrid();