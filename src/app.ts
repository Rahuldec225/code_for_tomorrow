import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFound } from './middlewares/error.middleware.js';
import { checkOrigin } from './middlewares/origin.middleware.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { chatRoutes } from './modules/chat/chat.routes.js';
import { userRoutes } from './modules/user/user.routes.js';

export const app = express();


// parsing json data
app.use(
   express.json({
      limit: '16kb',
   })
);

// parsing urlencoded data
app.use(express.urlencoded({ extended: true, limit: '16kb' }));


// serving static files
app.use(express.static('public'));
app.use(cookieParser( env.ACCESS_TOKEN_SECRET));
// cors config
const rawOrigins = env.CLIENT_URL?.trim();

const corsOrigin =
   rawOrigins === '*'
      ? true // Reflects the request origin dynamically (works with credentials: true)
      : rawOrigins
        ? rawOrigins.split(',').map((origin) => origin.trim())
        : false; // Blocks cross-origin requests if env var is missing

app.use(
   cors({
      origin: corsOrigin,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
   })
);



app.get('/health', (_req, res) => {
   res.json({ success: true, message: 'OK', data: {} });
});

app.use('/api/auth', authRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/user', userRoutes);

app.use(notFound);
app.use(errorHandler);
