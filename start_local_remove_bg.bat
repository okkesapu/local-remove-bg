@echo off
title Local Remove.bg (Intel NPU Accelerated)
echo =======================================================
echo   Starting Local Remove.bg (Intel AI Boost NPU Engine)
echo =======================================================
echo.

echo [1/2] Starting Python FastAPI Backend on port 7860...
start "LocalBG Backend (FastAPI + OpenVINO)" cmd /k "python -m uvicorn backend.main:app --host 127.0.0.1 --port 7860"

echo [2/2] Starting Vite Frontend on port 5173...
start "LocalBG Frontend (Vite)" cmd /k "cd frontend && npm run dev"

echo.
echo Menunggu server siap...
timeout /t 3 >nul

echo Membuka aplikasi di browser...
start http://localhost:5173

echo.
echo =======================================================
echo   Aplikasi berjalan di http://localhost:5173
echo =======================================================
