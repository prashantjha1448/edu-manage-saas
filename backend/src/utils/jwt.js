import crypto from 'crypto'
import jwt from 'jsonwebtoken'
import { ApiError } from './ApiError.js';

const getSecret = (envkey)=>{
    const secret = process.env[envkey]
    if(!secret){
        throw new Error(`Missing required enviroment variable : ${envkey}`)
    }
    return secret;
}

export const signAccessToken = (payload) => {
  return jwt.sign(payload, getSecret('JWT_ACCESS_SECRET'), {
    expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    jwtid: crypto.randomUUID(),
  });
};

export const verifyAccessToken = (token) => {
  try {
    return jwt.verify(token, getSecret('JWT_ACCESS_SECRET'));
  } catch {
    throw new ApiError(401, 'Invalid or expired access token');
  }
};

export const signRefreshToken = (payload) => {
  return jwt.sign(payload, getSecret('JWT_REFRESH_SECRET'), {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    jwtid: crypto.randomUUID(),
  });
};

export const verifyRefreshToken = (token) => {
  try {
    return jwt.verify(token, getSecret('JWT_REFRESH_SECRET'));
  } catch {
    throw new ApiError(401, 'Invalid or expired refresh token');
  }
};
