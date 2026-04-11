@echo off
set PORT=9090
set PROXY_SECRET=KplW-5AV9RxX0PP5Whe46VQ2b0Af0ejm
echo NTIS 프록시 서버 시작 중... (포트: %PORT%)
node "%~dp0server.js"
pause
