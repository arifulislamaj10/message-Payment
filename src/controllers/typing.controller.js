const httpStatus = require('http-status');
const catchAsync = require('../utils/catchAsync');
const { messageService } = require('../services');

const emitTyping = catchAsync(async (req, res) => {
  const { chatId } = req.params;
  const { isTyping } = req.body;
  
  // Emit typing indicator through the service
  messageService.emitTypingIndicator(chatId, req.user.id, isTyping);
  
  res.status(httpStatus.OK).send({
    success: true,
    message: `Typing indicator ${isTyping ? 'started' : 'stopped'}`,
    data: { chatId, userId: req.user.id, isTyping }
  });
});

module.exports = {
  emitTyping,
};