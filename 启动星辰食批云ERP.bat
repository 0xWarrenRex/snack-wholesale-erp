@echo off
chcp 65001 >nul
title 星辰食批云 ERP - Windows 全栈启动器 (前后端分离)
cd /d "%~dp0"

echo ========================================================
echo   星辰食批云 ERP · 零食批发智能进销存系统 (前后端分离版)
echo ========================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [错误] 未检测到 Node.js 环境！
    echo 请先安装 Node.js (建议 18 及以上版本)：
    echo https://nodejs.org/
    echo.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [1/2] 首次运行，正在自动安装前后端依赖，请稍候...
    call npm install
    if %errorlevel% neq 0 (
        echo.
        echo [错误] 依赖安装失败，请检查网络连接后重试。
        pause
        exit /b 1
    )
    echo.
)

echo [启动中] 正在同时启动后端安全 API (3001) 与前端界面 (5173)...
echo 首次初始化生成的随机强密码将打印在下方终端，并保存在 server\data\INIT_CREDENTIALS.txt
echo 访问地址：http://127.0.0.1:5173/
echo 提示：请勿关闭本窗口，关闭本窗口将停止 ERP 服务。
echo.

call npm run start:all

if %errorlevel% neq 0 (
    echo.
    echo [异常] 服务已退出，请查看上方报错信息。
    pause
)
