const { updateUserOnlineStatus } = require('../services/message.service');

const updateOnlineStatus = async (req, res, next) => {
  try {
    if (req.user && req.user.id) {
      // Update user's online status when they make a request
      await updateUserOnlineStatus(req.user.id, true);
      
      // Store the original send method to hook into the response
      const originalSend = res.send;
      res.send = function (data) {
        // When response is sent, we know the request was successful
        // The user is still considered online as they're actively using the app
        originalSend.call(this, data);
      };
    }
    next();
  } catch (error) {
    // If updating status fails, continue with the request
    next(error);
  }
};

module.exports = updateOnlineStatus;