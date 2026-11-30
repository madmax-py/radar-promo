@echo off
rem Sobe o Radar (site + coletor). Feche as duas janelas para parar.
cd /d "%~dp0"

if not exist .env.local (
  copy .env.exemplo .env.local >nul
  echo Criei o .env.local. Confira o DATABASE_URL dentro dele e rode de novo.
  pause
  exit /b 1
)
if not exist node_modules call npm install
call npm run db:migrar || (pause & exit /b 1)
call npm run build || (pause & exit /b 1)

start "Radar - coletor" cmd /k npm run coletor -- --loop 15
echo Abra http://localhost:3000
call npm start -- -p 3000
