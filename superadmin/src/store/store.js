import { configureStore } from '@reduxjs/toolkit';
import authReducer from './authSlice.js';
import { platformApi } from './platformApi.js';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    [platformApi.reducerPath]: platformApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(platformApi.middleware),
});
