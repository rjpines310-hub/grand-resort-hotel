import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { config } from '../config';

interface AuthenticatedSocket extends Socket {
  userId?: string;
  userRole?: string;
}

export const initializeSocket = (io: Server) => {
  io.use((socket: AuthenticatedSocket, next) => {
    // Browsers authenticate with the same httpOnly cookie as the REST API.
    const cookieToken = socket.handshake.headers.cookie?.match(/(?:^|;\s*)accessToken=([^;]+)/)?.[1];
    const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.replace('Bearer ', '') || (cookieToken && decodeURIComponent(cookieToken));

    if (!token) {
      return next(new Error('Authentication required'));
    }

    try {
      const decoded = jwt.verify(token, config.jwt.secret) as {
        userId: string;
        email: string;
        role: string;
        type?: string;
      };
      if (decoded.type !== 'access') return next(new Error('Invalid token'));

      socket.userId = decoded.userId;
      socket.userRole = decoded.role;
      next();
    } catch (error) {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket: AuthenticatedSocket) => {
    console.log(`User connected: ${socket.userId}`);

    socket.join(`user:${socket.userId}`);
    socket.join(`role:${socket.userRole}`);

    socket.on('join:property', (propertyId: string) => {
      socket.join(`property:${propertyId}`);
    });

    socket.on('leave:property', (propertyId: string) => {
      socket.leave(`property:${propertyId}`);
    });

    socket.on('join:room', (roomId: string) => {
      socket.join(`room:${roomId}`);
    });

    socket.on('disconnect', () => {
      console.log(`User disconnected: ${socket.userId}`);
    });
  });

  return io;
};

export const socketEvents = {
  reservationCreated: (propertyId: string, data: any) => {
    // This will be called from controllers
  },
  reservationUpdated: (propertyId: string, data: any) => {
  },
  reservationCancelled: (propertyId: string, data: any) => {
  },
  checkIn: (propertyId: string, data: any) => {
  },
  checkOut: (propertyId: string, data: any) => {
  },
  paymentReceived: (propertyId: string, data: any) => {
  },
  housekeepingUpdate: (propertyId: string, data: any) => {
  },
  maintenanceUpdate: (propertyId: string, data: any) => {
  },
  inquiryReceived: (propertyId: string, data: any) => {
  },
  quotationSent: (propertyId: string, data: any) => {
  },
  otaSyncComplete: (propertyId: string, data: any) => {
  },
};

export const emitToProperty = (io: Server, propertyId: string, event: string, data: any) => {
  io.to(`property:${propertyId}`).emit(event, data);
};

export const emitToUser = (io: Server, userId: string, event: string, data: any) => {
  io.to(`user:${userId}`).emit(event, data);
};

export const emitToRole = (io: Server, role: string, event: string, data: any) => {
  io.to(`role:${role}`).emit(event, data);
};

export const emitToRoom = (io: Server, roomId: string, event: string, data: any) => {
  io.to(`room:${roomId}`).emit(event, data);
};