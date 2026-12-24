#!/bin/zsh

# 确保通过访达双击启动时能找到 Homebrew / NVM / 系统安装的 Node.js
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$HOME/.asdf/shims:$PATH"
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  source "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
fi

cd "$(dirname "$0")" || exit 1

echo "========================================================"
echo "  星辰食批云 ERP · 零食批发智能进销存系统 (macOS 全栈版)"
echo "========================================================"
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js 环境！"
  echo "请先安装 Node.js (建议 18 及以上版本)：https://nodejs.org/"
  echo ""
  read -k 1 "?按任意键退出..."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "[1/2] 首次运行，正在自动安装前后端依赖，请稍候..."
  npm install
  if [ $? -ne 0 ]; then
    echo ""
    echo "[错误] 依赖安装失败，请检查网络连接后重试。"
    read -k 1 "?按任意键退出..."
    exit 1
  fi
  echo ""
fi

echo "[启动中] 正在同时启动后端安全 API (3001) 与前端界面 (5173)..."
echo "首次初始化生成的随机强密码将打印在下方终端，并保存在 server/data/INIT_CREDENTIALS.txt"
echo "访问地址：http://127.0.0.1:5173/"
echo "提示：请勿关闭本终端窗口，按 Ctrl+C 或关闭窗口将停止 ERP 服务。"
echo ""

npm run start:all
