import app, { httpServer, io } from './app';
import { config } from './config';

// Long-running server (local, Docker, Render). Serverless hosts import ./app directly.
httpServer.listen(config.port, () => {
  console.log(`Server running on port ${config.port} in ${config.env} mode`);
});

export { io };
export default app;
