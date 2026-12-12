import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import "dotenv/config.js";

const app = express();

app.use(cors());