const jwt = require("jsonwebtoken");
const User = require("../models/user.model");

/**
 * Socket.IO Authentication Middleware
 * Verifies JWT token from socket handshake and attaches user to socket object
 */
const socketAuth = async (socket, next) => {

  // console.log(socket,next,"dsfsdf");
  try {
    // Extract token from handshake auth or headers
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.split(" ")[1] ||
      socket.handshake.query?.token; // Support for query param as well

    if (!token) {
      return next(new Error("Authentication token missing"));
    }

    // Verify JWT token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    

    // Find user in database
    const user = await User.findById(decoded.sub).select("_id firstName lastName email image isOnline");
    
    if (!user) {
      return next(new Error("User not found"));
    }

    // Attach user to socket object
    socket.user = user;
    socket.userId = user._id.toString();
    
    console.log(`Socket authenticated for user: ${user._id}`);
    next();
  } catch (err) {
    console.error("Socket authentication error:", err);
    if (err.name === "JsonWebTokenError") {
      return next(new Error("Invalid token"));
    } else if (err.name === "TokenExpiredError") {
      return next(new Error("Token expired"));
    }
    next(new Error("Authentication failed"));
  }
};

module.exports = socketAuth;